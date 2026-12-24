import {
  loadImage,
  newArtwork,
  newCanvas,
  paintLayer,
  renderBase,
  textFont,
  type ArtLayer,
  type Artwork,
  type LogoPatch,
  type PosterReview,
} from "./layout";
import {
  contrastRatio,
  layerBounds,
  measureSpace,
  parseHexColor,
  srgbLuminance,
  type NormalizedBox,
} from "./spaceMeasure";

export type PosterDesign = {
  subtitle?: string;
  cta?: string;
  sellingPoint?: string;
  fontFamily?: string;
  ink?: string;
  background?: string;
  accent?: string;
  logoUrl?: string;
  logoText?: string;
  variant?: "product" | "emotion" | "brand";
  protect?: NormalizedBox[];
};

type Region = "top" | "bottom" | "left" | "right";
const labels = { top: "上方", bottom: "下方", left: "左栏", right: "右栏" };
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(n, min));
function hex(value?: string) {
  const rgb = value && parseHexColor(value);
  if (value && !rgb) throw Error("请以十六进制色值设置海报品牌色");
  return rgb ? "#" + rgb.map((n) => n.toString(16).padStart(2, "0")).join("") : undefined;
}
const luminance = (color: string) => srgbLuminance(...parseHexColor(color)!);
function inkFor(color: string) {
  return luminance(color) > 0.179 ? "#000000" : "#ffffff";
}

async function readLogo(url: string): Promise<LogoPatch> {
  const logo = await loadImage(url);
  const scale = Math.min(1, 640 / logo.naturalWidth, 320 / logo.naturalHeight);
  const canvas = newCanvas(logo.naturalWidth * scale, logo.naturalHeight * scale);
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(logo, 0, 0, width, height);
  const bytes = ctx.getImageData(0, 0, width, height).data;
  if (!bytes.some((b, i) => i % 4 === 3 && b > 0)) throw Error("品牌标志完全透明，请检查素材");
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { width, height, rgba: btoa(binary) };
}

// Measure a bounded copy of the actual image once. This detects edges and changes
// of tone, not object identity. Busy or uncertain zones get a separate photo frame.
function sample(base: HTMLCanvasElement, longEdge: number) {
  const k = Math.min(1, longEdge / Math.max(base.width, base.height));
  const canvas = newCanvas(base.width * k, base.height * k);
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(base, 0, 0, width, height);
  return { width, height, rgba: ctx.getImageData(0, 0, width, height).data };
}

export function posterPlacement(
  image: ReturnType<typeof sample>,
  zones: Array<{ side: Region; box: NormalizedBox }>,
  ink?: string,
  protect: NormalizedBox[] = [],
) {
  const { width, rgba } = image;
  for (const zone of zones) {
    const area = measureSpace({ ...image, box: zone.box, ink, protect });
    if (area.blockedBy.length || area.clamped || area.hasTransparency || !area.readable) continue;
    const rect = area.pixelRect;
    let detail = 0;
    const min = [255, 255, 255],
      max = [0, 0, 0];
    for (let y = rect.y; y < rect.bottom; y++) {
      for (let x = rect.x; x < rect.right; x++) {
        const start = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) {
          const i = start + c;
          min[c] = Math.min(min[c], rgba[i]);
          max[c] = Math.max(max[c], rgba[i]);
          if (
            (x > rect.x && Math.abs(rgba[i] - rgba[i - 4]) > 22) ||
            (y > rect.y && Math.abs(rgba[i] - rgba[i - width * 4]) > 22)
          )
            detail++;
        }
      }
    }
    // Opaque lettering or a packaging edge should rule out even a bright zone.
    if (detail > rect.width * rect.height * 0.002 || max.some((v, i) => v - min[i] > 85)) continue;
    return { ...zone, framed: false, ink: ink || area.recommendedInk! };
  }
  return { ...zones[0], framed: true, ink };
}

const intersects = (a: NormalizedBox, b: NormalizedBox) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

export function auditArtwork(base: HTMLCanvasElement, layers: ArtLayer[], placement: string): PosterReview {
  const warnings = new Set<string>();
  const text = layers.filter((l) => l.kind === "text" && !l.hidden);
  const title = text.find((l) => l.role === "title") || text[0];
  const thumbnailTitlePx = title
    ? Math.round(((title.height * base.height * 168) / base.width) * 10) / 10
    : null;
  const ctx = base.getContext("2d")!;
  let minContrast: number | null = null;
  if (text.length) {
    // Full-size type metrics, local luminance contrast and 168px feed legibility.
    // Read a reduced backing surface once per text layer instead of allocating
    // several full-resolution canvases for each 4K render.
    const factor = Math.min(1, 640 / Math.max(base.width, base.height));
    const surface = newCanvas(base.width * factor, base.height * factor);
    const { width, height } = surface;
    const scratch = surface.getContext("2d", { willReadFrequently: true })!;
    scratch.drawImage(base, 0, 0, width, height);
    const thumb = newCanvas(168, (168 * height) / width);
    const small = thumb.getContext("2d", { willReadFrequently: true })!;
    // Compare actual downsampled strokes with and without the headline/price.
    // A later layer can obscure text even when its own backdrop passed.
    function grayscale() {
      small.clearRect(0, 0, thumb.width, thumb.height);
      small.drawImage(surface, 0, 0, thumb.width, thumb.height);
      const data = small.getImageData(0, 0, thumb.width, thumb.height).data;
      return Uint8Array.from(
        { length: thumb.width * thumb.height },
        (_, i) =>
          ((data[4 * i] * 0.2126 + data[4 * i + 1] * 0.7152 + data[4 * i + 2] * 0.0722) * data[4 * i + 3]) /
          255,
      );
    }
    for (const [index, l] of layers.entries()) {
      if (l.hidden) continue;
      if (l.kind === "text") {
        const name = l.text.slice(0, 14);
        const box = layerBounds(l);
        ctx.font = textFont(l, l.height * base.height);
        if (l.text.split("\n").some((line) => ctx.measureText(line).width > l.width * base.width + 1))
          warnings.add("原图「" + name + "」超出字框，需缩小字号或加宽");
        if (
          layers
            .slice(index + 1)
            .some((other) => !other.hidden && other.kind !== "path" && intersects(box, layerBounds(other)))
        )
          warnings.add("原图「" + name + "」与上方图层重叠");
        const result = measureSpace({
          width,
          height,
          rgba: scratch.getImageData(0, 0, width, height).data,
          box,
          ink: l.color,
        });
        if (result.outOfBounds || result.clamped) warnings.add("原图「" + name + "」超出画布");
        const ratio = result.p10Contrast?.ink;
        if (ratio !== undefined) minContrast = Math.min(minContrast ?? ratio, ratio);
        if (result.hasTransparency || ratio === undefined) warnings.add("「" + name + "」底色不确定，需复核");
        else if (ratio < 4.5) warnings.add("灰度「" + name + "」字区 P10 对比度 " + ratio + "∶1，低于 4.5∶1");
        if ((l === title || l.role === "price") && (l.height * base.height * 168) / base.width < 8)
          warnings.add("缩略图「" + name + "」在 168px 宽时不足 8px");
      }
      paintLayer(scratch, l, width, height, base);
    }
    const rendered = grayscale();
    scratch.clearRect(0, 0, width, height);
    scratch.drawImage(base, 0, 0, width, height);
    for (const l of layers)
      if (l !== title && l.role !== "price") paintLayer(scratch, l, width, height, base);
    const background = grayscale();
    for (const l of text.filter((l) => l === title || l.role === "price")) {
      const box = layerBounds(l);
      let visible = 0;
      for (
        let y = Math.max(0, Math.floor(box.y * thumb.height));
        y < Math.min(thumb.height, (box.y + box.height) * thumb.height);
        y++
      ) {
        for (
          let x = Math.max(0, Math.floor(box.x * thumb.width));
          x < Math.min(thumb.width, (box.x + box.width) * thumb.width);
          x++
        ) {
          const i = y * thumb.width + x;
          if (Math.abs(rendered[i] - background[i]) >= 24) visible++;
        }
      }
      if (visible < Math.max(4, l.text.trim().length * 2))
        warnings.add("缩略图「" + l.text.slice(0, 14) + "」灰度笔画不明显，请检查遮挡和字色");
    }
  }
  return { warnings: [...warnings], minContrast, thumbnailTitlePx, placement };
}

// The preview and the compositor must reserve the same text area.
export function posterBand(w: number, h: number, design: PosterDesign = {}) {
  const extra = Number(!!design.subtitle?.trim()) + Number(!!design.sellingPoint?.trim());
  const block =
    0.124 +
    extra * 0.048 +
    (design.logoUrl || design.logoText?.trim() ? 0.069 : 0) +
    (design.cta?.trim() ? 0.072 : 0) +
    1.6 * 0.046;
  return Math.min(0.48, (block * Math.min(w, h)) / h);
}

export async function posterArtwork(
  image: HTMLImageElement,
  title: string,
  price: string,
  priceFirst: boolean,
  design: PosterDesign = {},
) {
  const layout: Artwork = newArtwork();
  let base = renderBase(image, layout, 4096);
  const { width: w, height: h } = base;
  const unit = Math.min(w, h);
  const variant = design.variant || "product";
  const fontFamily = design.fontFamily?.trim() || (variant === "emotion" ? "serif" : "sans-serif");
  const ctx = base.getContext("2d")!;
  const logo = design.logoUrl ? await readLogo(design.logoUrl) : undefined;
  const logoText = !logo && design.logoText?.trim();
  const subtitle = design.subtitle?.trim(),
    selling = design.sellingPoint?.trim(),
    cta = design.cta?.trim();
  const wide = w > h * 1.16;
  const stacked = wide || (variant === "brand" && w >= h);
  const pad = 0.046 * unit;
  const zoneHeight = posterBand(w, h, design);
  const zoneWidth = variant === "brand" ? 0.415 : 0.39;
  const sides: Region[] = stacked
    ? variant === "emotion"
      ? ["right", "left"]
      : ["left", "right"]
    : variant === "emotion"
      ? ["bottom", "top"]
      : ["top", "bottom"];
  const zones = sides.map((side) => ({
    side,
    box: stacked
      ? { x: side === "left" ? 0 : 1 - zoneWidth, y: 0, width: zoneWidth, height: 1 }
      : { x: 0, y: side === "top" ? 0 : 1 - zoneHeight, width: 1, height: zoneHeight },
  }));
  const ink = hex(design.ink);
  const paper = hex(design.background) || (ink ? inkFor(ink) : variant === "emotion" ? "#201c20" : "#faf9f5");
  const panel = variant === "brand" || !!design.background || !!logo;
  const placement = posterPlacement(sample(base, 256), zones, panel ? undefined : ink, design.protect);
  const framed = placement.framed;
  const fg = framed || panel ? ink || inkFor(paper) : placement.ink!;
  const accent = hex(design.accent) || fg;
  const { side, box } = placement;
  const photo = {
    x: side === "left" ? zoneWidth : 0,
    y: side === "top" ? zoneHeight : 0,
    width: stacked ? 1 - zoneWidth : 1,
    height: stacked ? 1 : 1 - zoneHeight,
    color: paper,
  };
  if (framed) {
    layout.frame = photo;
    base = renderBase(image, layout, 4096);
  } else {
    layout.replacementFrame = photo;
  }
  const left = box.x * w + pad,
    available = box.width * w - 2 * pad;
  const content: ArtLayer[] = [];
  const centered = variant === "emotion" || (variant === "brand" && !stacked);
  const align = (width: number) => left + (centered ? (available - width) / 2 : 0);
  const main = variant === "emotion" ? 500 : 700;
  function line(
    role: NonNullable<ArtLayer["role"]>,
    text: string,
    maxWidth: number,
    scale: number,
    weight: number,
  ) {
    if (/[\u0000-\u001f]/.test(text)) throw Error("请将海报文案按单行分层填写");
    ctx.font = textFont({ fontFamily, weight }, 100);
    const size = Math.floor(
      Math.min(unit * scale, (maxWidth * 98) / Math.max(1, ctx.measureText(text).width)),
    );
    if (size < 10) throw Error("「" + text.slice(0, 16) + "」过长或底图太小，请缩短文案或提高分辨率");
    ctx.font = textFont({ fontFamily, weight }, size);
    const width = Math.min(maxWidth, Math.ceil(ctx.measureText(text).width) + 1);
    const layer: ArtLayer = {
      id: "poster-" + role,
      kind: "text",
      role,
      x: align(width),
      y: 0,
      width,
      height: size,
      text,
      color: fg,
      fontFamily,
      weight,
    };
    if (role === "price") layer.priority = priceFirst;
    content.push(layer);
    return layer;
  }
  let y = 0;
  function row(layer: ArtLayer, gap: number) {
    layer.y = y;
    y += layer.height * 1.2 + gap * unit;
  }
  if (logo) {
    const scale = Math.min((0.049 * unit) / logo.height, (0.46 * available) / logo.width);
    const width = scale * logo.width,
      height = scale * logo.height;
    content.push({
      id: "poster-logo",
      kind: "logo",
      role: "brand",
      logo,
      x: align(width),
      y,
      width,
      height,
      color: fg,
      text: "品牌标志",
    });
    y += height + unit * 0.021;
  } else if (logoText) row(line("brand", logoText, available, 0.032, 600), 0.018);
  if (stacked) {
    if (price && priceFirst) row(line("price", price, available, 0.101, 700), 0.023);
    row(line("title", title, available, priceFirst ? 0.068 : 0.091, main), 0.018);
  } else {
    const gap = 0.035 * unit;
    const money =
      price && line("price", price, available * (priceFirst ? 0.39 : 0.31), priceFirst ? 0.1 : 0.068, 700);
    const heading = line(
      "title",
      title,
      available - (money ? money.width + gap : 0),
      priceFirst ? 0.074 : 0.094,
      main,
    );
    const size = Math.max(heading.height, money ? money.height : 0);
    if (money) {
      const start = align(heading.width + money.width + gap);
      money.x = priceFirst ? start : centered ? start + heading.width + gap : left + available - money.width;
      heading.x = priceFirst ? start + money.width + gap : start;
      money.y = y + (size - money.height) * 0.68;
    }
    heading.y = y + (size - heading.height) * 0.68;
    y += size * 1.2 + unit * 0.01;
  }
  if (subtitle) row(line("subtitle", subtitle, available, 0.036, 500), 0.008);
  if (selling) row(line("sellingPoint", selling, available, 0.029, 400), 0.01);
  if (stacked && price && !priceFirst) {
    y += 0.02 * unit;
    row(line("price", price, available, wide ? 0.087 : 0.071, 700), 0.014);
  }
  if (cta) {
    y += unit * 0.012;
    const button = line("cta", cta, available - 0.05 * unit, 0.031, 600);
    const width = button.width + 0.05 * unit;
    const height = button.height * 1.2 + 0.019 * unit;
    const color = contrastRatio(luminance(accent), luminance(fg)) >= 4.5 ? fg : inkFor(accent);
    content.unshift({
      id: "poster-button",
      kind: "rect",
      x: align(width),
      y,
      width,
      height,
      text: "",
      color: accent,
    });
    button.color = color;
    button.x = align(width) + unit * 0.025;
    button.y = y + 0.0095 * unit;
    y += height;
  }
  const offset = box.y * h + (box.height * h - y) / 2;
  if (offset < box.y * h) throw Error("当前文案超出预留区，请精简副标题或卖点");
  layout.layers = content.map((l) => ({
    ...l,
    x: l.x / w,
    y: (offset + l.y) / h,
    width: l.width / w,
    height: l.height / h,
  }));
  if (!framed && panel)
    layout.layers.unshift({ ...box, id: "poster-paper", kind: "rect", color: paper, text: "" });
  layout.review = auditArtwork(base, layout.layers, labels[side] + (framed ? "图文分区" : "实图净空"));
  return { layout, base };
}
