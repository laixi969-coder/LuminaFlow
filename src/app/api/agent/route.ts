import { NextResponse } from "next/server";
import { resolveProviders } from "@/lib/providers";
import { assertSafeUrl, fetchWithTimeout } from "@/lib/providers/mediaAdapters";
import type { ApiProviderConfig, BrandKit, CanvasNodeType, SkillDefinition } from "@/types/studio";

interface AgentRequestBody {
  prompt: string;
  skill?: SkillDefinition | null;
  brandKit?: BrandKit | null;
  manualConfirm?: boolean;
  existingNodes?: Array<{ id: string; label: string; nodeType: CanvasNodeType }>;
  apiConfig?: Partial<ApiProviderConfig>;
}

interface PlannedNodeAction {
  nodeType: CanvasNodeType;
  label: string;
  content?: string;
  prompt?: string;
  connectToPrev?: boolean;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as AgentRequestBody;
    const providers = resolveProviders(body.apiConfig);
    const { skill, brandKit, manualConfirm = true } = body;
    const prompt = (body.prompt || "").trim().slice(0, 6000);

    if (!prompt) {
      return NextResponse.json({ error: "请输入创作需求" }, { status: 400 });
    }

    if (providers.llm.isLive) {
      assertSafeUrl(providers.llm.baseUrl, { allowLocalhost: true });
      const systemLines = [
        "你是 LuminaFlow AI 视觉画布编排助手。你的任务是把用户的创作需求拆解为清晰的视觉执行方案，并返回 JSON 结构。",
        skill
          ? `【激活技能：${skill.name}】\n规则：${skill.systemPrompt}\n成本护栏：${skill.costGuardrail || "无"}`
          : "",
        brandKit
          ? `【品牌套件：${brandKit.name}】主色 ${brandKit.primaryColor}/${brandKit.secondaryColor}，调性：${brandKit.toneOfVoice}，禁忌：${brandKit.forbiddenRules}`
          : "",
        `请严格输出 JSON（不要用 markdown 代码块包裹）：
{
  "reply": "给用户的中文回复说明（简洁、专业、列明已执行步骤）",
  "plannedNodes": [
    { "nodeType": "text|script|image|video|audio|director", "label": "节点名称", "content": "文案内容", "prompt": "生图/视频提示词", "connectToPrev": true }
  ],
  "estimatedCredits": 11
}`,
      ]
        .filter(Boolean)
        .join("\n\n");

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
            temperature: 0.7,
            messages: [
              { role: "system", content: systemLines },
              { role: "user", content: prompt },
            ],
          }),
        },
        60000
      );

      if (!res.ok) {
        const errText = await res.text();
        return NextResponse.json(
          { error: `LLM API 请求失败 (${res.status}): ${errText.slice(0, 240)}` },
          { status: 502 }
        );
      }

      const data = await res.json();
      const rawContent: string = data?.choices?.[0]?.message?.content || "";
      try {
        const cleaned = rawContent.replace(/^```json\s*/i, "").replace(/```\s*$/, "").trim();
        const parsed = JSON.parse(cleaned);
        return NextResponse.json({
          providerMode: "live",
          model: providers.llm.model,
          reply: parsed.reply || rawContent,
          plannedNodes: Array.isArray(parsed.plannedNodes) ? parsed.plannedNodes : [],
          needsConfirmation: manualConfirm && (parsed.estimatedCredits || 0) > 0,
          estimatedCredits: parsed.estimatedCredits || 11,
        });
      } catch {
        return NextResponse.json({
          providerMode: "live",
          model: providers.llm.model,
          reply: rawContent,
          plannedNodes: [
            {
              nodeType: "text",
              label: skill ? `${skill.name} · 方案` : "Agent 创意方案",
              content: rawContent,
            },
          ],
          needsConfirmation: false,
          estimatedCredits: 0,
        });
      }
    }

    // LOCAL DEMO MODE
    const brandNote = brandKit
      ? `已注入品牌套件「${brandKit.name}」（主色 ${brandKit.primaryColor}/${brandKit.secondaryColor}，禁忌：${brandKit.forbiddenRules}）。`
      : "";

    const isVideo =
      /视频|影片|分镜|运镜|短片|带货/.test(prompt) ||
      skill?.category === "影视短片" ||
      skill?.category === "专业运镜";
    const isDiagnostics = skill?.id === "result-diagnostics";

    let plannedNodes: PlannedNodeAction[] = [];
    let estimatedCredits = 11;

    if (isDiagnostics) {
      plannedNodes = [
        {
          nodeType: "text",
          label: "结果诊断与单变量改法",
          content: `针对「${prompt}」的诊断结论：\n1. 主体锚定：锁定参考图权重并简化背景修饰词。\n2. 下一次只改一处：仅将光影替换为「45° 柔光主光 + 弱轮廓光」，其余参数保持不变。`,
        },
      ];
      estimatedCredits = 0;
    } else if (isVideo) {
      plannedNodes = [
        {
          nodeType: "script",
          label: skill ? `${skill.name} · 分镜表` : "短视频分镜脚本",
          content: `围绕「${prompt}」拆解的 3 镜带货结构`,
        },
        {
          nodeType: "image",
          label: "首帧高光打样图",
          prompt: `${prompt}，电影级商业布光，高质感主体特写，清晰景深，85mm 镜头${
            brandKit ? `，品牌色 ${brandKit.secondaryColor}` : ""
          }`,
          connectToPrev: true,
        },
        {
          nodeType: "video",
          label: "AI 动态视频镜头",
          prompt: "基于首帧执行平滑微距缓推运镜（Dolly In），光线自然流转，5 秒成片质感",
          connectToPrev: true,
        },
      ];
      estimatedCredits = 39;
    } else {
      plannedNodes = [
        {
          nodeType: "text",
          label: skill ? `${skill.name} · 视觉策略` : "商业视觉与提示词方案",
          content: `【核心构图】围绕「${prompt}」构建主体占比 60% 的视觉重心。\n【光影材质】柔光箱主光 5200K + 侧面轮廓光分离背景。\n${brandNote}`,
        },
        {
          nodeType: "image",
          label: "AI 主视觉出图节点",
          prompt: `${prompt}，商业棚拍级视觉主图，精致材质纹理，干净留白构图，50mm 镜头${
            brandKit ? `，融合品牌识别色 ${brandKit.secondaryColor}` : ""
          }`,
          connectToPrev: true,
        },
      ];
      estimatedCredits = 11;
    }

    const skillTag = skill ? `已调用技能 /${skill.name}。` : "";
    const confirmNote =
      manualConfirm && estimatedCredits > 0
        ? `\n\n已先在画布创建并连线了结构节点（不消耗额度）。当前已开启「手动确认」，请点击下方按钮确认后执行媒体生成（预估 ${estimatedCredits} 额度）。`
        : "";

    return NextResponse.json({
      providerMode: "demo",
      model: "local-demo-orchestrator",
      reply: `${skillTag}${brandNote}\n已根据「${prompt}」规划画布节点与上下游连线（当前为本地预览模式，在「API 配置」填入 LLM Key 后即切换真实模型）。${confirmNote}`,
      plannedNodes,
      needsConfirmation: manualConfirm && estimatedCredits > 0,
      estimatedCredits,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Agent 请求异常" },
      { status: 500 }
    );
  }
}
