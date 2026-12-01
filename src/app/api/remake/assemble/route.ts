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

export async function POST(req: Request) {
  let dir: string | undefined;
  try {
    if (Number(req.headers.get("content-length")) > limit)
      throw new Error("本次素材超过 64 MB");
    if (!req.body) throw new Error("缺少素材");
    const reader = req.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let received = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > limit) {
          await reader.cancel();
          throw new Error("本次素材超过 64 MB");
        }
        chunks.push(new Uint8Array(value));
      }
    } finally {
      reader.releaseLock();
    }
    const form = await new Response(new Blob(chunks), {
      headers: { "Content-Type": req.headers.get("Content-Type") || "" },
    }).formData();
    const frames = form.get("kind") === "boards";
    const inputs = form.getAll("input");
    const durations = form.getAll("seconds").map(Number);
    const voice = form.getAll("voice").map(String);
    if (
      !inputs.length ||
      inputs.length > 3 ||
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
        : `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,fps=24,tpad=stop_mode=clone:stop_duration=${seconds}`;
      args.push(
        "-map",
        "0:v:0",
        "-map",
        audio,
        "-vf",
        filter + ",setsar=1",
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
        "-t",
        String(durations.reduce((a, b) => a + b, 0)),
        "-c",
        "copy",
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
