import type { MediaAdapterResult } from "@/lib/providers/mediaAdapters";
import type { ApiProviderConfig, ExternalPollRef } from "@/types/studio";
import { operationHeaders } from "@/lib/operations/activity";

export async function pollGenerationTask(
  externalPoll: ExternalPollRef,
  apiConfig: ApiProviderConfig,
  options: { remake?: boolean; team?: string; project?: string } = {},
): Promise<MediaAdapterResult | { status: "failed"; error: string }> {
  const response = await fetch("/api/generate/poll", {
    method: "POST",
    headers: operationHeaders(options.team, options.project),
    body: JSON.stringify({ externalPoll, apiConfig, remake: options.remake }),
  });
  const data = await response.json();
  if (data.status === "failed" && typeof data.error === "string") {
    return { status: "failed", error: data.error };
  }
  if (!response.ok || (data.status !== "running" && data.status !== "succeeded")) {
    throw new Error(data.error || "暂时无法查询任务进度");
  }
  return data;
}
