import type { CanvasProject, StudioNode } from "@/types/studio";
import { composite, loadImage, renderBase, sourceStamp, type Artwork } from "./layout";
import { auditArtwork } from "./poster";

export type ProductVersion = {
  sku: string;
  title: string;
  source: string;
  preview: string;
  layout: Artwork;
};

export function productFields(template: Artwork, layerId: string) {
  const previous = template.layers.find((l) => l.id === layerId)?.text.trim();
  return template.layers.filter(
    (l) =>
      l.id !== layerId &&
      l.kind === "text" &&
      ((l.role && ["price", "sellingPoint", "subtitle", "title"].includes(l.role)) ||
        /[¥￥$€£]|\d\s*(?:元|折|件|克|斤|毫升|升|袋|瓶|盒|包|ml\b|kg\b|g\b|%|％)|赠|送|满减|优惠|立减|买一|限时|专属|券|到手|特价|库存|保质期|规格|\bsku\b/i.test(
          l.text,
        ) ||
        (previous && l.text.includes(previous))),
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
    if (l.role === "price" && !/^[¥￥]?\d{1,10}(?:\.\d{1,2})?$/.test(value))
      throw Error("请填写本款价格，最多两位小数");
    l.text = l.role === "price" ? "¥" + value.replace(/^[¥￥]/, "") : value;
    return true;
  });
  if (!copy.layers.some((l) => l.role === "cta"))
    copy.layers = copy.layers.filter((l) => l.id !== "poster-button");
  delete copy.review;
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
): Promise<ProductVersion> {
  if (!sku.trim()) throw new Error("请填写 SKU");
  if (!source) throw new Error("缺少主体图，请为本款补图");
  const layout = versionLayout(template, layerId, title, ratio, replacements);
  const image = await loadImage(source);
  const base = renderBase(image, layout);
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
