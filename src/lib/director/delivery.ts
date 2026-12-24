import type { CanvasProject } from "@/types/studio";
import { qualityCheck } from "./quality";
import { completed, cost, mediaCost, verifyPlan, type DirectorPlan } from "./plan";
import { dependentIds } from "./revision";

export const editionLabel = (d: DirectorPlan) => "V" + String(d.edition ?? 1).padStart(2, "0");
export const hasPoster = (d: DirectorPlan) => d.steps.some((s) => s.action === "layout");
export const localLayout = (d: DirectorPlan) => d.steps.every((s) => s.action === "layout");

export function productionName(d: DirectorPlan) {
  const title = d.title.trim().replace(/[，。]+$/, "");
  if (hasPoster(d)) return (title || "商品") + " · " + (d.cut ? "上新企划" : "上新海报");
  if (d.cut && d.productName)
    return (
      d.productName +
      " · " +
      d.cut.seconds.reduce((total, s) => total + s, 0) +
      " 秒广告 · " +
      d.cut.seconds.length +
      " 镜"
    );
  if (d.cut)
    return (
      (d.request
        .split(/[，。]/)[0]
        .replace(/^拍一条\s*/, "")
        .slice(0, 26) || "广告短片") +
      " · " +
      d.cut.seconds.length +
      " 镜"
    );
  return title || "创作项目";
}

// Old home projects were named with the first 24 characters of the brief, including stale prices.
export function projectTitle(p: CanvasProject) {
  const d = p.director;
  return d &&
    (p.name === d.request.trim().slice(0, 24) ||
      (p.name.startsWith(d.title + " · 改价 ¥") && / · 改价 ¥[0-9.]+$/.test(p.name)))
    ? productionName(d)
    : p.name;
}
export function packageName(p: CanvasProject, internal: boolean) {
  const d = verifyPlan(p);
  const name = [
    d.mode === "preview" ? "预演样稿" : internal && !qualityCheck(p).approved ? "内部草稿" : "交付",
    projectTitle(p).slice(0, 48),
    hasPoster(d) && d.price && "¥" + d.price,
    editionLabel(d),
    internal ? "团队档案" : "客户成品",
  ];
  return (
    name
      .filter(Boolean)
      .join("_")
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-") + ".zip"
  );
}

export function deliveryItems(p: CanvasProject) {
  const plan = verifyPlan(p);
  return plan.steps
    .filter((s) => s.deliver)
    .map((step, i) => {
      const node = p.nodes.find((n) => n.id === step.id)!;
      const data = node.data;
      const base =
        String(i + 1).padStart(2, "0") +
        "-" +
        data.label
          .replace(/[^\p{L}\p{N}_ -]/gu, "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 65);
      const format = data.nodeType === "text" ? "text" : data.outputMediaType === "video" ? "video" : "image";
      const stem = base + (format === "image" && data.nodeType === "video" ? "-预演静帧" : "");
      const subtitles = step.purpose === "script" && !!plan.cut?.captions;
      const formats =
        format === "text"
          ? ["TXT", ...(subtitles ? ["SRT"] : [])]
          : format === "video"
            ? ["视频原格式"]
            : (step.formats ?? ["PNG", ...(data.artwork ? ["SVG"] : [])]);
      return { step, node, stem, formats, subtitles };
    });
}

export function productionState(p: CanvasProject) {
  if (!p.director) return;
  try {
    const plan = verifyPlan(p);
    const pending = plan.steps.filter((s) => !completed(p, s));
    const next = p.nodes.find((n) => n.id === pending[0]?.id);
    const ready = pending.length === 0 && plan.steps.some((s) => s.deliver);
    const outputs = plan.steps
      .filter((s) => s.deliver && !pending.includes(s))
      .map((s) => p.nodes.find((n) => n.id === s.id)!);
    const main =
      outputs.find((n) => n.data.nodeType === "video-compose") ??
      outputs.find((n) => n.data.outputUrl) ??
      outputs[0];
    const reserved =
      next?.data.status === "running" && next.data.generationTaskId ? mediaCost(pending[0].action) : 0;
    return {
      plan,
      ready,
      next,
      outputs,
      main,
      remaining: cost(pending) - reserved,
      done: plan.steps.length - pending.length,
    };
  } catch {
    // An edited manual graph can invalidate its old plan. Keep the canvas accessible for repair.
    return;
  }
}

export function revisionScope(p: CanvasProject, id: string, sharedLayout = false) {
  const d = verifyPlan(p);
  const ids = dependentIds(d, id);
  // All layout nodes use the same title and price, including multi-format campaigns.
  if (sharedLayout)
    for (const s of d.steps)
      if (s.action === "layout") for (const next of dependentIds(d, s.id)) ids.add(next);
  const steps = d.steps.filter((s) => ids.has(s.id));
  if (!steps.length) throw Error("找不到待返修步骤");
  const locked = p.nodes.some((n) => ids.has(n.id) && n.data.approved);
  return {
    steps,
    locked,
    credits: cost(steps),
    required: d.spent + cost(d.steps.filter((s) => ids.has(s.id) || !completed(p, s))),
  };
}
