import {
  composite,
  loadImage,
  newArtwork,
  newCanvas,
  renderBase,
  sourceStamp,
  toBlob,
  toSvg,
  type ArtLayer,
} from "@/lib/artwork/layout";
import { parseProof } from "@/lib/artwork/typeProof";
import type { CanvasProject, StudioNode } from "@/types/studio";
import { completed, verifyPlan, type DirectorPlan } from "./plan";
import { skills } from "./routing";

export async function sample(d: DirectorPlan, node: StudioNode, reference?: string) {
  const [x, y] = (node.data.aspectRatio || "3:4").split(":").map(Number);
  if (!x || !y || !Number.isFinite(x / y) || x / y < 0.25 || x / y > 4) throw Error("预览画幅不支持");
  const w = Math.round((1440 * x) / Math.max(x, y)),
    h = Math.round((1440 * y) / Math.max(x, y));
  const c = newCanvas(w, h),
    ctx = c.getContext("2d")!;
  ctx.fillStyle = "#183531";
  ctx.fillRect(0, 0, w, h);
  if (reference) {
    const img = await loadImage(reference);
    const k = Math.min(w / img.naturalWidth, (h * 0.68) / img.naturalHeight);
    ctx.drawImage(
      img,
      (w - img.naturalWidth * k) / 2,
      h * 0.55 - (img.naturalHeight * k) / 2,
      img.naturalWidth * k,
      img.naturalHeight * k,
    );
  } else {
    ctx.fillStyle = "#eab564";
    ctx.beginPath();
    ctx.arc(w * 0.64, h * 0.42, Math.min(w, h) * 0.175, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 30; i++) {
      ctx.beginPath();
      ctx.strokeStyle = "#a5c5ab";
      ctx.lineWidth = 1.8;
      ctx.moveTo(0, h * (0.52 + i * 0.012));
      ctx.bezierCurveTo(
        w * 0.34,
        h * (0.15 + i * 0.024),
        w * 0.48,
        h * (0.96 - i * 0.007),
        w,
        h * (0.45 + i * 0.012),
      );
      ctx.stroke();
    }
  }
  ctx.fillStyle = "#fff6df";
  ctx.font = "600 " + w * 0.033 + "px sans-serif";
  ctx.fillText("DEMO   /   " + node.data.label, w * 0.05, h * 0.95, w * 0.9);
  if (node.data.label !== "海报底图") {
    ctx.font = "600 " + Math.min(w * 0.062, h * 0.094) + "px sans-serif";
    ctx.fillText(d.title, w * 0.05, h * 0.14, w * 0.9);
  }
  return c.toDataURL("image/jpeg", 0.92);
}

// Reserve a solid title band rather than relying on an image model to spell prices.
export async function composePoster(d: DirectorPlan, source: StudioNode, typesetting?: string) {
  const url = source.data.outputUrl!;
  const layout = newArtwork(),
    base = renderBase(await loadImage(url), layout, 4096);
  const { width: w, height: h } = base;
  const ctx = base.getContext("2d")!;
  const measure = (text: string, size: number) => {
    ctx.font = "600 " + size + "px sans-serif";
    return ctx.measureText(text).width;
  };
  const title = d.title.trim(),
    price = d.price ? "¥" + d.price : "";
  if (!title || (price && !/^¥\d+(\.\d{1,2})?$/.test(price))) throw Error("请核对海报标题和金额");
  const ink = "#17372e",
    background = "#fbf5e8";
  function line(text: string, x: number, width: number) {
    const size = Math.floor(
      Math.min(w * 0.081, h * 0.095, ((width * w) / Math.max(1, measure(text, 100))) * 99),
    );
    if (size < 12) throw Error("文字过长或底图过小，无法安全排样");
    return { text, x: x * w, w: width * w, size, y: h * 0.1 - size * 0.6, color: ink };
  }
  const priceFirst = price && (d.priceFirst || /^「?价格优先/.test(typesetting?.trim() ?? ""));
  const layers = priceFirst
    ? [line(price, 0.05, 0.28), line(title, 0.38, 0.57)]
    : [line(title, 0.05, price ? 0.61 : 0.9), ...(price ? [line(price, 0.71, 0.25)] : [])];
  const { art } = parseProof(
    JSON.stringify({ width: w, height: h, layers, background, avoid: [[0, h * 0.2, w, h * 0.79]] }),
    measure,
  );
  const band: ArtLayer = {
    kind: "rect",
    id: "title-band",
    x: 0,
    y: 0,
    width: 1,
    height: 0.2,
    color: background,
    text: "",
  };
  layout.layers = [band, ...art];
  return {
    outputUrl: composite(base, layout.layers).toDataURL(),
    outputMediaType: "image" as const,
    artwork: { sourceId: source.id, sourceStamp: sourceStamp(url), layout },
  };
}

export async function deliveryArchive(p: CanvasProject) {
  const d = verifyPlan(p),
    preview = d.mode === "preview";
  const { default: Zip } = await import("jszip");
  const zip = new Zip(),
    report = [
      p.name,
      preview ? "本地预演 · 非真实模型成品，视频为示意静帧" : "真实通道 · 请核对成品与授权范围",
      d.request,
      ...(d.steps.some((s) => s.action === "layout")
        ? ["最终标题 " + d.title, "最终价签 " + (d.price ? "¥" + d.price : "无")]
        : []),
      "",
    ];
  let i = 0;
  for (const s of d.steps) {
    const n = p.nodes.find((n) => n.id === s.id)!;
    if (!completed(p, s)) throw Error("尚有未完成或未通过验收的步骤");
    const item = n.data;
    report.push(
      [skills.get(s.skill)!.name, item.label, item.nodeType === "text" ? item.content : item.outputNote]
        .filter(Boolean)
        .join(" · "),
    );
    if (!s.deliver) continue;
    const name =
      String(++i).padStart(2, "0") + "-" + item.label.replace(/[^\p{L}\p{N}_ -]/gu, "").slice(0, 65);
    if (item.nodeType === "text") {
      zip.file(name + ".txt", item.content!);
      continue;
    }
    if (item.outputMediaType === "video") {
      const url = item.outputUrl!;
      if (!/^(https?:\/\/|data:video\/)/.test(url)) throw Error("不支持的视频地址");
      const res = await fetch(url, { credentials: "omit" });
      if (!res.ok) throw Error("无法获取视频文件，请在作品中检查原片");
      const f = await res.blob();
      if (!f.size || !/^video\/(mp4|webm|quicktime)/.test(f.type))
        throw Error("视频为空或格式不可确认，未交付");
      await verifyClip(f, item.duration);
      zip.file(
        name + (f.type.includes("webm") ? ".webm" : f.type.includes("quicktime") ? ".mov" : ".mp4"),
        f,
      );
      continue;
    }
    const image = await loadImage(item.outputUrl!);
    const raster = renderBase(image, newArtwork(), Math.max(image.naturalWidth, image.naturalHeight));
    zip.file(name + (item.nodeType === "video" ? "-预演静帧" : "") + ".png", await toBlob(raster));
    if (item.artwork) {
      const art = item.artwork,
        src = p.nodes.find((n) => n.id === art.sourceId)?.data.outputUrl;
      if (!src || sourceStamp(src) !== art.sourceStamp) throw Error("海报底图已修改，请重新排样");
      zip.file(name + ".svg", toSvg(renderBase(await loadImage(src), art.layout, 4096), art.layout.layers));
    }
  }
  if (!i) throw Error("没有可交付的文件");
  zip.file("制作与验收记录.txt", report.join("\n\n"));
  zip.file(
    "制作计划.json",
    JSON.stringify({ request: d.request, steps: d.steps, title: d.title, price: d.price }, null, 2),
  );
  return zip.generateAsync({ type: "blob" });
}

async function verifyClip(blob: Blob, duration?: string) {
  const v = document.createElement("video"),
    url = URL.createObjectURL(blob);
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(Error("视频无法解码，未交付"));
      const timer = setTimeout(fail, 15000);
      v.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      v.onerror = () => {
        clearTimeout(timer);
        fail();
      };
      v.preload = "metadata";
      v.src = url;
    });
    if (
      !v.videoWidth ||
      !Number.isFinite(v.duration) ||
      v.duration <= 0 ||
      (duration && Math.abs(v.duration - parseFloat(duration)) > 0.5)
    )
      throw Error("视频实际时长或画面不符合计划，请核对原片");
  } finally {
    URL.revokeObjectURL(url);
  }
}
