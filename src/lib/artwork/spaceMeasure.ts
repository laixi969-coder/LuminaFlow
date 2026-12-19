import { newCanvas, paintLayer, type ArtLayer } from "./layout";

export interface NormalizedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpaceMeasureInput {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  box: NormalizedBox;
  protect?: NormalizedBox[];
  ink?: string;
  lines?: string[];
  track?: number;
  gap?: number;
}

export interface SpaceMeasureResult {
  pixelRect: {
    x: number;
    y: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
  outOfBounds: boolean;
  clamped: boolean;
  blockedBy: number[];
  hasTransparency: boolean;
  transparentRatio: number;
  p10Contrast: {
    black: number;
    white: number;
    ink?: number;
  } | null;
  recommendedInk: "#111111" | "#ffffff" | null;
  readable: boolean | null;
  largeReadable: boolean | null;
  maxFontSize: {
    horizontal: number;
    vertical: number;
    hasNonFullWidth: boolean;
  } | null;
}

const SRGB_LINEAR = Array.from({ length: 256 }, (_, i) => {
  const x = i / 255;
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
});

export function parseHexColor(hex: string): [number, number, number] | null {
  const trimmed = hex.trim();
  const short = trimmed.match(/^#([0-9a-f]{3})$/i);
  if (short) {
    const [r, g, b] = short[1].split("").map((c) => parseInt(c + c, 16));
    return [r, g, b];
  }
  const full = trimmed.match(/^#([0-9a-f]{6})$/i);
  if (!full) return null;
  return [
    parseInt(full[1].slice(0, 2), 16),
    parseInt(full[1].slice(2, 4), 16),
    parseInt(full[1].slice(4, 6), 16),
  ];
}

export function srgbLuminance(r: number, g: number, b: number): number {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return 0.2126 * SRGB_LINEAR[cr] + 0.7152 * SRGB_LINEAR[cg] + 0.0722 * SRGB_LINEAR[cb];
}

export function contrastRatio(lumA: number, lumB: number): number {
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

const DARK_INK_LUM = srgbLuminance(0x11, 0x11, 0x11);
const WHITE_INK_LUM = 1;

function validBox(box: NormalizedBox): boolean {
  return (
    Number.isFinite(box.x) &&
    Number.isFinite(box.y) &&
    Number.isFinite(box.width) &&
    Number.isFinite(box.height) &&
    box.width > 0 &&
    box.height > 0
  );
}

function boxesOverlap(a: NormalizedBox, b: NormalizedBox): boolean {
  if (!validBox(a) || !validBox(b)) return false;
  const aRight = a.x + a.width;
  const aBottom = a.y + a.height;
  const bRight = b.x + b.width;
  const bBottom = b.y + b.height;
  return Math.min(aRight, bRight) > Math.max(a.x, b.x) &&
    Math.min(aBottom, bBottom) > Math.max(a.y, b.y);
}

function isFullWidthChar(ch: string): boolean {
  const cp = ch.codePointAt(0);
  if (cp === undefined) return false;
  return (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0x303e) ||
    (cp >= 0x3040 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  );
}

function estimateMaxFont(
  pixelW: number,
  pixelH: number,
  lines: string[],
  track: number,
  gap: number,
): SpaceMeasureResult["maxFontSize"] {
  const cleaned = lines.map((line) => line.trim()).filter(Boolean);
  if (!cleaned.length || pixelW < 1 || pixelH < 1) return null;

  let maxLineUnits = 0;
  let hasNonFullWidth = false;

  for (const line of cleaned) {
    const chars = Array.from(line);
    let units = 0;
    for (const ch of chars) {
      if (isFullWidthChar(ch)) {
        units += 1;
      } else {
        units += 0.58;
        hasNonFullWidth = true;
      }
    }
    units += Math.max(0, chars.length - 1) * track;
    if (units <= 0) return null;
    if (units > maxLineUnits) maxLineUnits = units;
  }

  if (maxLineUnits <= 0) return null;
  const depthUnits = cleaned.length + Math.max(0, cleaned.length - 1) * gap;

  return {
    horizontal: Math.max(0, Math.floor(Math.min(pixelW / maxLineUnits, pixelH / depthUnits))),
    vertical: Math.max(0, Math.floor(Math.min(pixelH / maxLineUnits, pixelW / depthUnits))),
    hasNonFullWidth,
  };
}

function p10ContrastAgainst(inkLum: number, bgLums: number[]): number {
  const ratios = bgLums.map((bg) => contrastRatio(inkLum, bg)).sort((a, b) => a - b);
  const index = Math.floor(0.1 * (ratios.length - 1));
  return Number(ratios[index].toFixed(2));
}

export function measureSpace(input: SpaceMeasureInput): SpaceMeasureResult {
  const { rgba, width, height, box, protect = [], ink, lines, track = 0, gap = 0.2 } = input;

  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error("图像宽高必须为正整数");
  }
  if (rgba.length < width * height * 4) {
    throw new Error("像素缓冲区长度与图像尺寸不匹配");
  }
  if (!Number.isFinite(track) || track <= -1 || !Number.isFinite(gap) || gap < 0) {
    throw new Error("字距应大于 -1 em，行间空隙应为非负有限数");
  }

  const emptyRect = { x: 0, y: 0, right: 0, bottom: 0, width: 0, height: 0 };
  if (!validBox(box)) {
    return {
      pixelRect: emptyRect,
      outOfBounds: true,
      clamped: false,
      blockedBy: [],
      hasTransparency: false,
      transparentRatio: 0,
      p10Contrast: null,
      recommendedInk: null,
      readable: null,
      largeReadable: null,
      maxFontSize: null,
    };
  }

  const rawRight = box.x + box.width;
  const rawBottom = box.y + box.height;
  const left = Math.max(0, Math.min(1, box.x));
  const top = Math.max(0, Math.min(1, box.y));
  const right = Math.max(0, Math.min(1, rawRight));
  const bottom = Math.max(0, Math.min(1, rawBottom));
  const clamped = left !== box.x || top !== box.y || right !== rawRight || bottom !== rawBottom;

  const pxLeft = Math.max(0, Math.min(width, Math.round(left * width)));
  const pxTop = Math.max(0, Math.min(height, Math.round(top * height)));
  const pxRight = Math.max(0, Math.min(width, Math.round(right * width)));
  const pxBottom = Math.max(0, Math.min(height, Math.round(bottom * height)));
  const pxWidth = pxRight - pxLeft;
  const pxHeight = pxBottom - pxTop;

  const blockedBy = protect.reduce<number[]>((acc, region, idx) => {
    if (boxesOverlap(box, region)) acc.push(idx + 1);
    return acc;
  }, []);

  if (pxWidth < 1 || pxHeight < 1) {
    return {
      pixelRect: { x: pxLeft, y: pxTop, right: pxRight, bottom: pxBottom, width: 0, height: 0 },
      outOfBounds: true,
      clamped,
      blockedBy,
      hasTransparency: false,
      transparentRatio: 0,
      p10Contrast: null,
      recommendedInk: null,
      readable: null,
      largeReadable: null,
      maxFontSize: null,
    };
  }

  const nx = Math.min(160, pxWidth);
  const ny = Math.min(160, pxHeight);
  const opaqueLums: number[] = [];
  let transparentCount = 0;
  const totalSamples = nx * ny;

  for (let v = 0; v < ny; v++) {
    const sy = Math.min(height - 1, pxTop + Math.floor(((v + 0.5) * pxHeight) / ny));
    for (let u = 0; u < nx; u++) {
      const sx = Math.min(width - 1, pxLeft + Math.floor(((u + 0.5) * pxWidth) / nx));
      const offset = (sy * width + sx) * 4;
      const alpha = rgba[offset + 3];
      if (alpha < 250) {
        transparentCount++;
      } else {
        opaqueLums.push(srgbLuminance(rgba[offset], rgba[offset + 1], rgba[offset + 2]));
      }
    }
  }

  const transparentRatio = Number((transparentCount / totalSamples).toFixed(3));
  const hasTransparency = transparentCount > 0;
  const parsedInk = ink ? parseHexColor(ink) : null;
  const inkLum = parsedInk ? srgbLuminance(parsedInk[0], parsedInk[1], parsedInk[2]) : null;

  let p10Contrast: SpaceMeasureResult["p10Contrast"] = null;
  let recommendedInk: SpaceMeasureResult["recommendedInk"] = null;
  let readable: boolean | null = null;
  let largeReadable: boolean | null = null;

  if (opaqueLums.length > 0) {
    const black = p10ContrastAgainst(DARK_INK_LUM, opaqueLums);
    const white = p10ContrastAgainst(WHITE_INK_LUM, opaqueLums);
    const inkRatio = inkLum !== null ? p10ContrastAgainst(inkLum, opaqueLums) : undefined;
    p10Contrast = inkRatio !== undefined ? { black, white, ink: inkRatio } : { black, white };
    recommendedInk = white >= black ? "#ffffff" : "#111111";

    if (transparentRatio < 0.5) {
      const activeRatio = inkRatio ?? Math.max(black, white);
      readable = activeRatio >= 4.5;
      largeReadable = activeRatio >= 3.0;
    }
  }

  const maxFontSize = lines?.length
    ? estimateMaxFont(pxWidth, pxHeight, lines, track, gap)
    : null;

  return {
    pixelRect: {
      x: pxLeft,
      y: pxTop,
      right: pxRight,
      bottom: pxBottom,
      width: pxWidth,
      height: pxHeight,
    },
    outOfBounds: false,
    clamped,
    blockedBy,
    hasTransparency,
    transparentRatio,
    p10Contrast,
    recommendedInk,
    readable,
    largeReadable,
    maxFontSize,
  };
}

export function layerBounds(layer: ArtLayer): NormalizedBox {
  const lines = layer.kind === "text" ? Math.max(1, layer.text.split("\n").length) : 1;
  return {
    x: layer.x,
    y: layer.y,
    width: layer.width,
    height: layer.kind === "text" ? layer.height * lines * 1.2 : layer.height,
  };
}

export function measureCanvasRegion(
  canvas: HTMLCanvasElement,
  box: NormalizedBox,
  options?: Omit<SpaceMeasureInput, "rgba" | "width" | "height" | "box">,
): SpaceMeasureResult | null {
  try {
    if (canvas.width < 1 || canvas.height < 1) return null;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    if (!validBox(box)) {
      return measureSpace({
        rgba: new Uint8ClampedArray(4),
        width: 1,
        height: 1,
        box,
        ...options,
      });
    }
    const rawRight = box.x + box.width;
    const rawBottom = box.y + box.height;
    const left = Math.max(0, Math.min(1, box.x));
    const top = Math.max(0, Math.min(1, box.y));
    const right = Math.max(0, Math.min(1, rawRight));
    const bottom = Math.max(0, Math.min(1, rawBottom));
    const pxLeft = Math.max(0, Math.min(canvas.width, Math.round(left * canvas.width)));
    const pxTop = Math.max(0, Math.min(canvas.height, Math.round(top * canvas.height)));
    const pxRight = Math.max(0, Math.min(canvas.width, Math.round(right * canvas.width)));
    const pxBottom = Math.max(0, Math.min(canvas.height, Math.round(bottom * canvas.height)));
    const pxWidth = pxRight - pxLeft;
    const pxHeight = pxBottom - pxTop;
    const blockedBy = (options?.protect ?? []).reduce<number[]>((acc, region, idx) => {
      if (boxesOverlap(box, region)) acc.push(idx + 1);
      return acc;
    }, []);
    if (pxWidth < 1 || pxHeight < 1) {
      return {
        pixelRect: { x: pxLeft, y: pxTop, right: pxRight, bottom: pxBottom, width: 0, height: 0 },
        outOfBounds: true,
        clamped: left !== box.x || top !== box.y || right !== rawRight || bottom !== rawBottom,
        blockedBy,
        hasTransparency: false,
        transparentRatio: 0,
        p10Contrast: null,
        recommendedInk: null,
        readable: null,
        largeReadable: null,
        maxFontSize: null,
      };
    }
    // Read only the sub-rectangle pixels instead of copying the entire canvas buffer.
    const sub = ctx.getImageData(pxLeft, pxTop, pxWidth, pxHeight);
    const result = measureSpace({
      rgba: sub.data,
      width: pxWidth,
      height: pxHeight,
      box: { x: 0, y: 0, width: 1, height: 1 },
      ink: options?.ink,
      lines: options?.lines,
      track: options?.track,
      gap: options?.gap,
    });
    return {
      ...result,
      pixelRect: {
        x: pxLeft,
        y: pxTop,
        right: pxRight,
        bottom: pxBottom,
        width: pxWidth,
        height: pxHeight,
      },
      clamped: left !== box.x || top !== box.y || right !== rawRight || bottom !== rawBottom,
      blockedBy,
    };
  } catch {
    return null;
  }
}

export function measureTextLayerReadability(
  base: HTMLCanvasElement,
  layers: ArtLayer[],
  targetId: string,
): SpaceMeasureResult | null {
  const index = layers.findIndex((l) => l.id === targetId);
  if (index < 0) return null;
  const target = layers[index];
  if (target.kind !== "text" || target.hidden) return null;

  try {
    const visibleUnder = layers.slice(0, index).filter((l) => !l.hidden);
    let surface = base;
    if (visibleUnder.length > 0) {
      // Composite only the base and visible layers beneath this text layer so
      // local backdrop patches/rects are reflected without sampling the text itself.
      const backdrop = newCanvas(base.width, base.height);
      const ctx = backdrop.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(base, 0, 0);
      for (const layer of visibleUnder) {
        paintLayer(ctx, layer, backdrop.width, backdrop.height, base);
      }
      surface = backdrop;
    }

    const otherTextBoxes = layers
      .filter((l) => l.id !== targetId && !l.hidden && l.kind === "text")
      .map(layerBounds);

    return measureCanvasRegion(surface, layerBounds(target), {
      ink: target.color,
      lines: target.text.split("\n"),
      protect: otherTextBoxes,
      gap: 0.2,
    });
  } catch {
    return null;
  }
}
