import { NextResponse } from "next/server";
import { resolveProviders } from "@/lib/providers";
import {
  pollComfyUITask,
  pollFalTask,
  pollJimengTask,
  pollKlingTask,
  sanitizeSafeId,
} from "@/lib/providers/mediaAdapters";
import type { ApiProviderConfig, ExternalPollRef } from "@/types/studio";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      externalPoll: ExternalPollRef;
      remake?: boolean;
      apiConfig?: Partial<ApiProviderConfig>;
    };
    const providers = resolveProviders(body.apiConfig);
    const ref = body.externalPoll;

    if (!ref?.protocol || !ref?.taskId) {
      return NextResponse.json({ error: "缺少轮询任务凭证" }, { status: 400 });
    }

    const channel=ref.kind==="video"?providers.video:providers.image;
    if (ref.protocol!==channel.protocol) return NextResponse.json({error:"任务通道与当前配置不一致，请切回原通道后刷新。"}, {status:400});

    if (ref.protocol === "kling") {
      const creds = ref.kind === "video" ? providers.video : providers.image;
      const expectedOrigin = (creds.baseUrl || "https://api-singapore.klingai.com").replace(/\/+$/, "");
      const safeTaskId = sanitizeSafeId(ref.taskId, "Kling task_id");
      const safeVideoMode = ref.videoMode === "image2video" ? "image2video" : "text2video";
      const result = await pollKlingTask({
        pollUrl:
          ref.statusUrl ||
          `${expectedOrigin}/v1/${
            ref.kind === "image"
              ? "images/generations"
              : `videos/${safeVideoMode}`
          }/${safeTaskId}`,
        expectedOrigin,
        accessKey: creds.apiKey,
        secretKey: creds.secretKey,
        kind: ref.kind,
      });
      return NextResponse.json(result);
    }

    if (ref.protocol === "jimeng") {
      const creds = ref.kind === "video" ? providers.video : providers.image;
      const expectedOrigin = (creds.baseUrl || "https://ark.cn-beijing.volces.com/api/v3").replace(/\/+$/, "");
      const safeTaskId = sanitizeSafeId(ref.taskId, "Jimeng task_id");
      const result = await pollJimengTask({
        pollUrl:
          ref.statusUrl ||
          `${expectedOrigin}/contents/generations/tasks/${safeTaskId}`,
        expectedOrigin,
        apiKey: creds.apiKey,
      });
      return NextResponse.json(result);
    }

    if (ref.protocol === "fal") {
      const creds = ref.kind === "video" ? providers.video : providers.image;
      if (!ref.statusUrl || !ref.responseUrl) {
        return NextResponse.json({ error: "缺少 Fal.ai statusUrl/responseUrl" }, { status: 400 });
      }
      const result = await pollFalTask({
        statusUrl: ref.statusUrl,
        responseUrl: ref.responseUrl,
        apiKey: creds.apiKey,
        kind: ref.kind,
      });
      return NextResponse.json(result);
    }

    if (ref.protocol === "comfyui") {
      const result = await pollComfyUITask({
        baseUrl: providers.comfy.baseUrl,
        inlineOutput: body.remake === true,
        promptId: ref.taskId,
        kind: ref.kind,
      });
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: `不支持轮询协议：${ref.protocol}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "轮询查询异常" },
      { status: 500 }
    );
  }
}
