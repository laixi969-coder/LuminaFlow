import type { CatalogTemplate } from "@/data/templates";
import originals from "@/data/templateCoverPrompts.json";
import { studioImageUrl } from "@/data/studioImages";
import type {
  BrandKit,
  ScriptShot,
  StudioNode,
  WorkflowTemplate,
} from "@/types/studio";

export interface RemakeBrief {
  productImage?: string;
  productName?: string;
  headline: string;
  sellingPoint: string;
  direction: string;
  brand?: BrandKit;
}

export function templateDirection(template: CatalogTemplate) {
  const data = template.nodes.map((n) => n.data);
  return [
    data.find((n) => n.nodeType === "text")?.content,
    data.find((n) => n.nodeType === "image")?.prompt ||
      data.find((n) => n.nodeType === "video")?.prompt,
    ...data
      .filter((n) => n.nodeType === "director")
      .map((n) =>
        [n.focalLength, n.shotAngle, n.cameraMove].filter(Boolean).join(" · "),
      ),
  ]
    .filter(Boolean)
    .join("\n");
}

export function prepareRemake(
  template: CatalogTemplate,
  brief?: RemakeBrief,
): WorkflowTemplate {
  const input = brief ?? {
    headline: template.defaultHeadline || "",
    sellingPoint: template.defaultSellingPoint || "",
    direction: templateDirection(template),
  };
  const nodes: StudioNode[] = [];
  const edges: WorkflowTemplate["edges"] = [];
  function add(
    id: string,
    x: number,
    y: number,
    data: StudioNode["data"],
    parents: string[] = [],
  ) {
    nodes.push({
      id,
      type: "studioNode",
      position: { x, y },
      data: { ...data, remake: true },
    });
    for (const source of parents)
      edges.push({ id: source + "-" + id, source, target: id, animated: true });
  }
  add("subject", 40, 0, {
    nodeType: "upload",
    label: input.productName || "示例商品",
    outputUrl: input.productImage || studioImageUrl(template.cover),
    outputMediaType: "image",
    status: "done",
  });
  const brand = input.brand;
  const text = [
    "沿用以下构图、场景、色彩和布光。商品外形、材质、包装与标识以所附商品图为准。",
    "封面原始摄影描述（仅取布光、构图和质感；本次商品、画幅及文案优先）：" +
      originals[template.cover as keyof typeof originals],
    input.direction,
    input.productName && "本次商品：" + input.productName,
    input.headline && "主标题：" + input.headline,
    input.sellingPoint && "核心卖点：" + input.sellingPoint,
    brand &&
      [
        brand.name,
        brand.primaryColor,
        brand.secondaryColor,
        brand.fontFamily,
        brand.toneOfVoice,
        brand.forbiddenRules,
      ]
        .filter(Boolean)
        .join(" · "),
  ]
    .filter(Boolean)
    .join("\n");
  add("brief", 40, 390, {
    nodeType: "text",
    label: "本次视觉与文案要求",
    content: text,
    remakeStyleImage: studioImageUrl(template.cover),
    status: "done",
  });
  const still = template.nodes.find((n) => n.data.nodeType === "image")?.data;
  const motion = template.nodes.find((n) => n.data.nodeType === "video")?.data;
  const ratio = still?.aspectRatio || motion?.aspectRatio || "9:16";
  if (!motion) {
    const roles =
      template.format === "电商套图"
        ? [
            ["商业主图", "全景呈现完整商品，主标题清晰。"],
            ["材质细节", "以微距展示商品材质与工艺，突出一处可见的卖点。"],
            [
              "使用场景",
              "在适合商品的真实使用环境中呈现尺度与用途，留出核心卖点的位置。",
            ],
          ]
        : [
            [
              "商品海报",
              "按制作要求完成一张商业海报，准确排入提供的主标题与卖点。",
            ],
          ];
    roles.forEach(([label, prompt], i) =>
      add(
        "image-" + i,
        450,
        i * 420,
        {
          nodeType: "image",
          label,
          prompt,
          aspectRatio: ratio,
          quality: still?.quality,
          status: "idle",
        },
        ["subject", "brief"],
      ),
    );
  } else {
    const shots =
      template.nodes.find((n) => n.data.nodeType === "script")?.data.shots ||
      [];
    const long = ["tpl-3c-cg-video", "tpl-tiktok-hook-video"].includes(
      template.id,
    );
    const sequence: ScriptShot[] = shots.map((s) => ({ ...s }));
    if (long)
      sequence.push({
        id: "ending",
        shot: "品牌定版",
        duration: "5s",
        visual: "镜头停在完整商品与主标题上，展示本次核心卖点。",
        camera: "缓慢拉远后锁定",
        voiceover: input.sellingPoint,
      });
    sequence.forEach((s, i) => {
      if (template.id !== "tpl-tiktok-hook-video") {
        s.shot = "镜头 " + (i + 1);
        s.duration = long ? "5s" : i === 0 ? "2s" : "3s";
      }
    });
    if (
      sequence.length &&
      (input.productImage ||
        input.headline !== template.defaultHeadline ||
        input.sellingPoint !== template.defaultSellingPoint)
    ) {
      sequence[0].voiceover = input.headline;
      sequence[sequence.length - 1].voiceover = input.sellingPoint;
    }
    add(
      "script",
      420,
      620,
      {
        nodeType: "script",
        label: "分镜与口播稿",
        shots: sequence,
        status: "done",
      },
      ["brief"],
    );
    add(
      "frame",
      420,
      0,
      {
        nodeType: "image",
        label: "商品首帧",
        prompt: "按视觉要求拍摄起始关键帧，保留完整主体和运镜空间。",
        aspectRatio: ratio,
        status: "idle",
      },
      ["subject", "brief"],
    );
    const clips = long ? sequence : [null];
    clips.forEach((shot, i) =>
      add(
        "clip-" + i,
        840,
        i * 420,
        {
          nodeType: "video",
          label: long ? "视频镜头 " + (i + 1) : "动态成片",
          prompt: motion.prompt,
          remakeShot: shot ? i : undefined,
          cameraMove: motion.cameraMove,
          aspectRatio: ratio,
          duration: shot && parseInt(shot.duration) > 5 ? "10s" : "5s",
          status: "idle",
        },
        ["frame", "brief", "script"],
      ),
    );
    if (long)
      add(
        "assemble",
        1260,
        180,
        {
          nodeType: "video-compose",
          label: "合成 15 秒 MP4",
          content: "按分镜顺序拼接三个镜头。",
          duration: "15s",
          aspectRatio: ratio,
          remakeNarration: template.nodes.some(
            (n) => n.data.nodeType === "audio",
          ),
          status: "idle",
        },
        [...clips.map((_, i) => "clip-" + i), "script"],
      );
  }
  return { ...template, nodes, edges };
}

export function remakeInputs(
  node: StudioNode,
  nodes: StudioNode[],
  edges: WorkflowTemplate["edges"],
) {
  const parents = edges
    .filter((e) => e.target === node.id)
    .map((e) => nodes.find((n) => n.id === e.source))
    .filter((n): n is StudioNode => !!n);
  const shots =
    parents.find((n) => n.data.nodeType === "script")?.data.shots || [];
  const selected =
    typeof node.data.remakeShot === "number"
      ? shots.slice(node.data.remakeShot, node.data.remakeShot + 1)
      : shots;
  const prompt = [
    ...parents
      .filter((n) => n.data.nodeType === "text")
      .map((n) => n.data.content),
    ...selected.map((s) =>
      [
        s.shot,
        s.duration,
        s.visual,
        s.camera,
        s.voiceover && "口播：" + s.voiceover,
      ]
        .filter(Boolean)
        .join(" · "),
    ),
    node.data.prompt || node.data.content,
    node.data.cameraMove,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    parents,
    prompt,
    shots,
    styleReference: parents.find((n) => n.data.nodeType === "text")?.data
      .remakeStyleImage,
    reference: parents.find(
      (n) =>
        n.data.nodeType === "upload" ||
        n.data.nodeType === "image" ||
        n.data.nodeType === "image-editor",
    )?.data.outputUrl,
  };
}
