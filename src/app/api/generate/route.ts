import { NextResponse } from "next/server";
import { FormData } from "undici";
import { buildDemoVisualDataUrl, resolveProviders } from "@/lib/providers";
import {
  assertSafeUrl,
  fetchWithTimeout,
  runComfyUIAdapter,
  runFalAdapter,
  runJimengAdapter,
  runKlingAdapter,
} from "@/lib/providers/mediaAdapters";
import { LATEST_IMAGE_MODELS, LATEST_VIDEO_MODELS } from "@/data/models";
import type { ApiProviderConfig } from "@/types/studio";

interface GenerateRequestBody {
  appSlug: string;
  appName: string;
  prompt: string;
  aspectRatio?: string;
  quality?: string;
  duration?: string;
  model?: string;
  count?: number;
  referenceImageUrl?: string;
  accentHex?: string;
  extraMeta?: Record<string, unknown>;
  apiConfig?: Partial<ApiProviderConfig>;
}

const VIDEO_APPS = new Set([
  "video-generate",
  "video-edit",
  "video-expand",
  "color-grade",
  "lipsync",
  "video-upscale",
  "video-remake",
]);

function pickCompatibleModel(
  requestedModel: string | undefined,
  configuredModel: string,
  activeProtocol: string,
  catalog: typeof LATEST_IMAGE_MODELS
): string {
  const req = (requestedModel || "").trim();
  if (!req) return configuredModel;
  const known = catalog.find((m) => m.id === req);
  if (!known || !known.protocol || known.protocol === activeProtocol) {
    return req;
  }
  return configuredModel;
}

function enrichPromptWithMeta(basePrompt: string, extraMeta?: Record<string, unknown>): string {
  if (!extraMeta) return basePrompt;
  const parts: string[] = [basePrompt];
  if (typeof extraMeta.cameraBody === "string" && extraMeta.cameraBody) {
    parts.push(`摄影机：${extraMeta.cameraBody}`);
  }
  if (typeof extraMeta.lens === "string" && extraMeta.lens && extraMeta.lens !== "不指定") {
    parts.push(`镜头：${extraMeta.lens}`);
  }
  if (typeof extraMeta.aperture === "string" && extraMeta.aperture && extraMeta.aperture !== "不指定") {
    parts.push(`光圈：${extraMeta.aperture}`);
  }
  if (typeof extraMeta.lutPreset === "string" && extraMeta.lutPreset) {
    parts.push(`电影调色：${extraMeta.lutPreset}`);
  }
  if (typeof extraMeta.regionMode === "string" && extraMeta.regionMode) {
    parts.push(`局部编辑模式：${extraMeta.regionMode}`);
  }
  if (typeof extraMeta.platform === "string" && extraMeta.platform) {
    parts.push(`平台规范：${extraMeta.platform}`);
  }
  if (typeof extraMeta.copyLanguage === "string" && extraMeta.copyLanguage) {
    parts.push(`画面语言：${extraMeta.copyLanguage}`);
  }
  if (typeof extraMeta.cameraMotion === "string" && extraMeta.cameraMotion) {
    parts.push(`运镜：${extraMeta.cameraMotion}`);
  }
  if (typeof extraMeta.voicePersona === "string" && extraMeta.voicePersona) {
    parts.push(`音色：${extraMeta.voicePersona}`);
  }
  return parts.join(" · ").slice(0, 4000);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as GenerateRequestBody;
    const providers = resolveProviders(body.apiConfig);
    const {
      appSlug,
      appName,
      prompt,
      aspectRatio = "3:4",
      duration = "5s",
      accentHex = "#e5a03b",
      count = 1,
      referenceImageUrl,
      extraMeta,
    } = body;

    const isVideoApp = VIDEO_APPS.has(appSlug);
    const cleanPrompt = enrichPromptWithMeta(
      (prompt || `${appName} commercial studio visual`).trim(),
      extraMeta
    );
    const safeCount = Math.min(Math.max(Number(count) || 1, 1), 9);

    // ===============================================================
    // IMAGE GENERATION ROUTING
    // ===============================================================
    if (!isVideoApp && providers.image.isLive) {
      const protocol = providers.image.protocol;
      const modelToUse = pickCompatibleModel(
        body.model,
        providers.image.model,
        protocol,
        LATEST_IMAGE_MODELS
      );
      const liveCount = Math.min(safeCount, 4);

      if (protocol === "fal") {
        const result = await runFalAdapter({
          kind: "image",
          baseUrl: providers.image.baseUrl,
          apiKey: providers.image.apiKey,
          model: modelToUse || "fal-ai/flux-2-pro",
          prompt: cleanPrompt,
          aspectRatio,
          referenceImageUrl,
          count: liveCount,
        });
        return NextResponse.json(result);
      }

      if (protocol === "jimeng") {
        const result = await runJimengAdapter({
          kind: "image",
          baseUrl: providers.image.baseUrl,
          apiKey: providers.image.apiKey,
          model: modelToUse || "doubao-seedream-5-0-260128",
          prompt: cleanPrompt,
          aspectRatio,
          referenceImageUrl,
        });
        return NextResponse.json(result);
      }

      if (protocol === "kling") {
        const result = await runKlingAdapter({
          kind: "image",
          baseUrl: providers.image.baseUrl,
          accessKey: providers.image.apiKey,
          secretKey: providers.image.secretKey,
          model: modelToUse || "kling-v2-1",
          prompt: cleanPrompt,
          aspectRatio,
          referenceImageUrl,
          count: liveCount,
        });
        return NextResponse.json(result);
      }

      if (protocol === "comfyui") {
        const result = await runComfyUIAdapter({
          kind: "image",
          baseUrl: providers.comfy.baseUrl,
          workflowJson: providers.comfy.workflowJson,
          prompt: cleanPrompt,
          aspectRatio,
        });
        return NextResponse.json(result);
      }

      assertSafeUrl(providers.image.baseUrl, { allowLocalhost: true });
      const size =
        aspectRatio === "16:9"
          ? "1536x1024"
          : aspectRatio === "9:16"
            ? "1024x1536"
            : "1024x1024";

      let path="/images/generations";
      const headers:Record<string,string>={Authorization:"Bearer "+providers.image.apiKey};
      let payload: string | FormData;
      if(body.referenceImageUrl){
        const match=body.referenceImageUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
        if(!match || match[2].length>12*1024*1024)return NextResponse.json({error:"此图像编辑通道需要 9 MB 以内的 PNG、JPEG 或 WebP 本地参考图"}, {status:400});
        path="/images/edits";
        const form=new FormData();
        form.append("image",new Blob([new Uint8Array(Buffer.from(match[2],"base64"))],{type:match[1]}),"reference."+match[1].split("/")[1]);
        form.append("model",modelToUse || "gpt-image-1.5");form.append("prompt",cleanPrompt);form.append("n",String(liveCount));form.append("size",size);
        payload=form;
      }else{
        headers["Content-Type"]="application/json";
        payload=JSON.stringify({model:modelToUse || "gpt-image-1.5",prompt:cleanPrompt,n:liveCount,size});
      }
      const res=await fetchWithTimeout(providers.image.baseUrl+path,{method:"POST",headers,body:payload},60000,{allowLocalhost:true,maxResponseBytes:32*1024*1024});

      if (!res.ok) {
        const errText = await res.text();
        return NextResponse.json(
          { error: `图像 API 请求失败 (${res.status}): ${errText.slice(0, 240)}` },
          { status: 502 }
        );
      }

      const data = await res.json();
      const outputs: string[] = (data?.data || [])
        .map((item: { url?: string; b64_json?: string }) =>
          item.url ? item.url : item.b64_json ? `data:image/png;base64,${item.b64_json}` : ""
        )
        .filter(Boolean);

      if(!outputs.length)return NextResponse.json({error:"图像通道未返回媒体文件"},{status:502});
      return NextResponse.json({
        status: "succeeded",
        providerMode: "live",
        providerLabel: `OpenAI-Compat · ${modelToUse}`,
        outputUrl: outputs[0],
        outputs,
        outputMediaType: "image",
        note: `已由图像模型 ${modelToUse} 生成`,
      });
    }

    // ===============================================================
    // VIDEO GENERATION ROUTING
    // ===============================================================
    if (isVideoApp && providers.video.isLive) {
      const protocol = providers.video.protocol;
      const modelToUse = pickCompatibleModel(
        body.model,
        providers.video.model,
        protocol,
        LATEST_VIDEO_MODELS
      );

      if (protocol === "kling") {
        const result = await runKlingAdapter({
          kind: "video",
          baseUrl: providers.video.baseUrl,
          accessKey: providers.video.apiKey,
          secretKey: providers.video.secretKey,
          model: modelToUse || "kling-v2-6",
          prompt: cleanPrompt,
          aspectRatio,
          duration,
          mode: providers.video.qualityMode,
          referenceImageUrl,
        });
        return NextResponse.json(result);
      }

      if (protocol === "jimeng") {
        const result = await runJimengAdapter({
          kind: "video",
          baseUrl: providers.video.baseUrl,
          apiKey: providers.video.apiKey,
          model: modelToUse || "doubao-seedance-2-0-260128",
          prompt: cleanPrompt,
          aspectRatio,
          referenceImageUrl,
        });
        return NextResponse.json(result);
      }

      if (protocol === "fal") {
        const result = await runFalAdapter({
          kind: "video",
          baseUrl: providers.video.baseUrl,
          apiKey: providers.video.apiKey,
          model: modelToUse || "fal-ai/kling-video/v2.6/pro/text-to-video",
          prompt: cleanPrompt,
          aspectRatio,
          duration,
          referenceImageUrl,
        });
        return NextResponse.json(result);
      }

      if (protocol === "comfyui") {
        const result = await runComfyUIAdapter({
          kind: "video",
          baseUrl: providers.comfy.baseUrl,
          workflowJson: providers.comfy.workflowJson,
          prompt: cleanPrompt,
          aspectRatio,
        });
        return NextResponse.json(result);
      }

      assertSafeUrl(providers.video.baseUrl, { allowLocalhost: true });
      const res = await fetchWithTimeout(
        `${providers.video.baseUrl}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${providers.video.apiKey}`,
          },
          body: JSON.stringify({
            model: modelToUse,
            prompt: cleanPrompt,
            aspect_ratio: aspectRatio,
            duration,
            image_url: referenceImageUrl,
            ...body.extraMeta,
          }),
        },
        60000,
        { allowLocalhost: true }
      );
      if (!res.ok) {
        const errText = await res.text();
        return NextResponse.json(
          { error: `自定义视频 API 失败 (${res.status}): ${errText.slice(0, 240)}` },
          { status: 502 }
        );
      }
      const data = await res.json();
      const videoUrl = data.video_url || data.url || data.outputUrl;
      return NextResponse.json({
        status: "succeeded",
        providerMode: "live",
        providerLabel: `Custom · ${modelToUse}`,
        outputUrl: videoUrl,
        outputs: videoUrl ? [videoUrl] : [],
        outputMediaType: "video",
        note: `已由自定义视频接口 ${modelToUse} 生成`,
      });
    }

    // ===============================================================
    // LOCAL DEMO MODE FALLBACK (Slot-aware for Ecommerce Kit & Character)
    // ===============================================================
    const slotLabels = Array.isArray(extraMeta?.slotLabels)
      ? (extraMeta.slotLabels as string[]).slice(0, 9)
      : null;

    const paletteCycle = [accentHex, "#e5a03b", "#2fd3c5", "#35c48b", "#d9822b", "#7c98b6"];

    const outputs = slotLabels && slotLabels.length > 0
      ? slotLabels.map((slot, i) =>
          buildDemoVisualDataUrl({
            title: `${appName} · ${slot}`,
            subtitle: cleanPrompt,
            aspectRatio,
            accentHex: paletteCycle[i % paletteCycle.length],
            badge: slot.toUpperCase(),
          })
        )
      : Array.from({ length: safeCount }).map((_, i) =>
          buildDemoVisualDataUrl({
            title: `${appName}${safeCount > 1 ? ` · #${i + 1}` : ""}`,
            subtitle: cleanPrompt,
            aspectRatio,
            accentHex: paletteCycle[i % paletteCycle.length],
            badge: isVideoApp ? "DEMO VIDEO FRAME" : "DEMO STUDIO FRAME",
          })
        );

    return NextResponse.json({
      status: "succeeded",
      providerMode: "demo",
      providerLabel: "Local Demo",
      outputUrl: outputs[0],
      outputs,
      outputLabels: slotLabels || undefined,
      outputMediaType: "image",
      note: isVideoApp
        ? "本地 Demo 帧已就绪 · 在「API 配置」接入可灵 / 即梦 / Fal / ComfyUI 后自动出 MP4"
        : "本地 Demo 渲染已就绪 · 在「API 配置」接入图像 Key 或本地 ComfyUI 后自动出实拍图",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "生成请求异常" },
      { status: 500 }
    );
  }
}
