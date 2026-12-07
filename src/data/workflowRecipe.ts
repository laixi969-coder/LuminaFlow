import type {
  SkillCategory,
  SkillDefinition,
  SkillDeliverable,
} from "@/types/studio";

export function image(
  name: string,
  instruction: string,
  aspectRatio = "3:4",
): SkillDeliverable {
  return { name, instruction, nodeType: "image", aspectRatio };
}

export function video(
  name: string,
  instruction: string,
  aspectRatio = "9:16",
): SkillDeliverable {
  return { name, instruction, nodeType: "video", aspectRatio };
}

export function copy(name: string, instruction: string): SkillDeliverable {
  return { name, instruction, nodeType: "text" };
}

export function recipe(
  id: string,
  name: string,
  category: SkillCategory,
  inputLabel: string,
  inputHint: string,
  steps: string[],
  deliverables: SkillDeliverable[],
  checks: string[],
): SkillDefinition {
  const description =
    steps[0] + "，交付" + deliverables.map((d) => d.name).join("、") + "。";
  return {
    id,
    name,
    category,
    source: "official",
    usageCount: 0,
    description,
    positiveTrigger: inputLabel + "。" + inputHint,
    systemPrompt: [
      ...steps,
      ...deliverables.map((d) => d.name + " · " + d.instruction),
      ...checks,
    ].join("\n"),
    recommendedNodeTypes: [
      ...new Set(["text" as const, ...deliverables.map((d) => d.nodeType)]),
    ],
    workflow: { inputLabel, inputHint, steps, deliverables, checks },
  };
}
