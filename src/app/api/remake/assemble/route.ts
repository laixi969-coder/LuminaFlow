import { measuredApi } from "@/lib/operations/meter";
import { readRequestBody } from "@/lib/api/request";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { fetchWithTimeout } from "@/lib/providers/mediaAdapters";
import { filmDimensions } from "@/lib/remake/format";
import { inspectEdit } from "./continuity";

const execute = promisify(execFile);
const limit = 64 * 1024 * 1024;
const local = ["-protocol_whitelist", "file,pipe"];
const quiet = ["-v", "error", "-nostdin"];
const reviewScale = "scale=32:18:flags=area";
const inputArgs = (file: string, format: string) => [...local, "-f", format, "-i", file];

type VideoStream = {
  display_aspect_ratio?: string;
  side_data_list?: { rotation?: number }[];
};

// Scale by display ratio (including non-square pixels). FFmpeg applies rotation before this filter.
function frameClip(w: number, h: number, video: VideoStream) {
  const [x, y] = (video.display_aspect_ratio || "").split(":").map(Number);
  if (x > 0 && y > 0 && x * h === y * w && !video.side_data_list?.some((d) => d.rotation))
    return `scale=${w}:${h}`;

  // The entire product stays in view. Blur a small copy for the margins only.
  const softW = Math.round(w / 12),
    softH = Math.round(h / 12);
  return (
    `scale='max(2,round(min(${w},${h}*dar)/2)*2)':'max(2,round(min(${h},${w}/dar)/2)*2)',setsar=1,split[fg][bg];` +
    `[bg]scale=${softW}:${softH}:flags=area,setsar=1,gblur=sigma=${Math.min(softW, softH) / 12},` +
    `eq=contrast=0.72:brightness=-0.12:saturation=0.65,scale=${w}:${h}[soft];[soft][fg]overlay=(W-w)/2:(H-h)/2`
  );
}

function numberField(form: FormData, key: string, fallback: number, max: number) {
  if (!form.has(key)) return fallback;
  const value = Number(form.get(key));
  if (!Number.isFinite(value) || value < 0 || value > max) throw Error("轨道参数超出范围");
  return value;
}

function audioFormat(bytes: Buffer) {
  const marker = bytes.toString("ascii", 0, 4);
  if (marker === "RIFF") return "wav";
  if (marker === "FORM") return "aiff";
  if (marker === "fLaC") return "flac";
  if (marker === "OggS") return "ogg";
  if (bytes.toString("ascii", 4, 8) === "ftyp") return "mov";
  if (marker.startsWith("ID3") || (bytes[0] === 255 && (bytes[1] & 224) === 224)) return "mp3";
  throw Error("请使用 WAV、AIFF、MP3、M4A、FLAC 或 OGG 音频");
}

type Track = { input: string[]; gain: number; offset: number; trim: number; duration: number };

async function handlePOST(req: Request) {
  let dir: string | undefined;
  try {
    const body = await readRequestBody(req, "multipart/form-data", limit);
    if (body instanceof Response) return body;
    const form = await new Response(body, {
      headers: { "Content-Type": req.headers.get("Content-Type") || "" },
    }).formData();
    const frames = form.get("kind") === "boards";
    const inputs = form.getAll("input");
    const captions = form.getAll("caption");
    const durations = form.getAll("seconds").map(Number);
    const starts = form.getAll("start").map(Number);
    if (
      !inputs.length ||
      inputs.length > 12 ||
      (captions.length > 0 && captions.length !== inputs.length) ||
      (starts.length > 0 && starts.length !== inputs.length) ||
      starts.some((s) => !Number.isFinite(s) || s < 0 || s > 120) ||
      durations.length !== inputs.length ||
      durations.some((s) => !Number.isInteger(s) || s < 1 || s > 10)
    )
      throw Error("请提供每镜对应的素材、入点和 1 至 10 整秒时长");
    const total = durations.reduce((a, b) => a + b, 0);
    const [w, h] = filmDimensions(
      String(form.get("ratio")),
      form.has("width") ? Number(form.get("width")) : undefined,
      form.has("height") ? Number(form.get("height")) : undefined,
    );
    const sourceGain = numberField(form, "sourceGain", 1, 2);
    const tracks: Track[] = [];
    dir = await mkdtemp(join(tmpdir(), "lumina-remake-"));
    let bytes = 0;
    for (const [role, label] of [
      ["voice", "旁白"],
      ["music", "配乐"],
      ["ambience", "环境声"],
    ]) {
      const required =
        role === "voice" ? form.get("narration") === "yes" || form.has("voice") : form.get(role) === "yes";
      const input = form.get(role + "File");
      const gain = numberField(form, role + "Gain", 1, 2);
      const offset = numberField(form, role + "Offset", 0, total);
      const trim = numberField(form, role + "Trim", 0, 120);
      if (required && (!input || !gain)) throw Error("请上传并启用" + label + "音轨");
      if (!input || !gain) continue;
      if (typeof input === "string" || input.size < 8 || offset >= total)
        throw Error(label + "音轨为空或起点超出成片");
      const file = join(dir, role);
      const buffer = Buffer.from(await input.arrayBuffer());
      bytes += buffer.length;
      const args = inputArgs(file, audioFormat(buffer));
      await writeFile(file, buffer);
      // Check the audible portion of each uploaded file separately, before mixing.
      const { stderr } = await execute(
        "ffmpeg",
        [
          "-nostdin",
          ...args,
          "-map",
          "0:a:0",
          "-af",
          "atrim=start=" + trim + ":duration=" + (total - offset) + ",volume=" + gain + ",volumedetect",
          "-f",
          "null",
          "-",
        ],
        { timeout: 15000 },
      );
      const peak = Number(stderr.match(/max_volume:\s*(-?[\d.]+) dB/)?.[1]);
      if (!Number.isFinite(peak) || peak <= -80)
        throw Error(label + "轨道所选区间静音或不可读取，请检查入点和音量");
      tracks.push({ input: args, gain, offset, trim, duration: total - offset });
    }

    const parts: string[] = [];
    // Bright subtitles can hide a black shot. Sample the clean picture in the same encode.
    const cleanPictures: Buffer[] | undefined = !frames && captions.length ? [] : undefined;
    let time = 0;
    for (const [i, input] of inputs.entries()) {
      let buffer: Buffer;
      if (typeof input === "string") {
        if (frames || !input.startsWith("https://")) throw Error("视频需来自已生成的文件或 HTTPS 媒体地址");
        const res = await fetchWithTimeout(input, {}, 30000, { maxResponseBytes: limit - bytes });
        if (!res.ok) throw Error("未能读取生成的视频文件");
        buffer = Buffer.from(await res.arrayBuffer());
      } else {
        if (input.size + bytes > limit) throw Error("素材超过 64 MB");
        buffer = Buffer.from(await input.arrayBuffer());
      }
      if (buffer.length < 8) throw Error("素材文件为空或不完整");
      bytes += buffer.length;
      const kind = frames ? "png_pipe" : buffer.readUInt32BE(0) === 0x1a45dfa3 ? "matroska" : "mov";
      const file = join(dir, "input-" + i),
        part = join(dir, "part-" + i + ".mp4");
      const seconds = durations[i],
        start = starts[i] || 0;
      await writeFile(file, buffer);
      const media = inputArgs(file, kind);
      let filter: string;
      if (frames) {
        filter = `scale=${w}:${h},zoompan=z='min(zoom+0.0007,1.1)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${seconds * 24}:s=${w}x${h}:fps=24`;
      } else {
        const { stdout } = await execute(
          "ffprobe",
          [
            "-v",
            "error",
            ...local,
            "-f",
            kind,
            "-show_entries",
            "stream=codec_type,duration,display_aspect_ratio:stream_side_data=rotation:format=duration",
            "-of",
            "json",
            file,
          ],
          { timeout: 10000 },
        );
        const meta = JSON.parse(stdout);
        const video = meta.streams?.find((s: { codec_type: string }) => s.codec_type === "video");
        const actual = Number(video?.duration ?? meta.format?.duration);
        if (!video || !Number.isFinite(actual) || actual <= 0)
          throw Error("镜头 " + (i + 1) + " 无可读取的视频时长");
        // All entry points allow only two frames of timestamp rounding at 24 fps.
        if (actual + 2 / 24 < seconds + start)
          return Response.json(
            {
              code: "SHORT_CLIP",
              shot: i + 1,
              error:
                "镜头 " +
                (i + 1) +
                " 从入点开始仅剩 " +
                Math.max(0, actual - start).toFixed(2) +
                " 秒，需提供完整的 " +
                seconds +
                " 秒画面。",
            },
            { status: 422 },
          );
        filter = `fps=24,tpad=stop_mode=clone:stop_duration=${2 / 24},${frameClip(w, h, video)}`;
        if (sourceGain && meta.streams.some((s: { codec_type: string }) => s.codec_type === "audio"))
          tracks.push({ input: media, gain: sourceGain, offset: time, trim: start, duration: seconds });
      }
      const args = [...quiet, ...(start ? ["-ss", String(start)] : []), ...media];
      let video = "0:v:0";
      if (captions.length) {
        const caption = captions[i];
        if (typeof caption === "string" || caption.size > 1024 * 1024) throw Error("无效的字幕图层");
        const png = Buffer.from(await caption.arrayBuffer());
        if (
          png.length < 24 ||
          png.readUInt32BE(0) !== 0x89504e47 ||
          png.readUInt32BE(16) !== 1080 ||
          png.readUInt32BE(20) !== 220
        )
          throw Error("字幕图层尺寸无效");
        const path = join(dir, "caption-" + i + ".png");
        await writeFile(path, png);
        const base = cleanPictures ? `,split[base][clean];[clean]${reviewScale}[probe]` : "[base]";
        const subtitleWidth = Math.floor(Math.min(w * 0.93, h * 1.18));
        args.push(
          ...inputArgs(path, "png_pipe"),
          "-filter_complex",
          `[0:v]${filter},setsar=1${base};[1:v]scale=${subtitleWidth}:-1[sub];[base][sub]overlay=(W-w)/2:H-h-H*0.075[out]`,
        );
        video = "[out]";
      } else args.push("-vf", filter + ",setsar=1");
      args.push(
        "-map",
        video,
        "-an",
        "-frames:v",
        String(seconds * 24),
        "-c:v",
        "libx264",
        "-threads",
        "2",
        "-preset",
        "veryfast",
        // Re-encoding at x264's default CRF 23 smears fine packaging details.
        // Cap peaks on long timelines; boards are preview-only stills.
        ...(frames ? [] : ["-crf", "17", "-maxrate", "16M", "-bufsize", "24M"]),
        "-pix_fmt",
        "yuv420p",
        part,
      );
      if (cleanPictures)
        args.push("-map", "[probe]", "-frames:v", String(seconds * 24), "-pix_fmt", "gray", "-f", "rawvideo", "pipe:1");
      const { stdout } = await execute("ffmpeg", args, { timeout: 90000, encoding: "buffer" });
      cleanPictures?.push(stdout);
      parts.push("file 'part-" + i + ".mp4'");
      time += seconds;
    }
    await writeFile(join(dir, "list"), parts.join("\n"));
    const final = join(dir, "film.mp4");
    const mix: string[] = [];
    if (tracks.length) {
      const filters = tracks.map(({ input, gain, offset, trim, duration }, i) => {
        mix.push(...input);
        return `[${i + 1}:a:0]atrim=start=${trim}:duration=${duration},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=${gain},adelay=${Math.round(offset * 1000)}:all=1[t${i}]`;
      });
      filters.push(
        tracks.map((_, i) => "[t" + i + "]").join("") +
          `amix=inputs=${tracks.length}:duration=longest:normalize=0,alimiter=limit=0.95:level=0:latency=1[a]`,
      );
      mix.push("-filter_complex", filters.join(";"), "-map", "0:v:0", "-map", "[a]", "-c:a", "aac");
    }
    await execute(
      "ffmpeg",
      [
        ...quiet,
        "-f",
        "concat",
        "-safe",
        "1",
        "-i",
        join(dir, "list"),
        ...(mix.length ? mix : ["-map", "0:v:0"]),
        "-c:v",
        "copy",
        "-t",
        String(total),
        "-movflags",
        "+faststart",
        final,
      ],
      { timeout: 30000 },
    );
    if (!frames) {
      const { stdout } = await execute(
        "ffmpeg",
        [
          ...quiet,
          "-i",
          final,
          "-map",
          "0:v:0",
          "-vf",
          reviewScale,
          "-fps_mode",
          "passthrough",
          "-pix_fmt",
          "gray",
          "-f",
          "rawvideo",
          "pipe:1",
        ],
        { timeout: 30000, encoding: "buffer", maxBuffer: 2 * 1024 * 1024 },
      );
      const warnings = new Set(inspectEdit(stdout, durations));
      if (cleanPictures)
        for (const warning of inspectEdit(Buffer.concat(cleanPictures), durations)) warnings.add(warning);
      if (warnings.size && form.get("confirmVisual") !== "yes")
        throw Error([...warnings].join("，") + "。请检查原片。若为设计效果，可在合片节点确认后重试。");
    }
    return new Response(new Uint8Array(await readFile(final)), {
      headers: { "Content-Type": "video/mp4", "Cache-Control": "no-store" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "合成失败";
    return Response.json(
      {
        error: /ENOENT/.test(msg)
          ? "合片需要安装 FFmpeg 与 ffprobe。"
          : msg.split("\n").at(-2)?.slice(0, 240) || msg.slice(0, 240),
      },
      { status: 422 },
    );
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}

export const POST = measuredApi("/api/remake/assemble", handlePOST);
