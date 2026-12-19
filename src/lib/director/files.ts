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
import { shots, subtitles, scriptText } from "./film";
import { deliveryItems, projectTitle, editionLabel } from "./delivery";
import { skills } from "./routing";

function ratioMatches(width: number, height: number, ratio: string) {
  const [a, b] = ratio.split(":").map(Number);
  return Math.abs(width * b - height * a) <= Math.max(a, b);
}
export async function fitRatio(url: string, ratio: string) {
  const im = await loadImage(url);
  if (ratioMatches(im.naturalWidth, im.naturalHeight, ratio)) return;
  const [a, b] = ratio.split(":").map(Number);
  const unit = Math.min(
    Math.floor(4096 / Math.max(a, b)),
    Math.ceil(Math.max(im.naturalWidth / a, im.naturalHeight / b)),
  );
  const c = newCanvas(a * unit, b * unit),
    ctx = c.getContext("2d")!;
  const scale = Math.min(1, c.width / im.naturalWidth, c.height / im.naturalHeight),
    w = im.naturalWidth * scale,
    h = im.naturalHeight * scale;
  ctx.filter = "blur(35px)";
  ctx.drawImage(im, -120, -120, c.width + 240, c.height + 240);
  ctx.filter = "none";
  ctx.drawImage(im, (c.width - w) / 2, (c.height - h) / 2, w, h);
  return c.toDataURL();
}

export async function sample(d: DirectorPlan, node: StudioNode, reference?: string) {
  const [x, y] = (node.data.aspectRatio || "3:4").split(":").map(Number);
  if (!x || !y || !Number.isFinite(x / y) || x / y < 0.25 || x / y > 4) throw Error("预览画幅不支持");
  const w = Math.round((1440 * x) / Math.max(x, y)),
    h = Math.round((1440 * y) / Math.max(x, y));
  const c = newCanvas(w, h),
    ctx = c.getContext("2d")!;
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
    // The supplied catalogue examples have known focal points. Keep the entire
    // frame of user uploads, whose product position we cannot assume.
    const perfume = reference === "/images/studio/lighting-set.webp";
    const example =
      perfume ||
      reference === "/images/studio/tea-gift.webp" ||
      reference === "/images/studio/green-cleanser.webp";
    if (example) {
      const top = node.data.label.endsWith("底图") ? 0.2 : 0.19;
      const height = h * (0.9 - top);
      const scale =
        Math.max(w / img.naturalWidth, height / img.naturalHeight) *
        (perfume ? [1, 1.43, 1.12][version % 3] : 1);
      const focal = perfume ? [0.59, 0.665, 0.65][version % 3] : 0.53;
      const left = Math.max(
        0,
        Math.min(img.naturalWidth - w / scale, img.naturalWidth * focal - w / scale / 2),
      );
      ctx.drawImage(
        img,
        left,
        (img.naturalHeight - height / scale) / 2,
        w / scale,
        height / scale,
        0,
        h * top,
        w,
        height,
      );
    } else {
      const k = Math.min(w / img.naturalWidth, (h * 0.68) / img.naturalHeight);
      ctx.drawImage(
        img,
        (w - img.naturalWidth * k) / 2,
        h * 0.55 - (img.naturalHeight * k) / 2,
        img.naturalWidth * k,
        img.naturalHeight * k,
      );
    }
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

// Layout changes can replace the project during export. Only reuse the file
// while the plan, its dependencies and all immutable node data still match.
const deliveries = new WeakMap<
  DirectorPlan,
  { name: string; data: Map<string, StudioNode["data"]>; file: Blob }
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
  verifyPlan(p);
  return ready.file;
}
export async function deliveryArchive(p: CanvasProject, internal = false) {
  const ready = preparedDelivery(p);
  if (ready && !internal) return ready;
  const d = verifyPlan(p),
    preview = d.mode === "preview";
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
      await verifyClip(f, item.duration, s.expectedRatio);
      zip.file(
        name + (f.type.includes("webm") ? ".webm" : f.type.includes("quicktime") ? ".mov" : ".mp4"),
        f,
      );
      continue;
    }
    const image = await loadImage(item.outputUrl!);
    if (s.expectedRatio && !ratioMatches(image.naturalWidth, image.naturalHeight, s.expectedRatio))
      throw Error(item.label + " 与计划画幅不符，请重新校验");
    const raster = renderBase(image, newArtwork(), Math.max(image.naturalWidth, image.naturalHeight));
    zip.file(name + ".png", await toBlob(raster));
    if (item.artwork) {
      const art = item.artwork,
        src = p.nodes.find((n) => n.id === art.sourceId)?.data.outputUrl;
      if (!src || sourceStamp(src) !== art.sourceStamp) throw Error("海报底图已修改，请重新排样");
      zip.file(name + ".svg", toSvg(renderBase(await loadImage(src), art.layout, 4096), art.layout.layers));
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
          request: d.request,
          steps: d.steps,
          title: d.title,
          price: d.price,
          manifest: d.manifest,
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
  if (!internal) deliveries.set(d, { name: p.name, data: new Map(p.nodes.map((n) => [n.id, n.data])), file });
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

// Check the same encoded file that will be exported. The image API accepts at most
// four JPEGs. Each sheet has up to three rows of three time samples per shot.
async function verifyClip(blob: Blob, duration?: string, ratio?: string, seconds?: number[]) {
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
      !Number.isFinite(v.duration) ||
      v.duration <= 0 ||
      (duration && Math.abs(v.duration - parseFloat(duration)) > 0.5)
    )
      throw Error("视频实际时长或画面不符合计划，请核对原片");
    const referenceImages: string[] = [];
    if (seconds) {
      const scale = 288 / Math.max(v.videoWidth, v.videoHeight);
      const w = Math.max(1, Math.round(v.videoWidth * scale)),
        h = Math.max(1, Math.round(v.videoHeight * scale));
      let time = 0;
      for (let first = 0; first < seconds.length; first += 3) {
        const rows = Math.min(3, seconds.length - first);
        const sheet = newCanvas(w * 3, h * rows),
          ctx = sheet.getContext("2d")!;
        for (let row = 0; row < rows; row++) {
          const length = seconds[first + row];
          for (const [column, fraction] of [0.15, 0.5, 0.85].entries()) {
            const seek = wait("seeked");
            v.currentTime = Math.min(v.duration - 0.02, time + length * fraction);
            await seek;
            ctx.drawImage(v, column * w, row * h, w, h);
          }
          time += length;
        }
        let jpeg = sheet.toDataURL("image/jpeg", 0.83);
        if (jpeg.length > 360000) jpeg = sheet.toDataURL("image/jpeg", 0.55);
        if (jpeg.length > 360000) throw Error("成片抽帧过大，请人工检查");
        referenceImages.push(jpeg);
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

export async function filmEvidence(data: StudioNode["data"], cut?: DirectorPlan["cut"]) {
  const file = await videoBlob(data.outputUrl!);
  const seconds = cut?.seconds ?? [parseFloat(data.duration!)];
  const result = await verifyClip(file, data.duration, data.aspectRatio, seconds);
  result.evidence += " · " + seconds.length + " 镜共抽取 " + seconds.length * 3 + " 帧";
  if (cut?.narration || cut?.music) {
    const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await file.arrayBuffer());
    if (!audio.getChannelData(0).some((v) => Math.abs(v) > 0.0001))
      throw Error("要求配音或配乐，但成片音轨全程静音，请检查合片");
    result.evidence += " · 检出非静音音轨";
  }
  return result;
}
