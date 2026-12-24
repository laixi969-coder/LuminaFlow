import { captionOverlay } from "@/lib/remake/captions";
import { requireTracks, timelineInputs } from "@/lib/remake/timeline";
import { workspaceHeaders } from "@/lib/operations/activity";
import { assemble, asDataUrl } from "@/lib/remake/proof";
import type { CanvasProject, StudioNode } from "@/types/studio";
import type { Cut } from "./brief";

type Shot = { visual: string; voice: string; caption: string };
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
    // Previously saved scripts have a single field shared by captions and narration.
    const caption = typeof shot.caption === "string" ? shot.caption.trim().replace(/\s+/g, " ") : voice;
    if (cut.captions && (!caption || Array.from(caption).length > Math.min(48, cut.seconds[i] * 7)))
      throw Error("镜头 " + (i + 1) + " 字幕缺失或超长，请精简后重试");
    if (cut.narration && (!voice || voice.length > Math.min(48, cut.seconds[i] * 7)))
      throw Error("镜头 " + (i + 1) + " 口播缺失或超长，请精简后重试");
    return { visual: shot.visual.trim(), voice, caption };
  });
}

export function previewShots(cut: Cut, title: string, reference?: string): Shot[] {
  const headphones = reference === "/images/studio/cyber-audio.webp";
  const subject = title.trim() || "商品";
  return cut.seconds.map((seconds, i) => {
    const last = i === cut.seconds.length - 1;
    const [visual, text] = headphones
      ? i === 0
        ? ["整机悬于岩面上，缓慢推近，保留头梁和两侧耳罩的轮廓光。", last ? subject : "选耳机，先看耳垫"]
        : last
          ? ["从耳罩拉回整机，留出底部字幕区。", subject + "，戴上听听"]
          : ["推近右耳罩，沿外壳弧线展示耳垫织纹。", "贴近耳边的细密织纹"]
      : i === 0
        ? ["全景交代" + subject + "的完整外观和环境。", subject]
        : last
          ? ["拉回正面，保留完整轮廓与识别细节。", "查看商品详情"]
          : ["沿主体边缘推近，展示可见的材质细节。", "近看细节"];
    const line =
      Array.from(text).length <= seconds * 5
        ? text
        : Array.from(subject)
            .slice(0, seconds * 5)
            .join("");
    return { visual, voice: cut.narration ? line : "", caption: cut.captions ? line : "" };
  });
}

export function scriptText(lines: Shot[], cut: Cut) {
  return lines
    .map((shot, i) =>
      [
        "镜头 " + (i + 1) + " · " + cut.seconds[i] + " 秒",
        shot.visual,
        cut.narration && "旁白 · " + shot.voice,
        cut.captions && "字幕 · " + shot.caption,
      ]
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
      .map(({ caption }, i) => {
        const from = time;
        time += cut.seconds[i];
        return [i + 1, stamp(from) + " --> " + stamp(time), caption].join("\n");
      })
      .join("\n\n") + "\n"
  );
}
export function requireCutAudio(p: CanvasProject) {
  const cut = p.director?.cut;
  if (!cut || p.director?.mode !== "live") return;
  const edit = p.director.steps.find((s) => s.action === "assemble");
  if (!edit) throw Error("缺少合片步骤");
  const result = timelineInputs(p, edit.id);
  if (result.conflicts.length) throw Error("同类音轨重复，请保留一条" + result.conflicts.join("、"));
  requireTracks(result.tracks, cut.narration, cut.music);
  return result;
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
  const timeline = requireCutAudio(p)!;
  const file = await assemble(
    clips.map((c) => c.data.outputUrl!),
    cut.seconds,
    cut.ratio,
    false,
    workspaceHeaders(p.teamId, p.id),
    {
      captions: cut.captions ? await Promise.all(lines.map((l) => captionOverlay(l.caption))) : [],
      music: cut.music,
      narration: cut.narration,
      width: cut.width,
      height: cut.height,
      tracks: timeline.tracks,
      sourceGain: timeline.sourceGain,
      confirmVisual: timeline.target.data.timeline?.confirmVisual,
    },
  );
  if (!file.size || file.type !== "video/mp4") throw Error("合片未返回有效视频");
  return {
    outputUrl: await asDataUrl(file),
    outputMediaType: "video" as const,
    outputNote: lines.length + " 镜合成",
  };
}
