import type { GenerationTask } from "@/types/studio";
import type { StudioState } from "./useStudioStore";

const historyLimit = 100;
export const taskRetentionNote = `本机保留未结束任务及最近 ${historyLimit} 条结束记录`;
const ended = (t: GenerationTask) => t.status === "failed" || t.status === "succeeded";

export function retainTasks(tasks: GenerationTask[]) {
  let count = 0;
  return tasks.filter(t => !ended(t) || ++count <= historyLimit);
}

export function patchTasks(tasks: GenerationTask[], id: string, patch: Partial<GenerationTask>) {
  const previous = tasks.find(t => t.id === id);
  if (!previous) return tasks;
  const next = { ...previous, ...patch };
  // A long-running job just finished. Keep it ahead of older completed results.
  if (!ended(previous) && ended(next)) return retainTasks([next, ...tasks.filter(t => t !== previous)]);
  return tasks.map(t => t === previous ? next : t);
}

// Apply a receipt in one store transition, including its asset and the originating
// node. Retries and concurrent manual/automatic polls may deliver the same result.
export function applyReceipt(s: StudioState, id: string, patch: Partial<GenerationTask>): Partial<StudioState> {
  const task = s.tasks.find(t => t.id === id);
  if (!task || task.status !== "running") return s;
  const next: Partial<StudioState> = { tasks: patchTasks(s.tasks, id, patch) };
  const success = patch.status === "succeeded";
  if (success && patch.outputUrl) {
    next.assets = [
      {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        name: task.appName,
        productId: task.kit?.productId,
        type: patch.outputMediaType === "video" ? "video" : "image",
        url: patch.outputUrl,
        source: task.providerLabel || "Live API",
      },
      ...s.assets,
    ];
  }
  const origin = task.origin;
  if (!origin) return next;
  const project = s.projects.find(p => p.id === origin.projectId && !p.deleted);
  const node = project?.nodes.find(n => n.id === origin.nodeId && n.data.generationTaskId === id);
  if (!project || !node) return next;
  const data = { ...node.data, outputNote: patch.error || patch.outputText };
  if (success) {
    data.status = "done";
    data.outputUrl = patch.outputUrl;
    data.outputMediaType = patch.outputMediaType;
  } else if (patch.status === "failed") {
    data.status = "error";
  }
  next.projects = s.projects.map(p => p !== project ? p : {
    ...project, updatedAt: new Date().toISOString(),
    nodes: project.nodes.map(n => n === node ? { ...n, data } : n),
  });
  return next;
}
