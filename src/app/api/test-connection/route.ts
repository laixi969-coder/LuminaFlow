import { NextResponse } from "next/server";
import { resolveProviders } from "@/lib/providers";
import {
  assertSafeUrl,
  buildKlingBearerToken,
  fetchWithTimeout,
} from "@/lib/providers/mediaAdapters";
import type { ApiProviderConfig } from "@/types/studio";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      target: "llm" | "image" | "video" | "comfyui";
      apiConfig?: Partial<ApiProviderConfig>;
    };
    const providers = resolveProviders(body.apiConfig);

    if (body.target === "llm") {
      if (!providers.llm.isLive) {
        return NextResponse.json({ ok: false, message: "请先填入 LLM API Key" }, { status: 400 });
      }
      assertSafeUrl(providers.llm.baseUrl, { allowLocalhost: true });
      const res = await fetchWithTimeout(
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
        { allowLocalhost: true }
      );
      if (!res.ok) {
        const text = await res.text();
        return NextResponse.json(
          { ok: false, message: `LLM 连接失败 (${res.status}): ${text.slice(0, 180)}` },
          { status: 502 }
        );
      }
      return NextResponse.json({
        ok: true,
        message: `LLM 连接正常（${providers.llm.model}）`,
      });
    }

    if (body.target === "comfyui") {
      assertSafeUrl(providers.comfy.baseUrl, { allowLocalhost: true });
      const res = await fetchWithTimeout(
        `${providers.comfy.baseUrl}/system_stats`,
        {},
        8000,
        { allowLocalhost: true }
      );
      if (!res.ok) {
        return NextResponse.json(
          { ok: false, message: `无法连接本地 ComfyUI (${providers.comfy.baseUrl})` },
          { status: 502 }
        );
      }
      const stats = await res.json();
      const device = stats?.devices?.[0]?.name || "GPU";
      return NextResponse.json({
        ok: true,
        message: `本地 ComfyUI 已连接（设备：${device}）`,
      });
    }

    if (body.target === "image") {
      if (providers.image.protocol === "comfyui") {
        assertSafeUrl(providers.comfy.baseUrl, { allowLocalhost: true });
        const res = await fetchWithTimeout(
          `${providers.comfy.baseUrl}/system_stats`,
          {},
          8000,
          { allowLocalhost: true }
        );
        return res.ok
          ? NextResponse.json({ ok: true, message: "ComfyUI 本地生图服务已连通" })
          : NextResponse.json({ ok: false, message: "无法访问 ComfyUI 本地服务" }, { status: 502 });
      }
      if (!providers.image.isLive) {
        return NextResponse.json({ ok: false, message: "请先填入图像 API Key" }, { status: 400 });
      }
      if (providers.image.protocol === "kling") {
        assertSafeUrl(providers.image.baseUrl, { allowLocalhost: false });
        const token = buildKlingBearerToken(providers.image.apiKey, providers.image.secretKey);
        return NextResponse.json({
          ok: true,
          message: `可灵图像认证已就绪（${providers.image.secretKey ? "AK/SK HS256 JWT" : "Bearer Token"}，len ${token.length}）`,
        });
      }
      assertSafeUrl(providers.image.baseUrl, { allowLocalhost: true });
      return NextResponse.json({
        ok: true,
        message: `图像适配器已就绪（协议：${providers.image.protocol} · 模型：${providers.image.model}）`,
      });
    }

    if (body.target === "video") {
      if (providers.video.protocol === "comfyui") {
        assertSafeUrl(providers.comfy.baseUrl, { allowLocalhost: true });
        const res = await fetchWithTimeout(
          `${providers.comfy.baseUrl}/system_stats`,
          {},
          8000,
          { allowLocalhost: true }
        );
        return res.ok
          ? NextResponse.json({ ok: true, message: "ComfyUI 本地视频工作流服务已连通" })
          : NextResponse.json({ ok: false, message: "无法访问 ComfyUI 本地服务" }, { status: 502 });
      }
      if (!providers.video.isLive) {
        return NextResponse.json({ ok: false, message: "请先填入视频 API Key" }, { status: 400 });
      }
      if (providers.video.protocol === "kling") {
        assertSafeUrl(providers.video.baseUrl, { allowLocalhost: false });
        buildKlingBearerToken(providers.video.apiKey, providers.video.secretKey);
        return NextResponse.json({
          ok: true,
          message: `可灵视频已就绪（${providers.video.secretKey ? "AK/SK JWT 签名" : "Bearer"} · ${providers.video.model}）`,
        });
      }
      assertSafeUrl(providers.video.baseUrl, { allowLocalhost: true });
      return NextResponse.json({
        ok: true,
        message: `视频适配器已就绪（协议：${providers.video.protocol} · 模型：${providers.video.model}）`,
      });
    }

    return NextResponse.json({ ok: false, message: "未知测试目标" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "网络请求失败" },
      { status: 500 }
    );
  }
}
