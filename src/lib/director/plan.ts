import { mediaStamp, posterBaseUrl, validateReview, validateOutcome, type Outcome } from "./quality";
import { filmDimensions } from "@/lib/remake/format";
import { printLabel, type PrintSettings } from "@/lib/artwork/print";
import {
  changeOffer,
  changeDesign,
  updateAmount,
  readOffer,
  mentionsOffer,
  offerConflicts,
  ungroupAmounts,
  posterDesign,
  copyGuidance,
  quantityConflict,
  type Offer,
  type CopyFacts,
} from "./commerce";
export { extractPrice } from "./commerce";
import type { PosterDesign } from "@/lib/artwork/poster";
import {
  filmRatio,
  noImages,
  noFilm,
  imageFormats,
  isImageFormat,
  printSettings,
  type ImageFormat,
  nativeSeconds,
  planFilm,
  imageOrders,
  noteCopy,
  compareIdeas,
  onlyText,
  ratios,
  type Cut,
} from "./brief";
import { visualLayout } from "@/data/designReviewSkills";
import { matchVisualIdea, withVisualIdea, type VisualIdea } from "@/data/visualCraft";
import { graphicBrief } from "@/data/visualLayout";
import { sourceStamp } from "@/lib/artwork/layout";
import type { BrandKit, CanvasProject, StudioNode, StudioEdge } from "@/types/studio";
import { designConstraints, getWorkflow, ideaSkills, previewLayout } from "@/lib/skills/workflow";
import type { InputImage } from "@/lib/skills/references";
import { production, readGuides, readSelection, skills, isReviewOnly } from "./routing";

export type DirectorStep = {
  id: string;
  skill: string;
  action: "write" | "image" | "video" | "layout" | "check" | "assemble";
  purpose?: "concept" | "judge" | "script" | "film" | "revision" | "copy" | "guide";
  shot?: number;
  layoutPriority?: "title-first" | "price-first";
  visualIdea?: string;
  expectedRatio?: string;
  width?: number;
  height?: number;
  formats?: ImageFormat[];
  inputs: string[];
  instruction: string;
  deliver: boolean;
};
export type RevisionScope = "direction" | "visual" | "storyboard" | "copy";
export type Revision = {
  id: string;
  scope: RevisionScope;
  reason: string;
  credits: number;
  affected: number;
  seconds?: number[];
};
export const creativeDirections = [
  {
    id: "A",
    label: "商品识别",
    variant: "product",
    action: "用商品轮廓或结构比例建立构图主轴，让观众缩小画面也能一眼认出商品。",
  },
  {
    id: "B",
    label: "情绪场景",
    variant: "emotion",
    action: "用前景与商品的空间关系捕捉一个使用瞬间，让视线从环境落回实物。没有人物时，用环境变化暗示时间。",
  },
  {
    id: "C",
    label: "品牌识别",
    variant: "brand",
    action:
      "从已有品牌标志、包装或材质提取独有形态。让细节与环境形成呼应，以局部和整体的尺度反差建立记忆点，保留完整商品。",
  },
] as const;
export type DirectorPlan = {
  edition?: number;
  design?: PosterDesign;
  offer?: Offer;
  productKey?: string;
  productName?: string;
  facts?: CopyFacts;
  startedAt?: string;
  outcomes?: Outcome[];
  qualityReports?: import("./quality").QualityReport[];
  choice?: (typeof creativeDirections)[number]["id"];
  manualRevision?: boolean;
  request: string;
  mode: "preview" | "live";
  strategy: "auto" | "confirm" | "step";
  brief: string;
  steps: DirectorStep[];
  cut?: Cut;
  print?: PrintSettings;
  planningNote?: string;
  revisions?: Revision[];
  manifest?: Array<{
    id: string;
    name: string;
    ratio?: string;
    seconds?: number;
    width?: number;
    height?: number;
    formats?: ImageFormat[];
  }>;
  budget: number;
  spent: number;
  title: string;
  price: string;
  priceFirst?: boolean;
  retries: Record<string, number>;
  checkpoint?: string;
  repairs?: Array<{ target: string; reason: string; credits: number }>;
};
export const mediaCost = (action: DirectorStep["action"]) =>
  action === "video" ? 28 : action === "image" ? 11 : 0;
export const cost = (steps: DirectorStep[]) => steps.reduce((n, s) => n + mediaCost(s.action), 0);
const requestedProduct = (request: string) =>
  request
    .match(
      /(?:给|为)(?:一款)?([^，。；,\n]{2,24}?)(?:做|制作|设计|拍摄|拍(?=一?[条支]|\d)|写(?=一?[篇条]|小红书)|出一|规划|打造)/,
    )?.[1]
    ?.trim();
export function initialTitle(request: string) {
  request = withVisualIdea(request);
  const specified =
    request.match(/(?<!副)(?:主标题|标题)\s*[:：为]?\s*[「“《"]([^」”》"]{1,60})[」”》"]/)?.[1] ||
    request.match(/(?<!副)(?:主标题|标题)\s*[:：为]\s*([^，。；,\n]{1,60})/)?.[1];
  if (specified?.trim()) return specified.trim();
  return (
    (!/副标题|按钮|卖点文案/.test(request) && request.match(/[「“《]([^」”》]{1,38})[」”》]/)?.[1]) ||
    requestedProduct(request) ||
    request
      .split(/[，。；,]/)[0]
      .replace(/^(请|帮我|设计|制作|做|一张|一款|一套|一个)+/g, "")
      .slice(0, 18) ||
    "新品上市"
  )
    .replace(/(?:售价|定价)?[¥￥]?\s*\d+(?:\.\d+)?\s*元(?:的)?/g, "")
    .trim();
}
type Inputs = {
  request: string;
  selection: string[];
  references?: InputImage[];
  brand?: BrandKit | null;
  preference?: string;
  product?: string;
  productKey?: string;
  productName?: string;
  facts?: CopyFacts;
  choice?: DirectorPlan["choice"];
  variant?: PosterDesign["variant"];
  memory?: string;
  brandMemory?: string;
  budget?: number;
  shotCount?: number;
  guides?: string[];
  mode: DirectorPlan["mode"];
  strategy: DirectorPlan["strategy"];
};
export function makePlan(input: Inputs) {
  if (input.budget !== undefined && (!Number.isSafeInteger(input.budget) || input.budget < 0))
    throw Error("媒体上限无效");
  const draft = compilePlan(input);
  const d = draft.director;
  if (!input.budget || !d.cut || cost(d.steps) <= input.budget) return draft;
  // Reserve the exact cost of every other branch before fitting a flexible shot list.
  const other = cost(d.steps.filter((s) => s.shot === undefined));
  const max = Math.floor((input.budget - other) / (mediaCost("video") + mediaCost("image")));
  return compilePlan(input, max);
}
// Use the same plan as execution so reserved costs include other channels.
export function planSummary(request: string, selection: string[], live: boolean, budget?: number) {
  if (onlyText(request)) {
    if (/PDF/i.test(request) && imageFormats(request)?.includes("PDF"))
      throw Error("PDF 校样需要图片交付物。文字稿请在自选节点中导出 PDF");
    const offer = readOffer(request);
    return (
      "只交付文字 · 不生成图片或视频 · 0 媒体积分" +
      (offer.hidden ? " · 不显示价格" : offer.display ? " · ¥" + offer.display : "")
    );
  }
  const orders = imageOrders(request);
  const parts = orders.map((x) => x.count + " 张 " + x.ratio + " " + x.name);
  if (
    !parts.length &&
    !planFilm(request) &&
    !compareIdeas(request) &&
    !selection.some((id) => production.includes(id))
  )
    return "";
  const d = makePlan({
    request,
    selection,
    mode: live ? "live" : "preview",
    strategy: "auto",
    budget,
  }).director;
  if (d.steps.some((s) => s.action === "layout"))
    parts.push(d.title + " · " + (d.price ? "¥" + d.price : "不显示价签"));
  parts.push(...d.manifest!.filter((m) => !m.seconds && (!orders.length || !m.ratio)).map((m) => m.name));
  const specs = new Set(
    d
      .manifest!.map((m) =>
        [m.width && m.width + "×" + m.height, m.formats?.join(" + ")].filter(Boolean).join(" "),
      )
      .filter(Boolean),
  );
  parts.push(...specs);
  if (d.print) parts.push(printLabel(d.print));
  const cut = d.cut;
  if (cut)
    parts.push(
      d.planningNote +
        " · " +
        cut.ratio +
        " · " +
        cut.seconds.length +
        " 镜共 " +
        cut.seconds.reduce((a, b) => a + b, 0) +
        " 秒",
    );
  if (compareIdeas(request)) parts.push("三案择优");
  const credits = cost(d.steps);
  if (live && credits) {
    const images = d.steps.filter((s) => s.action === "image"),
      videos = d.steps.filter((s) => s.action === "video");
    parts.push(
      "本地预计 " +
        credits +
        " 媒体积分（" +
        [
          images.length && images.length + " 张图 " + cost(images) + " 分",
          videos.length && videos.length + " 段视频 " + cost(videos) + " 分",
        ]
          .filter(Boolean)
          .join("，") +
        "）",
    );
  }
  return parts.join(" / ");
}
export function deliveryList(steps: DirectorStep[], nodes: StudioNode[]) {
  return steps
    .filter((s) => s.deliver)
    .map((s) => {
      const data = nodes.find((n) => n.id === s.id)!.data;
      return {
        id: s.id,
        name: data.label,
        ratio: s.expectedRatio,
        width: s.width,
        height: s.height,
        formats: s.formats,
        seconds: data.duration ? parseInt(data.duration) : undefined,
      };
    });
}

export function scriptInstruction(cut: Cut) {
  return [
    "按顺序写 " + cut.seconds.length + " 镜，时长分别为 " + cut.seconds.join("、") + " 秒。",
    "visual 仅写景别、可见动作、运镜和落幅，避开文字叠印和字幕指令。",
    cut.narration ? "voice 写简短口播，每秒不超过 5 字。" : "不配旁白，voice 留空。",
    cut.captions ? "caption 写独立屏幕短句，底部预留字幕空间。" : "不加字幕，caption 留空。",
    "开场呈现具体购买顾虑，中段用可见动作证明卖点，结尾保留产品识别和购买引导。保持商品、轴线、光线与人物连续。",
  ].join("");
}

// Initial planning and preflight revisions use identical shot dependencies and checks.
export function stepBuilder(
  nodes: StudioNode[],
  edges: StudioEdge[],
  steps: DirectorStep[],
  brand: boolean,
  duration = "5",
) {
  const depth = new Map<string, number>(),
    rows = new Map<number, number>();
  for (const n of nodes) {
    const col = Math.round((n.position.x - 50) / 390);
    depth.set(n.id, col);
    rows.set(col, Math.max(rows.get(col) ?? 0, Math.ceil((n.position.y - 60) / 490) + 1));
  }
  function add(data: StudioNode["data"], inputs: string[] = []) {
    const id = crypto.randomUUID(),
      col = inputs.length ? 1 + Math.max(...inputs.map((i) => depth.get(i)!)) : 0,
      row = rows.get(col) || 0;
    depth.set(id, col);
    rows.set(col, row + 1);
    nodes.push({ id, type: "studioNode", position: { x: 50 + col * 390, y: 60 + row * 490 }, data });
    for (const source of inputs) edges.push({ id: source + "-" + id, source, target: id, animated: true });
    return id;
  }
  function step(
    skill: string,
    action: DirectorStep["action"],
    label: string,
    instruction: string,
    parents: string[],
    deliver = false,
    aspectRatio?: string,
    options: Pick<DirectorStep, "purpose" | "shot" | "expectedRatio" | "width" | "height" | "formats" | "visualIdea"> & {
      seconds?: number;
    } = {},
  ) {
    const inputs = [...new Set(parents)];
    const media = action === "video" || action === "image";
    const id = add(
      {
        label,
        nodeType: media
          ? action
          : action === "assemble"
            ? "video-compose"
            : action === "layout"
              ? "image-editor"
              : "text",
        status: "idle",
        ...(deliver && action === "write" && skill === visualLayout.id && { textSkillId: skill }),
        ...(media || action === "assemble"
          ? {
              prompt: instruction,
              aspectRatio,
              duration:
                action === "video" || action === "assemble" ? (options.seconds ?? duration) + "s" : undefined,
            }
          : { content: instruction }),
      },
      inputs,
    );
    steps.push({
      id,
      skill,
      action,
      inputs,
      instruction,
      deliver,
      purpose: options.purpose,
      shot: options.shot,
      expectedRatio: options.expectedRatio,
      width: options.width,
      height: options.height,
      formats: options.formats,
      ...(options.visualIdea && { visualIdea: options.visualIdea }),
    });
    return id;
  }
  function review(
    target: string,
    name: string,
    refs: string[],
    options: { anchor?: string; layout?: string[]; idea?: VisualIdea } = {},
  ) {
    const { anchor, layout } = options;
    const original = refs.find((id) => nodes.find((n) => n.id === id)?.data.referenceRole === "商品外观");
    const checks = [
      ...(original ? ["sku-check"] : []),
      ...(brand ? ["brand-check"] : []),
      layout ? visualLayout.id : "critique-composition",
    ];
    for (const check of checks) {
      const label =
        check === visualLayout.id ? "排版验收" : checks.length === 1 ? "验收" : skills.get(check)!.name;
      const controls = [
        ...new Set([original, anchor, ...refs].filter((v): v is string => !!v && v !== target)),
      ].slice(0, 3);
      step(
        check,
        "check",
        name + " · " + label,
        [
          check === "sku-check"
            ? "图 1 是商品原图，图 2 是待评稿。逐项核对包装轮廓、商标、规格文字和颜色，给出各区域的原图证据及待评差异。模糊、遮挡、缺证一律 manual。"
            : "图 1 是待评稿，其他图仅作对照。",
          skills.get(check)!.description,
          check === visualLayout.id &&
            "对照上游视觉方案和字阶决策核查实际画面，不把意向当成证据。在 reason 中给出区域、证据和最小改动。独立文字层只能切换标题和价格优先级，其他文字层问题转人工。",
          check === visualLayout.id && options.idea &&
            "核查「" + options.idea.name + "」并在焦点或缩略图依据中说明实际表现。" + options.idea.check,
          anchor && "与首镜对照，商品、角色、光色应保持一致。",
        ]
          .filter(Boolean)
          .join(" "),
        [target, ...controls, ...(check === visualLayout.id && layout ? layout : [])],
      );
    }
  }

  function sequence(cut: Cut, script: string, visual: string, refs: string[], keep: boolean) {
    const id = "short-video-storyboard",
      shots = cut.seconds;
    const clips: string[] = [];
    let anchor = "";
    for (const [i, seconds] of shots.entries()) {
      const label = "镜头 " + (i + 1),
        opt = { shot: i, expectedRatio: cut.ratio };
      const key = step(
        id,
        "image",
        label + " · 关键帧",
        "只呈现第 " + (i + 1) + " 镜起始画面。继承统一商品、人物与光色，禁止拼图。",
        [visual, script, ...(anchor && !refs.length ? [anchor] : refs)],
        false,
        cut.ratio,
        opt,
      );
      review(key, label, refs, { anchor });
      if (!i) anchor = key;
      clips.push(
        step(
          id,
          "video",
          label + " · 片段",
          "只制作第 " + (i + 1) + " 镜，沿用关键帧，完成本镜动作。",
          [key, script, visual],
          keep,
          cut.ratio,
          { ...opt, seconds },
        ),
      );
    }
    return clips;
  }
  return { add, step, review, sequence };
}

function compilePlan(
  {
    request,
    selection,
    references = [],
    brand,
    preference,
    product,
    productKey,
    productName,
    facts,
    variant,
    choice,
    memory,
    brandMemory,
    budget,
    shotCount,
    guides,
    mode,
    strategy,
  }: Inputs,
  maxShots?: number,
) {
  if (!request.trim() || request.length > 2000) throw Error("请填写 1 至 2000 字的项目需求");
  const ids = readSelection(selection, request);
  const constraints = designConstraints(brand, preference);
  const idea = matchVisualIdea(request, constraints);
  const offer = ids.includes("poster-production") || mentionsOffer(request) ? readOffer(request) : undefined;
  productName ||= requestedProduct(request);
  if (!productName && onlyText(request)) {
    const subject = request
      .match(
        /(?:只|仅)?(?:写|做|生成|输出)(?:一篇|一条|一个)?(?:关于)?([^，,。]{2,20}?)(?:的)?(?:小红书|发布文案|短视频脚本|电商文案)/,
      )?.[1]
      ?.trim();
    if (subject && !/^(?:一篇|一条|一个|小红书)$/.test(subject)) productName = subject;
  }
  const design = posterDesign(request, brand);
  const title = initialTitle(request);
  const fields = [title, design?.subtitle, design?.sellingPoint, design?.cta].join("\n");
  if (ids.includes("poster-production")) {
    const conflict = quantityConflict(fields, product) || quantityConflict(fields, facts?.verified);
    if (conflict) throw Error(conflict);
    const issue = offer && offerConflicts(fields, offer)[0];
    if (issue) throw Error("指定海报文案" + issue + "，请核对金额或隐藏价格的要求");
  }
  if (brand?.forbiddenRules?.trim()) {
    const literals = brand.forbiddenRules
      .split(/[，,、;；\n]/)
      .map((x) => x.trim().replace(/^(禁止|不要|避免|不得)(?:出现|使用|写)?/, ""))
      .filter(Boolean)
      .join("\n");
    facts = {
      verified: "",
      audience: "",
      pending: "",
      ...facts,
      forbidden: [facts?.forbidden, literals].filter(Boolean).join("\n"),
    };
  }
  if (
    brand?.fixedModelImage &&
    !references.some((r) => r.role === "角色" || r.url === brand.fixedModelImage) &&
    !isReviewOnly(request) &&
    !onlyText(request)
  )
    references = [
      ...references,
      { name: brand.fixedModelName || "品牌固定模特", url: brand.fixedModelImage, role: "角色" },
    ];
  if (references.length > 4) throw Error("最多支持 4 张参考图");
  if (
    ((isReviewOnly(request) && !ids.includes(visualLayout.id)) ||
      ids.some((id) => ["brand-check", "sku-check", "critique-composition"].includes(id))) &&
    !references.length
  )
    throw Error("请先添加待审图片，再创建评审计划");
  const nodes: StudioNode[] = [],
    edges: StudioEdge[] = [],
    steps: DirectorStep[] = [];
  const duration = nativeSeconds(request);
  const { add, step, review, sequence } = stepBuilder(nodes, edges, steps, !!brand, duration);
  const brief = add({
    nodeType: "text",
    status: "done",
    label: "项目简报",
    content: [
      idea ? request : withVisualIdea(request),
      product,
      facts && copyGuidance(facts),
      offer && "锁定价签 " + (offer.display ? "¥" + offer.display : "不显示金额"),
      brand &&
        [
          "品牌",
          brand.name,
          brand.primaryColor,
          brand.secondaryColor,
          brand.accentColor,
          brand.logoText,
          brand.fixedModelName,
          brand.fontFamily,
          brand.toneOfVoice,
          brand.forbiddenRules && "禁忌 " + brand.forbiddenRules,
          ...(brand.rules ?? []).map((r) => r.text),
        ]
          .filter(Boolean)
          .join(" · "),
      preference && "创作偏好 " + preference,
      // Keep optional guidance behind current facts, the offer and all brand prohibitions.
      memory && "沿用方向 " + memory.slice(0, 3100),
      brand &&
        !memory &&
        brandMemory &&
        "品牌记忆（以本次商品、价格和要求为准。渠道约定优先于通用约定，仅适用对应交付物。复盘仅供参考）\n" +
          brandMemory.slice(0, 3100),
    ]
      .filter(Boolean)
      .join("\n"),
  });
  const refs = references.map((r) =>
    add({
      nodeType: "upload",
      label: r.name,
      referenceRole: r.role ?? (ids.includes(visualLayout.id) ? "待审稿" : "商品外观"),
      status: "done",
      outputMediaType: "image",
      outputUrl: r.url,
    }),
  );
  const creative = ids.some((i) =>
    getWorkflow(skills.get(i)!).deliverables.some((d) => ["image", "video"].includes(d.nodeType)),
  );
  const layoutSkills = ids.filter((id) => {
    const skill = skills.get(id)!;
    return getWorkflow(skill).deliverables.some(
      (d) => d.nodeType === "image" && graphicBrief.test(skill.name + " " + d.name),
    );
  });
  const layoutAdvice =
    mode === "preview" && (layoutSkills.length || ids.includes(visualLayout.id))
      ? previewLayout(
          request,
          brand,
          [preference, memory || (brand && brandMemory), idea?.code === "space" && "有意留白"].filter(Boolean).join("\n"),
        )
      : "";
  let direction = brief,
    visual = brief;
  if (creative) {
    let source = brief;
    const specialists: string[] = [];
    for (const skill of readGuides(guides, ids, request)) {
      source = step(
        skill,
        "write",
        "专项策划 · " + skills.get(skill)!.name,
        "根据用户目标和上一步的建议，给出本专业最重要的制作决策与理由，200 字以内。不得改变交付范围。",
        [source, ...refs],
        false,
        undefined,
        { purpose: "guide" },
      );
      specialists.push(source);
    }
    if (compareIdeas(request)) {
      const candidates = creativeDirections.map(({ id, label, action }) =>
        step(
          "aesthetic-direction",
          "write",
          "方案 " + id + " · " + label,
          action +
            "只交付这一案。把购买顾虑转化为能拍到的证据。去掉文案、换成竞品仍然成立时，改用本品独有的细节或动作。不得虚构卖点或标志，160 字内。",
          [source, ...refs],
          false,
          undefined,
          { purpose: "concept" },
        ),
      );
      const product = refs.find((id) => nodes.find((n) => n.id === id)?.data.referenceRole === "商品外观");
      direction = step(
        "creative-brainstorm",
        "write",
        "比稿决策",
        choice
          ? "直接采用用户指定的方案 " + choice + "。"
          : "对照商品事实、受众需求和渠道，分别比较三案在缩略图下的轮廓、第一眼焦点、品牌辨识度和制作风险。指出只换色或可套用竞品的弱点，选出一案。",
        product && !choice && mode === "live" ? [...candidates, product] : candidates,
        false,
        undefined,
        { purpose: "judge" },
      );
    } else
      direction = step(
        "aesthetic-direction",
        "write",
        "创意方向",
        "从实物细节或典型使用动作出发，构思一个能回应受众需求的画面。换成竞品仍成立时，重新选择细节。写明第一眼看到什么、视线如何回到商品、构图、光色和禁忌，200 字内。" +
          copyGuidance(),
        [source, ...refs],
      );
    visual = step(
      "visual-prompt-studio",
      "write",
      "视觉提示词",
      [
        "将已确定方向改写为一段各渠道共用的画面指令，保留商品和品牌约束。只描述主体、场景、材质、构图、光色和禁忌。不要复述价格、文案、字幕、交付清单或各渠道尺寸。",
        layoutSkills.length &&
          "对平面稿应用视觉排版诊断。沿用选定的审美方向和专项策划中的硬约束，交代阅读顺序、构图轴、净空和保留项，只写选定的画面指令。",
        layoutSkills.length && layoutAdvice,
        layoutSkills.length && idea && "平面稿采用「" + idea.name + "」。" + idea.usage,
        layoutSkills.includes("poster-production") &&
          !/无字|纯图|不加字/.test(request) &&
          "可编辑海报只做无字底图，按商品轮廓与构图预留连续的中文排字空间，不遮挡主体。",
      ]
        .filter(Boolean)
        .join(" "),
      [direction, ...(layoutSkills.length ? specialists : []), ...refs],
    );
  }
  const ratio = request.match(/(?:^|\D)(1:1|3:4|4:3|9:16|16:9)(?!\d)/)?.[1];
  const orders = creative ? imageOrders(request) : [];
  const files = creative || /PDF/i.test(request) ? imageFormats(request) : undefined;
  const print = files?.includes("PDF") ? printSettings(request) : undefined;
  if (
    orders.length > 1 &&
    files &&
    orders.every((o) => o.formats) &&
    files.some((f) => !orders.some((o) => o.formats?.includes(f)))
  )
    throw Error("请将各格式写在对应画幅后，避免遗漏文件");
  if (files && /(?:无字|纯图|不加字)/.test(request) && files.includes("SVG"))
    throw Error("纯图海报没有可编辑文字层，请改用 PNG、JPEG 或 PSD");
  const filmPlan = ids.includes("short-video-storyboard")
    ? planFilm(request, shotCount, maxShots)
    : undefined;
  const cut = filmPlan?.cut;
  function reviewFilm(skill: string, target: string, script: string) {
    step(
      skill,
      "check",
      "成片验收",
      "根据实际成片抽帧和分镜，检查主体、动作、字幕可读性与镜头衔接。只评估可见证据。",
      [target, ...(script ? [script] : [])],
      false,
      undefined,
      { purpose: "film" },
    );
  }
  function checkCopy(skill: string, target: string, script = false) {
    if (mode !== "live" || isReviewOnly(request)) return;
    step(
      skill,
      "check",
      script ? "分镜预审" : "文稿验收",
      script
        ? "在媒体制作前核对逐镜脚本与用户目标、镜头数、品牌、总时长及口播要求，结构性问题只能选 storyboard。"
        : "核对文稿与交付要求、锁定的品牌与价格。不得添加无依据的承诺。文稿结构性问题可选 copy。",
      [target],
      false,
      undefined,
      { purpose: "copy" },
    );
  }
  // Combined critiques integrate the actual findings from earlier reviews.
  const reviews: string[] = [];
  const ordered =
    !creative && ids.includes(visualLayout.id)
      ? [...ids.filter((id) => id !== visualLayout.id), visualLayout.id]
      : ids;
  for (const id of ordered) {
    const skill = skills.get(id)!,
      flow = getWorkflow(skill);
    if (id === "short-video-storyboard" && cut) {
      const shots = cut.seconds,
        total = shots.reduce((a, b) => a + b, 0);
      const script = step(
        id,
        "write",
        "逐镜脚本",
        scriptInstruction(cut),
        [direction, ...refs],
        true,
        undefined,
        { purpose: "script" },
      );
      checkCopy(id, script, true);
      const clips = sequence(
        cut,
        script,
        visual,
        refs,
        mode === "preview" || /交付分镜素材|保留片段/.test(request),
      );
      if (mode === "live") {
        const edit = step(
          id,
          "assemble",
          "广告成片",
          "按镜号拼接，核对时长与画幅。",
          [script, ...clips],
          true,
          cut.ratio,
          { seconds: total, expectedRatio: cut.ratio, width: cut.width, height: cut.height },
        );
        reviewFilm(id, edit, script);
      }
      continue;
    }
    const groups = orders.filter((g) => g.skill === id);
    const variations = [
      "主体正面与清晰轮廓",
      "偏侧视角与材质细节",
      "真实使用环境与比例",
      "近景纹理与结构",
      "俯拍与几何秩序",
    ];
    const outputs = groups.length
      ? groups.flatMap((g) =>
          Array.from({ length: g.count }, (_, i) => ({
            name: g.name + (g.count > 1 ? " " + (i + 1) : ""),
            aspectRatio: g.ratio,
            width: g.width,
            height: g.height,
            formats: g.formats,
            nodeType: "image" as const,
            instruction: [
              flow.deliverables.find((d) => d.nodeType === "image")?.instruction,
              g.count > 1 &&
                "独立版本 " +
                  (i + 1) +
                  " / " +
                  g.count +
                  "，突出" +
                  variations[i % variations.length] +
                  "，禁止拼图。",
            ]
              .filter(Boolean)
              .join("。"),
            usePreviousImage: false,
          })),
        )
      : id === "rednote-series" &&
          noteCopy(request) &&
          !/小红书(?:系列|种草|笔记)?(?:图文|配图|封面)/.test(request.replace(/\s/g, ""))
        ? flow.deliverables.filter((x) => x.nodeType === "text")
        : flow.deliverables;
    if (groups.length && id === "rednote-series")
      outputs.push(...flow.deliverables.filter((x) => x.nodeType === "text"));
    let frame = "",
      script = "";
    const [poster, shop, note, film] = production;
    const posterLayers = id === poster && !/无字|纯图|不加字/.test(request);
    for (const output of outputs) {
      const { name, instruction, nodeType } = output;
      if (
        !groups.length &&
        id === shop &&
        /主图/.test(request) &&
        !/套图|组图|场景图|详情页/.test(request) &&
        name !== "店铺首图"
      )
        continue;
      if (nodeType === "text" || nodeType === "script") {
        if (id === poster) continue;
        const copy = id === note;
        const textOnly = onlyText(request);
        const title = copy ? "小红书发布文案" : textOnly ? "文字成稿" : name;
        const task = copy
          ? "直接写可发布的标题、正文、话题标签。避免编造使用经历。" + copyGuidance(facts)
          : textOnly
            ? "按原始需求直接交付文字稿，不调用媒体。" + copyGuidance(facts)
            : instruction;
        const inputs = creative
          ? [direction, ...(script ? [script] : []), ...(frame ? [frame] : refs)]
          : [brief, ...refs, ...(id === visualLayout.id ? reviews : [])];
        const directions = [
          id === visualLayout.id ? layoutAdvice : "",
          id === visualLayout.id ? "按项目简报和待审稿给出视觉排版优化单，沿用上游核算和已确认的约束。" : task,
          idea && (id === visualLayout.id || id === "critique-composition") && "构图复查 · " + idea.check,
          idea && ideaSkills.has(id) && idea.usage,
        ].filter(Boolean).join("\n");
        const t = step(id, "write", title, directions, inputs, true);
        if (!creative) reviews.push(t);
        if (!creative || copy) checkCopy(id, t);
        if (!frame) script = t;
        continue;
      }
      if (nodeType === "image") {
        const specificRatio = groups.length
          ? output.aspectRatio
          : id === film
            ? filmRatio(request)
            : (ids.length === 1 && ratio) || output.aspectRatio || "3:4";
        const {
          width,
          height,
          formats: localFormats,
        } = output as { width?: number; height?: number; formats?: ImageFormat[] };
        const formats = orders.length === 1 ? files : (localFormats ?? files);
        if (!posterLayers && formats?.includes("SVG") && !ids.includes(poster))
          throw Error("可编辑 SVG 需要独立文字层，请选择可编辑海报");
        if (!posterLayers && formats?.every((f) => f === "SVG") && id !== film)
          throw Error("此图没有可编辑文字层，请同时指定一种位图格式");
        const deliverFormats = posterLayers
          ? (formats ?? (["PNG", "SVG"] as ImageFormat[]))
          : (formats?.filter((f) => f !== "SVG") ?? (["PNG"] as ImageFormat[]));
        const prompt = posterLayers
          ? "只生成无字底图，保护商品与包装细节。依照视觉方向在主体之外保留连续低纹理字区，文案与标志由独立图层叠加。"
          : [instruction, flow.steps[0], flow.checks.join("。")].filter(Boolean).join("。");
        // Editable bases omit the original brief. Keep the selected action on
        // this image, independent of whether the text model repeats it.
        const imageIdea = layoutSkills.includes(id) && idea
          ? matchVisualIdea(request, constraints + "\n" + instruction) : undefined;
        const sources = output.usePreviousImage && frame ? [frame] : refs;
        frame = step(
          id,
          "image",
          posterLayers ? (outputs.length > 1 ? name + " · 底图" : "海报底图") : name,
          [prompt, posterLayers && outputs.length > 1 && instruction, imageIdea?.usage].filter(Boolean).join(" "),
          [visual, ...sources, ...(script ? [script] : [])],
          !posterLayers,
          specificRatio || (ids.length === 1 && ratio) || output.aspectRatio || "3:4",
          {
            expectedRatio: specificRatio,
            visualIdea: imageIdea?.code,
            width,
            height,
            formats:
              !posterLayers && id !== film ? (deliverFormats.length ? deliverFormats : ["PNG"]) : undefined,
          },
        );
        let target = frame;
        const layoutInputs = [visual];
        if (posterLayers) {
          const type = step(
            "cjk-typesetting",
            "write",
            "标题与价签校样",
            "沿用视觉方向和实际字区安排标题与价签，保留所有指定文案、品牌色与标志。第一行只写「标题优先」或「价格优先」，其余说明另起一行。",
            [visual],
          );
          layoutInputs.push(type);
          target = step(
            "editable-type-layout",
            "layout",
            outputs.length > 1 ? name + " · 可编辑海报" : "可编辑海报",
            "按锁定的标题和金额生成文字层，并校验边界与字宽。",
            [frame, type],
            true,
            undefined,
            { expectedRatio: specificRatio, width, height, formats: deliverFormats },
          );
        }
        review(target, name, refs, { layout: layoutSkills.includes(id) ? layoutInputs : undefined, idea: imageIdea });
      } else {
        const source = frame ? [frame] : refs.slice(0, 1);
        const clip = step(
          id,
          "video",
          id === film ? "广告短片" : name,
          id === film
            ? "按分镜顺序完成 " + duration + " 秒 " + filmRatio(request) + " 广告，保持首帧与商品一致。"
            : instruction,
          [visual, ...source, ...(script ? [script] : [])],
          true,
          id === film ? filmRatio(request) : (ids.length === 1 && ratio) || output.aspectRatio || "9:16",
          { expectedRatio: id === film ? filmRatio(request) : undefined },
        );
        if (mode === "live") reviewFilm(id, clip, script);
      }
    }
  }
  if (steps.length > 80) throw Error("步骤过多，请分开制作");
  if (!steps.some((s) => s.deliver)) throw Error("未找到交付物，请具体说明所需成品");
  if (print && !steps.some((s) => s.deliver && s.formats?.includes("PDF")))
    throw Error("PDF 校样需要图片交付物。文字稿请在自选节点中导出 PDF");
  const director: DirectorPlan = {
    request,
    brief,
    steps,
    cut,
    print,
    manifest: deliveryList(steps, nodes),
    mode,
    strategy,
    title:
      onlyText(request) && productName
        ? productName + (request.includes("小红书") ? " · 小红书文案" : " · 文字稿")
        : title,
    price: offer?.display ?? "",
    offer,
    productKey,
    productName,
    facts,
    choice,
    design: variant ? { ...design, variant } : design,
    startedAt: new Date().toISOString(),
    planningNote: filmPlan?.reason,
    budget: budget ?? cost(steps),
    spent: 0,
    retries: {},
  };
  return { nodes, edges, director };
}

export function chosenDirection(p: CanvasProject) {
  const revision = p.director?.revisions?.filter((r) => r.scope === "direction").at(-1);
  const step = revision
    ? p.director?.steps.find((s) => s.id === revision.id)
    : p.director?.steps.find(
        (s) => s.purpose === "judge" || (s.skill === "aesthetic-direction" && !s.purpose),
      );
  if (!step || ![p.director!.brief, ...step.inputs].every((id) => p.nodes.some((n) => n.id === id))) return;
  return completed(p, step) ? node(p, step.id).data.content : undefined;
}

export function verifyPlan(p: CanvasProject) {
  const d = p.director;
  if (
    !d ||
    (d.manualRevision !== undefined && typeof d.manualRevision !== "boolean") ||
    (d.edition !== undefined && (!Number.isSafeInteger(d.edition) || d.edition < 1)) ||
    !Array.isArray(d.steps) ||
    !d.steps.length ||
    d.steps.length > 80 ||
    !["preview", "live"].includes(d.mode) ||
    !["auto", "confirm", "step"].includes(d.strategy) ||
    (d.planningNote !== undefined && typeof d.planningNote !== "string") ||
    typeof d.request !== "string" ||
    typeof d.title !== "string" ||
    typeof d.price !== "string" ||
    (d.repairs !== undefined &&
      (!Array.isArray(d.repairs) ||
        d.repairs.length > 160 ||
        d.repairs.some(
          (r) =>
            !r ||
            typeof r.target !== "string" ||
            !d.steps.some((s) => s.id === r.target) ||
            typeof r.reason !== "string" ||
            r.reason.length > 1200 ||
            !Number.isSafeInteger(r.credits) ||
            r.credits < 0,
        ))) ||
    !d.retries ||
    typeof d.retries !== "object" ||
    Object.values(d.retries).some((n) => !Number.isInteger(n) || n < 0 || n > 2) ||
    ![d.budget, d.spent].every((n) => Number.isSafeInteger(n) && n >= 0)
  )
    throw Error("项目计划无效");
  if (
    (onlyText(d.request) && d.steps.some((s) => mediaCost(s.action))) ||
    (noFilm(d.request) && d.steps.some((s) => s.action === "video")) ||
    (noImages(d.request) && d.steps.some((s) => s.action === "image" && s.shot === undefined))
  )
    throw Error("制作步骤与明确排除的媒介冲突，请重新规划");
  if (
    (d.qualityReports !== undefined && !Array.isArray(d.qualityReports)) ||
    (d.outcomes !== undefined && !Array.isArray(d.outcomes)) ||
    (d.choice !== undefined && !creativeDirections.some((direction) => direction.id === d.choice)) ||
    (d.facts !== undefined &&
      (!d.facts ||
        [d.facts.verified, d.facts.pending, d.facts.forbidden, d.facts.audience].some(
          (x) => typeof x !== "string" || x.length > 4000,
        )))
  )
    throw Error("项目验收或资料记录无效");
  d.qualityReports?.forEach(validateReview);
  d.outcomes?.forEach(validateOutcome);
  if (d.offer && (d.offer.display !== d.price || (d.offer.hidden && d.price)))
    throw Error("价签与确认金额不一致，请重新校样");
  const seen = new Set(
    p.nodes.filter((n) => n.data.nodeType === "upload" || n.id === d.brief).map((n) => n.id),
  );
  if (
    !seen.has(d.brief) ||
    p.nodes.find((n) => n.id === d.brief)?.data.nodeType !== "text" ||
    new Set(p.nodes.map((n) => n.id)).size !== p.nodes.length
  )
    throw Error("项目简报或节点编号异常");
  for (const s of d.steps) {
    const node = p.nodes.find((n) => n.id === s.id);
    const links = p.edges.filter((e) => e.target === s.id).map((e) => e.source);
    const type = {
      write: "text",
      check: "text",
      image: "image",
      video: "video",
      layout: "image-editor",
      assemble: "video-compose",
    }[s.action];
    if (
      typeof type !== "string" ||
      !node ||
      type !== node.data.nodeType ||
      seen.has(s.id) ||
      !skills.has(s.skill) ||
      typeof s.instruction !== "string" ||
      typeof s.deliver !== "boolean" ||
      ((s.width !== undefined || s.height !== undefined) &&
        (![s.width, s.height].every((n) => Number.isSafeInteger(n) && n! >= 64 && n! <= 4096) ||
          !s.expectedRatio ||
          s.width! * Number(s.expectedRatio.split(":")[1]) !==
            s.height! * Number(s.expectedRatio.split(":")[0]))) ||
      (s.formats !== undefined &&
        (!Array.isArray(s.formats) ||
          !s.formats.length ||
          s.formats.some((f) => !isImageFormat(f)) ||
          (s.formats.includes("PDF") && (!s.deliver || !["layout", "image"].includes(s.action))))) ||
      (node.data.directorRepair !== undefined &&
        (s.action !== "check" ||
          typeof node.data.directorRepair !== "string" ||
          node.data.directorRepair.length > 8000)) ||
      (s.layoutPriority !== undefined &&
        (s.action !== "layout" || !["title-first", "price-first"].includes(s.layoutPriority))) ||
      (s.expectedRatio !== undefined &&
        (!ratios.includes(s.expectedRatio) ||
          (s.action !== "layout" && s.expectedRatio !== node.data.aspectRatio))) ||
      (s.purpose !== undefined &&
        (s.purpose === "film" || s.purpose === "copy"
          ? s.action !== "check" || d.mode !== "live"
          : s.action !== "write" ||
            !["concept", "judge", "script", "revision", "guide"].includes(s.purpose))) ||
      (!d.cut && (s.action === "assemble" || s.purpose === "script" || s.shot !== undefined)) ||
      !Array.isArray(s.inputs) ||
      new Set(s.inputs).size !== s.inputs.length ||
      s.inputs.length !== links.length ||
      !s.inputs.every((i) => seen.has(i) && links.includes(i))
    )
      throw Error("计划节点或依赖已改变，请还原连线或重新规划");
    seen.add(s.id);
  }
  const pdf = d.steps.some((s) => s.formats?.includes("PDF"));
  if (
    pdf !== (d.print !== undefined) ||
    (pdf &&
      (!d.print ||
        !["native", "A3", "A4"].includes(d.print.paper) ||
        d.print.margin !== (d.print.paper === "native" ? 0 : 5) ||
        (d.steps.some((s) => s.action === "image") && d.print.paper !== printSettings(d.request).paper)))
  )
    throw Error("PDF 校样纸张或边距与计划不符，请重新规划");
  const guides = d.steps.filter((s) => s.purpose === "guide");
  if (
    guides.length > 3 ||
    guides.some((s, i) => s.deliver || s.inputs[0] !== (i ? guides[i - 1].id : d.brief))
  )
    throw Error("专项策划顺序无效");
  const changes = d.revisions ?? [];
  if (
    !Array.isArray(changes) ||
    changes.length > 2 ||
    changes.length !== d.steps.filter((s) => s.purpose === "revision").length ||
    new Set(changes.map((r) => r?.id)).size !== changes.length ||
    changes.some(
      (r) =>
        !r ||
        !["direction", "visual", "storyboard", "copy"].includes(r.scope) ||
        typeof r.reason !== "string" ||
        r.reason.length > 1200 ||
        !Number.isSafeInteger(r.credits) ||
        r.credits < 0 ||
        !Number.isInteger(r.affected) ||
        r.affected < 1 ||
        !d.steps.some((s) => s.id === r.id && s.purpose === "revision" && s.inputs.length > 0) ||
        (r.seconds !== undefined &&
          (!Array.isArray(r.seconds) || r.seconds.some((n) => !Number.isInteger(n) || n < 1 || n > 10))),
    )
  )
    throw Error("重新规划记录无效");
  for (const check of d.steps.filter((s) => s.purpose === "copy")) {
    if (!d.steps.some((s) => s.id === check.inputs[0] && s.action === "write" && s.deliver))
      throw Error("文稿验收对象无效");
  }
  for (const review of d.steps.filter((s) => s.purpose === "film")) {
    const source = d.steps.find((s) => s.id === review.inputs[0]);
    if (
      !source?.deliver ||
      !(source.action === "assemble" || source.action === "video") ||
      (source.action === "assemble" && review.inputs[1] !== source.inputs[0])
    )
      throw Error("成片验收缺少正确的视频或脚本");
  }
  const candidates = d.steps.filter((s) => s.purpose === "concept");
  const judges = d.steps.filter((s) => s.purpose === "judge");
  const ballot = judges[0]?.inputs ?? [];
  const photo = p.nodes.find((n) => n.id === ballot[creativeDirections.length])?.data;
  if (
    (candidates.length || judges.length) &&
    (candidates.length !== creativeDirections.length ||
      judges.length !== 1 ||
      (ballot.length !== candidates.length &&
        (ballot.length !== candidates.length + 1 ||
          photo?.nodeType !== "upload" ||
          photo.referenceRole !== "商品外观" ||
          !candidates.every((s) => s.inputs.includes(ballot[candidates.length])))) ||
      candidates.some((s, i) => ballot[i] !== s.id))
  )
    throw Error("比稿方案或顺序不符，请重新规划");
  if (d.cut) {
    const { seconds, ratio, narration, captions, music } = d.cut;
    filmDimensions(ratio, d.cut.width, d.cut.height);
    if (
      !Array.isArray(seconds) ||
      !seconds.length ||
      seconds.length > 12 ||
      seconds.some((n) => !Number.isInteger(n) || n < 1 || n > 10) ||
      !ratios.includes(ratio) ||
      ![narration, captions, music].every((v) => typeof v === "boolean")
    )
      throw Error("镜头时长、画幅或音轨设置无效");
    const scripts = d.steps.filter((s) => s.purpose === "script");
    const parts = d.steps.filter((s) => s.shot !== undefined);
    const clips = parts.filter((s) => s.action === "video");
    const frames = parts.filter((s) => s.action === "image");
    const edits = d.steps.filter((s) => s.action === "assemble");
    if (
      scripts.length !== 1 ||
      parts.length !== 2 * seconds.length ||
      frames.length !== seconds.length ||
      clips.length !== seconds.length ||
      parts.some((s) => s.expectedRatio !== ratio || !s.inputs.includes(scripts[0].id)) ||
      clips.some(
        (s, i) =>
          s.shot !== i ||
          frames[i].shot !== i ||
          !s.inputs.includes(frames[i].id) ||
          node(p, s.id).data.duration !== seconds[i] + "s",
      ) ||
      edits.length !== (d.mode === "live" ? 1 : 0) ||
      edits.some(
        (s) =>
          !s.deliver ||
          s.expectedRatio !== ratio ||
          s.inputs.length !== clips.length + 1 ||
          s.inputs[0] !== scripts[0].id ||
          clips.some((c, i) => s.inputs[i + 1] !== c.id) ||
          node(p, s.id).data.duration !== seconds.reduce((a, b) => a + b, 0) + "s",
      )
    )
      throw Error("脚本、镜头或合片信息与计划不符，请重新规划");
  }
  if (d.manifest !== undefined || d.cut || d.steps.some((s) => s.expectedRatio || s.purpose)) {
    const deliver = d.steps.filter((s) => s.deliver);
    if (
      !deliver.length ||
      !Array.isArray(d.manifest) ||
      d.manifest.length !== deliver.length ||
      d.manifest.some((m, i) => {
        const data = node(p, deliver[i].id).data;
        return (
          !m ||
          m.id !== deliver[i].id ||
          m.ratio !== deliver[i].expectedRatio ||
          m.width !== deliver[i].width ||
          m.height !== deliver[i].height ||
          JSON.stringify(m.formats) !== JSON.stringify(deliver[i].formats) ||
          typeof m.name !== "string" ||
          m.seconds !== (data.duration ? parseInt(data.duration) : undefined)
        );
      })
    )
      throw Error("交付清单与实际步骤不一致，请重新规划");
  }
  return d;
}

const node = (p: CanvasProject, id: string) => p.nodes.find((n) => n.id === id)!;
function hasResult(n: StudioNode, mode: DirectorPlan["mode"]) {
  const d = n.data;
  if (d.status !== "done") return false;
  if (d.nodeType === "text") return Boolean(d.content?.trim());
  return Boolean(
    d.outputUrl &&
    d.outputMediaType ===
      ((d.nodeType === "video" || d.nodeType === "video-compose") && mode === "live" ? "video" : "image"),
  );
}
export function signature(p: CanvasProject, s: DirectorStep) {
  const d = p.director!,
    n = node(p, s.id);
  const inputs = [...new Set([d.brief, ...s.inputs])].map((id) => {
    const v = node(p, id).data;
    let content = v.content;
    // Only the visual is sent to a shot's image/video provider.
    if (
      d.startedAt &&
      s.shot !== undefined &&
      content &&
      d.steps.some((i) => i.id === id && i.purpose === "script")
    ) {
      try {
        content = JSON.parse(content)[s.shot].visual;
      } catch {
        /* incomplete draft */
      }
    }
    return [content, mediaStamp(v), v.referenceRole];
  });
  return sourceStamp(
    JSON.stringify([
      d.mode,
      inputs,
      n.data.prompt,
      n.data.model,
      n.data.duration,
      n.data.aspectRatio,
      n.data.quality,
      s.action === "layout" ? [d.title, d.price, d.priceFirst] : null,
      ...(d.cut &&
      (!d.planningNote ||
        s.shot !== undefined ||
        s.purpose === "script" ||
        s.purpose === "film" ||
        s.action === "assemble")
        ? [d.cut]
        : []),
      ...(s.purpose ? [s.purpose] : []),
      ...(s.purpose === "judge" && d.choice ? [d.choice] : []),
      ...(s.layoutPriority ? [s.layoutPriority] : []),
      ...(s.shot !== undefined ? [s.shot] : []),
      ...(s.expectedRatio ? [s.expectedRatio] : []),
      ...(s.width ? [s.width, s.height] : []),
      ...(s.action === "layout" && d.design ? [d.design] : []),
      ...(s.action === "assemble" && n.data.timeline ? [n.data.timeline] : []),
    ]),
  );
}
export function completed(p: CanvasProject, s: DirectorStep) {
  const n = node(p, s.id);
  return !!n && hasResult(n, p.director!.mode) && n.data.inputStamp === signature(p, s);
}

// A price change can be derived entirely from a completed editable poster.
// Keep the old project intact and carry only its clean base into the new one.
// Keep malformed price edits in the local flow, away from paid production.
const priceEdit = (text: string) => ungroupAmounts(text).normalize("NFKC").replace(/\s+/g, "");
const priceTarget = /(?:改价|换价|改|调整?|换)(?:成|为|到|至|是)?¥?(\d+(?:\.\d+)?)/g;
export function isPriceRevision(request: string) {
  const t = priceEdit(request);
  if (/另做|重新设计|(?:和|以及|再做|还要|并制作).{0,10}(?:主图|视频|图文|海报)/.test(t)) return false;
  return /改价|换价|(?:价格|售价|价签|金额|定价)[^,。;]{0,28}?(?:改|调整?|换)(?:成|为|到|至|是|[¥$\d-])/.test(
    t,
  );
}
export function revisedPrice(request: string) {
  if (!isPriceRevision(request)) return;
  const text = priceEdit(request);
  const changes = [...text.matchAll(priceTarget)];
  if (changes.length !== 1 || !/^\d{1,10}(?:\.\d{1,2})?$/.test(changes[0][1])) return;
  const target = changes[0];
  const before = text.slice(0, target.index);
  if (/(?:不(?:要|用|需要|必)?|别|无需|禁止)[^,。;]{0,18}$/.test(before) || /保持原价|价格不变/.test(text))
    return;
  const rest = text.slice(target.index! + target[0].length);
  if (
    !/^(?:元|块|人民币|[,;。!？?]|\.(?!\d)|$)/.test(rest) ||
    /^(?:元|块)\d/.test(rest) ||
    /^(?:元|块)?(?:或(?:者)?|到|至|和|、|[,~\-/.+])¥?\d(?!\d*:)/.test(rest) ||
    /(?:¥\d|\d+(?:\.\d+)?(?:元|块|角|毛|分(?!钟))|(?:或|或者)\d)/.test(rest)
  )
    return;
  return target[1];
}
export function pricePlan(request: string, projects: CanvasProject[], memoryId: string, sku?: string) {
  const price = revisedPrice(request);
  if (!price || !/^\d{1,10}(?:\.\d{1,2})?$/.test(price))
    throw Error("请只填写一个明确的新价格，最多两位小数，例如只把价格改为 25 元");
  const t = priceEdit(request);
  // A product can appear on either side of “海报”. Preserve every constraint,
  // including a trailing SKU, even when just one previous project is available.
  const skuToken = /SKU[:#]?([A-Z0-9][A-Z0-9._-]*)/gi;
  const keys = Array.from(t.matchAll(skuToken), (m) => m[1]);
  const prior: string[] = [];
  const subjects = t
    .slice(0, t.search(priceTarget))
    .replace(skuToken, "")
    .replace(/所有的?|全部|各个|每张|\d+:\d+/g, "")
    .replace(
      /(?:(?:从|由|原价)¥?|¥)(\d+(?:\.\d+)?)(?:元|块)?|(\d+(?:\.\d+)?)(?:元|块)/g,
      (_, tagged, amount) => {
        prior.push(tagged ?? amount);
        return "";
      },
    )
    .split(/海报(?:上|中|里)?|价签|价格|售价|定价|金额|[,;。]/)
    .map((s) => s.replace(/^(?:请|帮我|只|给|为|把|将|这张|原来|上次|之前|原|的)+/, "").replace(/的$/, ""))
    .filter(Boolean);
  const matches = projects.filter((p) => {
    const d = p.director;
    if (p.deleted || !d || (memoryId && p.id !== memoryId) || (sku && d.productKey !== sku)) return false;
    if (keys.some((key) => key !== d.productKey)) return false;
    const names = [d.productName || d.title, d.productKey].filter(Boolean).map((name) => priceEdit(name!));
    if (subjects.some((subject) => !names.includes(subject))) return false;
    if (prior.some((value) => !d.price || Number(value) !== Number(d.price))) return false;
    return d.steps.some((s) => s.action === "layout" && completed(p, s));
  });
  if (matches.length !== 1) throw Error("商品、原价或来源不匹配，请核对 SKU 并选择唯一的原海报项目");
  const p = matches[0],
    old = verifyPlan(p);
  const ratiosWanted: string[] = t.match(/\d+:\d+/g) ?? [];
  const layouts = old.steps.filter(
    (s) => s.action === "layout" && (!ratiosWanted.length || ratiosWanted.includes(s.expectedRatio ?? "")),
  );
  if (!layouts.length || ratiosWanted.some((r) => !layouts.some((s) => s.expectedRatio === r)))
    throw Error("原海报中没有对应画幅");
  if (old.steps.some((s) => s.deliver && s.action !== "layout") && !/海报/.test(request))
    throw Error("此项目含其他交付物，请到原作品中核对所有受影响的图文与短片，或指定只改海报");
  const nodes: StudioNode[] = [],
    edges: StudioEdge[] = [],
    steps: DirectorStep[] = [];
  const { add, step } = stepBuilder(nodes, edges, steps, false);
  const sources = layouts.map((layout, i) => {
    const art = node(p, layout.id).data.artwork;
    const base = posterBaseUrl(p, layout);
    if (!completed(p, layout) || !base || !art) throw Error("原海报尚未完成或底图已修改，请重新校样");
    const source = add({
      label: "沿用底图 " + (i + 1),
      nodeType: "upload",
      status: "done",
      outputMediaType: "image",
      outputUrl: base,
    });
    const priority = art.layout.layers.some(
      (l) => l.kind === "text" && l.text.startsWith("¥") && (l.priority ?? l.x < 0.5),
    );
    return { source, priority };
  });
  const brief = add({ label: "改价简报", nodeType: "text", status: "done", content: request });
  layouts.forEach((layout, i) => {
    const { source, priority } = sources[i];
    step(
      "editable-type-layout",
      "layout",
      "改价海报" + (layouts.length > 1 ? " " + (i + 1) : ""),
      "保留底图与标题，仅更新价签",
      [source, brief],
      true,
      undefined,
      {
        expectedRatio: layout.expectedRatio,
        width: layout.width,
        height: layout.height,
        formats: layout.formats,
      },
    );
    steps.at(-1)!.layoutPriority = priority ? "price-first" : "title-first";
  });
  const director: DirectorPlan = {
    request,
    mode: old.mode,
    edition: (old.edition ?? 1) + 1,
    strategy: "auto",
    title: updateAmount(old.title, old.price, price),
    price,
    offer: changeOffer(old.offer, old.price, price),
    print: steps.some((s) => s.formats?.includes("PDF")) ? old.print : undefined,
    productKey: old.productKey,
    productName: old.productName,
    design: changeDesign(old.design, old.price, price),
    facts: old.facts,
    startedAt: new Date().toISOString(),
    brief,
    budget: 0,
    spent: 0,
    retries: {},
    steps,
    manifest: deliveryList(steps, nodes),
  };
  return { nodes, edges, director, brandKitId: p.brandKitId ?? null };
}
