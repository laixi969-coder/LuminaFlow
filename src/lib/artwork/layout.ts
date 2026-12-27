import { samplePatch, type Region } from "./extract";
export type Point = { x: number; y: number };
export type PosterReview = {
  warnings: string[];
  minContrast: number | null;
  thumbnailTitlePx: number | null;
  placement: string;
};
export type PictureFrame = Point & {
  width: number; height: number; color: string;
  // Source-space bounds, used only to omit transparent margins of this image.
  crop?: Point & { width: number; height: number };
};
// A decoded, bounded RGBA patch keeps the logo independent from the source photo.
// Synchronous redraws and offline exports use the exact same pixels after reload.
export type LogoPatch = { width: number; height: number; rgba: string };
export type ArtLayer = {
  id: string;
  kind: "text" | "rect" | "ellipse" | "path" | "repair" | "cutout" | "logo";
  logo?: LogoPatch;
  role?: "title" | "subtitle" | "price" | "sellingPoint" | "cta" | "brand";
  priority?: boolean;
  fontFamily?: string;
  weight?: number;
  // Thousandths of an em, the same unit used by editable Photoshop type.
  tracking?: number;
  region?: Region;
  keyBackground?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  text: string;
  points?: Point[];
  hidden?: boolean;
};
export type Artwork = {
  ratio: string;
  zoom: number;
  panX: number;
  panY: number;
  turns: number;
  flipX: boolean;
  flipY: boolean;
  light: number;
  saturation: number;
  removeCorner: boolean;
  layers: ArtLayer[];
  frame?: PictureFrame;
  // A replacement photo may not have the original shot's negative space.
  replacementFrame?: PictureFrame;
  review?: PosterReview;
};
export const newArtwork = (): Artwork => ({
  ratio: "原图",
  zoom: 1,
  panX: 0,
  panY: 0,
  turns: 0,
  flipX: false,
  flipY: false,
  light: 100,
  saturation: 100,
  removeCorner: false,
  layers: [],
});

export function newCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export async function loadImage(url: string) {
  const parsed = new URL(url, window.location.href);
  if (!["http:", "https:", "data:", "blob:"].includes(parsed.protocol))
    throw new Error("不支持此图片地址");
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error(
      "浏览器无法读取这张图片，请使用本地图像或支持跨域读取的素材。",
    );
  }
  return image;
}

// Only the contiguous, approximately uniform background touching the top-left corner is cleared.
function keyCorner(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  const data = ctx.getImageData(0, 0, width, height);
  const pixels = data.data;
  const [red, green, blue] = pixels;
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let read = 0,
    write = 0;
  function enqueue(i: number) {
    if (visited[i]) return;
    visited[i] = 1;
    const p = i * 4;
    if (
      pixels[p + 3] &&
      Math.max(
        Math.abs(pixels[p] - red),
        Math.abs(pixels[p + 1] - green),
        Math.abs(pixels[p + 2] - blue),
      ) > 32
    )
      return;
    queue[write++] = i;
    pixels[p + 3] = 0;
  }
  enqueue(0);
  while (read < write) {
    const i = queue[read++],
      x = i % width;
    if (x > 0) enqueue(i - 1);
    if (x + 1 < width) enqueue(i + 1);
    if (i >= width) enqueue(i - width);
    if (i + width < visited.length) enqueue(i + width);
  }
  ctx.putImageData(data, 0, 0);
}

// Use the same source-pixel scale for rendering and physical print resolution.
export function basePlacement(
  image: Pick<HTMLImageElement, "naturalWidth" | "naturalHeight">,
  state: Pick<Artwork, "turns" | "zoom" | "frame">,
  w: number,
  h: number,
) {
  const naturalW = image.naturalWidth, naturalH = image.naturalHeight;
  const odd = Math.abs(state.turns) % 2 === 1;
  const frame = state.frame;
  const fw = frame ? w * frame.width : w, fh = frame ? h * frame.height : h;
  const crop = frame?.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  if (![crop.x, crop.y, crop.width, crop.height].every(Number.isFinite) ||
      crop.x < 0 || crop.y < 0 || crop.width <= 0 || crop.height <= 0 ||
      crop.x + crop.width > 1 || crop.y + crop.height > 1)
    throw Error("主体图取景范围无效，请重新选择商品图");
  const sw = naturalW * crop.width, sh = naturalH * crop.height;
  const cw = odd ? sh : sw, ch = odd ? sw : sh;
  const scale = (frame ? Math.min(fw / cw, fh / ch) : Math.max(w / cw, h / ch)) * state.zoom;
  return { frame, fw, fh, crop, sw, sh, cw, ch, scale };
}

export function renderBase(
  image: HTMLImageElement,
  state: Artwork,
  max = 1400,
) {
  const naturalW = image.naturalWidth,
    naturalH = image.naturalHeight;
  const odd = Math.abs(state.turns) % 2 === 1;
  const iw = odd ? naturalH : naturalW,
    ih = odd ? naturalW : naturalH;
  const [rw, rh] = state.ratio.split(":").map(Number);
  const ratio = rw > 0 && rh > 0 ? rw / rh : iw / ih;
  const extent = Math.min(max, Math.max(iw, ih));
  const canvas = newCanvas(
    ratio >= 1 ? extent : extent * ratio,
    ratio >= 1 ? extent / ratio : extent,
  );
  const w = canvas.width,
    h = canvas.height;
  const ctx = canvas.getContext("2d", {
    willReadFrequently: true,
  })!;
  const { frame, fw, fh, crop, sw, sh, cw, ch, scale } = basePlacement(image, state, w, h);
  ctx.save();
  if (frame) {
    ctx.fillStyle = frame.color;
    ctx.fillRect(0, 0, w, h);
    ctx.translate(frame.x * w, frame.y * h);
    ctx.beginPath();
    ctx.rect(0, 0, fw, fh);
    ctx.clip();
  }
  ctx.translate(
    fw / 2 + state.panX * Math.abs(cw * scale - fw) / 2,
    fh / 2 + state.panY * Math.abs(ch * scale - fh) / 2,
  );
  ctx.scale(state.flipX ? -1 : 1, state.flipY ? -1 : 1);
  ctx.rotate((state.turns * Math.PI) / 2);
  ctx.filter =
    "brightness(" + state.light + "%) saturate(" + state.saturation + "%)";
  ctx.drawImage(
    image,
    crop.x * naturalW, crop.y * naturalH, sw, sh,
    (-sw * scale) / 2,
    (-sh * scale) / 2,
    sw * scale,
    sh * scale,
  );
  ctx.restore();
  if (state.removeCorner) keyCorner(ctx, w, h);
  return canvas;
}

const patchCache = new WeakMap<HTMLCanvasElement, WeakMap<Region, HTMLCanvasElement>>();
function sourcePatch(base: HTMLCanvasElement, l: ArtLayer) {
  const r = l.region!;
  const w = base.width,
    h = base.height;
  const left = Math.min(w - 1, Math.max(0, Math.round(r.x * w))),
    top = Math.min(h - 1, Math.max(0, Math.round(r.y * h)));
  const width = Math.max(1, Math.min(w - left, Math.round((r.x + r.width) * w) - left)),
    height = Math.max(1, Math.min(h - top, Math.round((r.y + r.height) * h) - top));
  if (l.kind === "repair") {
    const cache = patchCache.get(base) ?? new WeakMap<Region, HTMLCanvasElement>();
    patchCache.set(base, cache);
    const saved = cache.get(r);
    if (saved) return saved;
    const patch = newCanvas(width, height);
    const data = base.getContext("2d")!.getImageData(0, 0, w, h);
    const ctx = patch.getContext("2d")!;
    const filled = ctx.createImageData(width, height);
    filled.data.set(samplePatch(data.data, w, h, left, top, width, height));
    ctx.putImageData(filled, 0, 0);
    cache.set(r, patch);
    return patch;
  }
  const patch = newCanvas(width, height);
  const ctx = patch.getContext("2d")!;
  ctx.drawImage(base, left, top, width, height, 0, 0, width, height);
  if (l.keyBackground) keyCorner(ctx, width, height);
  return patch;
}

const logos = new WeakMap<LogoPatch, HTMLCanvasElement>();
function logoCanvas(patch: LogoPatch) {
  const cached = logos.get(patch);
  if (cached) return cached;
  const { width, height, rgba } = patch;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
    width < 1 || height < 1 || width > 640 || height > 320 ||
    typeof rgba !== "string" || rgba.length !== 4 * Math.ceil(width * height * 4 / 3))
    throw Error("品牌标志数据无效，请重新上传");
  const raw = atob(rgba);
  if (raw.length !== width * height * 4) throw Error("品牌标志不完整，请重新上传");
  const canvas = newCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  const pixels = ctx.createImageData(width, height);
  for (let i = 0; i < raw.length; i++) pixels.data[i] = raw.charCodeAt(i);
  ctx.putImageData(pixels, 0, 0);
  logos.set(patch, canvas);
  return canvas;
}

export function setTextStyle(
  ctx: CanvasRenderingContext2D,
  layer: Pick<ArtLayer, "fontFamily" | "weight" | "tracking">,
  size: number,
) {
  ctx.font = (layer.weight || 600) + " " + Math.max(1, size) + "px " + (layer.fontFamily || "sans-serif");
  if ("letterSpacing" in ctx) ctx.letterSpacing = ((layer.tracking || 0) * size) / 1000 + "px";
}

export function paintLayer(
  ctx: CanvasRenderingContext2D,
  l: ArtLayer,
  w: number,
  h: number,
  base?: HTMLCanvasElement,
) {
  if (l.hidden) return;
  const x = l.x * w,
    y = l.y * h,
    width = l.width * w,
    height = l.height * h;
  ctx.save();
  if (l.kind === "cutout" || l.kind === "repair") {
    if (base && l.region)
      ctx.drawImage(
        sourcePatch(base, l),
        Math.round(x),
        Math.round(y),
        Math.round(x + width) - Math.round(x),
        Math.round(y + height) - Math.round(y),
      );
    ctx.restore();
    return;
  }
  ctx.translate(x, y);
  ctx.fillStyle = l.color;
  ctx.strokeStyle = l.color;
  if (l.kind === "logo") {
    if (!l.logo) throw Error("缺少品牌标志像素");
    ctx.drawImage(logoCanvas(l.logo), 0, 0, width, height);
  } else if (l.kind === "text") {
    setTextStyle(ctx, l, height);
    ctx.textBaseline = "top";
    l.text
      .split("\n")
      .forEach((line, i) => ctx.fillText(line, 0, i * height * 1.2, width));
  } else if (l.kind === "rect") ctx.fillRect(0, 0, width, height);
  else if (l.kind === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(
      width / 2,
      height / 2,
      width / 2,
      height / 2,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  } else if (l.points?.length) {
    ctx.lineWidth = Math.max(1, height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    l.points.forEach((v, i) =>
      i ? ctx.lineTo(v.x * w, v.y * h) : ctx.moveTo(v.x * w, v.y * h),
    );
    ctx.stroke();
  }
  ctx.restore();
}

export function composite(base: HTMLCanvasElement, layers: ArtLayer[]) {
  const c = newCanvas(base.width, base.height);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(base, 0, 0);
  for (const l of layers) paintLayer(ctx, l, c.width, c.height, base);
  return c;
}
export function toBlob(
  canvas: HTMLCanvasElement,
  mime = "image/png",
): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("导出失败"))),
      mime,
      0.92,
    ),
  );
}

export const xml = (text: string) =>
  text.replace(
    /[<>&"']/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
export function svgText(
  text: string,
  x: number,
  y: number,
  height: number,
  fill: string,
  family = "sans-serif",
  weight = 600,
  fit?: { ctx: CanvasRenderingContext2D; width: number; tracking?: number },
) {
  const ctx = fit?.ctx;
  if (ctx) {
    ctx.save();
    setTextStyle(ctx, { fontFamily: family, weight, tracking: fit?.tracking }, height);
    ctx.textBaseline = "top";
  }
  // Canvas top and SVG text-before-edge refer to different font metrics.
  // Anchor each editable line to its painted baseline and fillText maxWidth.
  const lines = text.split("\n").map((line, i) => {
    const metrics = ctx?.measureText(line);
    const width = fit && metrics ? Math.min(fit.width, metrics.width) : 0;
    const length = width > 0 ? ` textLength="${width}" lengthAdjust="spacingAndGlyphs"` : "";
    const offset = metrics?.alphabeticBaseline;
    const baseline = Number.isFinite(offset) ? "" : ' dominant-baseline="text-before-edge"';
    const top = y + i * height * 1.2 - (offset || 0);
    const spacing = fit?.tracking ? ` letter-spacing="${(fit.tracking * height) / 1000}"` : "";
    return `<text x="${x}" y="${top}"${baseline}${length}${spacing} xml:space="preserve" font-family="${xml(family)}" font-weight="${Number(weight)}" font-size="${height}" fill="${xml(fill)}">${xml(line)}</text>`;
  });
  ctx?.restore();
  return lines.join("");
}

export function toSvg(base: HTMLCanvasElement, layers: ArtLayer[]) {
  const w = base.width,
    h = base.height;
  const elements = layers
    .filter((l) => !l.hidden)
    .map((l) => {
      const x = l.x * w,
        y = l.y * h,
        width = l.width * w,
        height = l.height * h,
        fill = xml(l.color);
      if (l.kind === "logo") {
        if (!l.logo) throw Error("缺少品牌标志像素");
        return `<image x="${x}" y="${y}" width="${width}" height="${height}" href="${logoCanvas(l.logo).toDataURL()}"/>`;
      }
      if (l.kind === "cutout" || l.kind === "repair") {
        const canvas = newCanvas(w, h);
        paintLayer(canvas.getContext("2d")!, l, w, h, base);
        return '<image width="' + w + '" height="' + h + '" href="' + canvas.toDataURL() + '"/>';
      }
      if (l.kind === "rect")
        return (
          '<rect x="' +
          x +
          '" y="' +
          y +
          '" width="' +
          width +
          '" height="' +
          height +
          '" fill="' +
          fill +
          '"/>'
        );
      if (l.kind === "ellipse")
        return (
          '<ellipse cx="' +
          (x + width / 2) +
          '" cy="' +
          (y + height / 2) +
          '" rx="' +
          width / 2 +
          '" ry="' +
          height / 2 +
          '" fill="' +
          fill +
          '"/>'
        );
      if (l.kind === "path")
        return (
          '<polyline points="' +
          (l.points || [])
            .map((p) => x + p.x * w + "," + (y + p.y * h))
            .join(" ") +
          '" fill="none" stroke="' +
          fill +
          '" stroke-width="' +
          height +
          '" stroke-linecap="round" stroke-linejoin="round"/>'
        );
      const ctx = base.getContext?.("2d");
      return svgText(l.text, x, y, height, l.color, l.fontFamily, l.weight, ctx ? { ctx, width, tracking: l.tracking } : undefined);
    });
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    '" height="' +
    h +
    '" viewBox="0 0 ' +
    w +
    " " +
    h +
    '"><image width="' +
    w +
    '" height="' +
    h +
    '" href="' +
    base.toDataURL("image/png") +
    '"/>' +
    elements.join("") +
    "</svg>"
  );
}

export function sourceStamp(url: string) {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i++)
    hash = Math.imul(hash ^ url.charCodeAt(i), 16777619);
  return url.length + "-" + (hash >>> 0);
}
