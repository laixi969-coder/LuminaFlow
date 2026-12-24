import type { CanvasProject, StudioNode, StudioNodeData } from "@/types/studio";
import { planFilm } from "./brief";
import {
  completed,
  deliveryList,
  scriptInstruction,
  stepBuilder,
  cost,
  mediaCost,
  verifyPlan,
  type DirectorPlan,
  type DirectorStep,
  type RevisionScope,
} from "./plan";
import { skills } from "./routing";
import { visualLayout } from "@/data/designReviewSkills";

export function dependentIds(d: DirectorPlan, first: string) {
  const ids = new Set([first]);
  for (const s of d.steps) if (s.inputs.some((i) => ids.has(i))) ids.add(s.id);
  return ids;
}
function clearedData(n: StudioNode, step: DirectorStep): StudioNodeData {
  return {
    ...n.data,
    content: n.data.nodeType === "text" ? step.instruction : undefined,
    status: "idle",
    inputStamp: undefined,
    directorRepair: undefined,
    outputUrl: undefined,
    outputMediaType: undefined,
    generationTaskId: undefined,
    artwork: undefined,
    outputNote: undefined,
  };
}
export function invalidate(p: CanvasProject, first: string, fix?: string) {
  const d = verifyPlan(p);
  const ids = dependentIds(d, first);
  return p.nodes.map((n) => {
    if (!ids.has(n.id)) return n;
    if (n.data.approved || (n.data.status === "running" && !(fix && n.data.nodeType === "text")))
      throw Error("请先解除定稿或等待运行中的操作结束");
    const step = d.steps.find((s) => s.id === n.id)!;
    const data = clearedData(n, step);
    if (n.id === first && fix && step.action !== "layout")
      data.prompt = "返修要求 · " + fix + "\n" + (data.prompt || "");
    return { ...n, data };
  });
}

export type RevisionRequest = { scope: RevisionScope; reason: string; seconds?: number[] };

function strategy(scope: RevisionScope, reason: string, round: number, reviewer: string) {
  if (scope === "visual" && reviewer === visualLayout.id && /排版|安全区|文字|字阶|对齐|标题|价签|网格|留白|图文|重心/.test(reason)) {
    if (round) return "visual-prompt-studio";
    if (/网格|边距|列沟|安全区/.test(reason)) return "layout-grid";
    if (/字阶|断行|价签|字宽/.test(reason)) return "cjk-typesetting";
    return visualLayout.id;
  }
  const story = /场景|情绪|故事|人物|共鸣|叙事/.test(reason);
  const options = {
    direction: story
      ? ["director-emotion-shots", "creative-brainstorm"]
      : ["creative-brainstorm", "aesthetic-direction"],
    visual: /光|色|明暗|质感/.test(reason)
      ? ["product-video-lighting", "visual-prompt-studio"]
      : ["product-video-camera", "visual-prompt-studio"],
    storyboard: story
      ? ["director-emotion-shots", "commerce-video-structure"]
      : ["commerce-video-structure", "director-emotion-shots"],
    copy: ["creative-brainstorm", "commerce-video-structure"],
  };
  return options[scope][round];
}

const scopeNames = { direction: "创意方向", visual: "视觉方案", storyboard: "分镜策略", copy: "文稿结构" };

// Change the count only before the first shot. Preserve the script, edit, checks
// outside the sequence and any paid or manually configured work.
function resizeBeforeProduction(
  original: CanvasProject,
  candidate: CanvasProject & { director: DirectorPlan },
  check: DirectorStep,
) {
  const d = candidate.director,
    steps = d.steps;
  if (check.purpose !== "copy") return;
  const script = steps.find((s) => s.purpose === "script")!;
  const first = steps.findIndex((s) => s.shot === 0 && s.action === "image");
  const end = steps.findIndex((s) => s.action === "assemble");
  if (first < 0 || end <= first || check.inputs[0] !== script.id) return;
  const old = steps.slice(first, end),
    removed = new Set(old.map((s) => s.id));
  const edit = steps[end];
  if (
    old.some((s) => s.shot === undefined && (s.action !== "check" || !removed.has(s.inputs[0]))) ||
    original.edges.some((e) => removed.has(e.source) && !removed.has(e.target) && e.target !== edit.id) ||
    original.nodes.some(
      (n) =>
        removed.has(n.id) &&
        (n.data.status !== "idle" ||
          n.data.generationTaskId ||
          n.data.model ||
          n.data.quality ||
          n.data.approved ||
          n.data.outputUrl ||
          (n.data.prompt && n.data.prompt !== old.find((s) => s.id === n.id)?.instruction)),
    )
  )
    return;
  const refs = script.inputs.slice(1);
  const nodes = candidate.nodes.filter((n) => !removed.has(n.id));
  const edges = candidate.edges.filter((e) => !removed.has(e.source) && !removed.has(e.target));
  const added: DirectorStep[] = [];
  const builder = stepBuilder(
    nodes,
    edges,
    added,
    old.some((s) => s.skill === "brand-check"),
  );
  const clips = builder.sequence(
    d.cut!,
    script.id,
    old[0].inputs[0],
    refs,
    old.some((s) => s.action === "video" && s.deliver),
  );
  if (steps.length - old.length + added.length > 80) return;
  const next = [
    ...steps.slice(0, first),
    ...added,
    { ...edit, inputs: [script.id, ...clips] },
    ...steps.slice(end + 1),
  ];
  for (const source of clips)
    edges.push({ id: source + "-" + edit.id, source, target: edit.id, animated: true });
  return { ...candidate, edges, nodes, director: { ...d, steps: next, manifest: deliveryList(next, nodes) } };
}

// Only rewire the affected consumers. A reviewer never supplies node IDs, prices,
// provider names or executable actions. A new strategy must itself run successfully.
export function revise(p: CanvasProject, check: DirectorStep, request: RevisionRequest) {
  const d = verifyPlan(p),
    { scope, reason, seconds } = request;
  const prior = d.revisions ?? [];
  if (
    !d.manifest ||
    d.mode !== "live" ||
    d.strategy === "step" ||
    prior.length >= 2 ||
    d.steps.length >= 80 ||
    check.action !== "check" ||
    !d.steps.includes(check) ||
    !reason.trim() ||
    prior.some((r) => r.scope === scope && r.reason === reason)
  )
    return;
  const get = (id: string) => p.nodes.find((n) => n.id === id)!;
  const step = (id: string) => d.steps.find((s) => s.id === id);
  const visual = d.steps.find((s) => s.skill === "visual-prompt-studio" && s.purpose !== "revision");
  const script = d.steps.find((s) => s.purpose === "script");
  const subject = step(check.inputs[0]);
  const focus =
    scope === "storyboard"
      ? script
      : scope === "copy" && check.purpose === "copy" && subject?.purpose !== "script"
        ? subject
        : undefined;
  if ((scope === "copy" || scope === "storyboard") && !focus) return;
  const anchor =
    focus?.inputs[0] ??
    (scope === "direction"
      ? visual?.inputs[0]
      : (prior.filter((r) => r.scope === "visual").at(-1)?.id ?? visual?.id));
  if (!anchor || !get(anchor)) return;
  const roots = focus ? [focus] : d.steps.filter((s) => s.inputs.includes(anchor));
  const affected = new Set(roots.flatMap((r) => [...dependentIds(d, r.id)]));
  if (
    !affected.has(check.id) ||
    p.nodes.some(
      (n) => affected.has(n.id) && (n.data.approved || (n.data.status === "running" && n.id !== check.id)),
    )
  )
    return;
  if (p.nodes.some((n) => n.data.generationTaskId && n.data.status === "running")) return;
  const cut = d.cut;
  if (seconds) {
    if (
      !cut ||
      !d.planningNote ||
      scope !== "storyboard" ||
      planFilm(d.request)?.locked ||
      seconds.length < 1 ||
      seconds.length > 12 ||
      planFilm(d.request, seconds.length)?.cut.seconds.length !== seconds.length ||
      seconds.some((n) => !Number.isInteger(n) || n < 1 || n > 10) ||
      seconds.reduce((a, b) => a + b, 0) !== cut.seconds.reduce((a, b) => a + b, 0)
    )
      return;
  }
  const id = crypto.randomUUID(),
    skill = strategy(scope, reason, prior.filter((r) => r.scope === scope).length, check.skill);
  if (!skills.has(skill)) return;
  const instruction = [
    "重新制定" + scopeNames[scope] + "。上游是原方案，需改变失败的核心做法。",
    "评审意见 · " + reason,
    "保留用户目标、品牌禁忌、交付物、画幅、总时长和价格。直接交付可替代原方案的新方案，写清新做法，300 字内。",
    seconds && "新镜头时长为 " + seconds.join("、") + " 秒。",
  ]
    .filter(Boolean)
    .join("\n");
  const next: DirectorStep = {
    id,
    action: "write",
    skill,
    purpose: "revision",
    inputs: [anchor],
    instruction,
    deliver: false,
  };
  const at = d.steps.indexOf(roots[0]);
  const steps = d.steps.map((s) => {
    if (!roots.includes(s)) return s;
    const instruction = seconds && cut && s === script ? scriptInstruction({ ...cut, seconds }) : s.instruction;
    return { ...s, instruction, inputs: s.inputs.map((i) => (i === anchor ? id : i)) };
  });
  steps.splice(at, 0, next);
  const edges = p.edges.map((e) =>
    e.source === anchor && roots.some((s) => s.id === e.target)
      ? { ...e, source: id, id: id + "-" + e.target }
      : e,
  );
  edges.push({ id: anchor + "-" + id, source: anchor, target: id, animated: true });
  const x = get(roots[0].id).position.x;
  const nodes: StudioNode[] = p.nodes.map((n) => {
    const moved = n.position.x >= x ? { ...n, position: { ...n.position, x: n.position.x + 390 } } : n;
    if (!affected.has(n.id)) return moved;
    const s = steps.find((s) => s.id === n.id)!;
    const data = clearedData(n, s);
    if (seconds && s.action === "video" && s.shot !== undefined) data.duration = seconds[s.shot] + "s";
    return { ...moved, data };
  });
  nodes.push({
    id,
    type: "studioNode",
    position: { x, y: get(roots[0].id).position.y },
    data: { nodeType: "text", status: "idle", label: "重规划 · " + scopeNames[scope], content: instruction },
  });
  const resize = seconds && cut && seconds.length !== cut.seconds.length;
  const credits =
    cost(d.steps.filter((s) => affected.has(s.id) && completed(p, s))) +
    (resize
      ? Math.max(0, seconds.length - cut.seconds.length) * (mediaCost("image") + mediaCost("video"))
      : 0);
  const revision = { id, scope, reason, credits, affected: affected.size, seconds };
  const director: DirectorPlan = {
    ...d,
    steps,
    cut: seconds && cut ? { ...cut, seconds } : cut,
    manifest: deliveryList(steps, nodes),
    checkpoint: undefined,
    revisions: [...prior, revision],
  };
  const rewired = { ...p, director, edges, nodes };
  const candidate = resize ? resizeBeforeProduction(p, rewired, check) : rewired;
  if (!candidate) return;
  verifyPlan(candidate);
  const required = d.spent + cost(candidate.director.steps.filter((s) => !completed(candidate, s)));
  return { candidate, required, revision };
}

export function applyRevision(
  p: CanvasProject,
  check: DirectorStep,
  result: NonNullable<ReturnType<typeof revise>>,
) {
  if (result.required > p.director!.budget) throw Error("重规划超出媒体积分上限");
  const snap = {
    id: crypto.randomUUID(),
    label: "重规划前 · " + scopeNames[result.revision.scope],
    createdAt: new Date().toISOString(),
    director: p.director,
    edges: p.edges,
    nodes: p.nodes.map((n) =>
      n.id === check.id
        ? {
            ...n,
            data: {
              ...n.data,
              status: "error" as const,
              content: result.revision.reason,
              outputNote: "请人工复核 · " + result.revision.reason,
              directorRepair: undefined,
            },
          }
        : n,
    ),
  };
  return {
    ...result.candidate,
    updatedAt: snap.createdAt,
    historySnapshots: [snap, ...(p.historySnapshots ?? [])].slice(0, 20),
  };
}
