import type { CanvasProject, StudioNode } from "@/types/studio";
import { composite, loadImage, renderBase, sourceStamp, type Artwork } from "./layout";

export type ProductVersion = {
  sku: string;
  title: string;
  source: string;
  preview: string;
  layout: Artwork;
};

export function versionLayout(template: Artwork, layerId: string, title: string, ratio: string): Artwork {
  const copy = structuredClone(template);
  const layer = copy.layers.find(l => l.id === layerId && l.kind === "text" && !l.hidden);
  if (!layer) throw new Error("请先在原版式添加可见的标题文字层");
  if (!title.trim()) throw new Error("请填写本款标题");
  layer.text = title.trim();
  // Preserve the original page shape even when the replacement photo is wider.
  if (copy.ratio === "原图") copy.ratio = ratio;
  return copy;
}

export async function previewVersion(template: Artwork, layerId: string, ratio: string,
  sku: string, title: string, source: string): Promise<ProductVersion> {
  if (!sku.trim()) throw new Error("请填写 SKU");
  if (!source) throw new Error("缺少主体图，请为本款补图");
  const layout = versionLayout(template, layerId, title, ratio);
  const image = await loadImage(source);
  const preview = composite(renderBase(image, layout), layout.layers).toDataURL("image/webp", 0.92);
  return { sku: sku.trim(), title: title.trim(), source, preview, layout };
}

// Each editable version references its own unflattened source, just like a
// manual save in ArtworkEditor. Neither node depends on the product catalog.
export function appendVersion(project: CanvasProject, version: ProductVersion) {
  const sourceId = crypto.randomUUID();
  const id = crypto.randomUUID();
  const y = Math.max(0, ...project.nodes.map(n => n.position.y + (n.measured?.height || 460) + 60));
  const source: StudioNode = {
    id: sourceId, type: "studioNode", position: { x: 60, y },
    data: { label: version.sku + " · 主体", nodeType: "upload", status: "done",
      outputUrl: version.source, outputMediaType: "image" },
  };
  const output: StudioNode = {
    id, type: "studioNode", position: { x: 460, y },
    data: {
      label: version.sku + " · " + version.title, nodeType: "upload", status: "done",
      outputUrl: version.preview, outputMediaType: "image",
      artwork: { sourceId, sourceStamp: sourceStamp(version.source), layout: version.layout },
    },
  };
  return {
    nodes: [...project.nodes, source, output],
    edges: [...project.edges, { id: crypto.randomUUID(), source: sourceId, target: id }],
  };
}
