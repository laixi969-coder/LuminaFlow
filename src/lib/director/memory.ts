import type { CanvasProject } from "@/types/studio";
import { chosenDirection, completed, verifyPlan } from "./plan";

// Kept outside BrandKit: other teams and unrelated tools may serialize the entire kit.
export type BrandMemory = { teamId: string; brandKitId: string; text: string; projectId: string };

export function validMemory(value: unknown): value is BrandMemory {
  if (!value || typeof value !== "object") return false;
  const m = value as Partial<BrandMemory>;
  return (
    [m.teamId, m.brandKitId, m.projectId, m.text].every((x) => typeof x === "string" && x.trim()) &&
    m.text!.length <= 400
  );
}
export function memoryFor(records: BrandMemory[], teamId: string, brandKitId?: string | null) {
  return brandKitId ? records.find((m) => m.teamId === teamId && m.brandKitId === brandKitId) : undefined;
}
export function remember(records: BrandMemory[], teamId: string, p: CanvasProject, text: string) {
  const d = verifyPlan(p);
  if (
    !p.brandKitId ||
    p.teamId !== teamId ||
    p.deleted ||
    d.mode !== "live" ||
    !chosenDirection(p) ||
    !d.steps.every((s) => completed(p, s))
  )
    throw Error("只能从当前团队已验收的品牌项目保存记忆");
  const entry = { teamId, brandKitId: p.brandKitId, projectId: p.id, text: text.trim() };
  if (!validMemory(entry)) throw Error("请填写 1 至 400 字的品牌创作约定");
  return [entry, ...records.filter((m) => m.teamId !== teamId || m.brandKitId !== p.brandKitId)];
}
