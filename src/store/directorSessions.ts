import { create } from "zustand";
import { useStudioStore } from "./useStudioStore";
import { completed } from "@/lib/director/plan";
import { deliveryArchive, preparedDelivery } from "@/lib/director/files";
import { runDirector } from "@/lib/director/run";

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
