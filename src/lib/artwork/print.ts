import type { ArtPage } from "./export";
import { basePlacement, composite, newCanvas, toBlob, type Artwork } from "./layout";

export type Paper = "A4" | "A3" | "native";
export type PrintSettings = { paper: Paper; margin: number };
export type PrintPage = {
  name: string;
  width: number;
  height: number;
  sourceScale: number;
  png: Blob;
  thumbnail: string;
};

// One physical layout drives the preview and PDF. PDF points use 72 units per inch.
const mm = 25.4;
const pt = 72 / mm;
export const proofPpi = 300;
export const printLabel = ({ paper, margin }: PrintSettings) =>
  "每图一份 RGB 位图 PDF 校样 · " +
  (paper === "native" ? "原图像素按 " + proofPpi + " ppi 排版" : paper + " · 最小边距 " + margin + " mm");
export function printLayout(
  { width, height, sourceScale }: Pick<PrintPage, "width" | "height" | "sourceScale">,
  { paper, margin }: PrintSettings,
) {
  if (
    ![width, height].every((v) => Number.isSafeInteger(v) && v > 0) ||
    !Number.isFinite(sourceScale) ||
    sourceScale <= 0
  )
    throw Error("图像像素或缩放无效");
  if (!["native", "A4", "A3"].includes(paper) || !Number.isFinite(margin) || margin < 0)
    throw Error("请核对纸张和边距");
  const native = paper === "native";
  const [short, long] = paper === "A3" ? [297, 420] : [210, 297];
  const w = native ? (width * mm) / proofPpi : width > height ? long : short;
  const h = native ? (height * mm) / proofPpi : width > height ? short : long;
  const inset = native ? 0 : margin;
  const scale = Math.min((w - inset * 2) / width, (h - inset * 2) / height);
  if (scale <= 0) throw Error("边距超过纸张尺寸");
  const imageW = width * scale,
    imageH = height * scale;
  const ppi = native ? proofPpi : mm / scale;
  return {
    w,
    h,
    imageW,
    imageH,
    x: (w - imageW) / 2,
    y: (h - imageH) / 2,
    ppi,
    sourcePpi: ppi / Math.max(1, sourceScale),
  };
}

// Keep only compressed pages during review. A 4096² RGBA surface alone uses 64 MiB.
export async function preparePrintPage(
  page: ArtPage,
  source?: { image: HTMLImageElement; layout: Artwork },
): Promise<PrintPage> {
  const canvas = composite(page.base, page.layers);
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d")!;
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  const k = Math.min(1, 156 / Math.max(width, height));
  const thumb = newCanvas(width * k, height * k);
  thumb.getContext("2d")!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  const sourceScale = source ? basePlacement(source.image, source.layout, width, height).scale : 1;
  return {
    name: page.name,
    width,
    height,
    sourceScale,
    thumbnail: thumb.toDataURL(),
    png: await toBlob(canvas),
  };
}

export async function artworkPdf(pages: PrintPage[], settings: PrintSettings) {
  if (!pages.length) throw Error("请选择至少一页");
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setCreator("LuminaFlow");
  for (const page of pages) {
    const { w, h, x, y, imageW, imageH } = printLayout(page, settings);
    const image = await doc.embedPng(await page.png.arrayBuffer());
    if (image.width !== page.width || image.height !== page.height)
      throw Error(page.name + " 的图片尺寸与印前预检不符");
    const sheet = doc.addPage([w * pt, h * pt]);
    sheet.drawImage(image, { x: x * pt, y: y * pt, width: imageW * pt, height: imageH * pt });
    await image.embed(); // Release decoded pixels before processing the next page.
  }
  const bytes = await doc.save();
  return new Blob([new Uint8Array(bytes).buffer], { type: "application/pdf" });
}
