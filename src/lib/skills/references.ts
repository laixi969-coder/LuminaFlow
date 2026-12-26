import type { ImageProviderProtocol, StudioNode } from "@/types/studio";
export const roles = ["商品外观", "构图", "光色", "角色", "待审稿"] as const;
export type ReferenceRole = (typeof roles)[number];
export type InputImage = { name: string; url: string; productId?: string; role?: ReferenceRole };
export const productReference = (images: InputImage[]) =>
  images.find((i) => !i.role || i.role === "商品外观")?.url;

export function referenceLimit(protocol: ImageProviderProtocol, model: string) {
  if (protocol === "openai-compat") return 4;
  if (protocol === "fal" && /^fal-ai\/flux-2(-pro)?(\/edit)?$/.test(model)) return 4;
  return 1;
}
export function referenceInstructions(images: InputImage[]) {
  return images
    .map((im, i) => "图" + (i + 1) + "「" + im.name + "」仅参考" + (im.role || "商品外观"))
    .join("，");
}
export function inputImages(nodes: StudioNode[]): InputImage[] {
  return nodes.flatMap(({ data: d }) =>
    d.outputUrl && d.outputMediaType !== "video"
      ? [{ name: d.label, url: d.outputUrl, role: d.referenceRole }]
      : [],
  );
}
export function requireSupportedImages(images: InputImage[], limit: number) {
  if (images.length > limit)
    throw new Error("当前通道最多接收 " + limit + " 张参考图。请减少连线或切换支持多图的模型，未提交生成。");
}
