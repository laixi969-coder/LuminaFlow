import type { GenerationTask, ProductItem } from "@/types/studio";
export const slotDirections: Record<string, string> = {
  白底主图: "纯白背景，主体完整居中，真实落影，不加标语。",
  "场景图 #1": "日常环境远景，交代场所与商品的尺度关系。",
  "场景图 #2": "以使用者视角近拍，演示一次真实使用。",
  "场景图 #3": "侧逆光下的材料特写，保留表面纹理。",
  "场景图 #4": "俯拍自然搭配，保持商品最醒目。",
  "卖点图 #1": "展示最重要的已确认卖点，标题留白。",
  "卖点图 #2": "用细节特写证明材料或工艺，不编造参数。",
  "卖点图 #3": "用实际动作解释使用方式，避免无法验证的承诺。",
  "卖点图 #4": "整理已知规格与选购信息，未提供的数字不写。",
};
export const productFacts = (p?: ProductItem) =>
  p ? [p.name, p.sku, p.sellingPoints].filter(Boolean).join(" · ") : "";
export function kitPlan(slots: string[], tasks: GenerationTask[], signature: string, trial: string) {
  const related = tasks.filter((t) => t.kit?.signature === signature && slots.includes(t.kit.slot));
  const pending = related.filter((t) => t.status === "running" || t.status === "queued");
  const saved = related.filter((t) => t.outputUrl && t.status === "succeeded" && t.kit?.accepted);

  const review = related.filter(
    (t) => t.kit?.decision === "review" && !t.kit.accepted && t.status === "succeeded" && t.outputUrl,
  );
  const rejected = related.filter((t) => t.kit?.decision === "rejected");
  const remaining = slots.filter(
    (slot) => ![...pending, ...saved, ...review].some((t) => t.kit?.slot === slot),
  );
  const selected = remaining.includes(trial) ? trial : remaining[0];
  const first = related.find(
    (t) =>
      t.kit?.trial &&
      t.kit.decision !== "rejected" &&
      t.kit.slot === selected &&
      !t.kit.accepted &&
      t.status === "succeeded" &&
      t.outputUrl,
  );
  saved.sort((a, b) => slots.indexOf(a.kit!.slot) - slots.indexOf(b.kit!.slot));
  const approvedTrial = saved.find((t) => t.kit?.trial);
  return { remaining, pending, saved, rejected, review, approvedTrial, first, trial: selected };
}
