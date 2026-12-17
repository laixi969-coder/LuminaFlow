import { create } from "zustand";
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
  const run = () => runDirector(id, controller.signal);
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
