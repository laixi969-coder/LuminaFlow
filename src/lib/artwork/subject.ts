import { newCanvas } from "./layout";
import type { NormalizedBox } from "./spaceMeasure";

type Sample = { width: number; height: number; rgba: Uint8ClampedArray };
export type Subject = { bounds: NormalizedBox; method: "alpha" | "matte" };

export function samplePixels(
  image: HTMLImageElement | HTMLCanvasElement,
  longEdge = 256,
  region?: NormalizedBox,
): Sample {
  const iw = "naturalWidth" in image ? image.naturalWidth : image.width;
  const ih = "naturalHeight" in image ? image.naturalHeight : image.height;
  const { x, y, width: w, height: h } = region ?? { x: 0, y: 0, width: 1, height: 1 };
  const scale = Math.min(1, longEdge / Math.max(iw * w, ih * h));
  const canvas = newCanvas(iw * w * scale, ih * h * scale);
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, iw * x, ih * y, iw * w, ih * h, 0, 0, width, height);
  return { width, height, rgba: ctx.getImageData(0, 0, width, height).data };
}

// Only remove background connected to the image perimeter. Include *all*
// remaining components, including detached accessories and holes in a package.
// A scene with a mixed border has no reliable silhouette.
export function isolateSubject({ rgba, width: w, height: h }: Sample): Subject | undefined {
  if (Math.min(w, h) < 8 || rgba.length !== w * h * 4) return;
  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);
  const median = (c: number) => border.map((i) => rgba[4 * i + c]).sort((a, b) => a - b)[border.length >> 1];
  const alpha = median(3) <= 3;
  const r = median(0),
    g = median(1),
    b = median(2);
  function background(i: number) {
    const k = 4 * i;
    if (alpha) return rgba[k + 3] <= 3;
    return (
      rgba[k + 3] >= 250 &&
      Math.max(Math.abs(rgba[k] - r), Math.abs(rgba[k + 1] - g), Math.abs(rgba[k + 2] - b)) <= 12
    );
  }
  if (border.filter(background).length < border.length * 0.94) return;
  const queue = new Uint32Array(w * h);
  const outside = new Uint8Array(w * h);
  let count = 0;
  function enqueue(i: number) {
    if (!outside[i] && background(i)) {
      outside[i] = 1;
      queue[count++] = i;
    }
  }
  for (const i of border) enqueue(i);
  for (let j = 0; j < count; j++) {
    const i = queue[j];
    if (i % w) enqueue(i - 1);
    if ((i + 1) % w) enqueue(i + 1);
    if (i >= w) enqueue(i - w);
    if (i + w < w * h) enqueue(i + w);
  }
  if (w * h - count < w * h * 0.003) return;
  let left = w,
    top = h,
    right = 0,
    bottom = 0;
  for (let i = 0; i < outside.length; i++) {
    if (outside[i]) continue;
    const x = i % w,
      y = Math.floor(i / w);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + 1);
    bottom = Math.max(bottom, y + 1);
  }
  return {
    method: alpha ? "alpha" : "matte",
    bounds: { x: left / w, y: top / h, width: (right - left) / w, height: (bottom - top) / h },
  };
}

// Limit magnification on sparse cutouts. Only a transparent margin is safe
// to omit from a photograph without a user-supplied crop.
export function cutoutCrop(subject: Subject | undefined, aspect: number, sourceAspect: number) {
  if (subject?.method !== "alpha") return;
  const { x, y, width, height } = subject.bounds;
  const ratio = aspect / sourceAspect;
  const w = Math.min(1, Math.max(width * 1.13, height * ratio * 1.13, 0.35));
  const h = Math.min(1, Math.max(height * 1.13, (width / ratio) * 1.13, 0.35));
  return {
    x: Math.max(0, Math.min(1 - w, x + (width - w) / 2)),
    y: Math.max(0, Math.min(1 - h, y + (height - h) / 2)),
    width: w,
    height: h,
  };
}

// A reduced sample can miss a thin cord, a faint shadow or a detached dot.
// Check the actual alpha channel before omitting a single source pixel. Read
// strips to cap temporary memory. Keep very large originals in full.
export function imageCrop(
  image: HTMLImageElement,
  aspect: number,
  subject = isolateSubject(samplePixels(image)),
) {
  if (subject?.method !== "alpha") return;
  const w = image.naturalWidth,
    h = image.naturalHeight;
  if (Math.max(w, h) > 4096) return;
  const canvas = newCanvas(w, Math.min(h, 128));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  let left = w,
    top = h,
    right = 0,
    bottom = 0;
  for (let start = 0; start < h; start += canvas.height) {
    const rows = Math.min(h - start, canvas.height);
    ctx.clearRect(0, 0, w, rows);
    ctx.drawImage(image, 0, start, w, rows, 0, 0, w, rows);
    const pixels = ctx.getImageData(0, 0, w, rows).data;
    for (let i = 3; i < pixels.length; i += 4) {
      if (!pixels[i]) continue;
      const index = i >> 2;
      const x = index % w,
        y = start + Math.floor(index / w);
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (right <= left || bottom <= top) return;
  return cutoutCrop(
    {
      method: "alpha",
      bounds: { x: left / w, y: top / h, width: (right - left) / w, height: (bottom - top) / h },
    },
    aspect,
    w / h,
  );
}

// Locate detail windows inside the photograph, never in the poster's type band.
// For a busy scene we can only identify texture, not a product. Keep the full
// photograph in the review too so off-centre details can be checked in context.
export function detailWindows(image: Sample, pixelWidth: number, pixelHeight: number) {
  const subject = isolateSubject(image);
  const { width, height, rgba } = image;
  // A continuous crop keeps labels that straddle thirds intact. Preserve
  // native resolution up to the JPEG budget, without magnifying a small logo.
  if (subject) {
    const { bounds } = subject;
    const x = Math.max(0, bounds.x - 0.02);
    const y = Math.max(0, bounds.y - 0.02);
    return {
      method: subject.method,
      windows: [
        {
          x,
          y,
          width: Math.min(1, bounds.x + bounds.width + 0.02) - x,
          height: Math.min(1, bounds.y + bounds.height + 0.02) - y,
        },
      ],
    };
  }
  const w = Math.min(1, 432 / pixelWidth),
    h = Math.min(1, 200 / pixelHeight);
  const cropWidth = Math.max(1, Math.round(w * width));
  const windows = [0.16, 0.5, 0.84].map((t) => {
    const y = Math.min(1 - h, Math.max(0, t - h / 2));
    const energy = new Float64Array(width);
    for (let j = Math.floor(y * height); j < (y + h) * height && j < height; j++) {
      for (let i = 1; i < width; i++) {
        const p = (j * width + i) * 4;
        let step = 0;
        for (let k = p; k < p + 4; k++) step = Math.max(step, Math.abs(rgba[k] - rgba[k - 4]));
        energy[i] += Math.min(64, Math.max(0, step - 5));
      }
    }
    let center = 0.5;
    if (w < 1) {
      let total = 0,
        best = 0;
      for (let i = 0; i < width; i++) {
        total += energy[i] - (i >= cropWidth ? energy[i - cropWidth] : 0);
        if (i + 1 < cropWidth) continue;
        const midpoint = (i + 1 - cropWidth / 2) / width;
        const score = total * (1 - 0.25 * Math.abs(midpoint - 0.5));
        if (score > best) {
          best = score;
          center = midpoint;
        }
      }
    }
    return { x: Math.min(1 - w, Math.max(0, center - w / 2)), y, width: w, height: h };
  });
  return { method: "texture" as const, windows };
}
