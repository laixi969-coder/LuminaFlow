import { imageCrop, isolateSubject, samplePixels } from "./subject";
import { balancedLines } from "./lineBreak";
import {
  loadImage,
  newArtwork,
  newCanvas,
  paintLayer,
  renderBase,
  setTextStyle,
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
function hex(value?: string) {
  const rgb = value && parseHexColor(value);
  if (value && !rgb) throw Error("请以十六进制色值设置海报品牌色");
  return rgb ? "#" + rgb.map((n) => n.toString(16).padStart(2, "0")).join("") : undefined;
}
const luminance = (color: string) => srgbLuminance(...parseHexColor(color)!);
export function inkFor(color: string) {
  return luminance(hex(color)!) > 0.179 ? "#000000" : "#ffffff";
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

export function posterPlacement(
  image: ReturnType<typeof samplePixels>,
  zones: Array<{ side: Region; box: NormalizedBox }>,
  ink?: string,
  protect: NormalizedBox[] = [],
) {
  const { width, rgba } = image;
  const subject = isolateSubject(image);
  const locked = subject ? [...protect, subject.bounds] : protect;
  for (const zone of zones) {
    const area = measureSpace({ ...image, box: zone.box, ink, protect: locked });
    if (area.blockedBy.length || area.clamped || area.hasTransparency || !area.readable) continue;
    const rect = area.pixelRect;
    let detail = 0;
    const sum = [0, 0, 0];
    const min = [255, 255, 255],
      max = [0, 0, 0];
    for (let y = rect.y; y < rect.bottom; y++) {
      for (let x = rect.x; x < rect.right; x++) {
        const start = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) {
          const i = start + c;
          sum[c] += rgba[i];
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
    // The type sits directly on this quiet part of the photo. Preserve its
    // actual tint when a different SKU replaces the photo with a framed one.
    const tint =
      "#" +
      sum
        .map((v) =>
          Math.round(v / (rect.width * rect.height))
            .toString(16)
            .padStart(2, "0"),
        )
        .join("");
    return { ...zone, framed: false as const, ink: ink || area.recommendedInk!, tint };
  }
  return { ...zones[0], framed: true as const, ink };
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
  const important = layers.filter(
    (l) => !l.hidden && (l === title || l.role === "price" || l.kind === "logo"),
  );
  if (text.length || important.length) {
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
        setTextStyle(ctx, l, l.height * base.height);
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
    for (const l of layers) if (!important.includes(l)) paintLayer(scratch, l, width, height, base);
    const background = grayscale();
    for (const l of important) {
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
      if (l.kind === "logo") {
        if (box.x < 0 || box.y < 0 || box.x + box.width > 1 || box.y + box.height > 1)
          warnings.add("品牌标志超出画布，请移入安全区");
        if (visible < 4) warnings.add("缩略图中的品牌标志与底色难以区分，请检查遮挡并选用合适的标志版本");
      } else if (visible < Math.max(4, l.text.trim().length * 2))
        warnings.add("缩略图「" + l.text.slice(0, 14) + "」灰度笔画不明显，请检查遮挡和字色");
    }
  }
  return { warnings: [...warnings], minContrast, thumbnailTitlePx, placement };
}

function composition(w: number, h: number, design: PosterDesign) {
  const stacked = w > h * 1.16 || (design.variant === "brand" && w >= h);
  const sides: Region[] = stacked ? ["left", "right"] : ["top", "bottom"];
  if (design.variant === "emotion") sides.reverse();
  return { stacked, sides, zoneWidth: design.variant === "brand" ? 0.45 : 0.42 };
}

export function posterSpaceHint(ratio: string, design: PosterDesign = {}) {
  const [w, h] = ratio.split(":").map(Number);
  const { sides, stacked, zoneWidth } = composition(w, h, design);
  const extent = stacked ? "约占画宽 " + Math.round(zoneWidth * 100) + "%" : "贯穿画宽";
  return (
    "在画面" +
    labels[sides[0]] +
    "预留连续、明度平稳的低纹理净空（" +
    extent +
    "），将商品、脸部、包装文字及高光留在净空之外。"
  );
}

// Type is measured before checking the image. Both the local proof and the
// final composition use this same rectangle, including any extra title line.
export function posterPlan(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  price: string,
  priceFirst: boolean,
  design: PosterDesign = {},
  logo?: LogoPatch,
) {
  const unit = Math.min(w, h);
  const variant = design.variant || "product";
  const fontFamily = design.fontFamily?.trim() || (variant === "emotion" ? "serif" : "sans-serif");
  const { stacked, sides, zoneWidth } = composition(w, h, design);
  const logoText = !design.logoUrl && design.logoText?.trim();
  const subtitle = design.subtitle?.trim(),
    selling = design.sellingPoint?.trim(),
    cta = design.cta?.trim();
  const left = 0.046 * unit,
    available = (stacked ? w * zoneWidth : w) - 2 * left;
  const content: ArtLayer[] = [];
  const centered = variant === "emotion" || (variant === "brand" && !stacked);
  const align = (width: number) => left + (centered ? (available - width) / 2 : 0);
  const main = variant === "emotion" ? 500 : 700;
  const sparse = !logo && !logoText && !subtitle && !selling && !cta;
  const shortTitle =
    h > w && !price && !logo && !logoText && !selling && !cta && /^\p{Script=Han}{2,6}$/u.test(title);
  function line(
    role: NonNullable<ArtLayer["role"]>,
    text: string,
    maxWidth: number,
    scale: number,
    weight: number,
  ) {
    if (/[\u0000-\u001f]/.test(text)) throw Error("请将海报文案按单行分层填写");
    const tracking =
      shortTitle && centered && "letterSpacing" in ctx && /^\p{Script=Han}{2,12}$/u.test(text)
        ? role === "title"
          ? 110
          : 240
        : undefined;
    const style = { fontFamily, weight, tracking };
    setTextStyle(ctx, style, 100);
    const measure = (str: string) => ctx.measureText(str).width;
    const target = unit * scale;
    const fit = (width: number) => (maxWidth * 98) / Math.max(1, width);
    let size = Math.min(target, fit(measure(text)));
    if (role === "title" && size < target * 0.8) {
      const rows = balancedLines(text, measure);
      // Keep at least half the composition available for the photograph.
      const cap = stacked ? target : Math.min(target, unit * (sparse ? 0.094 : 0.081));
      const larger = Math.min(cap, fit(Math.max(...rows.map(measure))));
      if (rows.length === 2 && larger > size) {
        size = larger;
        text = rows.join("\n");
      }
    }
    size = Math.floor(size);
    if (size < 10) throw Error("「" + text.slice(0, 16) + "」过长或底图太小，请缩短文案或提高分辨率");
    setTextStyle(ctx, style, size);
    const width = Math.min(maxWidth, Math.ceil(Math.max(...text.split("\n").map(measure))) + 1);
    const layer: ArtLayer = {
      id: "poster-" + role,
      kind: "text",
      role,
      x: align(width) + (tracking ? Math.min(available - width, (size * tracking) / 1000) / 2 : 0),
      y: 0,
      width,
      height: size,
      text,
      color: "",
      ...style,
    };
    if (role === "price") layer.priority = priceFirst;
    content.push(layer);
    return layer;
  }
  let y = 0;
  function row(layer: ArtLayer, gap: number) {
    layer.y = y;
    y += layer.height * layer.text.split("\n").length * 1.2 + gap * unit;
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
      color: "",
      text: "品牌标志",
    });
  }
  if (design.logoUrl) y += unit * 0.07;
  else if (logoText) row(line("brand", logoText, available, variant === "brand" ? 0.042 : 0.032, 600), 0.018);
  if (stacked) {
    if (price && priceFirst) row(line("price", price, available, 0.101, 700), 0.023);
    row(line("title", title, available, priceFirst ? 0.086 : 0.096, main), 0.018);
  } else {
    const gap = 0.035 * unit;
    const money =
      price && line("price", price, available * (priceFirst ? 0.39 : 0.31), priceFirst ? 0.1 : 0.068, 700);
    const heading = line(
      "title",
      title,
      available - (money ? money.width + gap : 0),
      priceFirst ? 0.074 : shortTitle && centered ? 0.134 : sparse && variant === "product" ? 0.119 : 0.094,
      main,
    );
    const rows = heading.text.split("\n").length;
    const size = Math.max(heading.height * rows, money ? money.height : 0);
    if (money) {
      const start = align(heading.width + money.width + gap);
      money.x = priceFirst ? start : centered ? start + heading.width + gap : left + available - money.width;
      heading.x = priceFirst ? start + money.width + gap : start;
      money.y = y + (size - money.height) * (rows > 1 ? 0.6 : 0.68);
    }
    heading.y = y + (size - heading.height * rows) * 0.68;
    y += size * 1.2 + unit * (shortTitle && subtitle ? 0.032 : 0.01);
  }
  if (subtitle) row(line("subtitle", subtitle, available, shortTitle ? 0.049 : 0.036, 500), 0.008);
  if (selling) row(line("sellingPoint", selling, available, 0.029, 400), 0.01);
  if (stacked && price && !priceFirst) {
    y += 0.02 * unit;
    row(line("price", price, available, w > h ? 0.087 : 0.071, 700), 0.014);
  }
  if (cta) {
    y += unit * 0.012;
    const button = line("cta", cta, available - 0.05 * unit, 0.031, 600);
    const width = button.width + 0.05 * unit;
    const height = button.height * 1.2 + 0.019 * unit;
    content.unshift({
      id: "poster-button",
      kind: "rect",
      x: align(width),
      y,
      width,
      height,
      text: "",
      color: "",
    });
    button.x = align(width) + unit * 0.025;
    button.y = y + 0.0095 * unit;
    y += height;
  }
  const zoneHeight = Math.min(0.49, (y + unit * (sparse && h > w ? 0.145 : 0.084)) / h);
  const zones = sides.map((side) => ({
    side,
    box: stacked
      ? { x: side === "left" ? 0 : 1 - zoneWidth, y: 0, width: zoneWidth, height: 1 }
      : { x: 0, y: side === "top" ? 0 : 1 - zoneHeight, width: 1, height: zoneHeight },
  }));
  if (zones[0].box.height * h < y) throw Error("当前文案超出预留区，请精简副标题或卖点");
  return { zones, content, depth: y, shortTitle };
}

export function photoBox({ side, box }: { side: Region; box: NormalizedBox }) {
  const column = side === "left" || side === "right";
  return {
    x: side === "left" ? box.width : 0,
    y: side === "top" ? box.height : 0,
    width: column ? 1 - box.width : 1,
    height: column ? 1 : 1 - box.height,
  };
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
  const logo = design.logoUrl ? await readLogo(design.logoUrl) : undefined;
  const { zones, content, depth, shortTitle } = posterPlan(
    base.getContext("2d")!,
    w,
    h,
    title,
    price,
    priceFirst,
    design,
    logo,
  );
  const ink = hex(design.ink);
  const paper =
    hex(design.background) || (ink ? inkFor(ink) : design.variant === "emotion" ? "#201c20" : "#faf9f5");
  const panel = !!design.background || !!logo;
  const pixels = samplePixels(base);
  let placement = posterPlacement(pixels, zones, panel ? undefined : ink, design.protect);
  // The minimum band fits the words but can pin a short headline to the trim.
  // Centre it in actual clear space, keeping the same side and all protected areas.
  if (shortTitle && !placement.framed && !panel) {
    const { side, box } = placement;
    const bands = [0.46, 0.38, 0.3]
      .filter((height) => height > box.height)
      .map((height) => ({ side, box: { ...box, height, y: side === "top" ? 0 : 1 - height } }));
    if (bands.length) {
      const expanded = posterPlacement(pixels, bands, ink, design.protect);
      if (!expanded.framed) placement = expanded;
    }
  }
  const { side, box, framed } = placement;
  const fg = framed || panel ? ink || inkFor(paper) : placement.ink;
  const accent = hex(design.accent) || fg;
  const buttonInk = contrastRatio(luminance(accent), luminance(fg)) >= 4.5 ? fg : inkFor(accent);
  const photo = { ...photoBox(placement), color: panel || framed ? paper : placement.tint };
  if (framed) {
    const crop = imageCrop(image, (w * photo.width) / (h * photo.height), isolateSubject(pixels));
    layout.frame = crop ? { ...photo, crop } : photo;
    base = renderBase(image, layout, 4096);
  } else layout.replacementFrame = photo;
  const offset = box.y * h + (box.height * h - depth) / 2;
  layout.layers = content.map((l) => ({
    ...l,
    color: l.kind === "rect" ? accent : l.role === "cta" ? buttonInk : fg,
    x: box.x + l.x / w,
    y: (offset + l.y) / h,
    width: l.width / w,
    height: l.height / h,
  }));
  if (!framed && panel)
    layout.layers.unshift({ ...box, id: "poster-paper", kind: "rect", color: paper, text: "" });
  layout.review = auditArtwork(base, layout.layers, labels[side] + (framed ? "图文分区" : "实图净空"));
  return { layout, base };
}
