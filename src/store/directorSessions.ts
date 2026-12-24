import { qualityCheck } from "@/lib/director/quality";
import { changeDesign, changeOffer, updateAmount } from "@/lib/director/commerce";
import { shots } from "@/lib/director/film";
import { create } from "zustand";
import { useStudioStore } from "./useStudioStore";
import { journey } from "@/lib/operations/activity";
import { editionLabel, revisionScope } from "@/lib/director/delivery";
import { completed, verifyPlan, type DirectorPlan } from "@/lib/director/plan";
import { deliveryArchive, preparedDelivery } from "@/lib/director/files";
import { runDirector, editPlan, invalidate } from "@/lib/director/run";

// Tab-local, deliberately excluded from workspace snapshots. Navigation is safe,
// but restoring a backup or reloading never authorizes another paid submission.
type Session = { controller?: AbortController; message: string };
export const useDirectorSessions = create<Record<string, Session>>(() => ({}));
export function showDirectorMessage(id: string, message: string) {
  useDirectorSessions.setState((s) => ({ [id]: { ...s[id], message } }));
}
export function pauseDirector(id: string) {
  useDirectorSessions.getState()[id]?.controller?.abort();
  showDirectorMessage(id, "正在暂停，已受理的任务将保留。");
}
export async function startDirector(id: string) {
  if (useDirectorSessions.getState()[id]?.controller) return;
  const controller = new AbortController();
  useDirectorSessions.setState({ [id]: { controller, message: "" } });
  let message = "";
  const run = async () => {
    const message = await runDirector(id, controller.signal);
    const current = () => useStudioStore.getState().projects.find((p) => p.id === id && !p.deleted);
    const p = current();
    if (
      !p?.director ||
      p.director.mode !== "live" ||
      p.director.strategy !== "auto" ||
      controller.signal.aborted ||
      !p.director.steps.every((s) => completed(p, s))
    )
      return message;
    if (!qualityCheck(p).approved) return "制作完成，请在交付清单中核对商品、内容与授权。";
    showDirectorMessage(id, "已通过验收，正在核对交付文件并生成 ZIP");
    const file = await deliveryArchive(p);
    if (preparedDelivery(current()) !== file) return "画布已更新，下载时将重新核对文件";
    return "已生成交付包 · " + (file.size / 1048576).toFixed(2) + " MB，可直接下载";
  };
  try {
    message = globalThis.navigator?.locks
      ? await navigator.locks.request("luminaflow:director:" + id, { ifAvailable: true }, (lock) => {
          if (!lock) throw Error("本项目正在另一个标签页运行，请回到原页面查看");
          return run();
        })
      : await run();
  } catch (e) {
    message = e instanceof Error ? e.message : "执行中断";
  } finally {
    useDirectorSessions.setState({ [id]: { message } });
  }
}

// Commit the draft once. Typing, cancelling and re-downloading never advance the edition.
type Change =
  | { kind: "poster"; title: string; price: string }
  | { kind: "clip"; reason: string; budget: number }
  | { kind: "reset" };

export function reviseStep(id: string, stepId: string, change: Change) {
  const store = useStudioStore.getState();
  const p = store.projects.find((item) => item.id === id && !item.deleted);
  if (!p || !p.director) throw Error("项目已关闭");
  if (useDirectorSessions.getState()[id]?.controller) throw Error("请先等待本次制作结束");
  const plan = verifyPlan(p);
  const target = plan.steps.find((s) => s.id === stepId);
  if (!target) throw Error("找不到修改对象");
  const ready = plan.steps.every((s) => completed(p, s));
  const patch: Partial<DirectorPlan> = { checkpoint: undefined, manualRevision: change.kind !== "reset" };
  if (change.kind === "poster") {
    const title = change.title.trim(),
      price = change.price.trim();
    if (
      target.action !== "layout" ||
      !title ||
      title.length > 60 ||
      (price && !/^\d{1,10}(?:\.\d{1,2})?$/.test(price))
    )
      throw Error("请填写标题，价签可留空或输入最多两位小数的金额");
    if (title === plan.title && price === plan.price) throw Error("标题和价签未修改");
    if (!ready) throw Error("请等待当前海报完成后再改稿");
    Object.assign(patch, {
      title: updateAmount(title, plan.price, price),
      price,
      offer: changeOffer(plan.offer, plan.price, price),
      design: changeDesign(plan.design, plan.price, price),
    });
  }
  if (change.kind === "clip") {
    if (
      !ready ||
      target.action !== "video" ||
      target.shot === undefined ||
      !change.reason.trim() ||
      change.reason.length > 500
    )
      throw Error("请在完成后填写该镜头的修改意见");
    const { required, credits } = revisionScope(p, stepId);
    if (plan.mode === "live") {
      if (!Number.isSafeInteger(change.budget) || change.budget < required)
        throw Error("请先确认返修所需的媒体上限");
      patch.budget = change.budget;
    }
    patch.repairs = [
      ...(plan.repairs ?? []),
      { target: stepId, reason: change.reason.trim(), credits: plan.mode === "live" ? credits : 0 },
    ];
  }
  let nodes = invalidate(p, stepId, change.kind === "clip" ? change.reason.trim() : undefined);
  if (change.kind === "poster") {
    if (patch.price !== plan.price && plan.price) {
      for (const step of plan.steps.filter(
        (s) => s.action === "write" && (s.deliver || s.purpose === "script"),
      )) {
        const source = nodes.find((n) => n.id === step.id)!;
        const text = source.data.content ?? "";
        const replace = (str: string) => updateAmount(str, plan.price, patch.price!);
        if (replace(text) === text) continue;
        if (source.data.approved) throw Error("请先解除含旧价文稿的定稿");
        if (!patch.price) throw Error("文稿仍引用旧金额，请先修改文稿，再移除价签");
        if (step.purpose === "script" && plan.cut) {
          const lines = shots(text, plan.cut);
          if (!plan.startedAt || lines.some((l) => replace(l.visual) !== l.visual))
            throw Error("分镜画面含旧价或使用旧版计划，请先核实镜头并返修");
          if (plan.cut.narration && lines.some((l) => replace(l.voice) !== l.voice))
            throw Error("旁白引用旧价，请同步更新口播与音轨后再改价");
          shots(replace(text), plan.cut);
        }
        const downstream = plan.steps.filter((s) => s.inputs.includes(step.id));
        if (downstream.some((s) => !["check", "assemble"].includes(s.action) && s.shot === undefined))
          throw Error("含旧价的文稿参与了媒体制作，请先核实画面");
        nodes = nodes.map((n) =>
          n.id === step.id ? { ...n, data: { ...n.data, content: replace(text) } } : n,
        );
        for (const dep of downstream)
          if (dep.action === "check" || dep.action === "assemble")
            nodes = invalidate({ ...p, nodes }, dep.id);
      }
    }
    for (const other of plan.steps)
      if (other.action === "layout" && other.id !== stepId) nodes = invalidate({ ...p, nodes }, other.id);
  }
  if (ready) patch.edition = (plan.edition ?? 1) + 1;
  verifyPlan({ ...p, nodes, director: { ...plan, ...patch } });
  if (ready) {
    store.saveCanvasSnapshot(
      id,
      editionLabel(plan) +
        " · " +
        (change.kind === "poster" ? "修改海报前" : change.kind === "clip" ? "返修片段前" : "重置分支前"),
    );
  }
  editPlan(id, patch, nodes);
  if (ready)
    journey(
      useStudioStore.getState().projects.find((item) => item.id === id)!,
      "edit",
    );
  showDirectorMessage(id, "已保留其他分支，继续后执行修改。");
}
