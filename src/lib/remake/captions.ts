import { newCanvas, toBlob } from "@/lib/artwork/layout";
import { balancedLines } from "@/lib/artwork/lineBreak";

export async function captionOverlay(text: string) {
  const canvas = newCanvas(1080, 220);
  const ctx = canvas.getContext("2d")!;
  const copy = text.trim();
  if (Array.from(copy).length > 48) throw Error("单镜字幕超过 48 字，请拆分或精简");
  let size = 54;
  ctx.font = "600 " + size + "px sans-serif";
  const measure = (row: string) => ctx.measureText(row).width;
  const rows = measure(copy) > 1000 ? balancedLines(copy, measure) : [copy];
  while (size > 36 && rows.some((row) => measure(row) > 1000))
    ctx.font = "600 " + --size + "px sans-serif";
  if (rows.some((row) => measure(row) > 1000)) throw Error("字幕超出安全区，请缩短字幕");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.lineJoin = "round";
  ctx.fillStyle = "white";
  ctx.strokeStyle = "rgba(0,0,0,.8)";
  rows.forEach((row, i) => {
    const y = 110 + (i - (rows.length - 1) / 2) * 68;
    ctx.strokeText(row, 540, y);
    ctx.fillText(row, 540, y);
  });
  return toBlob(canvas);
}
