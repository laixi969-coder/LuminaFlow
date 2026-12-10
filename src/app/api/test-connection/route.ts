import { measuredApi, describeModel, textReceipt } from "@/lib/operations/meter";
import { readJsonRequest } from "@/lib/api/request";
import { NextResponse } from "next/server";
import { resolveProviders } from "@/lib/providers";
import {
  cloudMediaUrlOptions,
  providerUrlOptions,
  providerFailureMessage,
  ProviderPolicyError,
  buildKlingBearerToken,
  fetchModel, fetchWithTimeout,
} from "@/lib/providers/mediaAdapters";
import type { ApiProviderConfig } from "@/types/studio";

async function handlePOST(req: Request) {
  try {
    const body = await readJsonRequest<{
      target: "llm" | "image" | "video" | "comfyui";
      apiConfig?: Partial<ApiProviderConfig>;
    }>(req);
    if (body instanceof Response) return body;
    const providers = resolveProviders(body.apiConfig);

    if (body.target === "llm") {
      if (!providers.llm.isLive) {
        return NextResponse.json({ ok: false, message: "请先填入 LLM API Key" }, { status: 400 });
      }
      const options = providerUrlOptions("llm", providers.llm.baseUrl);
      describeModel("text", providers.llm.baseUrl, providers.llm.model, body.apiConfig?.llmApiKey);
      const res = await fetchModel(
        `${providers.llm.baseUrl}/chat/completions`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${providers.llm.apiKey}`,
          },
          body: JSON.stringify({
            model: providers.llm.model,
            max_tokens: 16,
            messages: [{ role: "user", content: "Reply OK" }],
          }),
        },
        15000,
        options
      );
      if (!res.ok) {

        return NextResponse.json(
          { ok: false, message: providerFailureMessage("LLM 连接失败", res.status) },
          { status: 502 }
        );
      }
      textReceipt(await res.json().catch(() => null));
      return NextResponse.json({
        ok: true,
        message: `LLM 连接正常（${providers.llm.model}）`,
      });
    }

    const target = body.target;
    if (target !== "image" && target !== "video" && target !== "comfyui") {
      return NextResponse.json({ ok: false, message: "未知测试目标" }, { status: 400 });
    }
    if (target === "comfyui" || providers[target].protocol === "comfyui") {
      const options = providerUrlOptions("comfy", providers.comfy.baseUrl);
      const res = await fetchWithTimeout(providers.comfy.baseUrl + "/system_stats", {}, 8000, options);
      if (!res.ok) return NextResponse.json({ ok: false, message: "无法访问 ComfyUI 服务" }, { status: 502 });
      const stats = await res.json();
      return NextResponse.json({ ok: true, message: `本地 ComfyUI 已连接（设备：${stats?.devices?.[0]?.name || "GPU"}）` });
    }

    const channel = providers[target];
    const label = target === "image" ? "图像" : "视频";
    if (!channel.isLive) {
      return NextResponse.json({ ok: false, message: `请先填入${label} API Key` }, { status: 400 });
    }
    const protocol = channel.protocol;
    if (protocol === "kling" || protocol === "jimeng" || protocol === "fal") {
      cloudMediaUrlOptions(channel.baseUrl, protocol);
      if (protocol === "kling") buildKlingBearerToken(channel.apiKey, channel.secretKey);
    } else {
      providerUrlOptions(target, channel.baseUrl);
    }
    return NextResponse.json({ ok: true, message: `${label}适配器已就绪（协议：${protocol} · 模型：${channel.model}）` });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "网络请求失败" },
      { status: err instanceof ProviderPolicyError ? 400 : 500 }
    );
  }
}

export const POST = measuredApi("/api/test-connection", handlePOST);
