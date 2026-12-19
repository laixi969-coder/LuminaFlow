import { nativeSeconds, planFilm, imageOrders, compareIdeas, onlyText, ratios, type Cut } from "./brief";
import { visualLayout } from "@/data/designReviewSkills";
import { graphicBrief } from "@/data/visualLayout";
import { sourceStamp } from "@/lib/artwork/layout";
import type { BrandKit, CanvasProject, StudioNode, StudioEdge } from "@/types/studio";
import { getWorkflow, previewLayout } from "@/lib/skills/workflow";
import type { InputImage } from "@/lib/skills/references";
import { production, readGuides, readSelection, skills, isReviewOnly } from "./routing";

export type DirectorStep = {
  id: string;
  skill: string;
  action: "write" | "image" | "video" | "layout" | "check" | "assemble";
  purpose?: "concept" | "judge" | "script" | "film" | "revision" | "copy" | "guide";
  shot?: number;
  layoutPriority?: "title-first" | "price-first";
  expectedRatio?: string;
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
export type DirectorPlan = {
  edition?: number;
  manualRevision?: boolean;
  request: string;
  mode: "preview" | "live";
  strategy: "auto" | "confirm" | "step";
  brief: string;
  steps: DirectorStep[];
  cut?: Cut;
  planningNote?: string;
  revisions?: Revision[];
  manifest?: Array<{ id: string; name: string; ratio?: string; seconds?: number }>;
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
export const initialTitle = (request: string) =>
  (
    request.match(/[「“《]([^」”》]{1,38})[」”》]/)?.[1] ||
    request.match(/(?:为|给)(?:一款)?(.{2,24}?)(?:做|制作|设计|拍摄|出一|规划|打造)/)?.[1] ||
    request
      .split(/[，。；,]/)[0]
      .replace(/^(请|帮我|设计|制作|做|一张|一款|一套|一个)+/g, "")
      .slice(0, 18) ||
    "新品上市"
  )
    .replace(/(?:售价|定价)?[¥￥]?\s*\d+(?:\.\d+)?\s*元(?:的)?/g, "")
    .trim();
export const extractPrice = (text: string) =>
  text.match(/(?:[¥￥]|(?:售价|定价|价格|价签)\s*[:：为]?\s*)(\d+(?:\.\d+)?)/)?.[1] ??
  text.match(/(\d+(?:\.\d+)?)\s*元/)?.[1] ??
  "";

type Inputs = {
  request: string;
  selection: string[];
  references?: InputImage[];
  brand?: BrandKit | null;
  preference?: string;
  product?: string;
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
  if (onlyText(request)) return "";
  const orders = imageOrders(request);
  const parts = orders.map((x) => x.count + " 张 " + x.ratio + " " + x.name);
  if (!parts.length && !planFilm(request) && !compareIdeas(request) && !(live && selection.some(id=>production.includes(id)))) return "";
  const d = makePlan({
    request,
    selection,
    mode: live ? "live" : "preview",
    strategy: "auto",
    budget,
  }).director;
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
    const images=d.steps.filter(s=>s.action==="image"), videos=d.steps.filter(s=>s.action==="video");
    parts.push("本地预计 " + credits + " 媒体积分（"+[images.length&&images.length+" 张图 "+cost(images)+" 分",videos.length&&videos.length+" 段视频 "+cost(videos)+" 分"].filter(Boolean).join("，")+"）");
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
        seconds: data.duration ? parseInt(data.duration) : undefined,
      };
    });
}

export function scriptInstruction(shots: number[]) {
  return (
    "按顺序写 " +
    shots.length +
    " 镜，时长分别为 " +
    shots.join("、") +
    " 秒。每镜包括画面、运镜和一句简短口播，保持商品和人物一致。"
  );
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
    options: Pick<DirectorStep, "purpose" | "shot" | "expectedRatio"> & { seconds?: number } = {},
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
    });
    return id;
  }
  function review(target: string, name: string, refs: string[], options: { anchor?: string; layout?: string[] } = {}) {
    const { anchor, layout } = options;
    const original = refs.find((id) => nodes.find((n) => n.id === id)?.data.referenceRole === "商品外观");
    const checks = [
      ...(original ? ["sku-check"] : []),
      ...(brand ? ["brand-check"] : []),
      layout ? visualLayout.id : "critique-composition",
    ];
    for (const check of checks) {
      const label = check === visualLayout.id ? "排版验收" : checks.length === 1 ? "验收" : skills.get(check)!.name;
      const controls = [
        ...new Set([original, anchor, ...refs].filter((v): v is string => !!v && v !== target)),
      ].slice(0, 3);
      step(
        check,
        "check",
        name + " · " + label,
        [
          "图 1 是待评稿，其他图仅作对照。",
          skills.get(check)!.description,
          check === visualLayout.id && "对照上游视觉方案和字阶决策核查实际画面，不把意向当成证据。在 reason 中给出区域、证据和最小改动。独立文字层只能切换标题和价格优先级，其他文字层问题转人工。",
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
      request,
      product,
      brand &&
        !memory &&
        brandMemory &&
        "品牌记忆（仅沿用视觉风格，以本次商品、价格和要求为准） " + brandMemory.slice(0, 400),
      brand &&
        [
          "品牌",
          brand.name,
          brand.primaryColor,
          brand.secondaryColor,
          brand.fontFamily,
          brand.toneOfVoice,
          brand.forbiddenRules && "禁忌 " + brand.forbiddenRules,
          ...(brand.rules ?? []).map((r) => r.text),
        ]
          .filter(Boolean)
          .join(" · "),
      preference && "创作偏好 " + preference,
      memory && "沿用方向 " + memory.slice(0, 1000),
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
  const layoutSkills = ids.filter(id => {
    const skill = skills.get(id)!;
    return getWorkflow(skill).deliverables.some(d =>
      d.nodeType === "image" && graphicBrief.test(skill.name + " " + d.name),
    );
  });
  const layoutAdvice = mode === "preview" && (layoutSkills.length || ids.includes(visualLayout.id))
    ? previewLayout(request, brand, [preference, memory || (brand && brandMemory)].filter(Boolean).join("\n"))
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
      const candidates = ["结构秩序与产品识别", "情绪叙事与使用场景", "东方留白与材质细节"].map((theme, i) =>
        step(
          "aesthetic-direction",
          "write",
          "方案 " + String.fromCharCode(65 + i) + " · " + theme,
          "只设计一个方向，以" + theme + "为出发点，说明核心创意、镜头、光色、品牌识别与局限，120 字内。",
          [source, ...refs],
          false,
          undefined,
          { purpose: "concept" },
        ),
      );
      direction = step(
        "creative-brainstorm",
        "write",
        "比稿决策",
        "按品牌匹配、渠道可读性、执行风险比较三案，选出一个最优方案。",
        candidates,
        false,
        undefined,
        { purpose: "judge" },
      );
    } else
      direction = step(
        "aesthetic-direction",
        "write",
        "创意方向",
        "确定统一的创意概念、主体、构图、光色和禁忌，控制在 200 字内。",
        [source, ...refs],
      );
    visual = step(
      "visual-prompt-studio",
      "write",
      "视觉提示词",
      [
        "将已确定方向改写为一段各渠道共用的画面指令，保留商品和品牌约束。",
        layoutSkills.length && "对平面稿应用视觉排版诊断。沿用选定的审美方向和专项策划中的硬约束，交代阅读顺序、构图轴、净空和保留项，只写选定的画面指令。",
        layoutSkills.length && layoutAdvice,
        layoutSkills.includes("poster-production") && !/无字|纯图|不加字/.test(request) &&
          "可编辑海报只做无字底图，上方 20% 留给独立标题和价签。",
      ].filter(Boolean).join(" "),
      [direction, ...(layoutSkills.length ? specialists : []), ...refs],
    );
  }
  const ratio = request.match(/(?:^|\D)(1:1|3:4|4:3|9:16|16:9)(?!\d)/)?.[1];
  const orders = creative ? imageOrders(request) : [];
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
  const ordered = !creative && ids.includes(visualLayout.id)
    ? [...ids.filter(id => id !== visualLayout.id), visualLayout.id]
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
        scriptInstruction(shots),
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
          { seconds: total, expectedRatio: cut.ratio },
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
          ? "直接写可发布的标题、正文、话题标签。避免编造使用经历。"
          : textOnly
            ? "按原始需求直接交付文字稿，不调用媒体。"
            : instruction;
        const inputs = creative
          ? [direction, ...(script ? [script] : []), ...(frame ? [frame] : refs)]
          : [brief, ...refs, ...(id === visualLayout.id ? reviews : [])];
        const directions = id === visualLayout.id
          ? [layoutAdvice, "按项目简报和待审稿给出视觉排版优化单，沿用上游核算和已确认的约束。"].filter(Boolean).join("\n")
          : task;
        const t = step(id, "write", title, directions, inputs, true);
        if (!creative) reviews.push(t);
        if (!creative || copy) checkCopy(id, t);
        if (!frame) script = t;
        continue;
      }
      if (nodeType === "image") {
        const specificRatio = groups.length ? output.aspectRatio : undefined;
        const prompt = posterLayers
          ? "只生成无字底图，上方 20% 留空，商品与标识不得进入该区域，标题、金额和其他文案由后续步骤叠加。"
          : [instruction, flow.steps[0], flow.checks.join("。")].filter(Boolean).join("。");
        const sources = output.usePreviousImage && frame ? [frame] : refs;
        frame = step(
          id,
          "image",
          posterLayers ? (outputs.length > 1 ? name + " · 底图" : "海报底图") : name,
          posterLayers && outputs.length > 1 ? prompt + " " + instruction : prompt,
          [visual, ...sources, ...(script ? [script] : [])],
          !posterLayers,
          specificRatio || (ids.length === 1 && ratio) || output.aspectRatio || "3:4",
          { expectedRatio: specificRatio },
        );
        let target = frame;
        const layoutInputs = [visual];
        if (posterLayers) {
          const type = step(
            "cjk-typesetting",
            "write",
            "标题与价签校样",
            "沿用视觉提示词中的阅读顺序，在上方 20% 预留带内安排标题和价签。不得改价或增加文案。第一行只写「标题优先」或「价格优先」，其余说明另起一行。",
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
            { expectedRatio: specificRatio },
          );
        }
        review(target, name, refs, { layout: layoutSkills.includes(id) ? layoutInputs : undefined });
      } else {
        const source = frame ? [frame] : refs.slice(0, 1);
        const clip = step(
          id,
          "video",
          id === film ? "广告短片" : name,
          id === film ? "按分镜顺序完成 " + duration + " 秒竖屏广告，保持首帧与商品一致。" : instruction,
          [visual, ...source, ...(script ? [script] : [])],
          true,
          (ids.length === 1 && ratio) || output.aspectRatio || "9:16",
        );
        if (mode === "live") reviewFilm(id, clip, script);
      }
    }
  }
  if (steps.length > 80) throw Error("步骤过多，请分开制作");
  if (!steps.some((s) => s.deliver)) throw Error("未找到交付物，请具体说明所需成品");
  const director: DirectorPlan = {
    request,
    brief,
    steps,
    cut,
    manifest: deliveryList(steps, nodes),
    mode,
    strategy,
    title: initialTitle(request),
    price: extractPrice(request),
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
  if (
    (candidates.length || judges.length) &&
    (candidates.length !== 3 ||
      judges.length !== 1 ||
      judges[0].inputs.length !== 3 ||
      candidates.some((s, i) => judges[0].inputs[i] !== s.id))
  )
    throw Error("比稿方案或顺序不符，请重新规划");
  if (d.cut) {
    const { seconds, ratio, narration, captions, music } = d.cut;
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
// Canvas selection and movement leave the immutable data object unchanged.
const stamps = new WeakMap<StudioNode["data"], string>();
function mediaStamp(data: StudioNode["data"]) {
  if (!data.outputUrl) return;
  let hash = stamps.get(data);
  if (!hash) {
    hash = sourceStamp(data.outputUrl);
    stamps.set(data, hash);
  }
  return hash;
}
export function signature(p: CanvasProject, s: DirectorStep) {
  const d = p.director!,
    n = node(p, s.id);
  const inputs = [...new Set([d.brief, ...s.inputs])]
    .map((id) => node(p, id).data)
    .map((v) => [v.content, mediaStamp(v), v.referenceRole]);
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
      ...(s.layoutPriority ? [s.layoutPriority] : []),
      ...(s.shot !== undefined ? [s.shot] : []),
      ...(s.expectedRatio ? [s.expectedRatio] : []),
    ]),
  );
}
export function completed(p: CanvasProject, s: DirectorStep) {
  const n = node(p, s.id);
  return !!n && hasResult(n, p.director!.mode) && n.data.inputStamp === signature(p, s);
}

// A price change can be derived entirely from a completed editable poster.
// Keep the old project intact and carry only its clean base into the new one.
export function revisedPrice(request: string) {
  if (/另做|重新设计|(?:和|以及|再做|还要|并制作).{0,10}(?:主图|视频|图文|海报)/.test(request)) return;
  if (!/改价|换价|(?:价格|售价|价签|金额|定价).{0,28}(?:改|调|换)/.test(request)) return;
  return request.match(
    /(?:改价|换价|改|调|换)(?:成|为|到|至|是)?\s*[¥￥]?\s*(\d+(?:\.\d{1,2})?)(?![\d.])\s*元?/,
  )?.[1];
}
export function pricePlan(request: string, projects: CanvasProject[], memoryId: string) {
  const price = revisedPrice(request);
  if (!price) throw Error("请提供新价格，例如只把价格改为 25 元");
  const available = projects.filter(
    (p) => !p.deleted && p.director?.steps.some((s) => s.action === "layout" && completed(p, s)),
  );
  const matches = available.filter((p) =>
    memoryId ? p.id === memoryId : request.includes(p.director!.title),
  );
  const p =
    matches.length === 1 ? matches[0] : !memoryId && available.length === 1 ? available[0] : undefined;
  if (!p) throw Error("请从「创意方向」选择已完成的可编辑海报，或在原项目中修改价签");
  const old = verifyPlan(p);
  const layout = old.steps.find((s) => s.action === "layout")!;
  const original = node(p, layout.id).data.artwork;
  const base = node(p, layout.inputs[0]).data.outputUrl;
  if (!base || !original || original.sourceStamp !== sourceStamp(base))
    throw Error("原海报底图已修改，请重新校样");
  const source = crypto.randomUUID(),
    brief = crypto.randomUUID(),
    id = crypto.randomUUID();
  const instruction = "保留原始底图与标题，仅更新价签";
  const nodes: StudioNode[] = [
    {
      id: source,
      type: "studioNode",
      position: { x: 40, y: 60 },
      data: {
        label: "沿用底图",
        nodeType: "upload",
        status: "done",
        outputMediaType: "image",
        outputUrl: base,
      },
    },
    {
      id: brief,
      type: "studioNode",
      position: { x: 40, y: 520 },
      data: { label: "改价简报", nodeType: "text", status: "done", content: request },
    },
    {
      id,
      type: "studioNode",
      position: { x: 465, y: 140 },
      data: { label: "改价海报", nodeType: "image-editor", status: "idle" },
    },
  ];
  const inputs = [source, brief],
    edges = inputs.map((source) => ({ id: source + "-" + id, source, target: id }));
  const director: DirectorPlan = {
    request,
    mode: old.mode,
    edition: (old.edition ?? 1) + 1,
    strategy: "auto",
    title: old.title,
    price,
    priceFirst:
      old.priceFirst ||
      original.layout.layers.some((l) => l.kind === "text" && l.text.startsWith("¥") && l.x < 0.5),
    brief,
    budget: 0,
    spent: 0,
    retries: {},
    steps: [{ id, skill: "editable-type-layout", action: "layout", instruction, deliver: true, inputs }],
  };
  return { nodes, edges, director, brandKitId: p.brandKitId ?? null };
}
