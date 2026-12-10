import { measuredApi, bindJob, finishedMedia } from "@/lib/operations/meter";
import { readJsonRequest } from "@/lib/api/request";
import { NextResponse } from "next/server";
import { resolveProviders } from "@/lib/providers";
import {
  pollComfyUITask,
  pollFalTask,
  ProviderPolicyError,
  ProviderTaskFailedError,
  pollJimengTask,
  pollKlingTask,
} from "@/lib/providers/mediaAdapters";
import type { ApiProviderConfig, ExternalPollRef } from "@/types/studio";

async function handlePOST(req: Request) {
  try {
    const body = await readJsonRequest<{
      externalPoll: ExternalPollRef;
      remake?: boolean;
      apiConfig?: Partial<ApiProviderConfig>;
    }>(req);
    if (body instanceof Response) return body;
    const providers = resolveProviders(body.apiConfig);
    const ref = body.externalPoll;

    if (!ref?.protocol || typeof ref.taskId !== "string" || !ref.taskId || !["image", "video"].includes(ref.kind)) {
      return NextResponse.json({ error: "缺少轮询任务凭证" }, { status: 400 });
    }

    const channel = ref.kind === "video" ? providers.video : providers.image;
    const base = ref.protocol === "comfyui" ? providers.comfy.baseUrl : channel.baseUrl;
    const savedBaseMatches = ref.baseUrl === undefined || (
      URL.canParse(ref.baseUrl) && URL.canParse(base) &&
      new URL(ref.baseUrl).href.replace(/\/+$/, "") === new URL(base).href.replace(/\/+$/, "")
    );
    if (ref.protocol !== channel.protocol || !savedBaseMatches) {
      return NextResponse.json({ error: "任务通道与当前配置不一致，请切回原通道后刷新。" }, { status: 400 });
    }

    bindJob(base, ref.protocol === "comfyui" ? "" : channel.apiKey, ref.kind, ref.taskId, true);
    if (ref.protocol === "kling") {
      const result = await pollKlingTask({
        baseUrl: channel.baseUrl,
        taskId: ref.taskId,
        statusUrl: ref.statusUrl,
        videoMode: ref.videoMode,
        accessKey: channel.apiKey,
        secretKey: channel.secretKey,
        kind: ref.kind,
      });
      return NextResponse.json(finishedMedia(result));
    }

    if (ref.protocol === "jimeng") {
      const result = await pollJimengTask({
        baseUrl: channel.baseUrl,
        taskId: ref.taskId,
        statusUrl: ref.statusUrl,
        apiKey: channel.apiKey,
      });
      return NextResponse.json(finishedMedia(result));
    }

    if (ref.protocol === "fal") {
      if (!ref.statusUrl || !ref.responseUrl) {
        return NextResponse.json({ error: "缺少 Fal.ai statusUrl/responseUrl" }, { status: 400 });
      }
      const result = await pollFalTask({
        baseUrl: channel.baseUrl,
        taskId: ref.taskId,
        statusUrl: ref.statusUrl,
        responseUrl: ref.responseUrl,
        apiKey: channel.apiKey,
        kind: ref.kind,
      });
      return NextResponse.json(finishedMedia(result));
    }

    if (ref.protocol === "comfyui") {
      const result = await pollComfyUITask({
        baseUrl: providers.comfy.baseUrl,
        inlineOutput: body.remake === true || ref.inlineOutput === true,
        promptId: ref.taskId,
        kind: ref.kind,
      });
      return NextResponse.json(finishedMedia(result));
    }

    return NextResponse.json({ error: `不支持轮询协议：${ref.protocol}` }, { status: 400 });
  } catch (err) {
    if (err instanceof ProviderTaskFailedError) {
      return NextResponse.json({ status: "failed", error: err.message }, { status: 502 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "轮询查询异常" },
      { status: err instanceof ProviderPolicyError ? 400 : 502 }
    );
  }
}

export const POST = measuredApi("/api/generate/poll", handlePOST);
