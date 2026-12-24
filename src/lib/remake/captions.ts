import { newCanvas, toBlob } from "@/lib/artwork/layout";

export async function captionOverlay(text: string) {
  const canvas = newCanvas(1080, 220);
  const ctx = canvas.getContext("2d")!;
  const chars = Array.from(text.trim());
  if (chars.length > 48) throw Error("单镜字幕超过 48 字，请拆分或精简");
  const rows =
    chars.length <= 16
      ? [text]
      : [
          chars.slice(0, Math.ceil(chars.length / 2)).join(""),
          chars.slice(Math.ceil(chars.length / 2)).join(""),
        ];
  let size = 54;
  ctx.font = "600 " + size + "px sans-serif";
  while (size > 36 && rows.some((row) => ctx.measureText(row).width > 1000))
    ctx.font = "600 " + --size + "px sans-serif";
  if (rows.some((row) => ctx.measureText(row).width > 1000)) throw Error("字幕超出安全区，请缩短字幕");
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
