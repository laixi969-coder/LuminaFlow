import type { BrandKit, CanvasProject, ProductItem, WorkflowTemplate } from "@/types/studio";
import { compareIdeas, imageFormats, imageOrders, nativeSeconds } from "./director/brief";
import { skills } from "./director/routing";
import { makePlan } from "./director/plan";
import { copyGraph } from "./handoff";

export type TeamWorkflow = WorkflowTemplate & {
  recipe?: {
    selection: string[];
    guides: string[];
    brief: string;
    variant?: NonNullable<NonNullable<CanvasProject["director"]>["design"]>["variant"];
  };
  brandKitId?: string | null;
};
export type NewBrief = { request: string; product?: ProductItem; brand?: BrandKit; live?: boolean };

// Templates carry the method. Approved files, identity, comments and charges belong to project copies.
export function savedMethod(
  p: CanvasProject,
): Pick<TeamWorkflow, "nodes" | "edges" | "recipe" | "brandKitId"> {
  const plan = p.director;
  const nodes = p.nodes
    .filter((n) => !n.data.reviewState && !n.data.referenceLink)
    .map((n) => {
      const {
        label,
        nodeType,
        prompt,
        model,
        aspectRatio,
        duration,
        quality,
        content,
        referenceRole,
        textSkillId,
        cameraMove,
        focalLength,
        shotAngle,
        lights,
      } = n.data;
      const retainText = !plan && !n.data.inputStamp && !n.data.generationTaskId && nodeType === "text";
      return {
        id: n.id,
        type: n.type,
        position: n.position,
        data: {
          label: nodeType === "upload" ? (referenceRole ?? "替换素材") : label,
          nodeType,
          model,
          aspectRatio,
          duration,
          quality,
          cameraMove,
          focalLength,
          shotAngle,
          lights,
          referenceRole,
          textSkillId,
          prompt: plan ? undefined : prompt,
          content: retainText ? content : undefined,
          status: retainText && content ? ("done" as const) : ("idle" as const),
        },
      };
    });
  const keys = new Set(nodes.map((n) => n.id));
  const edges = p.edges
    .filter((e) => keys.has(e.source) && keys.has(e.target))
    .map(({ id, source, target }) => ({ id, source, target }));
  const base = { nodes, edges, brandKitId: p.brandKitId };
  if (!plan) return base;
  const outputs = plan.steps.filter((s) => s.deliver);
  const selection = [
    ...new Set(
      outputs.map((s) =>
        s.action === "layout"
          ? (plan.steps.find((entry) => entry.id === s.inputs[0])?.skill ?? "poster-production")
          : s.skill,
      ),
    ),
  ];
  const guides = plan.steps.filter((s) => s.purpose === "guide").map((s) => s.skill);
  const orders = imageOrders(plan.request);
  const formats = imageFormats(plan.request);
  const parts = orders.map((g) =>
    [
      g.count + " 张",
      g.width && g.height ? g.width + "x" + g.height : g.ratio,
      g.name,
      (g.formats ?? formats)?.join(" "),
    ]
      .filter(Boolean)
      .join(" "),
  );
  if (compareIdeas(plan.request)) parts.unshift("三套创意比稿，择优制作");
  for (const skill of selection) {
    if (skill === "short-video-storyboard") {
      const c = plan.cut;
      parts.push(
        c
          ? [
              c.seconds.reduce((sum, n) => sum + n, 0) + " 秒广告片",
              c.width && c.height ? c.width + "x" + c.height : c.ratio,
              c.seconds.length + " 个镜头",
              "分别" + c.seconds.map((n) => n + "秒").join("、"),
              c.narration && "旁白",
              c.captions && "字幕",
              c.music && "配乐",
              /保留片段|交付分镜素材/.test(plan.request) && "保留片段",
            ]
              .filter(Boolean)
              .join("，")
          : nativeSeconds(plan.request) +
              " 秒广告短片，" +
              (outputs.find((s) => s.action === "video")?.expectedRatio ?? "9:16"),
      );
    } else if (skill === "rednote-series") {
      parts.push(outputs.every((s) => s.action === "write") ? "只写小红书发布文案" : "小红书图文");
    } else if (!orders.some((g) => g.skill === skill)) {
      parts.push(
        skill === "shop-gallery"
          ? /套图/.test(plan.request)
            ? "电商套图"
            : "电商主图"
          : skill === "poster-production"
            ? "海报"
            : (skills.get(skill)?.name ?? "文字稿"),
      );
    }
  }
  if (!orders.length && formats) parts.push("交付 " + formats.join(" 和 "));
  return { ...base, recipe: { selection, guides, brief: parts.join("，"), variant: plan.design?.variant } };
}

export function instantiateWorkflow(template: TeamWorkflow, input: NewBrief) {
  const { product, brand } = input;
  const request = input.request.trim();
  if (template.recipe) {
    if (!request) throw Error("请填写本次商品和制作要求");
    const { selection, guides, variant } = template.recipe;
    return makePlan({
      request,
      selection,
      guides,
      variant,
      brand,
      product: product && [product.name, product.sku, product.sellingPoints].join(" · "),
      productKey: product?.sku,
      productName: product?.name,
      references: product?.imageUrl ? [{ name: product.name, role: "商品外观", url: product.imageUrl }] : [],
      mode: input.live ? "live" : "preview",
      strategy: "confirm",
    });
  }
  const result = copyGraph(template);
  const upload = result.nodes.find(
    (n) => n.data.nodeType === "upload" && (!n.data.referenceRole || n.data.referenceRole === "商品外观"),
  );
  if (product?.imageUrl) {
    if (!upload) throw Error("此工作流没有商品图位，请先在画布中添加上传节点");
    Object.assign(upload.data, {
      label: product.name,
      outputMediaType: "image",
      outputUrl: product.imageUrl,
      status: "done",
    });
  }
  if (request) {
    const text = result.nodes.find((n) => n.data.nodeType === "text");
    if (text) Object.assign(text.data, { content: request, status: "done" });
    else
      for (const n of result.nodes)
        if (n.data.nodeType === "image" || n.data.nodeType === "video")
          n.data.prompt = [request, n.data.prompt].filter(Boolean).join("\n");
  }
  return result;
}
