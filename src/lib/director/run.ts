import { isReviewOnly } from "./routing";
import { VISUAL_IDEAS, withVisualIdea } from "@/data/visualCraft";
import { stripOffer } from "./commerce";
import {
  readConcept,
  ballotFormat,
  conceptFormat,
  conceptVisual,
  contrastBrief,
  decisionNote,
} from "./concepts";
import { addFeedProof, visualAssessment, visualReviewBrief } from "./visualReview";
import { skuFindings, concreteEvidence } from "./quality";
import { dependentIds, invalidate, revise, applyRevision } from "./revision";
import type { CanvasProject, StudioNode, StudioNodeData } from "@/types/studio";
import { useStudioStore as store } from "@/store/useStudioStore";
import { flushStudioStorage } from "@/store/studioStorage";
import { operationHeaders } from "@/lib/operations/activity";
import { refreshTask, submissionNotice } from "@/lib/api/taskProgress";
import {
  inputImages,
  productReference,
  referenceInstructions,
  referenceLimit,
  requireSupportedImages,
} from "@/lib/skills/references";
import { layoutMeasurements } from "@/lib/skills/designMeasurements";
import { reviewImages } from "@/lib/skills/referenceStyle";
import { loadImage } from "@/lib/artwork/layout";
import { posterSpaceHint } from "@/lib/artwork/poster";
import { ShortClipError } from "@/lib/remake/proof";
import { assembleCut, shots, modelJSON, previewShots, requireCutAudio } from "./film";
import { composePoster, sample, fitRatio, filmEvidence } from "./files";
import { filmAssessment, filmReviewPrompt } from "./filmReview";
import {
  completed,
  chosenDirection,
  creativeDirections,
  signature,
  cost,
  mediaCost,
  verifyPlan,
  type RevisionScope,
  type DirectorPlan,
  type DirectorStep,
} from "./plan";

function project(id: string) {
  const p = store.getState().projects.find((p) => p.id === id && !p.deleted);
  if (!p?.director) throw Error("创作计划已关闭");
  return p as CanvasProject & { director: DirectorPlan };
}
export function editPlan(id: string, patch: Partial<DirectorPlan>, nodes?: StudioNode[]) {
  store.setState((state) => ({
    projects: state.projects.map((p) =>
      p.id === id && p.director
        ? {
            ...p,
            updatedAt: new Date().toISOString(),
            nodes: nodes ?? p.nodes,
            director: { ...p.director, ...patch },
          }
        : p,
    ),
  }));
}
const node = (p: CanvasProject, id: string) => p.nodes.find((n) => n.id === id)!;

export { invalidate } from "./revision";

export function readReview(raw: string) {
  let value;
  try {
    value = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ""));
  } catch {}
  if (
    !value ||
    !["pass", "manual", "repair", "replan"].includes(value.decision) ||
    (value.decision === "replan" &&
      (!["direction", "visual", "storyboard", "copy"].includes(value.scope) ||
        value.shot !== undefined ||
        value.fix !== undefined)) ||
    (value.decision !== "replan" && (value.scope !== undefined || value.seconds !== undefined)) ||
    (value.seconds !== undefined &&
      (value.scope !== "storyboard" ||
        !Array.isArray(value.seconds) ||
        !value.seconds.length ||
        value.seconds.length > 12 ||
        value.seconds.some((n: number) => !Number.isInteger(n) || n < 1 || n > 10))) ||
    typeof value.reason !== "string" ||
    !value.reason.trim() ||
    (value.fix !== undefined && !["image", "title-first", "price-first", "clip"].includes(value.fix)) ||
    (value.shot !== undefined && (!Number.isInteger(value.shot) || value.shot < 1 || value.shot > 12))
  )
    throw Error("未取得明确的验收结论，请重试评审");
  if (
    value.decision === "pass" &&
    (value.fix !== undefined || value.shot !== undefined || value.frame != null)
  )
    return {
      decision: "manual" as const,
      reason: "通过结论与返修要求冲突。" + value.reason.trim().slice(0, 1100),
    };
  const weak =
    value.decision === "pass" &&
    (!concreteEvidence(value.reason) ||
      /^(可以|通过|合格|没问题|没有问题|好的|ok)[。！!]*$/i.test(value.reason.trim()));
  return {
    decision: (weak ? "manual" : value.decision) as "pass" | "repair" | "manual" | "replan",
    scope: value.scope as RevisionScope | undefined,
    seconds: value.seconds as number[] | undefined,
    reason: (weak ? "缺少具体依据，请人工核实。" : value.reason.trim().slice(0, 1200)) as string,
    fix: value.fix as "image" | "title-first" | "price-first" | "clip" | undefined,
    shot: value.shot as number | undefined,
  };
}
// The reviewer describes a defect. Only the verified graph can select an executable target.
export function planRepair(p: CanvasProject, check: DirectorStep, verdict: ReturnType<typeof readReview>) {
  const d = verifyPlan(p);
  if (
    d.manualRevision ||
    check.action !== "check" ||
    verdict.decision !== "repair" ||
    d.mode !== "live" ||
    d.strategy === "step"
  )
    return;
  const subject = d.steps.find((s) => s.id === check.inputs[0]);
  if (!subject) return;
  let target: DirectorStep | undefined;
  const { fix, shot, reason } = verdict;
  if (subject.action === "assemble" || subject.action === "video") {
    if (fix !== "clip" || !shot) return;
    target =
      subject.action === "video"
        ? shot === 1
          ? subject
          : undefined
        : d.steps.find((s) => s.action === "video" && s.shot === shot - 1 && subject.inputs.includes(s.id));
  } else if (shot !== undefined || fix === "clip") return;
  else if (fix === "title-first" || fix === "price-first") {
    if (subject.action !== "layout" || !d.price) return;
    const layers = node(p, subject.id).data.artwork?.layout.layers;
    if (
      !layers ||
      layers.some((l) => l.kind === "text" && l.text.startsWith("¥") && (l.priority ?? l.x < 0.5)) ===
        (fix === "price-first")
    )
      return;
    target = { ...subject, layoutPriority: fix };
  } else {
    target = subject.action === "layout" ? d.steps.find((s) => s.id === subject.inputs[0]) : subject;
    if (target?.action !== "image") return;
  }
  if (!target || (d.retries[target.id] || 0) >= 2) return;
  const ids = dependentIds(d, target.id);
  if (!ids.has(check.id) || p.nodes.some((n) => ids.has(n.id) && n.data.approved)) return;
  const credits = d.steps.reduce(
    (sum, s) => sum + (ids.has(s.id) && node(p, s.id).data.status === "done" ? mediaCost(s.action) : 0),
    0,
  );
  const required = d.spent + cost(d.steps.filter((s) => ids.has(s.id) || !completed(p, s)));
  return { target, credits, reason, required };
}

class RejectedSubmission extends Error {}

async function post(path: string, body: object, p: CanvasProject) {
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: operationHeaders(p.teamId, p.id),
    body: JSON.stringify({ ...body, apiConfig: store.getState().apiConfig }),
  });
  const data = await res.json();
  // Only a definite request rejection frees the reservation. Even a 400 can
  // be a provider policy error while validating an already submitted job.
  if (
    path === "generate" &&
    ([403, 409, 413, 415, 422].includes(res.status) || (res.status === 400 && data?.submitted === false))
  )
    throw new RejectedSubmission(data.error || "提交被拒绝");
  if (!res.ok) throw Error(data.error || "调用失败");
  return data;
}

// Keep each fact or channel qualifier attached to its own text. Short sections
// give their spare room to longer ones instead of losing the end of the brief.
function compactBrief(brief: string, limit: number) {
  if (brief.length <= limit) return brief;
  const sections = brief.split(
    /\n(?=受众与购买顾虑：|已核实资料（|待核实，禁止写作事实：|禁止使用：|锁定价签 |品牌 · |创作偏好 |品牌记忆（|沿用方向 |(?:仅用于.{1,60}|通用)(?:品牌约定|复盘建议) · )/,
  );
  const gap = "…（中段省略）…";
  // A pasted document can contain more headings than the budget can hold.
  if (sections.length * (gap.length + 4) > limit) sections.splice(0, sections.length, brief);
  let available = limit - sections.length + 1;
  const order = sections.map((_, i) => i).sort((a, b) => sections[a].length - sections[b].length);
  for (const [index, i] of order.entries()) {
    const size = Math.floor(available / (sections.length - index));
    const text = sections[i];
    if (text.length > size) {
      const tail = Math.floor((size - gap.length) / 3);
      const start = text.slice(0, size - gap.length - tail).replace(/[\uD800-\uDBFF]$/, "");
      sections[i] = start + gap + text.slice(-tail).replace(/^[\uDC00-\uDFFF]/, "");
    }
    available -= sections[i].length;
  }
  return sections.join("\n");
}

async function textStep(p: CanvasProject, s: DirectorStep, inputs: StudioNode[], brief: string) {
  const d = p.director!,
    n = node(p, s.id);
  if (s.purpose === "judge" && d.choice)
    return JSON.stringify({ winner: d.choice, reason: "沿用指定的构图方向，未进行 AI 投票。" });
  const judge = d.steps.find((step) => step.purpose === "judge");
  const winner = inputs.find((i) => i.id === judge?.id);
  const images = inputImages(inputs);
  if (s.action === "check" && images[0]) {
    images[0].role = "待审稿";
    if (s.skill === "sku-check") {
      const original = images.findIndex((i) => i.role === "商品外观");
      if (original < 1) throw Error("请先指定商品原图");
      images.unshift(...images.splice(original, 1));
    }
  }
  if (d.mode === "preview") {
    if (s.purpose === "script")
      return JSON.stringify(previewShots(d.cut!, d.title, productReference(images)), null, 2);
    if (s.purpose === "judge")
      return JSON.stringify({ winner: "A", reason: "本地仅示范交接，未进行 AI 比稿。" });
    if (s.purpose === "concept")
      return d.title + "（本地示意） · " + creativeDirections[judge!.inputs.indexOf(s.id)].action;
    if (s.action === "check") {
      const im = await loadImage(images[0].url);
      return JSON.stringify({
        decision: "pass",
        reason: "本地读图成功 · " + im.naturalWidth + " × " + im.naturalHeight + "。未进行 AI 视觉评审。",
      });
    }
    if (
      s.deliver &&
      (s.skill === "rednote-series" || (s.skill === "commerce-video-structure" && !isReviewOnly(d.request)))
    ) {
      const subject =
        d.productName ||
        d.title
          .replace(/^(?:请|帮我|给|为|只|仅|写|做|一条|一篇|一个|关于)+/, "")
          .split(/小红书|抖音|电商|发布文案|文案|短视频|脚本/)[0]
          .trim() ||
        "本次商品";
      const details = d.facts?.verified
        ?.split("\n")
        .map((l) => l.split(/[｜|]/)[0])
        .filter(Boolean);
      const hook = /茶|乌龙/.test(subject)
        ? "给自己留一杯茶的时间"
        : /杯/.test(subject)
          ? "每天带出门的杯子，你会先看哪一点？"
          : /耳机/.test(subject)
            ? "从出门到下班，耳机要陪你多久？"
            : "选购前，先看看这件商品";
      return [
        "本地预演 · 未调用模型",
        subject + "｜" + (d.design?.subtitle || hook),
        d.design?.sellingPoint || details?.join("，"),
        [d.price && "¥" + d.price, d.design?.cta].filter(Boolean).join(" · "),
        !d.design?.cta && (details?.length ? "下单前，记得核对所选款式和规格。" : "你最想了解哪一处细节？"),
        /小红书/.test(d.request) && "#" + subject,
      ]
        .filter(Boolean)
        .join("\n");
    }
    return [
      "预演 · " + n.data.label,
      brief,
      winner?.data.content,
      s.instruction,
      images.length && (await reviewImages(images, true)).evidence,
    ]
      .filter(Boolean)
      .join("\n");
  }
  requireSupportedImages(images, 4);
  const film = s.purpose === "film";
  const cut = film && inputs[0].data.nodeType === "video-compose" ? d.cut : undefined;
  const product = p.nodes.find((n) => n.data.nodeType === "upload" && n.data.referenceRole === "商品外观");
  const refs = film
    ? await filmEvidence(inputs[0].data, cut, product?.data.outputUrl)
    : await reviewImages(s.skill === "sku-check" && s.action === "check" ? images.slice(0, 2) : images, true);
  if (s.skill === "sku-check" && s.action === "check" && images.length >= 2) {
    const { packageDetail } = await import("./quality");
    const art = inputs[0].data.artwork?.layout;
    const [source, proof] = await Promise.all([
      packageDetail(images[0].url),
      packageDetail(images[1].url, art?.frame ?? art?.replacementFrame),
    ]);
    refs.referenceImages = [...refs.referenceImages.slice(0, 2), source.image, proof.image];
    refs.evidence +=
      "\n图 3、4 分别从图 1、2 提取前景或纹理局部。局部可能不对应，须回看全图。不可辨认或缺证转人工。" +
      "\n图 3 · " +
      source.evidence +
      "\n图 4 · " +
      proof.evidence;
  }
  const visual =
    s.action === "check" &&
    !film &&
    images.length > 0 &&
    (s.skill === "visual-layout" || s.skill === "critique-composition");
  const review = inputs[0]?.data.artwork?.layout.review;
  if (visual) await addFeedProof(images[0].url, refs);
  const script = cut
    ? shots(inputs[1].data.content!, cut)
        .map(
          (shot, i) =>
            "第 " +
            (i + 1) +
            " 镜 · " +
            shot.visual.slice(0, 130) +
            (cut.captions ? " · 字幕 " + shot.caption : ""),
        )
        .join("\n")
    : undefined;
  const titleLock =
    (d.offer || inputs[0]?.data.artwork || s.skill === "cjk-typesetting") &&
    [
      "最终海报标题",
      d.title,
      "最终价签",
      d.price ? "¥" + d.price : "不显示",
      "若原需求有旧金额，以此为准。",
    ].join(" ");
  const layout = ["visual-layout", "visual-prompt-studio", "layout-grid", "cjk-typesetting"].includes(
    s.skill,
  );
  const geometry = layout && layoutMeasurements(brief);
  const upstream = inputs.filter((i) => !script && i.id !== d.brief && i.data.nodeType === "text");
  // Sibling concepts are examples to avoid, never production dependencies.
  const previous =
    s.purpose === "concept" && judge
      ? judge.inputs.slice(0, creativeDirections.length).flatMap((id, index) => {
          const step = d.steps.find((candidate) => candidate.id === id)!;
          return id !== s.id && completed(p, step)
            ? [{ id: creativeDirections[index].id, text: node(p, id).data.content! }]
            : [];
        })
      : [];
  // Reserve space for each collaborator even when a long brief approaches the agent limit.
  const perInput =
    (layout || s.purpose === "judge") && upstream.length > 1
      ? Math.floor(1800 / upstream.length)
      : s.purpose === "copy"
        ? 2400
        : 1100;
  const instructions = [
    contrastBrief(previous),
    s.action === "write" ? n.data.content || s.instruction : s.instruction,
    s.purpose === "concept" &&
      images.some((image) => image.role === "商品外观") &&
      "先核对商品原图。保留实物的数量、比例、纹样和开合状态，严禁拉伸商品。除非简报另有要求，沿用物件间的相对位置，不新增人物或道具。静物海报的动作写光影或物件关系，不写运镜。",
    s.purpose === "concept" && conceptFormat,
    s.purpose === "concept" &&
      n.data.status === "error" &&
      "重新构思这一案。保留指定的方向，改变主体与环境的关系、构图重心或视线走向，避免仅换色或改写措辞。",
    winner &&
      s.purpose !== "revision" &&
      "比稿已结束。只落实入选方案的核心创意、构图和视觉焦点，按渠道适配，忽略简报中发散与比选的要求。",
    s.purpose === "script" &&
      '只返回 JSON 数组，每镜一项，格式为 [{"visual":"画面和运镜","voice":"","caption":""}]。根据本次音轨和字幕要求填写相应字段。',
    s.purpose === "judge" && ballotFormat,
    s.purpose === "judge" &&
      images.length > 0 &&
      "以商品原图为准。核对各案声称的数量、外形、开合、图案与标志，淘汰依赖原图中不存在的部件或不可能动作的方案。不要将候选文案当作实物证据。",
    visual && visualReviewBrief(review),
    film && filmReviewPrompt(cut?.seconds.length ?? 1),
    film && refs.evidence,
    script,
    s.action === "check" &&
      d.cut &&
      "已定镜头时长（秒） " + d.cut.seconds.join("、") + "。" + (d.planningNote || "保留镜头时长"),
    titleLock,
    geometry && "网格与字宽核算\n" + geometry,
    s.action === "check" &&
      inputs[0]?.data.artwork &&
      "当前稿有独立文字层。如果只需调整标题与价格的先后，请指定 fix 为 title-first 或 price-first。标题和金额必须保留。",
    !film &&
      referenceInstructions(s.skill === "sku-check" && s.action === "check" ? images.slice(0, 2) : images),
    !film && refs.evidence,
  ]
    .filter(Boolean)
    .join("\n");
  // The agent accepts 6000 characters. Budget before joining so an unusually
  // long brief cannot truncate the last concept, cut or review evidence.
  const remaining = 6000 - instructions.length - 2;
  const share = Math.min(
    perInput,
    Math.floor((remaining - Math.min(1200, brief.length)) / Math.max(1, upstream.length)) - 1,
  );
  if (remaining < Math.min(1200, brief.length) || (upstream.length && share < 100))
    throw Error("评审资料超出单次容量，请精简步骤说明或参考图名称");
  const contributions = upstream
    .map((i) => (i.data.label.slice(0, 60) + " · " + (i.data.content || "")).slice(0, share))
    .join("\n");
  const prompt = [
    instructions,
    compactBrief(brief, Math.min(film ? 2400 : 3100, remaining - contributions.length)),
    contributions,
  ]
    .filter(Boolean)
    .join("\n");
  const res = await post(
    "agent",
    {
      director: s.action,
      directorPurpose: s.purpose,
      skill: { id: s.skill },
      prompt,
      referenceImages: refs.referenceImages,
    },
    p,
  );
  if (res.providerMode !== "live" || typeof res.content !== "string" || !res.content.trim())
    throw Error("未取得真实文字结果");
  if (visual)
    return JSON.stringify(visualAssessment(readReview(res.content), modelJSON(res.content), review));
  if (s.purpose === "concept")
    return readConcept(res.content, previous, [brief, ...upstream.map((i) => i.data.content)].join("\n"));
  if (film) {
    const seconds = cut?.seconds ?? [parseFloat(inputs[0].data.duration!)];
    return JSON.stringify(
      filmAssessment(readReview(res.content), modelJSON(res.content), seconds, refs.evidence),
    );
  }
  if (s.purpose === "script") return JSON.stringify(shots(res.content, d.cut!), null, 2);
  return res.content;
}

export function mediaPrompt(p: CanvasProject, s: DirectorStep, inputs: StudioNode[], brief: string) {
  const n = node(p, s.id),
    video = s.action === "video";
  const images = inputImages(inputs);
  const script =
    s.shot !== undefined &&
    inputs.find((i) => i.id === p.director!.steps.find((step) => step.purpose === "script")?.id);
  const shot = script && shots(script.data.content!, p.director!.cut!)[s.shot!];
  const d = p.director!;
  const base = d.steps.some((step) => step.action === "layout" && step.inputs[0] === s.id);
  const idea = s.visualIdea && VISUAL_IDEAS.find(i => i.code === s.visualIdea);
  // The visual direction and the current shot already carry the relevant brief.
  // Price, lettering and dialogue belong to editable layers or the final cut.
  const separate = base || !!shot;
  const campaignImage = !video && d.steps.some((step) => step.action === "layout");
  const omitPrice = separate || campaignImage || d.offer?.hidden;
  // A visual rewrite can lose the winning idea. Use only the selected concept,
  // never the judge's comparison. A later art-direction revision takes precedence.
  const selected =
    !video &&
    !shot &&
    d.steps.some((step) => step.purpose === "judge") &&
    !d.revisions?.some((revision) => revision.scope === "visual") &&
    conceptVisual(chosenDirection(p)?.replace(/^[^\n]+ 入选\n/, "") ?? "").slice(0, 400);
  return [
    n.data.label,
    s.expectedRatio &&
      "本步仅制作当前" +
        (video ? "片段" : "单张画面") +
        "，画幅 " +
        s.expectedRatio +
        "。简报内其他交付物由独立步骤处理。",
    separate && "保留实物包装原印刷，不新增标题、价签、角标、按钮或字幕。",
    base && posterSpaceHint(s.expectedRatio || n.data.aspectRatio || "3:4", d.design),
    selected && "只取入选方案的视觉创意，按本图净空与画幅执行，不绘制提案文字或拼图。入选构思：" + selected,
    !separate && campaignImage && "价签由可编辑海报承载。本图保留包装原样，不添加价格。",
    shot && d.cut?.captions && "画面下方留出字幕安全区，主体和标识不得被遮挡。",
    shot && video && "本镜时长 " + d.cut!.seconds[s.shot!] + " 秒。",
    shot && shot.visual,
    d.offer?.hidden && "本次所有输出禁止写入价格或金额，包括背景、角标与字幕。",
    n.data.prompt,
    referenceInstructions(images),
    separate || campaignImage ? d.productName : compactBrief(withVisualIdea(brief), 2400),
    ...inputs
      .filter((i) => i.data.nodeType === "text" && i.id !== p.director!.brief && i !== script)
      .map((i) => {
        const content = i.data.content;
        return (idea && n.data.prompt?.includes(idea.usage) ? content?.replaceAll(idea.usage, "") : content)?.slice(0, 950);
      }),
  ]
    .filter((line): line is string => typeof line === "string" && !!line)
    .map((line) => (omitPrice ? stripOffer(line) : line))
    .join("\n")
    .slice(0, 4000);
}

async function submitMedia(p: CanvasProject, s: DirectorStep, inputs: StudioNode[], prompt: string) {
  const n = node(p, s.id),
    video = s.action === "video";
  const images = inputImages(inputs);
  const appSlug = video ? "video-generate" : "image-generate";
  const result = await post(
    "generate",
    {
      appSlug,
      appName: n.data.label,
      prompt,
      model: n.data.model,
      aspectRatio: n.data.aspectRatio,
      quality: n.data.quality || "2K",
      duration: n.data.duration,
      referenceImageUrl: images[0]?.url,
      additionalImages: images.slice(1).map((i) => i.url),
      requireLive: true,
      promptReady: true,
    },
    p,
  );
  submissionNotice(result, video);
  if (result.providerMode !== "live") throw Error("未取得真实媒体结果");
  const state = store.getState(),
    id = n.data.generationTaskId!,
    creditsUsed = mediaCost(s.action);
  state.addTask({
    id,
    origin: { projectId: p.id, nodeId: s.id, teamId: p.teamId },
    appSlug,
    appName: n.data.label,
    prompt,
    status: result.status,
    providerMode: "live",
    providerLabel: result.providerLabel,
    creditsUsed,
    outputUrl: result.outputUrl,
    outputMediaType: result.outputMediaType,
    externalPoll: result.externalPoll,
    createdAt: new Date().toISOString(),
  });
  state.deductCredits(creditsUsed, "创意总监 · " + n.data.label);
  if (result.status === "running") return;
  if (result.outputMediaType !== s.action) throw Error("媒体类型与计划不一致");
  state.addAsset({
    name: n.data.label,
    url: result.outputUrl,
    type: video ? "video" : "image",
    source: "创意总监 · " + p.name,
  });
  return { outputUrl: result.outputUrl, outputMediaType: result.outputMediaType };
}

function scheduleRepair(
  current: CanvasProject & { director: DirectorPlan },
  repair: NonNullable<ReturnType<typeof planRepair>>,
) {
  const { id, director: d } = current;
  const { target, reason, credits } = repair;
  const nodes = invalidate(current, target.id, reason);
  editPlan(
    id,
    {
      steps: d.steps.map((step) => (step.id === target.id ? target : step)),
      retries: { ...d.retries, [target.id]: (d.retries[target.id] || 0) + 1 },
      repairs: [...(d.repairs || []), { target: target.id, credits, reason }],
      checkpoint: undefined,
    },
    nodes,
  );
}

const active = new Set<string>();
export async function runDirector(id: string, signal: AbortSignal) {
  if (active.has(id)) throw Error("本项目正在运行");
  active.add(id);
  try {
    const initial = project(id),
      d = verifyPlan(initial);
    const update = (step: string, patch: Partial<StudioNodeData>) =>
      store.getState().updateNodeData(id, step, patch);
    if (d.mode === "live" && d.steps.some((s) => s.action !== "layout")) {
      const api = store.getState().apiConfig;
      for (const s of d.steps) {
        if (!mediaCost(s.action) || completed(initial, s)) continue;
        const input = s.inputs.map((i) => node(initial, i));
        const limit =
          s.action === "video"
            ? 1
            : referenceLimit(api.imageProtocol, node(initial, s.id).data.model || api.imageModel);
        requireSupportedImages(inputImages(input), limit);
      }
      const channels = await post("env-status", {}, initial);
      const missing = [
        !channels.llm && "对话",
        d.budget > 0 &&
          !channels.image &&
          d.steps.some((s) => s.action === "image" && !completed(initial, s)) &&
          "图片",
        d.budget > 0 &&
          !channels.video &&
          d.steps.some((s) => s.action === "video" && !completed(initial, s)) &&
          "视频",
      ].filter(Boolean);
      if (missing.length) throw Error("请先在 API 配置中设置" + missing.join("、") + "通道");
    }
    let executed = 0;
    while (!signal.aborted) {
      const p = project(id),
        plan = verifyPlan(p);
      if (plan.mode !== d.mode) throw Error("执行模式已改变，停止本次任务");
      const s = plan.steps.find((s) => !completed(p, s));
      if (!s) return plan.mode === "preview" ? "预演完成，可下载样稿" : "制作完成，请在交付清单中核对后签收";
      const n = node(p, s.id),
        v = n.data;
      const task = store.getState().tasks.find((t) => t.id === v.generationTaskId);
      if (task?.status === "running" && task.externalPoll) {
        for (let i = 0; i < 45 && !signal.aborted; i++) {
          if ((await refreshTask(task.id))?.status !== "running") break;
          await new Promise((r) => setTimeout(r, 4000));
        }
        if (store.getState().tasks.find((t) => t.id === task.id)?.status === "running")
          return "任务已受理。继续时只查询原任务";
        if (node(project(id), s.id).data.status === "error")
          throw Error(node(project(id), s.id).data.outputNote || "生成失败");
        continue;
      }
      if (v.status === "running") {
        if (task?.status === "succeeded" && task.outputUrl) {
          update(s.id, { status: "done", outputUrl: task.outputUrl, outputMediaType: task.outputMediaType });
          continue;
        }
        if (v.generationTaskId) throw Error("提交状态未知，已停止自动重发。核对通道记录后再手动重置");
        update(s.id, { status: "idle" });
        continue;
      }
      if (v.status === "done") {
        editPlan(id, { checkpoint: undefined }, invalidate(p, s.id));
        continue;
      }
      if (v.approved) throw Error("请先解除定稿");
      if (plan.strategy === "step" && executed) return "已完成一步，下一步为" + v.label;
      const first = plan.steps.find((s) => s.action === "image");
      const afterRevision = plan.steps[plan.steps.indexOf(s) - 1]?.purpose === "revision";
      const checkpoint =
        afterRevision ||
        (s.skill === "visual-prompt-studio" && !s.purpose) ||
        (first && plan.steps[plan.steps.indexOf(first) + 1] === s);
      if (plan.strategy === "confirm" && checkpoint && plan.checkpoint !== s.id) {
        editPlan(id, { checkpoint: s.id });
        return afterRevision
          ? "请确认重规划方案后继续"
          : s.skill === "visual-prompt-studio"
            ? "请确认创意方向后继续"
            : "请确认首张样稿后继续";
      }
      const inputs = s.inputs.map((i) => node(p, i));
      const brief = node(p, plan.brief).data.content?.trim() || "";
      if (
        !brief ||
        inputs.some((i) => i.data.status !== "done" || (i.data.nodeType === "upload" && !i.data.outputUrl))
      )
        throw Error("请补全项目简报与上游素材");
      // Normalize an unexpected provider ratio locally before review or dependent generation.
      const mismatch = s.inputs
        .map((i) => plan.steps.find((step) => step.id === i))
        .find((parent) => parent?.action === "image" && parent.expectedRatio);
      if (mismatch && plan.mode === "live") {
        const src = node(p, mismatch.id);
        const fitted = await fitRatio(
          src.data.outputUrl!,
          mismatch.expectedRatio!,
          mismatch.width,
          mismatch.height,
        );
        // Decoding can outlive an edit, a new approval or a pause. Re-read the
        // graph before touching the source or reserving the next task.
        if (signal.aborted || project(id) !== p) continue;
        if (fitted) {
          if (src.data.approved) throw Error("请先解除定稿后再调整画幅");
          update(src.id, {
            outputUrl: fitted.url,
            outputNote: [
              src.data.outputNote,
              fitted.padded && "已补边",
              fitted.upscaled && "已放大",
              mismatch.width ? mismatch.width + "×" + mismatch.height : mismatch.expectedRatio,
              (fitted.padded || fitted.upscaled) && "请人工复核清晰度与边缘",
            ]
              .filter(Boolean)
              .join(" · "),
          });
          continue;
        }
      }
      const media = mediaCost(s.action),
        charge = plan.mode === "live" ? media : 0;
      if (charge && plan.cut && plan.spent === 0) {
        const needed = cost(plan.steps.filter((step) => !completed(p, step)));
        if (needed > plan.budget)
          throw Error(
            "本次制作将超出媒体积分上限。已保留文字方案，完成当前计划至少需要 " + needed + " 媒体积分",
          );
      }
      if (charge && plan.spent + charge > plan.budget)
        throw Error("本次生成将超出媒体积分上限，请调整预算后继续");
      if (charge && plan.cut) requireCutAudio(p);
      if (charge)
        requireSupportedImages(
          inputImages(inputs),
          s.action === "video"
            ? 1
            : referenceLimit(
                store.getState().apiConfig.imageProtocol,
                v.model || store.getState().apiConfig.imageModel,
              ),
        );
      const runId = charge ? crypto.randomUUID() : undefined;
      const stamp = signature(p, s);
      const commit = (current: CanvasProject, data: Partial<StudioNodeData>, change: Partial<DirectorPlan>) =>
        editPlan(
          id,
          change,
          current.nodes.map((item) =>
            item.id === s.id ? { ...item, data: { ...item.data, ...data } } : item,
          ),
        );
      // A snapshot must never contain a reservation without its corresponding task id.
      commit(
        p,
        { status: "running", inputStamp: stamp, generationTaskId: runId, outputNote: "执行中" },
        { spent: plan.spent + charge },
      );
      const release = (current: ReturnType<typeof project>, reason?: string) =>
        commit(
          current,
          { status: reason ? "error" : "idle", generationTaskId: undefined, outputNote: reason },
          { spent: Math.max(0, current.director.spent - charge) },
        );
      let attempted = false;
      const ownsRun = (current: CanvasProject) => {
        const latest = node(current, s.id)?.data;
        return (
          latest?.status === "running" && latest.generationTaskId === runId && latest.inputStamp === stamp
        );
      };
      const currentRun = () => {
        const current = project(id);
        const step = current.director.steps.find((step) => step.id === s.id);
        if (
          !step ||
          !ownsRun(current) ||
          signature(current, step) !== stamp ||
          (s.purpose === "judge" && current.director.design?.variant !== plan.design?.variant)
        )
          throw Error("任务已变更，停止写入");
        return current;
      };
      executed++;
      try {
        let patch: Partial<StudioNodeData> | undefined;
        let variant: (typeof creativeDirections)[number]["variant"] | undefined;
        if (s.action === "assemble") {
          try {
            patch = await assembleCut(p, inputs);
          } catch (e) {
            if (!(e instanceof ShortClipError) || signal.aborted) throw e;
            const current = currentRun();
            const check = current.director.steps.find(
              (step) => step.purpose === "film" && step.inputs[0] === s.id,
            );
            if (!check) throw e;
            const repair = planRepair(
              current,
              check,
              readReview(
                JSON.stringify({ decision: "repair", fix: "clip", shot: e.shot, reason: e.message }),
              ),
            );
            if (!repair) throw e;
            const { required } = repair;
            if (required > current.director.budget)
              throw Error(e.message + " 已保留片段，仅重做此镜需将媒体上限调至 " + required);
            update(s.id, { status: "error", outputNote: e.message });
            scheduleRepair(project(id), repair);
            continue;
          }
        } else if (media) {
          if (plan.mode === "preview") {
            const images = inputImages(inputs);
            const reference =
              productReference(images) ?? (s.skill === "poster-production" ? undefined : images[0]?.url);
            patch = {
              // A preview clip is the already framed still for that shot.
              outputUrl:
                s.action === "video" && s.shot !== undefined
                  ? inputs[0].data.outputUrl
                  : await sample(plan, n, reference),
              outputMediaType: "image",
              outputNote: "本地预演",
            };
          } else {
            await flushStudioStorage();
            const current = currentRun();
            if (signal.aborted) {
              release(current);
              break;
            }
            if (current.director.spent > current.director.budget)
              throw Error("媒体积分上限已调整，请确认预算后继续");
            const prompt = mediaPrompt(current, s, inputs, brief);
            attempted = true;
            patch = await submitMedia(current, s, inputs, prompt);
            if (!patch) continue;
          }
        } else if (s.action === "layout")
          patch = await composePoster(
            s.layoutPriority ? { ...plan, priceFirst: s.layoutPriority === "price-first" } : plan,
            inputs[0],
            !s.layoutPriority && inputs[1].id !== plan.brief ? inputs[1].data.content : undefined,
          );
        else {
          if (s.purpose === "script" && !plan.cut) throw Error("缺少镜头时长");
          const queued =
            s.action === "check" && v.status === "error" && v.inputStamp === stamp && v.directorRepair;
          const raw = queued || (await textStep(p, s, inputs, brief));
          if (s.action === "check") {
            const verdict = readReview(raw);
            if (plan.mode === "live" && s.skill === "sku-check" && verdict.decision === "pass") {
              const evidence = skuFindings(modelJSON(raw).findings);
              if (!evidence) {
                verdict.decision = "manual";
                verdict.reason = "商品外观、商标或规格的对照证据不全或冲突，请核对原图。" + verdict.reason;
              } else verdict.reason = evidence + "\n" + verdict.reason;
            }
            if (
              plan.mode === "live" &&
              verdict.decision === "pass" &&
              s.purpose !== "copy" &&
              (verdict.reason.trim().length < 10 || /^(通过|可以|没问题|合格)[。！!]*$/.test(verdict.reason))
            ) {
              verdict.decision = "manual";
              verdict.reason = "评审没有说明具体的画面证据，请对照原稿核实。";
            }
            if (verdict.decision !== "pass") {
              const current = currentRun();
              const d = current.director;
              const repair = planRepair(current, s, verdict);
              const subject = d.steps.find((step) => step.id === s.inputs[0]);
              const target =
                subject?.action === "layout" && (!verdict.fix || verdict.fix === "image")
                  ? d.steps.find((step) => step.id === subject.inputs[0])
                  : subject;
              const exhausted =
                target &&
                verdict.decision === "repair" &&
                d.strategy === "auto" &&
                !verdict.shot &&
                (!verdict.fix || verdict.fix === "image") &&
                (d.retries[target.id] || 0) >= 2 &&
                target.action === "image";
              const scope = verdict.decision === "replan" ? verdict.scope : exhausted ? "visual" : undefined;
              const revised =
                scope && !repair && !d.manualRevision
                  ? revise(current, s, { scope, reason: verdict.reason, seconds: verdict.seconds })
                  : undefined;
              if (revised) {
                if (signal.aborted || revised.required > d.budget) {
                  update(s.id, { directorRepair: JSON.stringify(verdict), content: verdict.reason });
                  throw Error(
                    signal.aborted
                      ? "已暂停，继续时沿用重规划建议"
                      : "已保留现有成果。重规划后完成全部交付，媒体上限至少需 " + revised.required + " 积分",
                  );
                }
                const replacement = applyRevision(current, s, revised);
                store.setState((state) => ({
                  projects: state.projects.map((item) => (item.id === id ? replacement : item)),
                }));
                await flushStudioStorage();
                continue;
              }
              if (repair) {
                const { target, credits, reason, required } = repair;
                const d = current.director;
                if (signal.aborted || (credits > 0 && required > d.budget)) {
                  update(s.id, { directorRepair: JSON.stringify(verdict), content: reason });
                  throw Error(
                    signal.aborted
                      ? "已暂停，继续时沿用评审意见"
                      : "本次生成将超出媒体积分上限。已保留原稿，返修" +
                          node(current, target.id).data.label +
                          "需 " +
                          credits +
                          " 积分，媒体上限至少设为 " +
                          required,
                  );
                }
                scheduleRepair(current, repair);
                continue;
              }
              update(s.id, { content: verdict.reason });
              throw Error("请人工复核 · " + verdict.reason);
            }
            patch = { content: verdict.reason, directorRepair: undefined };
          } else if (s.purpose === "judge") {
            const verdict = modelJSON(raw);
            const index = creativeDirections.findIndex((direction) => direction.id === verdict?.winner);
            const selected = inputs[index];
            if (!selected || typeof verdict.reason !== "string" || !verdict.reason.trim())
              throw Error("比稿没有明确选项和依据，请重试");
            variant = creativeDirections[index].variant;
            patch = {
              content: selected.data.label + " 入选\n" + selected.data.content,
              outputNote: plan.choice
                ? "人工选择 " + plan.choice + " · " + verdict.reason
                : plan.mode === "preview"
                  ? verdict.reason
                  : decisionNote(
                      verdict.winner,
                      verdict.reason,
                      creativeDirections.map(({ id }, i) => ({ id, text: inputs[i].data.content! })),
                      verdict.evidence,
                      verdict.overlap,
                    ),
            };
          } else patch = { content: raw };
        }
        const current = currentRun();
        const result: Partial<StudioNodeData> = { outputNote: undefined, ...patch, status: "done" };
        // Publish the winning idea and its layout together, retaining newer style edits.
        if (variant) commit(current, result, { design: { ...current.director.design, variant } });
        else update(s.id, result);
      } catch (error) {
        const unsubmitted = runId && (!attempted || error instanceof RejectedSubmission);
        const unknown = runId && !unsubmitted && !store.getState().tasks.some((t) => t.id === runId);
        const detail = error instanceof Error ? error.message : "执行失败";
        const reason = unknown
          ? "连接中断或回执不完整，无法确定是否受理。请先核对通道记录，避免重复生成。" + detail
          : detail;
        const current = project(id);
        if (ownsRun(current)) {
          if (unsubmitted) release(current, reason);
          else update(s.id, { status: unknown ? "running" : "error", outputNote: reason });
        }
        throw Error(reason);
      }
    }
    return "已暂停，继续时保留已完成的步骤";
  } finally {
    active.delete(id);
  }
}
