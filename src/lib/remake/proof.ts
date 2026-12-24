import { loadImage, newCanvas } from "@/lib/artwork/layout";
import { saveBlob } from "@/lib/download";
import { studioImageUrl } from "@/data/studioImages";
import type { CatalogTemplate } from "@/data/templates";
import { prepareRemake, type RemakeBrief } from "./recipe";
import { workspaceHeaders } from "@/lib/operations/activity";
import type { Timeline } from "./timeline";

export function asDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("文件读取失败"));
    reader.readAsDataURL(blob);
  });
}

export class ShortClipError extends Error {
  constructor(
    readonly shot: number,
    message: string,
  ) {
    super(message);
  }
}

export async function assemble(
  inputs: (string | Blob)[],
  seconds: number[],
  ratio: string,
  boards: boolean,
  headers: Record<string, string> = {},
  edit?: Pick<Timeline,"tracks"|"sourceGain"|"confirmVisual"> & {
    captions: Blob[]; music?: boolean; narration?: boolean;
    width?: number; height?: number; starts?: number[];
  },
) {
  const form = new FormData();
  form.set("kind", boards ? "boards" : "clips");
  form.set("ratio", ratio);
  for (const caption of edit?.captions ?? [])
    form.append("caption", caption, "caption.png");
  if (!boards) form.set("verifyClips", "yes");
  if (edit?.music) form.set("music", "yes");
  if (edit?.narration) form.set("narration", "yes");
  if (edit?.confirmVisual) form.set("confirmVisual", "yes");
  if (edit?.width !== undefined) form.set("width", String(edit.width));
  if (edit?.height !== undefined) form.set("height", String(edit.height));
  for (const start of edit?.starts ?? []) form.append("start", String(start));
  form.set("sourceGain", String(edit?.sourceGain ?? 1));
  for (const role of ["voice","music","ambience"] as const) {
    const track = edit?.tracks?.[role];
    if (!track || track.gain === 0) continue;
    if (!/^data:audio\/[\w.+-]+;base64,/i.test(track.url))
      throw Error("音轨需要本地上传的音频文件");
    form.set(role + "File", await (await fetch(track.url)).blob(), role);
    form.set(role + "Gain", String(track.gain));
    form.set(role + "Offset", String(track.offset));
    form.set(role + "Trim", String(track.trim));
  }
  for (const input of inputs) {
    if (typeof input !== "string") form.append("input", input, "frame.png");
    else if (input.startsWith("https://")) form.append("input", input);
    else {
      const media = await fetch(input);
      if (!media.ok) throw new Error("视频读取失败");
      form.append("input", await media.blob(), "clip");
    }
  }
  for (const duration of seconds) form.append("seconds", String(duration));
  const res = await fetch("/api/remake/assemble", {
    method: "POST",
    headers,
    body: form,
  });
  if (!res.ok) {
    const result = await res.json();
    if (
      result.code === "SHORT_CLIP" &&
      Number.isInteger(result.shot) &&
      result.shot >= 1 &&
      result.shot <= inputs.length
    )
      throw new ShortClipError(result.shot, result.error);
    throw Error(result.error || "合成失败");
  }
  return res.blob();
}

function lines(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  count: number,
) {
  const rows: string[] = [];
  let row = "";
  for (const char of text) {
    if (row && ctx.measureText(row + char).width > width) {
      rows.push(row);
      row = "";
      if (rows.length === count) {
        rows[count - 1] = rows[count - 1].slice(0, -1) + "…";
        return rows;
      }
    }
    row += char;
  }
  if (row) rows.push(row);
  return rows;
}

export async function downloadRemakeProof(
  template: CatalogTemplate,
  brief: RemakeBrief,
  team?: string,
) {
  const graph = prepareRemake(template, brief);
  const ratio = graph.nodes.find((n) => n.data.nodeType === "image")!.data
    .aspectRatio!;
  const [x, y] = ratio.split(":").map(Number);
  const photo = await loadImage(
    brief.productImage || studioImageUrl(template.cover),
  );
  const shots = graph.nodes.find((n) => n.data.nodeType === "script")?.data
    .shots;
  const frames: Blob[] = [];
  for (let i = 0; i < (shots?.length || 1); i++) {
    const canvas = newCanvas(
      (1080 * x) / Math.max(x, y),
      (1080 * y) / Math.max(x, y),
    );
    const { width: w, height: h } = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法创建本地样张");
    const unit = Math.min(w, h);
    const margin = Math.round(unit * 0.058);
    const closeup = !!shots && i > 0 && i < shots.length - 1;
    const widePhoto = photo.width / photo.height > (w / h) * 1.18;
    const panel = widePhoto && !closeup;
    const scale = panel
      ? Math.min(w / photo.width, (h * 0.78) / photo.height)
      : Math.max(w / photo.width, h / photo.height) * (closeup ? 1.08 : 1);
    const pw = photo.width * scale,
      ph = photo.height * scale;
    if (panel) {
      // Keep the entire product visible when adapting a landscape photograph to a portrait poster.
      ctx.drawImage(photo, 0, 0, w, h);
      const ground = ctx.getImageData(
        Math.min(w - 1, Math.round(w * 0.18)),
        Math.min(h - 1, Math.round(h * 0.82)),
        1,
        1,
      ).data;
      ctx.fillStyle =
        "rgb(" +
        Array.from(ground.slice(0, 3), (c) => Math.round(c * 0.27)).join(",") +
        ")";
      ctx.fillRect(0, 0, w, h);
    }
    const photoTop = panel ? Math.max(0, (h - ph) * 0.24) : (h - ph) / 2;
    ctx.drawImage(photo, (w - pw) / 2, photoTop, pw, ph);
    if (!panel) {
      const shade = ctx.createLinearGradient(0, h * 0.45, 0, h);
      shade.addColorStop(0, "transparent");
      shade.addColorStop(1, "rgba(8,12,16,.91)");
      ctx.fillStyle = shade;
      ctx.fillRect(0, h * 0.45, w, h * 0.55);
    }
    const titleSize = Math.round(unit * (panel ? 0.089 : 0.064));
    const subSize = Math.round(unit * 0.033);
    ctx.font = "600 " + titleSize + "px sans-serif";
    const title = lines(ctx, brief.headline, w - 2 * margin, 2);
    ctx.font = subSize + "px sans-serif";
    const caption = lines(
      ctx,
      shots?.[i].voiceover || brief.sellingPoint,
      w - 2 * margin,
      2,
    );
    let top =
      h -
      margin -
      (caption.length * subSize * 1.4 + title.length * titleSize * 1.2 + 12);
    if (panel)
      top = Math.max(photoTop + ph + margin * 0.4, (top + photoTop + ph) / 2);
    ctx.textBaseline = "top";
    ctx.fillStyle = brief.brand?.secondaryColor || "#eed3a5";
    ctx.fillRect(margin, top - 14, unit * 0.08, 4);
    ctx.fillStyle = "white";
    ctx.font = "600 " + titleSize + "px sans-serif";
    for (const row of title) {
      ctx.fillText(row, margin, top);
      top += titleSize * 1.2;
    }
    top += 12;
    ctx.font = subSize + "px sans-serif";
    for (const row of caption) {
      ctx.fillText(row, margin, top);
      top += subSize * 1.4;
    }
    frames.push(
      await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("图片导出失败"))),
          "image/png",
        ),
      ),
    );
  }
  const result = shots
    ? await assemble(
        frames,
        shots.map((s) => parseInt(s.duration)),
        ratio,
        true,
        workspaceHeaders(team),
      )
    : frames[0];
  saveBlob(
    result,
    template.name + (shots ? " · 分镜样片.mp4" : " · 排版样张.png"),
  );
  return URL.createObjectURL(result);
}
