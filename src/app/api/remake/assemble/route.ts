import { measuredApi } from "@/lib/operations/meter";
import { readRequestBody } from "@/lib/api/request";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { fetchWithTimeout } from "@/lib/providers/mediaAdapters";

const execute = promisify(execFile);
const limit = 64 * 1024 * 1024;
const ratios: Record<string, [number, number]> = {
  "9:16": [720, 1280],
  "16:9": [1280, 720],
  "3:4": [720, 960],
  "1:1": [900, 900],
  "4:3": [960, 720],
};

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
    const strictClips = !frames && form.get("verifyClips") === "yes";
    const captions = form.getAll("caption"),
      music = form.get("music") === "yes";
    const durations = form.getAll("seconds").map(Number);
    const voice = form.getAll("voice").map(String);
    if (
      !inputs.length ||
      inputs.length > 12 ||
      (captions.length > 0 && captions.length !== inputs.length) ||
      durations.length !== inputs.length ||
      durations.some((s) => !Number.isInteger(s) || s < 1 || s > 10)
    )
      throw new Error("请提供每镜对应的素材和时长");
    const size = ratios[String(form.get("ratio"))];
    if (!Array.isArray(size)) throw new Error("不支持此画幅");
    const [w, h] = size;
    dir = await mkdtemp(join(tmpdir(), "lumina-remake-"));
    const parts: string[] = [];
    let bytes = 0;
    for (const [i, input] of inputs.entries()) {
      let buffer: Buffer;
      if (typeof input === "string") {
        if (frames || !input.startsWith("https://"))
          throw new Error("视频需来自已生成的文件或 HTTPS 媒体地址");
        const response = await fetchWithTimeout(input, {}, 30000, {
          maxResponseBytes: limit - bytes,
        });
        if (!response.ok) throw new Error("未能读取生成的视频文件");
        buffer = Buffer.from(await response.arrayBuffer());
      } else {
        if (input.size + bytes > limit) throw new Error("素材超过 64 MB");
        buffer = Buffer.from(await input.arrayBuffer());
      }
      if (buffer.length < 8) throw new Error("素材文件为空或不完整");
      bytes += buffer.length;
      const kind = frames
        ? "png_pipe"
        : buffer.readUInt32BE(0) === 0x1a45dfa3
          ? "matroska"
          : "mov";
      const file = join(dir, "input-" + i),
        part = join(dir, "part-" + i + ".mp4"),
        seconds = durations[i];
      await writeFile(file, buffer);
      const args = [
        "-v",
        "error",
        "-nostdin",
        "-protocol_whitelist",
        "file,pipe",
        "-f",
        kind,
        "-i",
        file,
      ];
      if (strictClips) {
        const { stdout } = await execute(
          "ffprobe",
          [
            "-v",
            "error",
            "-protocol_whitelist",
            "file,pipe",
            "-f",
            kind,
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=duration:format=duration",
            "-of",
            "json",
            file,
          ],
          { timeout: 10000 },
        );
        const meta = JSON.parse(stdout);
        const actual = Number(
          meta.streams?.[0]?.duration ?? meta.format?.duration,
        );
        if (!meta.streams?.length || !Number.isFinite(actual) || actual <= 0)
          throw Error("镜头 " + (i + 1) + " 无可读取的视频时长");
        // Allow two frames of timestamp rounding at 24 fps, never fill a missing shot by freezing it.
        if (actual + 2 / 24 < seconds)
          return Response.json(
            {
              code: "SHORT_CLIP",
              shot: i + 1,
              error:
                "镜头 " +
                (i + 1) +
                " 仅 " +
                actual.toFixed(2) +
                " 秒，需提供完整的 " +
                seconds +
                " 秒画面。",
            },
            { status: 422 },
          );
      }
      let audio = "0:a:0";
      let audioFilter = "apad";
      const narration = voice[i]?.trim().slice(0, 400);
      if (narration) {
        const script = join(dir, "speech-" + i + ".txt"),
          wav = join(dir, "speech-" + i + ".wav");
        await writeFile(script, narration);
        if (process.platform === "darwin")
          await execute(
            "say",
            [
              "-v",
              "Tingting",
              "-f",
              script,
              "-o",
              wav,
              "--data-format=LEI16@24000",
            ],
            { timeout: 30000 },
          );
        else
          await execute("espeak-ng", ["-v", "cmn", "-f", script, "-w", wav], {
            timeout: 30000,
          });
        const { stdout } = await execute(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "csv=p=0",
            wav,
          ],
          { timeout: 10000 },
        );
        if (strictClips) {
          const { stderr } = await execute(
            "ffmpeg",
            ["-nostdin", "-i", wav, "-af", "volumedetect", "-f", "null", "-"],
            { timeout: 10000 },
          );
          const peak = Number(stderr.match(/max_volume:\s*(-?[\d.]+) dB/)?.[1]);
          if (!Number.isFinite(peak) || peak <= -80)
            throw Error(
              "镜头 " + (i + 1) + " 旁白静音或不可读取，请检查合成语音",
            );
        }
        const rate = Number(stdout.trim()) / seconds;
        if (rate > 1) audioFilter = "atempo=" + rate.toFixed(4) + ",apad";
        args.push("-i", wav);
        audio = "1:a:0";
      } else {
        const stream =
          !frames &&
          (
            await execute(
              "ffprobe",
              [
                "-v",
                "error",
                "-protocol_whitelist",
                "file,pipe",
                "-f",
                kind,
                "-select_streams",
                "a:0",
                "-show_entries",
                "stream=index",
                "-of",
                "csv=p=0",
                file,
              ],
              { timeout: 10000 },
            )
          ).stdout.trim();
        if (!stream) {
          args.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");
          audio = "1:a:0";
        }
      }
      const filter = frames
        ? `scale=${w}:${h},zoompan=z='min(zoom+0.0007,1.1)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${seconds * 24}:s=${w}x${h}:fps=24`
        : `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,fps=24,tpad=stop_mode=clone:stop_duration=${strictClips ? 2 / 24 : seconds}`;
      let video = "0:v:0";
      if (captions.length) {
        const caption = captions[i];
        if (typeof caption === "string" || caption.size > 1024 * 1024)
          throw Error("无效的字幕图层");
        const bytes = Buffer.from(await caption.arrayBuffer());
        if (
          bytes.length < 24 ||
          bytes.readUInt32BE(0) !== 0x89504e47 ||
          bytes.readUInt32BE(16) !== 1080 ||
          bytes.readUInt32BE(20) !== 220
        )
          throw Error("字幕图层尺寸无效");
        const png = join(dir, "caption-" + i + ".png");
        await writeFile(png, bytes);
        const captionIndex = audio === "0:a:0" ? 1 : 2;
        args.push(
          "-f",
          "png_pipe",
          "-i",
          png,
          "-filter_complex",
          `[0:v]${filter},setsar=1[base];[${captionIndex}:v]scale=${Math.floor(Math.min(w * 0.93, h * 1.18))}:-1[caption];[base][caption]overlay=(W-w)/2:H-h-H*0.075[out]`,
        );
        video = "[out]";
      } else args.push("-vf", filter + ",setsar=1");
      args.push(
        "-map",
        video,
        "-map",
        audio,
        "-af",
        audioFilter,
        "-t",
        String(seconds),
        "-c:v",
        "libx264",
        "-threads",
        "2",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-ar",
        "48000",
        "-ac",
        "2",
        part,
      );
      await execute("ffmpeg", args, { timeout: 90000 });
      parts.push("file 'part-" + i + ".mp4'");
    }
    await writeFile(join(dir, "list"), parts.join("\n"));
    const final = join(dir, "film.mp4");
    // Quiet synthesized chord progression, mixed once across the whole edit.
    const mix = music
      ? [
          "-f",
          "lavfi",
          "-i",
          "aevalsrc=0.025*(sin(2*PI*220*t)+sin(2*PI*329.63*t)+sin(2*PI*554.37*t)+sin(2*PI*(440+110*mod(floor(t/2)\\,2))*t))*exp(-2*mod(t\\,1)):s=48000",
          "-filter_complex",
          "[0:a][1:a]amix=inputs=2:duration=first:normalize=0[a]",
          "-map",
          "0:v:0",
          "-map",
          "[a]",
          "-c:v",
          "copy",
          "-c:a",
          "aac",
        ]
      : ["-c", "copy"];
    await execute(
      "ffmpeg",
      [
        "-v",
        "error",
        "-nostdin",
        "-f",
        "concat",
        "-safe",
        "1",
        "-i",
        join(dir, "list"),
        ...mix,
        "-t",
        String(durations.reduce((a, b) => a + b, 0)),
        "-movflags",
        "+faststart",
        final,
      ],
      { timeout: 30000 },
    );
    return new Response(new Uint8Array(await readFile(final)), {
      headers: { "Content-Type": "video/mp4", "Cache-Control": "no-store" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "合成失败";
    return Response.json(
      {
        error: /ENOENT/.test(msg)
          ? "合片需要安装 FFmpeg 与 ffprobe，含配音的模板还需系统中文语音。"
          : msg.split("\n").at(-2)?.slice(0, 240) || msg.slice(0, 240),
      },
      { status: 422 },
    );
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}

export const POST = measuredApi("/api/remake/assemble", handlePOST);
