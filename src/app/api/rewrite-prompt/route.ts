import { readJsonRequest } from "@/lib/api/request";
import { NextResponse } from "next/server";
import { resolveProviders } from "@/lib/providers";
import { ProviderPolicyError, providerUrlOptions, fetchWithTimeout } from "@/lib/providers/mediaAdapters";
import type { ApiProviderConfig } from "@/types/studio";

interface RewriteBody {
  prompt?: string;
  appSlug?: string;
  appName?: string;
  context?: string;
  apiConfig?: Partial<ApiProviderConfig>;
}

function buildLlmPayload(model: string, systemPrompt: string, userPrompt: string) {
  const lower = model.toLowerCase();
  const isReasoning =
    lower.includes("reasoner") || /^o[134](-|$)/.test(lower) || lower.includes("/o1") || lower.includes("/o3");
  const payload: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };
  if (!isReasoning) {
    payload.temperature = lower.includes("kimi-k2.5") ? 1 : 0.7;
  }
  return payload;
}

export async function POST(req: Request) {
  try {
    const body = await readJsonRequest<RewriteBody>(req);
    if (body instanceof Response) return body;
    const providers = resolveProviders(body.apiConfig);
    const rawPrompt = (body.prompt || "").trim().slice(0, 3000);
    const appName = (body.appName || "商业视觉生成").slice(0, 60);
    const context = (body.context || "").slice(0, 800);

    if (providers.llm.isLive) {
      const options = providerUrlOptions("llm", providers.llm.baseUrl);
      const sys = `你是资深商业摄影导演与提示词工程师。请根据用户的简短想法，为「${appName}」扩写一段可直接用于 AI 生图/生视频的高质感中文提示词。
要求：
1. 明确主体姿态/材质、构图留白、物理光源方向与色温、镜头焦段与景深。
2. 严禁堆砌空洞词（如“大师级、8K、超级好看”），使用克制精准的视觉语言。
3. 直接输出最终提示词纯文本，不超过 160 字，不要加解释前缀或引号。`;

      const res = await fetchWithTimeout(
        `${providers.llm.baseUrl}/chat/completions`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${providers.llm.apiKey}`,
          },
          body: JSON.stringify(
            buildLlmPayload(
              providers.llm.model,
              sys,
              `原始想法：${rawPrompt || "极简质感商业商品"}\n场景补充：${context || "无"}`
            )
          ),
        },
        45000,
        options
      );

      if (res.ok) {
        const data = await res.json();
        const msg = data?.choices?.[0]?.message;
        const rewritten = (msg?.content || msg?.reasoning_content || "").trim();
        if (rewritten) {
          return NextResponse.json({ rewritten, providerMode: "live" });
        }
      }
    }

    // Smart contextual local rewrite fallback
    const seed = rawPrompt || "极简阳极氧化铝质感旗舰商品";
    let rewritten = "";
    if (body.appSlug === "lipsync") {
      rewritten = `每天都在被细节打动！${seed}，三秒上手真实体验，质感与实用一次到位，评论区告诉我你最心动的配色。`;
    } else if (body.appSlug === "poster-remake") {
      rewritten = `${seed} · 焕新登场｜核心材质升级，极简高级构图留白，突出核心差异化卖点`;
    } else if (body.appSlug === "video-generate" || body.appSlug === "video-edit") {
      rewritten = `${seed}，镜头极其平稳地缓慢微距前推（Dolly In），左侧 45° 柔光主光在材质表面平滑流转，真实物理细节与细腻浅景深，24fps 电影质感`;
    } else if (body.appSlug === "region") {
      rewritten = `自然替换为${seed}，严格保持原画面光照方向、色温与台面接触阴影一致，无痕融合边缘透视`;
    } else {
      rewritten = `${seed}，商业棚拍级极简构图，主体居中占比 60%，左侧 45° 5200K 柔光箱主光叠加右侧微弱冷白轮廓光，真实材质纹理与干净接触阴影，85mm 镜头 f/2.8 浅景深${context ? `，${context}` : ""}`;
    }

    return NextResponse.json({ rewritten, providerMode: "demo" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI 帮写失败" },
      { status: err instanceof ProviderPolicyError ? 400 : 500 }
    );
  }
}
