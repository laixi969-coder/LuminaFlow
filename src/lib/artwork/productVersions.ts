import type { CanvasProject, StudioNode } from "@/types/studio";
import { mentionsOffer, quantities, quantityConflict, ungroupAmounts } from "../director/commerce";
import { composite, loadImage, renderBase, sourceStamp, setTextStyle, type Artwork } from "./layout";
import { auditArtwork, inkFor } from "./poster";
import { balancedLines } from "./lineBreak";
import { imageCrop } from "./subject";
import { contrastRatio, layerBounds, parseHexColor, srgbLuminance } from "./spaceMeasure";

export type ProductVersion = {
  sku: string;
  title: string;
  source: string;
  preview: string;
  layout: Artwork;
};

export function productFields(template: Artwork, layerId: string) {
  const plain = (s: string) => s.normalize("NFKC").replace(/\s+/g, "");
  const previous = plain(template.layers.find((l) => l.id === layerId)?.text ?? "");
  return template.layers.filter(
    (l) =>
      l.id !== layerId &&
      l.kind === "text" &&
      ((l.role && ["price", "sellingPoint", "subtitle", "title"].includes(l.role)) ||
        quantities(l.text).length > 0 ||
        mentionsOffer(l.text) ||
        /[$€£]|\d(?:折|件|袋|瓶|盒|包|粒|片|支|罐|枚|卷|套|%)|赠|(?<!配)送|满减|优惠|立减|买[一二三四五六七八九十两\d]|半价|包邮|秒杀|限时|限量|专属|专享|券|库存|保质期|规格|型号|货号|\bsku\b|\b[a-z]{2,8}-\d/i.test(
          plain(l.text),
        ) ||
        (l.role !== "brand" && previous && plain(l.text).includes(previous))),
  );
}

export function versionLayout(
  template: Artwork,
  layerId: string,
  title: string,
  ratio: string,
  replacements: Record<string, string> = {},
): Artwork {
  const copy = structuredClone(template);
  const layer = copy.layers.find((l) => l.id === layerId && l.kind === "text" && !l.hidden);
  if (!layer) throw new Error("请先在原版式添加可见的标题文字层");
  if (!title.trim()) throw new Error("请填写本款标题");
  const fields = new Set(productFields(template, layerId).map((l) => l.id));
  copy.layers = copy.layers.filter((l) => {
    if (!fields.has(l.id)) return true;
    const value = Object.hasOwn(replacements, l.id) ? replacements[l.id].trim() : "";
    if (!value) return false;
    if (l.role === "price") {
      const amount = ungroupAmounts(value)
        .normalize("NFKC")
        .match(/^¥?\s*(\d{1,10}(?:\.\d{1,2})?)\s*元?$/);
      if (!amount) throw Error("请填写本款价格，最多两位小数");
      l.text = "¥" + amount[1];
    } else l.text = value;
    return true;
  });
  if (!copy.layers.some((l) => l.role === "cta"))
    copy.layers = copy.layers.filter((l) => l.id !== "poster-button");
  delete copy.review;
  if (copy.replacementFrame && !copy.frame) {
    copy.frame = copy.replacementFrame;
    delete copy.replacementFrame;
    // Older photo-backed titles stored the default paper even when their
    // actual background was dark. Keep the type and any explicit panel intact.
    const titleLayer = copy.layers.find((l) => l.id === "poster-title" && !l.hidden);
    const ink = titleLayer?.color && parseHexColor(titleLayer.color);
    const paper = parseHexColor(copy.frame.color);
    if (
      ink &&
      paper &&
      !copy.layers.some((l) => l.id === "poster-paper" && !l.hidden) &&
      contrastRatio(srgbLuminance(...ink), srgbLuminance(...paper)) < 4.5
    )
      copy.frame.color = inkFor(titleLayer!.color);
  }
  // Never transfer the old SKU's crop or zoom to a different cutout.
  if (copy.frame) {
    delete copy.frame.crop;
    copy.zoom = 1;
    copy.panX = copy.panY = 0;
  }
  layer.text = title.trim();
  // Preserve the original page shape even when the replacement photo is wider.
  if (copy.ratio === "原图") copy.ratio = ratio;
  return copy;
}

export async function previewVersion(
  template: Artwork,
  layerId: string,
  ratio: string,
  sku: string,
  title: string,
  source: string,
  replacements?: Record<string, string>,
  productDetails?: string,
): Promise<ProductVersion> {
  if (!sku.trim()) throw new Error("请填写 SKU");
  if (!source) throw new Error("缺少主体图，请为本款补图");
  const layout = versionLayout(template, layerId, title, ratio, replacements);
  const text = layout.layers.filter((l) => l.kind === "text" && !l.hidden);
  const conflict = quantityConflict(text.map((l) => l.text).join("\n"), productDetails);
  if (conflict) throw Error(conflict);
  const image = await loadImage(source);
  if (layout.frame) {
    const [w, h] = layout.ratio.split(":").map(Number);
    const aspect =
      ((w / h || image.naturalWidth / image.naturalHeight) * layout.frame.width) / layout.frame.height;
    const crop = imageCrop(image, layout.turns % 2 ? 1 / aspect : aspect);
    if (crop) layout.frame.crop = crop;
  }
  const base = renderBase(image, layout, 4096);
  // Canvas would squeeze long lines horizontally. Refit the stored type so SVG and PSD agree too.
  const ctx = base.getContext("2d")!;
  for (const layer of text) {
    if (layer.id !== layerId && !Object.hasOwn(replacements ?? {}, layer.id)) continue;
    if (/[\r\n]/.test(layer.text)) throw Error("换款文案请按单行填写");
    setTextStyle(ctx, layer, layer.height * base.height);
    const measure = (s: string) => ctx.measureText(s).width / base.width;
    let natural = measure(layer.text);
    if (natural <= layer.width) continue;
    const old = layer.height;
    if (layer.id === "poster-title") {
      // A photo isn't a text layer. Include its reserved frame when finding
      // free space, even if the pixels next to the heading are a flat colour.
      const source = template.layers.find((l) => l.id === layer.id)!;
      const original = layerBounds(source);
      const occupied = layout.layers
        .filter((l) => l !== layer && !l.hidden && l.id !== "poster-paper")
        .map(layerBounds);
      if (layout.frame) occupied.push(layout.frame);
      const gap = 0.03 * Math.min(1, base.height / base.width);
      let left = gap,
        right = 1 - gap;
      let top = 0,
        bottom = 1;
      for (const b of occupied) {
        if (b.y + b.height <= original.y) top = Math.max(top, b.y + b.height + 0.01);
        else if (b.y >= original.y + original.height) bottom = Math.min(bottom, b.y - 0.01);
        else if (b.x > original.x) right = Math.min(right, b.x - gap);
        else left = Math.max(left, b.x + b.width + gap);
      }
      top = Math.min(top, original.y);
      bottom = Math.max(bottom, original.y + original.height);
      left = Math.min(left, original.x);
      right = Math.max(right, original.x + original.width);
      const width = right - left;
      const single = Math.min(1, width / natural);
      if (single < 0.8 || (old * single * base.height * 168) / base.width < 8) {
        const lines = balancedLines(layer.text, measure);
        const longest = Math.max(...lines.map(measure));
        const fit = Math.min(1, width / longest, (bottom - top) / (2.4 * old));
        if (lines.length === 2 && fit > single) {
          layer.text = lines.join("\n");
          natural = longest;
          layer.height *= fit;
        }
      }
      layer.width = Math.min(width, (natural * layer.height) / old);
      layer.x = Math.max(left, Math.min(original.x, right - layer.width));
      layer.height = Math.min(layer.height, (old * layer.width) / natural);
      const height = layerBounds(layer).height;
      layer.y = Math.max(top, Math.min(original.y + (original.height - height) / 2, bottom - height));
    } else {
      layer.height *= layer.width / natural;
      layer.y += (old - layer.height) * 0.6;
    }
    if (
      layer.height * base.height < 10 ||
      ((layer.role === "title" || layer.role === "price") &&
        (layer.height * base.height * 168) / base.width < 8)
    )
      throw Error("「" + layer.text.slice(0, 16) + "」过长，请缩短文字或加宽字框");
  }
  layout.review = auditArtwork(base, layout.layers, "同版换品");
  const preview = composite(base, layout.layers).toDataURL("image/webp", 0.92);
  return { sku: sku.trim(), title: title.trim(), source, preview, layout };
}

// Each editable version references its own unflattened source, just like a
// manual save in ArtworkEditor. Neither node depends on the product catalog.
export function appendVersion(project: CanvasProject, version: ProductVersion) {
  const sourceId = crypto.randomUUID();
  const id = crypto.randomUUID();
  const y = Math.max(0, ...project.nodes.map((n) => n.position.y + (n.measured?.height || 460) + 60));
  const source: StudioNode = {
    id: sourceId,
    type: "studioNode",
    position: { x: 60, y },
    data: {
      label: version.sku + " · 主体",
      nodeType: "upload",
      status: "done",
      outputUrl: version.source,
      outputMediaType: "image",
    },
  };
  const output: StudioNode = {
    id,
    type: "studioNode",
    position: { x: 460, y },
    data: {
      label: version.sku + " · " + version.title,
      nodeType: "upload",
      status: "done",
      outputUrl: version.preview,
      outputMediaType: "image",
      artwork: { sourceId, sourceStamp: sourceStamp(version.source), layout: version.layout },
    },
  };
  return {
    nodes: [...project.nodes, source, output],
    edges: [...project.edges, { id: crypto.randomUUID(), source: sourceId, target: id }],
  };
}
