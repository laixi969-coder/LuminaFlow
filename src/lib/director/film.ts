import { newCanvas, toBlob } from "@/lib/artwork/layout";
import { workspaceHeaders } from "@/lib/operations/activity";
import { assemble, asDataUrl } from "@/lib/remake/proof";
import type { CanvasProject, StudioNode } from "@/types/studio";
import type { Cut } from "./brief";

type Shot = { visual: string; voice: string };
export function modelJSON(text: string) {
  try {
    return JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ""));
  } catch {
    throw Error("模型未按约定返回结构化结果，请重试当前步骤");
  }
}
export function shots(text: string, cut: Cut): Shot[] {
  const result = modelJSON(text);
  if (!Array.isArray(result) || result.length !== cut.seconds.length)
    throw Error("分镜数量与需求不一致，未提交生成");
  return result.map((shot, i) => {
    if (!shot || typeof shot.visual !== "string" || !shot.visual.trim() || shot.visual.length > 800)
      throw Error("镜头 " + (i + 1) + " 缺少有效画面描述");
    const voice = typeof shot.voice === "string" ? shot.voice.trim().replace(/\s+/g, " ") : "";
    if ((cut.narration || cut.captions) && (!voice || voice.length > Math.min(48, cut.seconds[i] * 7)))
      throw Error("镜头 " + (i + 1) + " 口播缺失或超长，请精简后重试");
    return { visual: shot.visual.trim(), voice };
  });
}

export function scriptText(lines: Shot[], cut: Cut) {
  return lines
    .map((shot, i) =>
      ["镜头 " + (i + 1) + " · " + cut.seconds[i] + " 秒", shot.visual, shot.voice]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");
}
export function subtitles(lines: Shot[], cut: Cut) {
  let time = 0;
  const stamp = (n: number) => new Date(n * 1000).toISOString().slice(11, 19) + ",000";
  return (
    lines
      .map(({ voice }, i) => {
        const from = time;
        time += cut.seconds[i];
        return [i + 1, stamp(from) + " --> " + stamp(time), voice].join("\n");
      })
      .join("\n\n") + "\n"
  );
}
async function overlay(text: string) {
  const canvas = newCanvas(1080, 220),
    ctx = canvas.getContext("2d")!;
  const chars = Array.from(text),
    rows =
      chars.length <= 16
        ? [text]
        : [
            chars.slice(0, Math.ceil(chars.length / 2)).join(""),
            chars.slice(Math.ceil(chars.length / 2)).join(""),
          ];
  ctx.font = "600 54px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.lineJoin = "round";
  ctx.fillStyle = "white";
  ctx.strokeStyle = "rgba(0,0,0,.8)";
  rows.forEach((row, i) => {
    const y = 110 + (i - (rows.length - 1) / 2) * 68;
    ctx.strokeText(row, 540, y, 1000);
    ctx.fillText(row, 540, y, 1000);
  });
  return toBlob(canvas);
}
export async function assembleCut(p: CanvasProject, inputs: StudioNode[]) {
  const cut = p.director!.cut!,
    clips = inputs.slice(1);
  const lines = shots(inputs[0].data.content!, cut);
  if (
    clips.length !== lines.length ||
    clips.some((c) => !c.data.outputUrl || c.data.outputMediaType !== "video")
  )
    throw Error("请补全分镜视频后合成");
  const file = await assemble(
    clips.map((c) => c.data.outputUrl!),
    cut.seconds,
    cut.ratio,
    false,
    cut.narration ? lines.map((l) => l.voice) : [],
    workspaceHeaders(p.teamId, p.id),
    {
      captions: cut.captions ? await Promise.all(lines.map((l) => overlay(l.voice))) : [],
      music: cut.music,
    },
  );
  if (!file.size || file.type !== "video/mp4") throw Error("合片未返回有效视频");
  return {
    outputUrl: await asDataUrl(file),
    outputMediaType: "video" as const,
    outputNote: lines.length + " 镜合成",
  };
}
