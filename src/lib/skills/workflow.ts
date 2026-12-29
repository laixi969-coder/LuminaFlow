import { layoutMeasurements } from "./designMeasurements";
import { layoutChoices, graphicBrief, layoutSuggestion } from "@/data/visualLayout";
import { matchVisualIdea, VISUAL_IDEAS, withVisualIdea } from "@/data/visualCraft";
import { isDesignReview, visualLayout } from "@/data/designReviewSkills";
import { referenceInstructions, type InputImage } from "./references";
import { OFFICIAL_SKILLS, SKILL_CATEGORIES } from "@/data/skills";
import { formatStyleProfile, readStyleProfile } from "./styleProfile";
import type {
  AssetItem,
  BrandKit,
  CanvasNodeType,
  SkillDefinition,
  SkillDeliverable,
  SkillWorkflow,
  StudioEdge,
  StudioNode,
} from "@/types/studio";

export function skillExamples(skill: SkillDefinition | null, assets: AssetItem[]) {
  if (!Array.isArray(skill?.exampleAssetIds)) return [];
  return skill.exampleAssetIds.flatMap(id => {
    const asset = assets.find(a => a.id === id && !a.deleted && (a.type === "image" || a.type === "character"));
    return asset ? [asset] : [];
  });
}

export function skillExample(skill: SkillDefinition | null, assets: AssetItem[]) {
  if (skill?.styleProfile) return null;
  const first = skillExamples(skill, assets)[0];
  return first ? { name: first.name, url: first.url } : null;
}

export function skillInstructions(skill: SkillDefinition) {
  return skill.styleProfile
    ? [formatStyleProfile(skill.styleProfile), skill.systemPrompt].filter(Boolean).join("\n")
    : skill.systemPrompt;
}

export function getWorkflow(skill: SkillDefinition): SkillWorkflow {
  if (skill.workflow) return skill.workflow;
  const media = [
    ...new Set(
      skill.recommendedNodeTypes.filter((t) => t === "image" || t === "video"),
    ),
  ];
  const deliverables: SkillDeliverable[] = [
    { name: "制作说明", nodeType: "text", instruction: skill.systemPrompt },
  ];
  for (const type of media) {
    deliverables.push({
      name: type === "image" ? "视觉样张" : "动态镜头",
      nodeType: type,
      instruction: skill.systemPrompt,
    });
  }
  return {
    inputLabel: "项目目标与必要素材",
    inputHint: skill.positiveTrigger,
    steps: [skill.positiveTrigger, skill.systemPrompt],
    deliverables,
    checks: [skill.costGuardrail || "核对交付物与本次需求逐项对应"],
  };
}

export const ideaSkills = new Set(["poster-production", "visual-prompt-studio", "brand-key-visual", "aesthetic-direction"]);
const ideaSearch = VISUAL_IDEAS.flatMap(i => [i.group, i.name, ...i.keywords]).join(" ");

export function searchSkills(skills: SkillDefinition[], query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return skills;
  return skills.filter((skill) => {
    const content = [
      skill.name,
      skill.category,
      skill.description,
      skill.positiveTrigger,
      ideaSkills.has(skill.id) ? ideaSearch : "",
      ...(skill.workflow?.deliverables.map((d) => d.name) || []),
    ]
      .join(" ")
      .toLocaleLowerCase();
    return words.every((word) => content.includes(word));
  });
}

export function slashQuery(value: string) {
  return (
    value.match(/(?:^|\s|[\u3000-\u9fff])\/([^/\s]*)$/u)?.[1] ??
    (value.endsWith("/") ? "" : null)
  );
}

export function applySkillQuery(value: string, skill: SkillDefinition, fallback = "") {
  const query = slashQuery(value);
  const brief = (query === null ? value : value.replace(/\/[^/\s]*$/, "")).trim() || fallback;
  const idea = query && ideaSkills.has(skill.id) && matchVisualIdea(query);
  return idea ? withVisualIdea(brief, idea.name) : brief;
}

export interface WorkflowBrief {
  subject: string;
  details: string;
  brand?: BrandKit | null;
  preference?: string;
  reference?: InputImage | null;
  references?: InputImage[];
}

export interface WorkflowAction {
  nodeType: "text" | "image" | "video" | "script";
  label: string;
  content?: string;
  prompt?: string;
  aspectRatio?: string;
  fromIndex?: number;
  connectToPrev?: boolean;
}

export function designConstraints(brand?: BrandKit | null, preference?: string) {
  return [
    brand?.toneOfVoice,
    brand?.forbiddenRules && "禁忌 " + brand.forbiddenRules,
    ...(brand?.rules ?? []).map(r => r.text),
    preference,
  ].filter(Boolean).join("\n");
}

export function previewLayout(request: string, brand?: BrandKit | null, preference?: string) {
  const context = designConstraints(brand, preference);
  return [layoutSuggestion(request, context), layoutMeasurements(request)].filter(Boolean).join("\n");
}

export function planSkill(
  skill: SkillDefinition,
  brief: WorkflowBrief,
): WorkflowAction[] {
  const workflow = getWorkflow(skill);
  const brand = brief.brand;
  const rawContext = [
    brief.subject.trim(),
    brief.details.trim(),
    brief.references?.length ? referenceInstructions(brief.references) : brief.reference && "参考素材 · " + brief.reference.name,
    brand &&
      [
        "品牌 " + brand.name,
        brand.primaryColor,
        brand.secondaryColor,
        brand.fontFamily,
        brand.toneOfVoice,
        brand.fixedModelName && "固定主体 " + brand.fixedModelName,
        brand.rules?.map(rule=>rule.text).join("、"),
        brand.forbiddenRules && "禁忌 " + brand.forbiddenRules,
      ]
        .filter(Boolean)
        .join(" / "),
    brief.preference && "创作偏好 · " + brief.preference.trim(),
  ]
    .filter(Boolean)
    .join("\n");
  const request = [brief.subject, brief.details].join("\n");
  const layoutContext = [rawContext, skill.styleProfile && formatStyleProfile(skill.styleProfile)].filter(Boolean).join("\n");
  const idea = matchVisualIdea(request, layoutContext);
  const context = idea ? rawContext : withVisualIdea(rawContext);
  const ideaBrief = idea && (ideaSkills.has(skill.id) || skill.id === visualLayout.id || skill.id === "critique-composition");
  const plan: WorkflowAction[] = [
    {
      nodeType: "text",
      label: skill.name + " · 制作简报",
      connectToPrev: false,
      content: [
        context,
        "制作步骤",
        ...workflow.steps.map((s, i) => i + 1 + ". " + s),
        "交付核对",
        ...workflow.checks,
        ideaBrief && skill.responseMode === "visual-text" && "构图建议 · " + idea.usage,
        ideaBrief && "构图复查 · " + idea.check,
        skill.id === visualLayout.id && previewLayout(request, brand, brief.preference),
      ].filter(Boolean).join("\n"),
    },
  ];
  let keyframe = 0;
  for (const output of workflow.deliverables) {
    // Image-only workflows bypass the director. Send actions, never the method catalogue.
    const graphic = output.nodeType === "image" && (skill.source === "official" || skill.styleProfile) &&
      graphicBrief.test([skill.name, output.name, request].join(" "));
    const constraints = layoutContext + "\n" + output.instruction;
    const imageIdea = graphic && idea && matchVisualIdea(request, constraints);
    const adjustments = graphic ? layoutChoices(request, imageIdea && imageIdea.code === "space" ? constraints + "\n有意留白" : constraints) : [];
    // The server supplies the built-in review instructions. Only show the editable brief.
    const directions = isDesignReview(skill) ? context : [
      output.nodeType === "image" ? withVisualIdea(context) : context,
      ...(skill.source === "custom" || skill.id === "live-graphics" ? [skillInstructions(skill)] : []),
      output.instruction,
      ...(imageIdea ? [imageIdea.usage] : []),
      ...adjustments.map(({ method }) => method.action),
      "验收 · " + workflow.checks.join(" / "),
    ].join("\n");
    plan.push({
      nodeType: output.nodeType,
      label: output.name,
      aspectRatio: output.aspectRatio,
      fromIndex: output.nodeType === "video" || output.usePreviousImage ? keyframe : 0,
      ...(output.nodeType === "image" || output.nodeType === "video"
        ? { prompt: directions }
        : { content: directions }),
    });
    if (output.nodeType === "image") keyframe = plan.length - 1;
  }
  return plan;
}

export function skillGraph(
  skill: SkillDefinition,
  brief: WorkflowBrief,
  originX = 60,
) {
  const nodes: StudioNode[] = [];
  const edges: StudioEdge[] = [];
  const link = (from: string, to: string) =>
    edges.push({
      id: "edge-" + from + "-" + to,
      source: from,
      target: to,
      animated: true,
    });
  const images = brief.references?.length ? brief.references : brief.reference ? [brief.reference] : [];
  if (images.length > 4) throw new Error("最多使用四张参考图");
  const uploads = images.map((im, i): StudioNode => ({
    id: crypto.randomUUID(),
    type: "studioNode",
    position: { x: originX, y: 100 + i * 460 },
    data: {
      nodeType: "upload",
      label: im.name,
      referenceRole: im.role,
      outputUrl: im.url,
      outputMediaType: "image",
      status: "done",
    },
  }));
  nodes.push(...uploads);
  const plan = planSkill(skill, brief);
  const ids = plan.map(() => crypto.randomUUID());
  const levels = new Map<number, number>();
  const rows = new Map<number, number>();
  plan.forEach((entry, i) => {
    const level =
      entry.fromIndex === undefined
        ? 0
        : (levels.get(entry.fromIndex) ?? 0) + 1;
    const row = rows.get(level) || 0;
    levels.set(i, level);
    rows.set(level, row + 1);
    nodes.push({
      id: ids[i],
      type: "studioNode",
      position: {
        x: originX + ((uploads.length ? 1 : 0) + level) * 380,
        y: 100 + row * 460,
      },
      data: {
        ...(skill.responseMode === "visual-text" && i > 0 && { textSkillId: skill.id }),
        nodeType: entry.nodeType,
        label: entry.label,
        prompt: entry.prompt,
        content: entry.content,
        aspectRatio: entry.aspectRatio,
        status:
          (entry.nodeType === "text" && !(skill.responseMode === "visual-text" && i > 0)) || entry.nodeType === "script"
            ? "done"
            : "idle",
      },
    });
    if (entry.fromIndex !== undefined) link(ids[entry.fromIndex], ids[i]);
    if (
      uploads.length &&
      (i === 0 || skill.responseMode === "visual-text" ||
        ((entry.nodeType === "image" || entry.nodeType === "video") && entry.fromIndex === 0))
    )
      for (const upload of uploads) link(upload.id, ids[i]);
  });
  return { nodes, edges };
}

const nodeTypes: CanvasNodeType[] = [
  "text",
  "image",
  "video",
  "script",
  "upload",
  "audio",
  "video-compose",
  "image-editor",
  "director",
];
const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
function str(v: unknown, max = 6000): string {
  if (typeof v !== "string" || !v.trim() || v.length > max)
    throw new Error("技能文件包含空字段或文字过长");
  return v.trim();
}
function lines(v: unknown): string[] {
  if (!Array.isArray(v) || !v.length || v.length > 16)
    throw new Error("技能步骤或检查项格式错误");
  return v.map((x) => str(x, 1500));
}
export type CustomSkillInput = Omit<
  SkillDefinition,
  "id" | "source" | "usageCount"
>;

export function readSkillFile(raw: string, fileName = ""): CustomSkillInput {
  if (raw.length > 131072) throw new Error("技能文件上限为 128 KB");
  if (/\.md$/i.test(fileName)) {
    const normalized = raw
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .trim();
    const header = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
    const body = normalized.slice(header?.[0].length || 0).trim();
    const meta = (key: string) =>
      header?.[1]
        .match(new RegExp("^" + key + ": +([^\\n]+)", "m"))?.[1]
        ?.trim()
        .replace(/^["']|["']$/g, "");
    const name =
      meta("name") ||
      body.match(/^# +(.+)$/m)?.[1] ||
      fileName.replace(/\.md$/i, "");
    const desc = meta("description");
    const folded = header?.[1]
      .match(/^description: +[>|]-?\n((?:[ \t]+[^\n]*(?:\n|$))+)/m)?.[1]
      ?.split("\n")
      .map((x) => x.trim())
      .join(" ")
      .trim();
    return {
      name: str(name, 100),
      category: "通用创作",
      description: (folded || desc || name).slice(0, 2000),
      positiveTrigger: "按简报调用导入的制作方法",
      systemPrompt: str(body, 60000),
      recommendedNodeTypes: ["text", "image"],
    };
  }
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("请选择从技能目录导出的 JSON 文件");
  }
  if (
    !isObject(data) ||
    data.format !== "luminaflow-skill" ||
    data.version !== 1 ||
    !isObject(data.skill)
  )
    throw new Error("不支持的技能格式或版本");
  return readCustomSkill(data.skill);
}

export function readCustomSkill(input: unknown): CustomSkillInput {
  if (!isObject(input)) throw new Error("技能格式无效");
  const category = SKILL_CATEGORIES.find(
    (c) => c === input.category && c !== "热门推荐" && c !== "发现",
  );
  if (
    !category ||
    !Array.isArray(input.recommendedNodeTypes) ||
    !input.recommendedNodeTypes.length ||
    input.recommendedNodeTypes.some((t) => !nodeTypes.includes(t))
  )
    throw new Error("技能分类或节点类型无效");
  const output: CustomSkillInput = {
    name: str(input.name, 100),
    category,
    description: str(input.description, 2000),
    positiveTrigger: str(input.positiveTrigger, 1500),
    systemPrompt: str(input.systemPrompt, 60000),
    recommendedNodeTypes: [
      ...new Set(input.recommendedNodeTypes as CanvasNodeType[]),
    ],
    negativeTrigger: input.negativeTrigger
      ? str(input.negativeTrigger, 1500)
      : undefined,
    costGuardrail: input.costGuardrail
      ? str(input.costGuardrail, 1500)
      : undefined,
  };
  if (input.workflow !== undefined) {
    const w = input.workflow;
    if (
      !isObject(w) ||
      !Array.isArray(w.deliverables) ||
      !w.deliverables.length ||
      w.deliverables.length > 16
    )
      throw new Error("工作流缺少有效交付物");
    let hasImage = false;
    const deliverables = w.deliverables.map((d): SkillDeliverable => {
      if (
        !isObject(d) ||
        !["text", "image", "video", "script"].includes(String(d.nodeType))
      )
        throw new Error("交付物类型无效");
      if (d.usePreviousImage !== undefined && typeof d.usePreviousImage !== "boolean")
        throw new Error("上游图像设置无效");
      if (d.usePreviousImage && (!hasImage || d.nodeType !== "image"))
        throw new Error("此图像交付物需要先有一张上游图像");
      if (d.nodeType === "image") hasImage = true;
      if (
        d.aspectRatio &&
        !["1:1", "3:4", "9:16", "16:9", "4:3"].includes(String(d.aspectRatio))
      )
        throw new Error("画幅无效");
      return {
        name: str(d.name, 160),
        nodeType: d.nodeType as SkillDeliverable["nodeType"],
        instruction: str(d.instruction, 60000),
        aspectRatio: d.aspectRatio as string | undefined,
        ...(d.usePreviousImage ? { usePreviousImage: true } : {}),
      };
    });
    output.workflow = {
      inputLabel: str(w.inputLabel, 240),
      inputHint: str(w.inputHint, 1500),
      steps: lines(w.steps),
      checks: lines(w.checks),
      deliverables,
    };
  }
  if (input.responseMode !== undefined) {
    const outputs = output.workflow?.deliverables;
    if (input.responseMode !== "visual-text" || outputs?.length !== 1 || outputs[0].nodeType !== "text")
      throw new Error("看图文字技能需要一项文字交付物");
    output.responseMode = input.responseMode;
  }
  if (input.styleProfile !== undefined)
    output.styleProfile = readStyleProfile(input.styleProfile);
  return output;
}

export function skillFile(skill: CustomSkillInput) {
  const {
    name,
    category,
    description,
    positiveTrigger,
    negativeTrigger,
    costGuardrail,
    systemPrompt,
    recommendedNodeTypes,
    workflow,
    styleProfile,
  } = skill;
  return JSON.stringify(
    {
      format: "luminaflow-skill",
      version: 1,
      skill: {
        name,
        category,
        description,
        positiveTrigger,
        negativeTrigger,
        costGuardrail,
        systemPrompt,
        recommendedNodeTypes,
        responseMode: skill.responseMode,
        workflow,
        styleProfile,
      },
    },
    null,
    2,
  );
}

// A handoff opens an editable brief. It never runs the receiving skill or sends
// project text in a URL. Only a completed source in that same project is eligible.
const designHandoffs = new Map([
  [visualLayout.id, ["poster-single-edit", "visual-prompt-studio", "cjk-typesetting", "layout-grid"]],
  ["critique-composition", ["poster-single-edit", visualLayout.id]],
  ["cjk-typesetting", ["editable-type-layout", visualLayout.id]],
  ["layout-grid", ["channel-relayout", visualLayout.id]],
  ["aesthetic-direction", ["visual-prompt-studio", visualLayout.id]],
  ["approved-guide", ["brand-check", visualLayout.id]],
  ["brand-check", [visualLayout.id]],
  ["visual-prompt-studio", [visualLayout.id]],
  ["interface-states", ["mobile-empty"]],
]);

export function nextDesignSkills(node: StudioNode): SkillDefinition[] {
  const { textSkillId, status, content } = node.data;
  if (status !== "done" || !textSkillId || !content?.trim()) return [];
  const ids = designHandoffs.get(textSkillId) ?? [];
  return ids.flatMap(id => OFFICIAL_SKILLS.filter(skill => skill.id === id));
}
