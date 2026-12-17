import { loadImage, newCanvas } from "@/lib/artwork/layout";
import type { AssetItem } from "@/types/studio";
import type { CustomSkillInput } from "./workflow";
import { measuredStyleSeed, readStyleRules, styleSubjectInstruction, type StyleProfile } from "./styleProfile";

export const maxStyleReferences = 4;
export const styleImageTypes = ["image/jpeg", "image/png", "image/webp"];
type Color = { r: number; g: number; b: number; weight: number };
type Reference = Pick<AssetItem, "id" | "name" | "url">;

function scaledCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  limit: number,
  smooth = true,
) {
  const scale = Math.min(1, limit / Math.max(width, height));
  const canvas = newCanvas(width * scale, height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器无法读取图像");
  ctx.imageSmoothingEnabled = smooth;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function readReferenceFile(file: File) {
  if (!styleImageTypes.includes(file.type))
    throw new Error("请选择 JPG、PNG 或 WebP 图片");
  const bitmap = await createImageBitmap(file);
  try {
    return scaledCanvas(bitmap, bitmap.width, bitmap.height, 1200).toDataURL(
      "image/webp",
      0.87,
    );
  } finally {
    bitmap.close();
  }
}

function palette(colors: Color[]) {
  const distance = (a: Color, b: Color) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
  const groups: Color[] = [];
  for (const c of [...colors].sort((a, b) => b.weight - a.weight)) {
    const match = groups.find((g) => distance(g, c) < 46);
    if (match) {
      const sum = match.weight + c.weight;
      match.r = (match.r * match.weight + c.r * c.weight) / sum;
      match.g = (match.g * match.weight + c.g * c.weight) / sum;
      match.b = (match.b * match.weight + c.b * c.weight) / sum;
      match.weight = sum;
    } else groups.push({ ...c });
  }
  groups.sort((a, b) => b.weight - a.weight);
  // Thin antialiased boundaries should not displace the reference's main colors.
  const totalWeight = groups.reduce((sum, color) => sum + color.weight, 0);
  const minWeight = Math.min(totalWeight * 0.01, (groups[0]?.weight ?? 0) * 0.1);
  const selected = groups.filter((color) => color.weight >= minWeight).slice(0, 5);
  const chromatic = (c: Color) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) >= 64;
  // A neutral poster can have more gray levels than swatch slots and still rely on a thin accent.
  const accent = !selected.some(chromatic) &&
    groups.find((c) => chromatic(c) && c.weight >= totalWeight * 0.002);
  if (accent) {
    if (selected.length === 5) {
      const contribution = (c: Color) => c.weight * Math.min(
        ...selected.filter((other) => other !== c).map((other) => distance(c, other) ** 2),
      );
      const redundant = selected.slice(1).reduce((a, b) => contribution(a) < contribution(b) ? a : b);
      selected.splice(selected.indexOf(redundant), 1);
    }
    selected.push(accent);
  }
  return selected.sort((a, b) => b.weight - a.weight).map((c) => ({
    hex: "#" + [c.r, c.g, c.b]
      .map((v) => Math.round(v).toString(16).padStart(2, "0"))
      .join("").toUpperCase(),
    percent: Math.round(c.weight / totalWeight * 1000) / 10,
  }));
}

function closestAspect(width: number, height: number) {
  const ratios = ["1:1", "3:4", "4:3", "9:16", "16:9"];
  const error = (ratio: string) => {
    const [w, h] = ratio.split(":").map(Number);
    return Math.abs(Math.log(width / height / (w / h)));
  };
  return ratios.reduce((best, next) =>
    error(next) < error(best) ? next : best,
  );
}

async function sample(reference: Reference) {
  const image = await loadImage(reference.url);
  const width = image.naturalWidth,
    height = image.naturalHeight;
  // Sample source pixels directly so fine colored type and lines keep their hue.
  const canvas = scaledCanvas(image, width, height, 256, false);
  const { data } = canvas
    .getContext("2d")!
    .getImageData(0, 0, canvas.width, canvas.height);
  return { reference, ...measurePixels(data, canvas.width), aspect: closestAspect(width, height), width, height };
}

// Both style extraction and design review use the same pixel statistics.
function measurePixels(data: Uint8ClampedArray, sampleWidth: number) {
  const bins = new Map<number, Color>();
  const brightness: number[] = [];
  const edgeBands = [0, 0, 0];
  const bandCounts = [0, 0, 0];
  let saturation = 0;
  for (let pixel = 0; pixel < data.length; pixel += 4) {
    if (data[pixel + 3] < 128) continue;
    const r = data[pixel],
      g = data[pixel + 1],
      b = data[pixel + 2];
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const bin = bins.get(key) ?? { r: 0, g: 0, b: 0, weight: 0 };
    bin.r += r;
    bin.g += g;
    bin.b += b;
    bin.weight++;
    bins.set(key, bin);
    brightness.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const max = Math.max(r, g, b);
    saturation += max ? (max - Math.min(r, g, b)) / max : 0;
    const x = (pixel / 4) % sampleWidth;
    const band = Math.floor((3 * x) / sampleWidth);
    const neighbors = [];
    if (x > 0) neighbors.push(pixel - 4);
    if (pixel >= 4 * sampleWidth) neighbors.push(pixel - 4 * sampleWidth);
    for (const neighbor of neighbors) {
      if (data[neighbor + 3] < 128) continue;
      edgeBands[band] += Math.max(
        Math.abs(r - data[neighbor]),
        Math.abs(g - data[neighbor + 1]),
        Math.abs(b - data[neighbor + 2]),
      );
      bandCounts[band]++;
    }
  }
  if (!brightness.length) throw new Error("图片中没有可采样的不透明区域");
  const count = brightness.length;
  const colors = [...bins.values()].map((c) => ({
    r: c.r / c.weight,
    g: c.g / c.weight,
    b: c.b / c.weight,
    weight: c.weight / count,
  }));
  brightness.sort((a, b) => a - b);
  const quantile = (q: number) => brightness[Math.round(q * (count - 1))];
  const median = quantile(0.5),
    spread = quantile(0.9) - quantile(0.1);
  const tone = median < 85 ? "偏暗" : median > 172 ? "偏亮" : "中等明度";
  const contrast = spread < 65 && quantile(0.99) - quantile(0.01) > 150
    ? "大面积低反差、局部高反差"
    : spread < 65 ? "低反差" : spread > 150 ? "高反差" : "中等反差";
  const chroma =
    saturation / count < 0.22
      ? "低饱和"
      : saturation / count > 0.55
        ? "高饱和"
        : "中等饱和";
  const density = edgeBands.map((sum, i) => sum / (bandCounts[i] || 1));
  const peak = Math.max(...density);
  const rest = (density.reduce((a, b) => a + b, 0) - peak) / 2;
  const emphasis =
    peak > 4 && peak > 1.6 * rest
      ? ["左侧细节较密", "中部细节较密", "右侧细节较密"][density.indexOf(peak)]
      : "横向细节分布接近";
  return {
    colors,
    tone,
    contrast,
    chroma,
    emphasis,
  };
}

export async function analyzeReferences(references: Reference[]) {
  if (!references.length || references.length > maxStyleReferences)
    throw new Error("请选择 1 至 4 张参考图");
  const samples = await Promise.all(
    references.map(async (reference) => {
      try {
        return await sample(reference);
      } catch (error) {
        throw new Error(
          reference.name +
            "：" +
            (error instanceof Error ? error.message : "图片无法读取"),
        );
      }
    }),
  );
  const colors = palette(samples.flatMap((s) => s.colors));
  const pattern = (key: "tone" | "contrast" | "chroma" | "emphasis") =>
    [...new Set(samples.map((s) => s[key]))].join(" / ");
  const measurements: StyleProfile["measurements"] = {
    colors,
    tone: pattern("tone"),
    contrast: pattern("contrast"),
    saturation: pattern("chroma"),
    detailDistribution: pattern("emphasis"),
    aspectRatio: samples[0].aspect,
  };
  const profile: StyleProfile = {
    measurements,
    rules: readStyleRules({ reuse: { seed: measuredStyleSeed(measurements) } }),
  };
  return { samples, profile };
}
export type ReferenceAnalysis = Awaited<ReturnType<typeof analyzeReferences>>;

export async function visionThumbnail(reference: Pick<Reference, "url">) {
  const image = await loadImage(reference.url);
  return thumbnail(image);
}

function thumbnail(image: HTMLImageElement) {
  const canvas = scaledCanvas(
    image,
    image.naturalWidth,
    image.naturalHeight,
    512,
  );
  const ctx = canvas.getContext("2d")!;
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.78);
}

export function reviewEvidence(data: Uint8ClampedArray, width: number, index: number) {
  const { colors, tone, contrast, emphasis } = measurePixels(data, width);
  const swatches = palette(colors).slice(0, 3).map(c => c.hex + " 约" + c.percent + "%");
  return `图${index+1}抽样（近似值，仅描述全图）：${tone}，${contrast}，${emphasis}，${swatches.join("、")}`;
}

export async function reviewImages(images: Pick<Reference, "url">[], withEvidence: boolean) {
  const entries = await Promise.all(images.map(async (ref, i) => {
    const source = await loadImage(ref.url);
    const url = thumbnail(source);
    if (!withEvidence) return { url };
    const canvas = scaledCanvas(source, source.naturalWidth, source.naturalHeight, 256, false);
    const {data} = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    // Transparent artwork has no reliable background to describe.
    const evidence = data.some((alpha, j) => j % 4 === 3 && alpha >= 128)
      ? reviewEvidence(data, canvas.width, i) : "";
    return { url, evidence };
  }));
  return {
    referenceImages: entries.map(item => item.url),
    evidence: entries.map(item => item.evidence).filter(Boolean).join("\n"),
  };
}

export function createReferenceSkill(
  name: string,
  instructions: string,
  analysis: ReferenceAnalysis,
): CustomSkillInput {
  return {
    name: name.trim(),
    category: "品牌设计",
    description: "沿用参考图的视觉规则，为新主题制作主视觉。",
    positiveTrigger: "需要沿用这组参考图的风格并更换主题、商品或文案时",
    systemPrompt: instructions.trim() || styleSubjectInstruction,
    styleProfile: { ...analysis.profile, rules: readStyleRules(analysis.profile.rules) },
    recommendedNodeTypes: ["text", "image"],
    exampleAssetIds: analysis.samples.map((sample) => sample.reference.id),
    workflow: {
      inputLabel: "用途与画面内容",
      inputHint: "写下投放位置、要出现的主体和本次使用的文字",
      steps: [
        "确认新主题与投放用途",
        "依据保存的风格规则安排配色、层次和构图",
        "核对新内容并与参考图比对",
      ],
      deliverables: [
        {
          name: "同风格主视觉",
          nodeType: "image",
          aspectRatio: analysis.profile.measurements.aspectRatio,
          instruction: "按本次简报创作一张新主视觉，执行已保存的风格规则。",
        },
      ],
      checks: [
        "配色、明暗和画面疏密符合选定的风格规则",
        "商品、主体与文字来自本次简报",
      ],
    },
  };
}
