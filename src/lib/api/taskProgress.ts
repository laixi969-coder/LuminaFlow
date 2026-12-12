import { applyReceipt } from "@/store/generationTasks";
import { useStudioStore } from "@/store/useStudioStore";
import type { GenerationTask } from "@/types/studio";
import { pollGenerationTask } from "./pollGenerationTask";

type Submission = Partial<GenerationTask>;
export function submissionNotice(result: Submission, video: boolean) {
  if (result.status === "running" && result.externalPoll?.taskId && result.externalPoll.protocol &&
      result.externalPoll.kind === (video ? "video" : "image")) {
    return "任务已提交，可在生成任务中查询进度";
  }
  if (result.status !== "succeeded" || typeof result.outputUrl !== "string" || !result.outputUrl.trim()) {
    throw new Error(result.error || "未收到媒体文件或可查询的任务，请核对通道记录");
  }
  if (result.providerMode === "demo") return video ? "Demo 视频静帧预览" : "Demo 图片预览";
  return "生成任务已完成";
}

async function query(task: GenerationTask) {
  if (!task.externalPoll) throw new Error("任务缺少查询信息");
  const { id, origin } = task;
  let patch: Partial<GenerationTask>;
  try {
    const data = await pollGenerationTask(task.externalPoll, useStudioStore.getState().apiConfig, {
      project: origin?.projectId, team: origin?.teamId, remake: task.remake,
    });
    if (data.status === "failed") {
      patch = { status: "failed", error: data.error };
    } else if (data.status === "succeeded") {
      const url = data.outputUrl || data.outputs?.[0];
      if (!url || data.outputMediaType !== task.externalPoll.kind) throw new Error("未取得所需媒体文件，请继续查询");
      patch = { status: "succeeded", outputUrl: url, outputMediaType: data.outputMediaType, outputText: data.note || "生成任务已完成", outputs: data.outputs && data.outputs.length > 1 ? data.outputs : undefined };
    } else {
      patch = { outputText: data.note || "生成中，请稍后查询" };
    }
  } catch (error) {
    patch = { outputText: error instanceof Error ? error.message : "暂时无法查询任务进度" };
  }
  useStudioStore.setState(s => applyReceipt(s, id, patch));
  return useStudioStore.getState().tasks.find(t => t.id === id);
}

const active = new Map<string, ReturnType<typeof query>>();
export function refreshTask(id: string) {
  const task = useStudioStore.getState().tasks.find(t => t.id === id);
  if (task?.status !== "running" || !task.externalPoll) return Promise.resolve(task);
  const pending = active.get(id);
  if (pending) return pending;
  const request = query(task).finally(() => active.delete(id));
  active.set(id, request);
  return request;
}
