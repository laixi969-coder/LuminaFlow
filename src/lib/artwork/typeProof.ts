import { svgText, type ArtLayer } from "./layout";

type Box = [number, number, number, number];
const color = (c: unknown): c is string =>
  typeof c === "string" && /^#[a-f\d]{6}$/i.test(c);
const overlap = ([a, b, c, d]: Box, [x, y, w, h]: Box) =>
  a < x + w && x < a + c && b < y + h && y < b + d;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("需要排样 JSON 对象");
  return value as Record<string, unknown>;
}

export function parseProof(
  raw: string,
  measure?: (text: string, size: number) => number,
) {
  const json = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  let result: unknown;
  try {
    result = JSON.parse(json);
  } catch {
    throw Error("排样数据不完整，请检查 JSON");
  }
  const { width, height, background, layers, avoid, error } = object(result);
  if (typeof error === "string") throw Error(error.slice(0, 180));
  if ((json.match(/"layers"\s*:/g) || []).length !== 1)
    throw Error("只能有一个 layers 数组，请合并所有文字层");
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    Math.min(width, height) < 1 ||
    Math.max(width, height) > 32768 ||
    !color(background)
  )
    throw Error("请检查画布宽高及六位背景色");
  if (
    !Array.isArray(avoid) ||
    avoid.length > 64 ||
    !Array.isArray(layers) ||
    !layers.length ||
    layers.length > 24
  )
    throw Error("需要禁入框数组和 1 至 24 个文字层");
  function box(v: unknown): Box {
    if (!Array.isArray(v) || v.length !== 4 || !v.every(Number.isFinite))
      throw Error("坐标必须为四个数字");
    const [x, y, w, h] = v;
    if (
      x < 0 ||
      y < 0 ||
      w <= 0 ||
      h <= 0 ||
      x + w > Number(width) ||
      y + h > Number(height)
    )
      throw Error("文字或禁入框超出画布");
    return [x, y, w, h];
  }
  const safe = avoid.map(box);
  const used = [...safe];
  const art = layers.map((layer, i): ArtLayer => {
    const { text, x, y, w, size, color: ink } = object(layer);
    if (
      typeof text !== "string" ||
      !text.trim() ||
      text.length > 500 ||
      /[\u0000-\u001f]/.test(text) ||
      typeof size !== "number" ||
      size < 1 ||
      !color(ink) ||
      ink.toLowerCase() === background.toLowerCase()
    )
      throw Error(`第 ${i + 1} 层请检查单行文字、字号或前景色`);
    const region = box([x, y, w, size * 1.2]);
    if (used.some((b) => overlap(b, region)))
      throw Error(`第 ${i + 1} 层与其他文字或禁入区域相交`);
    used.push(region);
    if (measure && measure(text, size) > region[2])
      throw Error(`第 ${i + 1} 层文字过宽，请扩大文字框或减小字号`);
    return {
      kind: "text",
      id: "line-" + (i + 1),
      text,
      color: ink,
      x: region[0] / width,
      y: region[1] / height,
      width: region[2] / width,
      height: size / height,
    };
  });
  return { width, height, background, safe, art };
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

export function renderProof(
  raw: string,
  measure: (text: string, size: number) => number,
) {
  const { width, height, background, art } = parseProof(raw, measure);
  const text = art
    .map((layer) =>
      svgText(
        layer.text,
        layer.x * width,
        layer.y * height,
        layer.height * height,
        layer.color,
      ),
    )
    .join("");
  const paper = luminance(background);
  const faint = art.flatMap((layer, i) => {
    const ink = luminance(layer.color);
    const contrast =
      (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05);
    return contrast < 4.5 ? [i + 1] : [];
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xml:space="preserve"><rect width="100%" height="100%" fill="${background}"/>${text}</svg>`;
  return { svg, faint };
}
