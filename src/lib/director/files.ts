import { stripOffer } from "./commerce";
import { VISUAL_IDEAS } from "@/data/visualCraft";
import { visualIdeaUrl } from "@/data/visualIdeaArt";
import { isImageFormat } from "./brief";
import { artworkPdf, preparePrintPage, printLabel } from "@/lib/artwork/print";
import { assertRelease, qualityCheck, proofStamp, posterBaseUrl } from "./quality";
import {
  composite,
  loadImage,
  newArtwork,
  newCanvas,
  renderBase,
  sourceStamp,
  toBlob,
  toSvg,
} from "@/lib/artwork/layout";
import { imageCrop, samplePixels, isolateSubject } from "@/lib/artwork/subject";
import { inkFor, posterArtwork, posterPlan, photoBox } from "@/lib/artwork/poster";
import type { CanvasProject, StudioNode } from "@/types/studio";
import { completed, verifyPlan, type DirectorPlan } from "./plan";
import { shots, subtitles, scriptText } from "./film";
import { halfFrame } from "./filmReview";
import { deliveryItems, projectTitle, editionLabel } from "./delivery";
import { skills } from "./routing";

function ratioMatches(width: number, height: number, ratio: string) {
  const [a, b] = ratio.split(":").map(Number);
  return Math.abs(width * b - height * a) <= Math.max(a, b);
}
export async function fitRatio(url: string, ratio: string, width?: number, height?: number) {
  const [a, b] = ratio.split(":").map(Number);
  if (
    ![a, b].every((n) => Number.isSafeInteger(n) && n >= 1 && n <= 4096) ||
    ((width !== undefined || height !== undefined) &&
      (!width ||
        !height ||
        !Number.isSafeInteger(width) ||
        !Number.isSafeInteger(height) ||
        Math.max(width, height) > 4096 ||
        Math.min(width, height) < 1 ||
        width * b !== height * a))
  )
    throw Error("交付画幅与像素不一致，请检查图片规格");
  const im = await loadImage(url);
  const padded = !ratioMatches(im.naturalWidth, im.naturalHeight, ratio);
  if (!padded && (!width || (width === im.naturalWidth && height === im.naturalHeight))) return;
  const unit = Math.min(
    Math.floor(4096 / Math.max(a, b)),
    Math.ceil(Math.max(im.naturalWidth / a, im.naturalHeight / b)),
  );
  const c = newCanvas(width ?? a * unit, height ?? b * unit);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  const scale = Math.min(c.width / im.naturalWidth, c.height / im.naturalHeight, width ? Infinity : 1);
  if (padded) {
    ctx.filter = "blur(35px)";
    ctx.drawImage(im, -120, -120, c.width + 240, c.height + 240);
    ctx.filter = "none";
  }
  const w = padded ? im.naturalWidth * scale : c.width,
    h = padded ? im.naturalHeight * scale : c.height;
  ctx.drawImage(im, (c.width - w) / 2, (c.height - h) / 2, w, h);
  return { url: c.toDataURL(), padded, upscaled: scale > 1 };
}

// Normalized bounds cover the whole product in each landscape catalogue photograph.
// Only deliberate detail shots may crop inside those bounds. Unknown uploads stay intact.
export function previewCrop(reference: string, aspect: number, shot?: number) {
  const audio = reference === "/images/studio/cyber-audio.webp";
  const perfume = reference === "/images/studio/lighting-set.webp";
  const tea = reference === "/images/studio/tea-gift.webp";
  const cleanser = reference === "/images/studio/green-cleanser.webp";
  if (!audio && !perfume && !tea && !cleanser) return { x: 0, y: 0, width: 1, height: 1 };
  if (shot === 1 && audio) return { x: 0.414, y: 0.346, width: 0.296, height: 0.47 };
  if (shot === 1 && perfume) return { x: 0.45, y: 0.18, width: 0.43, height: 0.64 };
  // Either include the cup with room to spare or crop it out of the tight cover.
  if (tea && aspect < 1.05) return { x: 0.338, y: 0, width: 0.636, height: 1 };
  const [center, minWidth, minHeight] = tea
    ? [0.56, 0.84, 0.91]
    : audio
      ? [0.492, shot === 0 ? 0.62 : 0.49, 0.98]
      : cleanser
        ? [0.5, 0.38, 0.9]
        : [0.59, 0.6, 0.95];
  const width = Math.min(1, Math.max(minWidth, aspect / 1.5));
  const height = Math.min(1, Math.max(minHeight, 1.5 / aspect));
  return { x: Math.max(0, Math.min(1 - width, center - width / 2)), y: (1 - height) / 2, width, height };
}

// Use the original colour of the product in every proof. Only the surrounding
// paper picks up a tint, and explicit brand colours always take precedence.
function samplePaper(image: HTMLImageElement, dark: boolean) {
  const { rgba, width, height } = samplePixels(image, 42);
  let weight = 0;
  const color = [0, 0, 0];
  for (let i = 0; i < rgba.length; i += 4) {
    const [r, g, b, a] = rgba.subarray(i, i + 4);
    // Favour a coloured accent near the product over warm studio lighting.
    const chroma = 15 + Math.max(r, g, b) - Math.min(r, g, b);
    const x = (((i / 4) % width) + 0.5) / width - 0.5;
    const y = (Math.floor(i / 4 / width) + 0.5) / height - 0.5;
    const k = a * chroma ** (dark ? 3 : 1) * Math.exp(-12 * (x * x + y * y));
    for (let j = 0; j < 3; j++) color[j] += rgba[i + j] * k;
    weight += k;
  }
  const mean = color.reduce((sum, v) => sum + v, 0) / 3;
  const spread = Math.max(weight, ...color.map((c) => Math.abs(c - mean) / 40)) || 1;
  return (
    "#" +
    color
      .map((c) => {
        const channel = dark ? 48 + ((c - mean) * 0.9) / spread : 226 + ((c - mean) * 0.48) / spread;
        return Math.max(12, Math.min(248, Math.round(channel)))
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}

export function posterSample(
  canvas: HTMLCanvasElement,
  d: Pick<DirectorPlan, "title" | "price" | "priceFirst" | "design">,
  ratio: string,
  reference?: string,
  image?: HTMLImageElement,
  study?: string,
) {
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext("2d")!;
  const { zones } = posterPlan(ctx, w, h, d.title, d.price ? "¥" + d.price : "", !!d.priceFirst, d.design);
  const area = photoBox(zones[0]);
  const mood = d.design?.variant === "emotion",
    brand = d.design?.variant === "brand";
  const unit = Math.min(w, h);
  const inset = unit * (brand ? 0.046 : 0.014),
    footer = unit * 0.064;
  const left = area.x * w + (brand || area.width < 1 ? inset : 0);
  const width = area.width * w - (brand || area.width < 1 ? 2 * inset : 0);
  const top = area.y * h + inset;
  const height = area.height * h - inset - footer;
  const paper =
    d.design?.background ||
    (mood ? "#231f1e" : image ? samplePaper(image, brand) : brand ? "#183531" : "#faf9f5");
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  if (image && study) {
    const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
    const dw = image.naturalWidth * scale, dh = image.naturalHeight * scale;
    ctx.drawImage(image, left + (width - dw) / 2, top + (height - dh) / 2, dw, dh);
  } else if (image) {
    const iw = image.naturalWidth,
      ih = image.naturalHeight;
    const subject = isolateSubject(samplePixels(image));
    const crop =
      (subject && imageCrop(image, width / height, subject)) ?? previewCrop(reference ?? "", width / height);
    const sw = iw * crop.width,
      sh = ih * crop.height;
    const scale = Math.min(width / sw, height / sh);
    const dw = sw * scale,
      dh = sh * scale;
    const extra = height - dh;
    const split =
      brand &&
      extra > unit * 0.2 &&
      area.width === 1 &&
      crop.width === 1 &&
      crop.height === 1 &&
      !subject &&
      !d.design?.protect?.length;
    const x = left + (width - dw) / 2;
    const y = top + (split ? 0 : extra * (mood ? 0.42 : 0.5));
    if (mood && !d.design?.background && area.width === 1 && extra > 0) {
      const tint = newCanvas(12, 12);
      tint.getContext("2d")!.drawImage(image, 0, 0, 12, 12);
      const ph = Math.floor(area.height * h);
      ctx.drawImage(tint, 0, 0, w, ph);
      const shade = ctx.createLinearGradient(0, 0, 0, ph);
      shade.addColorStop(0, "#231f1e99");
      shade.addColorStop(0.45, "#231f1e70");
      shade.addColorStop(0.93, "#231f1e");
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, w, ph);
    }
    ctx.drawImage(image, crop.x * iw, crop.y * ih, sw, sh, x, y, dw, dh);
    if (split) {
      // The full photograph remains visible. Pair it with two close details
      // from that same shot when a portrait canvas has enough room.
      const gap = unit * 0.014;
      const bottom = top + dh + gap;
      const eh = extra - gap;
      const parts = [0.34, 0.66];
      let dx = left;
      for (const [i, part] of parts.entries()) {
        const ew = part * (width - gap);
        const zoom = Math.max(ew / (sw * 0.28), eh / (sh * 0.46));
        const cw = ew / zoom,
          ch = eh / zoom;
        ctx.drawImage(
          image,
          crop.x * iw + (sw - cw) * (i === 0 ? 0.16 : 0.63),
          crop.y * ih + (sh - ch) * (i === 0 ? 0.88 : 0.68),
          cw,
          ch,
          dx,
          bottom,
          ew,
          eh,
        );
        dx += ew + gap;
      }
    }
  } else {
    const size = Math.min(width, height);
    ctx.fillStyle = mood ? "#daac88" : brand ? "#b1bc9e" : "#657968";
    ctx.beginPath();
    ctx.roundRect(
      left + width / 2 - size * 0.19,
      top + height / 2 - size * 0.34,
      size * 0.38,
      size * 0.68,
      size * 0.04,
    );
    ctx.fill();
  }
  const labelInset = brand ? 0 : unit * 0.046;
  ctx.fillStyle = inkFor(paper);
  ctx.textBaseline = "middle";
  ctx.font = "500 " + unit * 0.024 + "px sans-serif";
  ctx.textAlign = mood ? "center" : "left";
  ctx.fillText(
    "本地预演   /   " + ratio + (study ? "   /   " + study + "示意" : image ? "" : "   /   商品占位"),
    mood ? left + width / 2 : left + labelInset,
    top + height + footer / 2,
    width - labelInset * 2,
  );
  ctx.textAlign = "start";
  return canvas.toDataURL();
}

export async function sample(d: DirectorPlan, node: StudioNode, reference?: string) {
  const [x, y] = (node.data.aspectRatio || "3:4").split(":").map(Number);
  if (!x || !y || !Number.isFinite(x / y) || x / y < 0.25 || x / y > 4) throw Error("预览画幅不支持");
  const spec = d.steps.find((s) => s.id === node.id);
  const w = spec?.width ?? Math.round((1440 * x) / Math.max(x, y)),
    h = spec?.height ?? Math.round((1440 * y) / Math.max(x, y));
  if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || Math.min(w, h) < 1 || Math.max(w, h) > 4096)
    throw Error("预览像素超出支持范围");
  const c = newCanvas(w, h),
    ctx = c.getContext("2d")!;
  const study = !reference && spec?.visualIdea ? VISUAL_IDEAS.find(i => i.code === spec.visualIdea) : undefined;
  if (study) reference = visualIdeaUrl(study.code);
  if (d.steps.some((s) => s.action === "layout" && s.inputs[0] === node.id))
    return posterSample(
      c,
      d,
      node.data.aspectRatio || "3:4",
      reference,
      reference ? await loadImage(reference) : undefined,
      study?.name,
    );
  const title = d.offer?.hidden || d.steps.some((s) => s.action === "layout") ? stripOffer(d.title) : d.title;
  const version = Number(node.data.label.match(/ (\d+)(?: ·|$)/)?.[1] || 1) - 1;
  const [paper, sun, line] = [
    ["#183531", "#eab564", "#a5c5ab"],
    ["#363050", "#e9a788", "#adabcf"],
    ["#24415a", "#ddce95", "#9dc8cb"],
  ][version % 3];
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  if (reference) {
    const img = await loadImage(reference);
    const unit = Math.min(w, h);
    const header = Math.min(h * 0.2, unit * (h > 1.5 * w ? 0.34 : 0.15));
    const footer = unit * 0.082;
    const room = h - header - footer;
    const crop = previewCrop(reference, w / room, spec?.shot);
    const sw = img.naturalWidth * crop.width,
      sh = img.naturalHeight * crop.height;
    const k = Math.min(w / sw, room / sh);
    const dark = spec?.shot !== undefined;
    const ink = dark ? "#faf8f0" : "#183c30";
    ctx.fillStyle = dark ? "#17181c" : "#f7f5ed";
    ctx.fillRect(0, 0, w, h);
    const top = header + (room - sh * k) / 2;
    ctx.drawImage(
      img,
      crop.x * img.naturalWidth,
      crop.y * img.naturalHeight,
      sw,
      sh,
      (w - sw * k) / 2,
      top,
      sw * k,
      sh * k,
    );
    ctx.fillStyle = ink;
    ctx.textBaseline = "middle";
    // Keep price-bearing lines on the editable poster so repricing cannot leave a stale cover.
    const subtitle =
      !dark && h > 1.5 * w && d.design?.subtitle && stripOffer(d.design.subtitle) === d.design.subtitle
        ? d.design?.subtitle
        : undefined;
    ctx.font = "600 " + Math.min(unit * (subtitle ? 0.112 : 0.087), header * 0.52) + "px sans-serif";
    ctx.fillText(title, unit * 0.05, top * (subtitle ? 0.42 : 0.5), w - unit * 0.1);
    if (subtitle) {
      ctx.font = "500 " + unit * 0.045 + "px sans-serif";
      ctx.fillText(subtitle, unit * 0.05, top * 0.68, w - unit * 0.1);
    }
    ctx.font = "500 " + unit * 0.029 + "px sans-serif";
    ctx.fillText("本地预演   /   " + (study ? study.name + "示意" : node.data.label), unit * 0.05, h - footer / 2, w - unit * 0.1);
    return c.toDataURL("image/png");
  } else {
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(w * [0.64, 0.33, 0.5][version % 3], h * 0.42, Math.min(w, h) * 0.175, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 30; i++) {
      ctx.beginPath();
      ctx.strokeStyle = line;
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
  if (!node.data.label.endsWith("底图")) {
    ctx.font = "600 " + Math.min(w * 0.062, h * 0.094) + "px sans-serif";
    ctx.fillText(title, w * 0.05, h * 0.14, w * 0.9);
  }
  return c.toDataURL("image/jpeg", 0.92);
}

export async function composePoster(d: DirectorPlan, source: StudioNode, typesetting?: string) {
  const url = source.data.outputUrl!;
  const title = d.title.trim(),
    price = d.price ? "¥" + d.price : "";
  if (!title || (price && !/^¥\d+(\.\d{1,2})?$/.test(price))) throw Error("请核对海报标题和金额");
  const priceFirst = !!price && (d.priceFirst ?? /^「?价格优先/.test(typesetting?.trim() ?? ""));
  const { base, layout } = await posterArtwork(await loadImage(url), title, price, priceFirst, d.design);
  return {
    outputUrl: composite(base, layout.layers).toDataURL(),
    outputMediaType: "image" as const,
    artwork: { sourceId: source.id, sourceStamp: sourceStamp(url), layout },
  };
}

// Layout changes can replace the project during export. Only reuse the file
// while the plan, its dependencies and all immutable node data still match.
const deliveries = new WeakMap<
  DirectorPlan,
  { name: string; stamp: string; data: Map<string, StudioNode["data"]>; file: Blob }
>();
export function preparedDelivery(p?: CanvasProject) {
  if (!p?.director) return;
  const ready = deliveries.get(p.director);
  if (
    !ready ||
    ready.name !== p.name ||
    ready.data.size !== p.nodes.length ||
    p.nodes.some((n) => ready.data.get(n.id) !== n.data)
  )
    return;
  const plan = verifyPlan(p);
  if (
    ready.stamp !== proofStamp(p) ||
    !plan.steps.every((s) => completed(p, s) && (s.action !== "layout" || posterBaseUrl(p, s)))
  )
    return;
  return ready.file;
}
export async function deliveryArchive(p: CanvasProject, internal = false) {
  if (!internal) assertRelease(p);
  const ready = preparedDelivery(p);
  if (ready && !internal) return ready;
  const d = verifyPlan(p),
    preview = d.mode === "preview";
  const stamp = proofStamp(p);
  const { default: Zip } = await import("jszip");
  const zip = new Zip(),
    report = [
      projectTitle(p) + " · " + editionLabel(d),
      preview ? "本地预演 · 非真实模型成品，视频为示意静帧" : "真实通道 · 请核对成品与授权范围",
      d.request,
      d.planningNote,
      ...(d.revisions || []).map(
        (r) =>
          "重规划 · " +
          skills.get(d.steps.find((s) => s.id === r.id)!.skill)!.name +
          " · 调整 " +
          r.affected +
          " 步 · 新增 " +
          r.credits +
          " 媒体积分 · " +
          r.reason,
      ),
      ...(d.repairs || []).map(
        (r) =>
          "返修 · " +
          p.nodes.find((n) => n.id === r.target)!.data.label +
          " · 预计 " +
          r.credits +
          " 媒体积分 · " +
          r.reason,
      ),
      ...(d.steps.some((s) => s.action === "layout")
        ? ["最终标题 " + d.title, "最终价签 " + (d.price ? "¥" + d.price : "无")]
        : []),
      "",
    ];
  const items = deliveryItems(p);
  const byStep = new Map(items.map((item) => [item.step.id, item]));
  for (const s of d.steps) {
    const n = p.nodes.find((n) => n.id === s.id)!;
    if (!completed(p, s)) throw Error("尚有未完成或未通过验收的步骤");
    const item = n.data;
    report.push(
      [skills.get(s.skill)!.name, item.label, item.nodeType === "text" && item.content, item.outputNote]
        .filter(Boolean)
        .join(" · "),
    );
    const entry = byStep.get(s.id);
    if (!entry) continue;
    const name = entry.stem;
    if (item.nodeType === "text") {
      if (s.purpose === "script" && d.cut) {
        const script = shots(item.content!, d.cut);
        zip.file(name + ".txt", scriptText(script, d.cut));
        if (entry.subtitles) zip.file("字幕.srt", subtitles(script, d.cut));
      } else zip.file(name + ".txt", item.content!);
      continue;
    }
    if (item.outputMediaType === "video") {
      const f = await videoBlob(item.outputUrl!);
      await verifyClip(
        f,
        item.duration,
        s.expectedRatio,
        undefined,
        s.action === "assemble" ? d.cut : undefined,
      );
      zip.file(
        name + (f.type.includes("webm") ? ".webm" : f.type.includes("quicktime") ? ".mov" : ".mp4"),
        f,
      );
      continue;
    }
    if (s.action === "layout" && !posterBaseUrl(p, s)) throw Error("海报底图已修改，请重新排样");
    const image = await loadImage(item.outputUrl!);
    if (s.expectedRatio && !ratioMatches(image.naturalWidth, image.naturalHeight, s.expectedRatio))
      throw Error(item.label + " 与计划画幅不符，请重新校验");
    if (
      (s.width !== undefined && s.width !== image.naturalWidth) ||
      (s.height !== undefined && s.height !== image.naturalHeight)
    )
      throw Error(item.label + " 与交付像素不符，请重新校验");
    const formats =
      preview && (item.nodeType === "video" || item.nodeType === "video-compose")
        ? ["PNG"]
        : (s.formats ?? (item.artwork ? ["PNG", "SVG"] : ["PNG"]));
    if (!formats.length || formats.some((f) => !isImageFormat(f)))
      throw Error(item.label + " 的图片交付格式无效");
    const raster = renderBase(image, newArtwork(), Math.max(image.naturalWidth, image.naturalHeight));
    if (formats.includes("PNG")) zip.file(name + ".png", await toBlob(raster));
    if (formats.includes("PDF")) {
      // Use the accepted composite once, matching the PNG even when client fonts differ.
      const proof = await preparePrintPage({ name, base: raster, layers: [] });
      zip.file(name + ".pdf", await artworkPdf([proof], d.print!));
      report.push(name + " · " + printLabel(d.print!));
    }
    if (formats.includes("JPEG")) {
      const jpeg = newCanvas(raster.width, raster.height);
      const ctx = jpeg.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, jpeg.width, jpeg.height);
      ctx.drawImage(raster, 0, 0);
      zip.file(name + ".jpg", await toBlob(jpeg, "image/jpeg"));
    }
    let base = raster;
    if (item.artwork) {
      const art = item.artwork,
        src = p.nodes.find((n) => n.id === art.sourceId)?.data.outputUrl;
      if (!src || sourceStamp(src) !== art.sourceStamp) throw Error("海报底图已修改，请重新排样");
      if (formats.includes("SVG") || formats.includes("PSD")) {
        base = renderBase(await loadImage(src), art.layout, 4096);
        if (base.width !== raster.width || base.height !== raster.height)
          throw Error(item.label + " 的可编辑底图与成品像素不符");
      }
    }
    if (formats.includes("SVG")) {
      if (!item.artwork) throw Error(item.label + " 缺少可编辑图层，无法交付 SVG");
      zip.file(name + ".svg", toSvg(base, item.artwork.layout.layers));
    }
    if (formats.includes("PSD")) {
      const { artworkPsd } = await import("@/lib/artwork/export");
      zip.file(name + ".psd", await artworkPsd([{ name, base, layers: item.artwork?.layout.layers ?? [] }]));
    }
  }
  if (!items.length) throw Error("没有可交付的文件");
  if (internal) {
    zip.file("制作与验收记录.txt", report.join("\n\n"));
    zip.file(
      "制作计划.json",
      JSON.stringify(
        {
          edition: d.edition ?? 1,
          productKey: d.productKey,
          productName: d.productName,
          facts: d.facts,
          offer: d.offer,
          quality: qualityCheck(p),
          qualityReports: d.qualityReports,
          outcomes: d.outcomes,
          choice: d.choice,
          request: d.request,
          steps: d.steps,
          title: d.title,
          price: d.price,
          manifest: d.manifest,
          print: d.print,
          repairs: d.repairs,
          revisions: d.revisions,
          planningNote: d.planningNote,
          cut: d.cut,
        },
        null,
        2,
      ),
    );
  }
  const file = await zip.generateAsync({ type: "blob" });
  if (d !== p.director || stamp !== proofStamp(p) || !d.steps.every((s) => completed(p, s)))
    throw Error("制作内容已变化，请核对新版本后重新打包");
  if (!internal) assertRelease(p);
  if (!internal)
    deliveries.set(d, { name: p.name, stamp, data: new Map(p.nodes.map((n) => [n.id, n.data])), file });
  return file;
}

async function videoBlob(url: string) {
  if (!/^(https?:\/\/|data:video\/)/.test(url)) throw Error("不支持的视频地址");
  const res = await fetch(url, { credentials: "omit" });
  if (!res.ok) throw Error("无法获取视频文件，请在作品中检查原片");
  const f = await res.blob();
  if (!f.size || !/^video\/(mp4|webm|quicktime)/.test(f.type)) throw Error("视频为空或格式不可确认，未交付");
  return f;
}

// Keep at most four bounded JPEGs. The original product occupies its own slot
// so an image of a keyframe cannot pass as evidence of the delivered product.
function reviewJpeg(canvas: HTMLCanvasElement) {
  for (const quality of [0.84, 0.69, 0.52]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= 360000) return url;
  }
  const smaller = newCanvas(canvas.width * 0.75, canvas.height * 0.75);
  smaller.getContext("2d")!.drawImage(canvas, 0, 0, smaller.width, smaller.height);
  const jpeg = smaller.toDataURL("image/jpeg", 0.55);
  if (jpeg.length > 360000) throw Error("成片抽帧过大，请人工检查");
  return jpeg;
}

async function verifyClip(
  blob: Blob,
  duration?: string,
  ratio?: string,
  seconds?: number[],
  cut?: DirectorPlan["cut"],
  productUrl?: string,
) {
  const v = document.createElement("video"),
    url = URL.createObjectURL(blob);
  const wait = (event: "loadedmetadata" | "seeked") =>
    new Promise<void>((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer);
        v.removeEventListener(event, ok);
        v.removeEventListener("error", fail);
      };
      const fail = () => {
        finish();
        reject(Error("视频无法解码，未交付"));
      };
      const ok = () => {
        finish();
        resolve();
      };
      const timer = setTimeout(fail, 15000);
      v.addEventListener(event, ok);
      v.addEventListener("error", fail);
    });
  try {
    v.muted = true;
    const ready = wait("loadedmetadata");
    v.src = url;
    await ready;
    if (
      !v.videoWidth ||
      !v.videoHeight ||
      (ratio && !ratioMatches(v.videoWidth, v.videoHeight, ratio)) ||
      (cut?.width !== undefined && v.videoWidth !== cut.width) ||
      (cut?.height !== undefined && v.videoHeight !== cut.height) ||
      !Number.isFinite(v.duration) ||
      v.duration <= 0 ||
      (duration && Math.abs(v.duration - parseFloat(duration)) > 2 / 24)
    )
      throw Error("视频实际时长或画面不符合计划，请核对原片");
    const referenceImages: string[] = [];
    if (seconds) {
      if (productUrl) {
        const product = await loadImage(productUrl);
        const scale = Math.min(1, 800 / Math.max(product.naturalWidth, product.naturalHeight));
        const photo = newCanvas(product.naturalWidth * scale, product.naturalHeight * scale);
        const ctx = photo.getContext("2d")!;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, photo.width, photo.height);
        ctx.drawImage(product, 0, 0, photo.width, photo.height);
        referenceImages.push(reviewJpeg(photo));
      }
      const perSheet = Math.ceil(seconds.length / (4 - referenceImages.length));
      const longSide = perSheet <= 2 ? 360 : 288;
      const scale = Math.min(longSide / Math.max(v.videoWidth, v.videoHeight), 288 / v.videoWidth);
      const w = Math.max(1, Math.round(v.videoWidth * scale)),
        h = Math.max(1, Math.round(v.videoHeight * scale));
      const header = 28;
      // Carry the outgoing frame across sheets, so the cut always appears side by side.
      const previous = newCanvas(w, h);
      let time = 0;
      for (let first = 0; first < seconds.length; first += perSheet) {
        const rows = Math.min(perSheet, seconds.length - first);
        const sheet = newCanvas(w * 7, (h + header) * rows),
          ctx = sheet.getContext("2d")!;
        ctx.fillStyle = "#14181e";
        ctx.fillRect(0, 0, sheet.width, sheet.height);
        ctx.font = "600 16px sans-serif";
        for (let row = 0; row < rows; row++) {
          const index = first + row,
            length = seconds[index];
          const top = row * (h + header) + header;
          const labels = [
            index ? `${index} 末帧` : "开场",
            `${index + 1} 首帧 · ${time}s`,
            "15%",
            "50%",
            "85%",
            `${index + 1} 末帧`,
            "50% 局部 ×2",
          ];
          for (const [i, label] of labels.entries()) {
            ctx.fillStyle = i < 2 ? "#88e5d0" : "#d0d6de";
            ctx.fillText(label, i * w + 8, top - 7, w - 16);
          }
          if (index) ctx.drawImage(previous, 0, top);
          const times = [halfFrame, length * 0.15, length * 0.5, length * 0.85, length - halfFrame];
          for (const [column, offset] of times.entries()) {
            const seek = wait("seeked");
            v.currentTime = Math.min(v.duration - halfFrame, time + offset);
            await seek;
            ctx.drawImage(v, (column + 1) * w, top, w, h);
            if (column === 2)
              ctx.drawImage(
                v,
                v.videoWidth / 4,
                v.videoHeight / 4,
                v.videoWidth / 2,
                v.videoHeight / 2,
                6 * w,
                top,
                w,
                h,
              );
          }
          previous.getContext("2d")!.drawImage(v, 0, 0, w, h);
          time += length;
        }
        referenceImages.push(reviewJpeg(sheet));
      }
    }
    return {
      referenceImages,
      evidence: v.videoWidth + "×" + v.videoHeight + " · " + v.duration.toFixed(2) + " 秒",
    };
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
}

export async function filmEvidence(data: StudioNode["data"], cut?: DirectorPlan["cut"], productUrl?: string) {
  const file = await videoBlob(data.outputUrl!);
  const seconds = cut?.seconds ?? [parseFloat(data.duration!)];
  const result = await verifyClip(file, data.duration, data.aspectRatio, seconds, cut, productUrl);
  result.evidence +=
    " · " +
    seconds.length +
    " 镜共抽取 " +
    seconds.length * 5 +
    " 帧。" +
    (productUrl ? "图 1 是商品原图，从图 2 开始是成片。" : "未提供商品原图，不能核实与实物一致。") +
    "成片每行一镜。第一列复列上镜末帧（开场空白），第二至六列为本镜首帧、15%、50%、85%、末帧，末列放大中帧中心。每行最左两列对应同一切点两侧。";
  if (cut?.narration || cut?.music) {
    const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await file.arrayBuffer());
    if (!audio.getChannelData(0).some((v) => Math.abs(v) > 0.0001))
      throw Error("要求配音或配乐，但成片音轨全程静音，请检查合片");
    result.evidence += " · 检出非静音音轨";
  }
  return result;
}
