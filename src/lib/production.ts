import type {
  BrandKit,
  CanvasProject,
  DesignCommission,
  SkillDefinition,
  StudioNode,
  AssetItem,
} from "@/types/studio";
import { getWorkflow } from "./skills/workflow";

export function reviewBatch(project: CanvasProject, ids: string[]) {
  const notes = project.nodes.filter((n) => n.data.reviewState === "open" && ids.includes(n.id));
  const targets = new Set(notes.map((n) => project.edges.find((e) => e.target === n.id)?.source));
  const target = targets.size === 1 ? project.nodes.find((n) => targets.has(n.id)) : undefined;
  const comments = [...new Set(notes.map((n) => n.data.content?.trim()).filter((x): x is string => !!x))];
  const conflicts: string[] = [];
  for (const [a, b, label] of [
    [/加大|放大|变大|大一点/, /缩小|减小|变小|小一点/, "尺寸"],
    [/右移|向右/, /左移|向左/, "水平位置"],
    [/变亮|提亮/, /变暗|压暗/, "亮度"],
    [/删掉|删除|去掉/, /保留|不要删除/, "保留范围"],
  ] as const)
    if (comments.some((c) => a.test(c)) && comments.some((c) => b.test(c))) conflicts.push(label);
  if (
    new Set(
      comments.flatMap((c) =>
        Array.from(c.matchAll(/(?:改成|改为|调到|换成)\s*[¥￥]?(\d+(?:\.\d+)?)/g), (m) => m[1]),
      ),
    ).size > 1
  )
    conflicts.push("数值");
  return { target, comments, conflicts, notes };
}

export function revisionGraph(project: CanvasProject, ids: string[], instruction: string) {
  const { target, notes } = reviewBatch(project, ids);
  if (
    !target?.data.outputUrl ||
    target.data.outputMediaType === "video" ||
    !instruction.trim() ||
    notes.length !== ids.length
  )
    throw Error("请勾选同一张图片的未解决意见并核对修改要求");
  const version: StudioNode = {
    id: crypto.randomUUID(),
    type: "studioNode",
    position: { x: target.position.x + 400, y: Math.max(...project.nodes.map((n) => n.position.y + 480)) },
    data: {
      nodeType: "image",
      label: target.data.label + " · 修订稿",
      status: "idle",
      revisionNoteIds: ids,
      aspectRatio: target.data.aspectRatio,
      prompt: "只调整下列内容，其余保持原稿。\n" + instruction.trim(),
    },
  };
  return {
    version,
    nodes: [...project.nodes, version],
    edges: [...project.edges, { id: crypto.randomUUID(), source: target.id, target: version.id }],
  };
}
export function suggestRules(projects: CanvasProject[], brand: BrandKit) {
  const found = new Map<string, string[]>();
  for (const p of projects.filter((p) => !p.deleted && p.brandKitId === brand.id)) {
    for (const n of p.nodes) {
      if (n.data.reviewState !== "resolved") continue;
      const text = n.data.content?.trim();
      if (!text || text.length > 200 || brand.rules?.some((r) => r.text === text)) continue;
      found.set(text, [...(found.get(text) || []), p.name]);
    }
  }
  return [...found].filter(([, sources]) => sources.length >= 2);
}
export function commissionPlan(
  job: Pick<
    DesignCommission,
    "details" | "attachments" | "creditLimit" | "previousNotes" | "runs" | "brandKitId" | "targetProjectId"
  >,
  skill: SkillDefinition,
  assets: AssetItem[],
  brands: BrandKit[],
  projects: CanvasProject[],
) {
  const ids = job.attachments || [];
  const refs = ids.map((id) =>
    assets.find((a) => !a.deleted && a.id === id && (a.type === "image" || a.type === "character")),
  );
  const outputs = getWorkflow(skill).deliverables;
  const estimate = outputs.reduce(
    (n, s) => n + (s.nodeType === "image" ? 11 : s.nodeType === "video" ? 28 : 0),
    0,
  );
  const older = job.runs[0];
  const previous = projects.find(
    (p) => p.id === older?.projectId && !p.deleted && (p.brandKitId || null) === (job.brandKitId || null),
  );
  const comparison = previous?.nodes
    .slice()
    .reverse()
    .find((n) => n.data.textSkillId === skill.id && n.data.status === "done")?.data.content;
  const fresh = refs.filter((a) => a && !older?.attachments?.includes(a.id)).map((a) => a!.name);
  const brand = brands.find((b) => b.id === job.brandKitId);
  const target = projects.find((p) => p.id === job.targetProjectId && !p.deleted);
  const reason =
    job.targetProjectId && !target
      ? "目标画布已删除，请重选"
      : target && (target.brandKitId || null) !== (job.brandKitId || null)
        ? "目标画布的品牌与委托不符"
        : job.brandKitId && !brand
          ? "原品牌已删除，请重新选择"
          : refs.some((a) => !a)
            ? "附件已移除，请重新选择"
            : ids.length > 4
              ? "最多四张附件"
              : job.creditLimit !== undefined &&
                  (!Number.isFinite(job.creditLimit) || estimate > job.creditLimit)
                ? "预计媒体积分超出本期上限"
                : "";
  const history = [job.previousNotes?.trim(), comparison?.slice(0, 1600)].filter(Boolean).join("\n");
  const details = [
    job.details,
    history && "上期参考记录（仅作对照）\n" + history,
    older && (fresh.length ? "本期新附件：" + fresh.join("、") : "本期没有新增附件，不推断市场变化。"),
  ]
    .filter(Boolean)
    .join("\n");
  const references = refs.flatMap((a, i) =>
    a
      ? [
          {
            name: a.name,
            url: a.url,
            role:
              i === 0 && (skill.responseMode !== "visual-text" || skill.id === "sku-check")
                ? ("商品外观" as const)
                : ("待审稿" as const),
          },
        ]
      : [],
  );
  return { estimate, reason, brand, details, references, outputs, history, fresh };
}
