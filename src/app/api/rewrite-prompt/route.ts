import { measuredApi, describeModel, textReceipt } from "@/lib/operations/meter";
import { readJsonRequest } from "@/lib/api/request";
import { NextResponse } from "next/server";
import { resolveProviders } from "@/lib/providers";
import { ProviderPolicyError, providerUrlOptions, fetchModel } from "@/lib/providers/mediaAdapters";
import { IMAGE_REWRITE_SYSTEM_PROMPT, VIDEO_REWRITE_SYSTEM_PROMPT } from "@/data/directorAndAestheticSkills";
import { applyVisualIdea, formatVisualCraftHint, matchVisualIdea, matchVisualTerms } from "@/data/visualCraft";
import type { ApiProviderConfig } from "@/types/studio";

const VIDEO_REWRITE_SLUGS = new Set(["video-generate", "director", "video-edit", "video-remake"]);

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

async function handlePOST(req: Request) {
  try {
    const body = await readJsonRequest<RewriteBody>(req);
    if (body instanceof Response) return body;
    const providers = resolveProviders(body.apiConfig);
    const rawPrompt = (body.prompt || "").trim().slice(0, 3000);
    const appName = (body.appName || "商业视觉生成").slice(0, 60);
    const context = (body.context || "").slice(0, 800);

    const isVideoRewrite = Boolean(body.appSlug && VIDEO_REWRITE_SLUGS.has(body.appSlug));
    const craftQuery = `${rawPrompt}\n${context}`.trim();
    const compose = !body.appSlug || body.appSlug === "image-generate" || body.appSlug === "poster-remake";
    const idea = compose && matchVisualIdea(rawPrompt, context);

    if (providers.llm.isLive) {
      const options = providerUrlOptions("llm", providers.llm.baseUrl);
      const craftHint =
        body.appSlug === "lipsync"
          ? ""
          : formatVisualCraftHint(craftQuery, {
              isVideo: isVideoRewrite,
              includeMethods: compose || (!isVideoRewrite && body.appSlug !== "region" && !matchVisualIdea(craftQuery)),
            });
      const sys = [
        `目标应用：「${appName}」。`,
        isVideoRewrite ? VIDEO_REWRITE_SYSTEM_PROMPT : IMAGE_REWRITE_SYSTEM_PROMPT,
        craftHint,
      ]
        .filter(Boolean)
        .join("\n");

      describeModel("text", providers.llm.baseUrl, providers.llm.model, body.apiConfig?.llmApiKey, body.appSlug);
      const res = await fetchModel(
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
              `原始想法：${rawPrompt || "极简质感商业商品"}\n场景与参数补充：${context || "无"}`
            )
          ),
        },
        45000,
        options
      );

      if (res.ok) {
        const data = await res.json();
        textReceipt(data);
        const msg = data?.choices?.[0]?.message;
        const rewritten = (msg?.content || msg?.reasoning_content || "").trim();
        if (rewritten) {
          return NextResponse.json({ rewritten, providerMode: "live" });
        }
      }
    }

    // Smart contextual local rewrite fallback
    const seed = rawPrompt || "极简阳极氧化铝质感旗舰商品";
    const isVertical = context.includes("9:16");
    let rewritten = "";
    if (idea) {
      rewritten = applyVisualIdea([seed, context].filter(Boolean).join("\n"), idea);
    } else if (body.appSlug === "lipsync") {
      rewritten = `每天都在被细节打动！${seed}，三秒上手真实体验，质感与实用一次到位，评论区告诉我你最心动的配色。`;
    } else if (body.appSlug === "poster-remake") {
      const terms = matchVisualTerms(craftQuery, { limit: 2 }).map((t) => t.zh);
      const craftClause = terms.length ? `，结合${terms.join("与")}材质光影层次` : "";
      rewritten = `${seed} · 焕新登场｜大透视主体前景跃出${craftClause}，真实接触阴影与清晰文字留白安全区，核心卖点一眼可读`;
    } else if (isVideoRewrite) {
      const ratioPrefix = isVertical ? "9:16 竖屏实拍，原生居中纵深构图" : "16:9 实拍";
      const motionLine = context.includes("固定")
        ? "相机完全固定在三脚架上，画面无位移，光线沿主体边缘缓慢流转"
        : "镜头在 5 秒内从全景匀速推进，终点停在主体核心材质细节处，其余方向保持稳定";
      rewritten = `${ratioPrefix}，中近景，平视略低，机位贴近台面，50mm，f/2.2；${seed}，左侧 45° 5200K 柔光主光勾勒轮廓，台面呈现清晰接触阴影，前景下缘留有轻微虚化遮挡；${motionLine}；低饱和克制商业影调。`;
    } else if (body.appSlug === "region") {
      rewritten = `自然替换为${seed}，严格保持原画面光照方向、色温与台面接触阴影一致，无痕融合边缘透视`;
    } else {
      const terms = matchVisualTerms(craftQuery, { limit: 2 }).map((t) => t.zh);
      const craftClause = terms.length ? `，重点刻画${terms.join("与")}光学质感` : "";
      rewritten = `商业实拍，中近景，平视四分之三侧，85mm，f/2.8；${seed}，主体占画面重心并留出清晰视觉呼吸区，左侧 45° 5200K 柔光箱主光叠加右侧冷白轮廓光${craftClause}，真实材质肌理与台面接触阴影清晰可辨${context ? `；${context}` : ""}。`;
    }

    return NextResponse.json({ rewritten, providerMode: "demo" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI 帮写失败" },
      { status: err instanceof ProviderPolicyError ? 400 : 500 }
    );
  }
}

export const POST = measuredApi("/api/rewrite-prompt", handlePOST);
