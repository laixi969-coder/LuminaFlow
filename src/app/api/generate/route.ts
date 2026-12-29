import { measuredApi, describeModel, finishedMedia, recordUsage, recordSeconds } from "@/lib/operations/meter";
import { readJsonRequest } from "@/lib/api/request";
import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { referenceLimit } from "@/lib/skills/references";
import { studioImages } from "@/data/studioImages";
import { applyVisualIdea, matchVisualIdea, VISUAL_IDEAS } from "@/data/visualCraft";
import { FormData } from "undici";
import { buildDemoVisualDataUrl, resolveProviders } from "@/lib/providers";
import {
  providerUrlOptions,
  providerFailureMessage,
  ProviderPolicyError,
  fetchModel,
  referenceBlob,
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
  requireLive?: boolean;
  promptReady?: boolean;
  requireReference?: boolean;
  referenceImageUrl?: string;
  additionalImages?: string[];
  styleReferenceUrl?: string;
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

function describeCameraAngle(azimuth?: unknown, elevation?: unknown): string[] {
  const cues: string[] = [];
  if (typeof elevation === "number" && Number.isFinite(elevation)) {
    if (elevation <= -15) cues.push("低角度仰拍");
    else if (elevation <= -8) cues.push("略低平视");
    else if (elevation >= 20) cues.push("高角度俯拍");
    else if (elevation >= 8) cues.push("略高俯视");
    else cues.push("平视");
  }
  if (typeof azimuth === "number" && Number.isFinite(azimuth)) {
    const absAz = Math.abs(azimuth);
    if (absAz <= 18) cues.push("正面朝向");
    else if (absAz <= 65) cues.push("四分之三侧朝向");
    else if (absAz <= 125) cues.push("侧面朝向");
    else cues.push("背面朝向");
  }
  return cues;
}

function normalizeCameraMotion(motion: string): string {
  const trimmed = motion.trim();
  if (!trimmed || trimmed === "自然运镜") return "";
  if (trimmed.includes("静帧") || trimmed.includes("固定三脚架")) {
    return "相机完全固定在三脚架上，画面无位移";
  }
  return trimmed;
}

function enrichPromptWithMeta(basePrompt: string, extraMeta?: Record<string, unknown>): string {
  if (!extraMeta) return basePrompt;
  // Place camera/framing/lens cues ahead of the subject prompt (镜头句前置).
  const leadCameraParts: string[] = describeCameraAngle(
    extraMeta.cameraAzimuth,
    extraMeta.cameraElevation
  );
  const lensValue =
    typeof extraMeta.lens === "string" && extraMeta.lens && extraMeta.lens !== "不指定"
      ? extraMeta.lens
      : typeof extraMeta.focalLength === "string" && extraMeta.focalLength
        ? extraMeta.focalLength
        : "";
  if (lensValue) {
    leadCameraParts.push(`镜头 ${lensValue}`);
  }
  if (typeof extraMeta.aperture === "string" && extraMeta.aperture && extraMeta.aperture !== "不指定") {
    leadCameraParts.push(`光圈 ${extraMeta.aperture}`);
  }
  if (typeof extraMeta.cameraBody === "string" && extraMeta.cameraBody) {
    leadCameraParts.push(`摄影机 ${extraMeta.cameraBody}`);
  }

  const trailingParts: string[] = [];
  if (typeof extraMeta.cameraMotion === "string" && extraMeta.cameraMotion) {
    const motionCue = normalizeCameraMotion(extraMeta.cameraMotion);
    if (motionCue) {
      trailingParts.push(`运镜：${motionCue}`);
    }
  }
  if (typeof extraMeta.lutPreset === "string" && extraMeta.lutPreset) {
    trailingParts.push(`电影调色：${extraMeta.lutPreset}`);
  }
  if (typeof extraMeta.regionMode === "string" && extraMeta.regionMode) {
    trailingParts.push(`局部编辑模式：${extraMeta.regionMode}`);
  }
  if (typeof extraMeta.platform === "string" && extraMeta.platform) {
    trailingParts.push(`平台规范：${extraMeta.platform}`);
  }
  if (typeof extraMeta.copyLanguage === "string" && extraMeta.copyLanguage) {
    trailingParts.push(`画面语言：${extraMeta.copyLanguage}`);
  }
  if (typeof extraMeta.voicePersona === "string" && extraMeta.voicePersona) {
    trailingParts.push(`音色：${extraMeta.voicePersona}`);
  }

  if (leadCameraParts.length === 0 && trailingParts.length === 0) {
    return basePrompt;
  }
  const core =
    leadCameraParts.length > 0
      ? `${leadCameraParts.join("，")}；${basePrompt}`
      : basePrompt;
  return (trailingParts.length > 0 ? `${core} · ${trailingParts.join(" · ")}` : core).slice(0, 4000);
}

async function studioReference(url?: string) {
  const key = url?.match(/^\/images\/studio\/([a-z0-9-]+)\.webp$/)?.[1];
  if (!key || !Object.hasOwn(studioImages, key)) return undefined;
  const bytes = await readFile(join(process.cwd(), "public/images/studio", key + ".webp"));
  return "data:image/webp;base64," + bytes.toString("base64");
}

async function handlePOST(req: Request) {
  try {
    const body = await readJsonRequest<GenerateRequestBody>(req, 32 * 1024 * 1024);
    if (body instanceof Response) return body;
    const providers = resolveProviders(body.apiConfig);
    const {
      appSlug,
      appName,
      prompt,
      aspectRatio = "3:4",
      duration = "5s",
      accentHex = "#e5a03b",
      count = 1,
      extraMeta,
    } = body;

    const isVideoApp = VIDEO_APPS.has(appSlug);
    const live = isVideoApp ? providers.video.isLive : providers.image.isLive;
    if (body.requireLive && !live) return NextResponse.json({error:"请先配置本次生成需要的模型通道"},{status:409});
    const referenceImageUrl = (live && await studioReference(body.referenceImageUrl)) || body.referenceImageUrl;
    const requireReference = body.requireLive === true || body.requireReference === true;
    const extras = body.additionalImages ?? [];
    if (
      !Array.isArray(extras) ||
      extras.length > 3 ||
      (extras.length && (!referenceImageUrl || body.styleReferenceUrl || isVideoApp)) ||
      extras.some(
        (url) =>
          typeof url !== "string" ||
          !/^(data:image\/(webp|jpeg|png);base64,|\/images\/studio\/[a-z0-9-]+\.webp$|https:\/\/)/.test(url),
      )
    )
      return NextResponse.json({ error: "附加参考图格式或数量无效", submitted: false }, { status: 400 });
    const styleReferenceUrl = live && !isVideoApp && body.styleReferenceUrl !== body.referenceImageUrl ? await studioReference(body.styleReferenceUrl) : undefined;
    const raw = (prompt || `${appName} commercial studio visual`).trim();
    // A director step has already applied its own constraints and selected
    // concept. Never reinterpret its references, script or revision history.
    const compose = !body.promptReady && (appSlug === "image-generate" || appSlug === "poster-remake");
    let cleanPrompt = enrichPromptWithMeta(compose ? applyVisualIdea(raw, matchVisualIdea(raw)) : raw, extraMeta);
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
      describeModel(
        "image", protocol === "comfyui" ? providers.comfy.baseUrl : providers.image.baseUrl,
        protocol === "comfyui" ? "comfyui-workflow" : modelToUse, body.apiConfig?.imageApiKey,
        appSlug, protocol === "comfyui"
      );
      if (extras.length >= referenceLimit(protocol, modelToUse))
        return NextResponse.json(
          { error: "所选模型不支持这么多张参考图，请减少参考图或切换模型", submitted: false },
          { status: 400 },
        );
      const additionalImages = await Promise.all(
        extras.map(async (url) => (await studioReference(url)) || url),
      );
      if (styleReferenceUrl && (protocol === "openai-compat" || (protocol === "fal" && modelToUse.includes("flux-2")))) {
        cleanPrompt += "\n第一张图是本次商品，第二张图只参考布光、色彩与构图，以本次商品和文案为准。";
      }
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
          styleReferenceUrl, additionalImages,
          requireReference,
          count: liveCount,
        });
        return NextResponse.json(finishedMedia(result));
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
        return NextResponse.json(finishedMedia(result));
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
        return NextResponse.json(finishedMedia(result));
      }

      if (protocol === "comfyui") {
        const result = await runComfyUIAdapter({
          kind: "image",
          baseUrl: providers.comfy.baseUrl,
          workflowJson: providers.comfy.workflowJson,
          referenceImageUrl: requireReference ? referenceImageUrl : undefined,
          prompt: cleanPrompt,
          aspectRatio,
        });
        return NextResponse.json(finishedMedia(result));
      }

      const options = providerUrlOptions("image", providers.image.baseUrl);
      const size =
        (aspectRatio === "16:9" || aspectRatio === "4:3")
          ? "1536x1024"
          : (aspectRatio === "9:16" || aspectRatio === "3:4")
            ? "1024x1536"
            : "1024x1024";

      let path="/images/generations";
      const headers:Record<string,string>={Authorization:"Bearer "+providers.image.apiKey};
      let payload: string | FormData;
      if(referenceImageUrl){
        path="/images/edits";
        const form=new FormData();
        for (const [index, ref] of [referenceImageUrl, styleReferenceUrl, ...additionalImages].entries()) {
          if (!ref) continue;
          const blob = await referenceBlob(ref);
          form.append(
            styleReferenceUrl || additionalImages.length ? "image[]" : "image",
            blob,
            (index === 0 ? "product." : "reference" + index + ".") + blob.type.split("/")[1],
          );
        }
        form.append("model",modelToUse || "gpt-image-1.5");form.append("prompt",cleanPrompt);form.append("n",String(liveCount));form.append("size",size);
        payload=form;
      }else{
        headers["Content-Type"]="application/json";
        payload=JSON.stringify({model:modelToUse || "gpt-image-1.5",prompt:cleanPrompt,n:liveCount,size});
      }
      const res=await fetchModel(providers.image.baseUrl+path,{method:"POST",headers,body:payload},60000,{...options,maxResponseBytes:32*1024*1024});

      if (!res.ok) {

        return NextResponse.json(
          { error: providerFailureMessage("图像 API 请求失败", res.status) },
          { status: 502 }
        );
      }

      const data = await res.json();
      recordUsage(data?.usage);
      const outputs: string[] = (data?.data || [])
        .map((item: { url?: string; b64_json?: string }) =>
          item.url ? item.url : item.b64_json ? `data:image/png;base64,${item.b64_json}` : ""
        )
        .filter(Boolean);

      if(!outputs.length)return NextResponse.json({error:"图像通道未返回媒体文件"},{status:502});
      return NextResponse.json(finishedMedia({
        status: "succeeded",
        providerMode: "live",
        providerLabel: `OpenAI-Compat · ${modelToUse}`,
        outputUrl: outputs[0],
        outputs,
        outputMediaType: "image",
        note: `已由图像模型 ${modelToUse} 生成`,
      }));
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
      describeModel(
        "video", protocol === "comfyui" ? providers.comfy.baseUrl : providers.video.baseUrl,
        protocol === "comfyui" ? "comfyui-workflow" : modelToUse, body.apiConfig?.videoApiKey,
        appSlug, protocol === "comfyui"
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
        return NextResponse.json(finishedMedia(result));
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
        return NextResponse.json(finishedMedia(result));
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
          requireReference,
        });
        return NextResponse.json(finishedMedia(result));
      }

      if (protocol === "comfyui") {
        const result = await runComfyUIAdapter({
          kind: "video",
          baseUrl: providers.comfy.baseUrl,
          workflowJson: providers.comfy.workflowJson,
          referenceImageUrl: requireReference ? referenceImageUrl : undefined,
          prompt: cleanPrompt,
          aspectRatio,
        });
        return NextResponse.json(finishedMedia(result));
      }

      const options = providerUrlOptions("video", providers.video.baseUrl);
      const res = await fetchModel(
        `${providers.video.baseUrl}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${providers.video.apiKey}`,
          },
          body: JSON.stringify({
            ...body.extraMeta,
            model: modelToUse,
            prompt: cleanPrompt,
            aspect_ratio: aspectRatio,
            duration,
            image_url: referenceImageUrl,
          }),
        },
        60000,
        options
      );
      if (!res.ok) {

        return NextResponse.json(
          { error: providerFailureMessage("自定义视频 API 失败", res.status) },
          { status: 502 }
        );
      }
      const data = await res.json();
      recordUsage(data?.usage);
      recordSeconds(data.duration_seconds ?? data.duration);
      const videoUrl = data.video_url || data.url || data.outputUrl;
      if (!videoUrl) return NextResponse.json({ error: "视频通道未返回媒体文件" }, { status: 502 });
      return NextResponse.json(finishedMedia({
        status: "succeeded",
        providerMode: "live",
        providerLabel: `Custom · ${modelToUse}`,
        outputUrl: videoUrl,
        outputs: videoUrl ? [videoUrl] : [],
        outputMediaType: "video",
        note: `已由自定义视频接口 ${modelToUse} 生成`,
      }));
    }

    // ===============================================================
    // LOCAL DEMO MODE FALLBACK (Slot-aware for Ecommerce Kit & Character)
    // ===============================================================
    const slotLabels = Array.isArray(extraMeta?.slotLabels)
      ? extraMeta.slotLabels.slice(0, 9).filter((slot): slot is string => typeof slot === "string").map(slot => slot.slice(0, 80))
      : null;

    const paletteCycle = [accentHex, "#e5a03b", "#2fd3c5", "#35c48b", "#d9822b", "#7c98b6"];
    const study = compose ? VISUAL_IDEAS.find(i => cleanPrompt.includes(i.usage)) : undefined;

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
            subtitle: study ? study.name + "示意" : cleanPrompt,
            aspectRatio,
            accentHex: paletteCycle[i % paletteCycle.length],
            ideaCode: study?.code,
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
      { status: err instanceof ProviderPolicyError ? 400 : 500 }
    );
  }
}

export const POST = measuredApi("/api/generate", handlePOST);
