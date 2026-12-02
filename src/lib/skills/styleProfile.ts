export const styleLayers = {
  overall: "媒介与表现",
  palette: "配色与用色",
  lighting: "光照与氛围",
  composition: "构图与镜头",
  materials: "材质与几何",
  typography: "文字排版",
} as const;

export const reuseFields = {
  keep: "保留的特征",
  avoid: "避开的处理",
  seed: "风格短句",
} as const;
export const styleLayerKeys = Object.keys(styleLayers) as (keyof typeof styleLayers)[];
export const reuseKeys = Object.keys(reuseFields) as (keyof typeof reuseFields)[];

export type StyleRules = Record<keyof typeof styleLayers, string | null> & {
  reuse: Record<keyof typeof reuseFields, string | null>;
};

export interface StyleProfile {
  measurements: {
    colors: { hex: string; percent: number }[];
    tone: string;
    contrast: string;
    saturation: string;
    detailDistribution: string;
    aspectRatio: string;
  };
  rules: StyleRules;
}

export const styleSubjectInstruction = "商品、人物、品牌和文案以本次简报及本次选用的主体图为准。";

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("风格档案需要 JSON 对象");
  return value as Record<string, unknown>;
}

function ruleText(value: unknown) {
  if (value == null) return null;
  if (typeof value !== "string" || value.length > 600)
    throw new Error("每项风格规则应为 600 字以内的文字或 null");
  return value.trim() || null;
}

export function readStyleRules(value: unknown): StyleRules {
  const r = record(value);
  const reuse = record(r.reuse ?? {});
  return {
    overall: ruleText(r.overall),
    palette: ruleText(r.palette),
    lighting: ruleText(r.lighting),
    composition: ruleText(r.composition),
    materials: ruleText(r.materials),
    typography: ruleText(r.typography),
    reuse: { keep: ruleText(reuse.keep), avoid: ruleText(reuse.avoid), seed: ruleText(reuse.seed) },
  };
}

export function measuredStyleSeed(m: StyleProfile["measurements"]) {
  const primary = m.colors[0];
  const shared = [m.tone, m.contrast, m.saturation, m.detailDistribution].filter((v) => !v.includes(" / "));
  return [primary.hex + " 约占画面 " + primary.percent + "%", ...shared].join("，") + "。";
}

export function fillStyleRules(profile: StyleProfile, suggestions: StyleRules): StyleRules {
  const edited = profile.rules;
  const rules = { ...suggestions, reuse: { ...suggestions.reuse } };
  for (const key of styleLayerKeys) rules[key] = edited[key]?.trim() || rules[key];
  for (const key of reuseKeys) rules.reuse[key] = edited.reuse[key]?.trim() || rules.reuse[key];
  if (suggestions.reuse.seed && edited.reuse.seed === measuredStyleSeed(profile.measurements))
    rules.reuse.seed = suggestions.reuse.seed;
  return rules;
}

export function readStyleProfile(value: unknown): StyleProfile {
  const input = record(value);
  const m = record(input.measurements);
  const measure = (key: string) => {
    const text = m[key];
    if (typeof text !== "string" || !text.trim() || text.length > 160)
      throw new Error("风格档案缺少有效的测量值");
    return text.trim();
  };
  if (!Array.isArray(m.colors) || !m.colors.length || m.colors.length > 5)
    throw new Error("风格色板需要 1 至 5 个颜色");
  const colors = m.colors.map((entry) => {
    const { hex, percent } = record(entry);
    if (typeof hex !== "string" || !/^#[0-9a-f]{6}$/i.test(hex) ||
        typeof percent !== "number" || !Number.isFinite(percent) || percent <= 0 || percent > 100)
      throw new Error("风格色板的色值或面积占比无效");
    return { hex: hex.toUpperCase(), percent };
  });
  // Each displayed share is rounded to one decimal place before export.
  if (colors.reduce((sum, color) => sum + color.percent, 0) > 100.25)
    throw new Error("风格色板的面积占比总和过大");
  const aspectRatio = measure("aspectRatio");
  if (!["1:1", "3:4", "4:3", "9:16", "16:9"].includes(aspectRatio))
    throw new Error("风格档案的画幅无效");
  return {
    measurements: {
      colors, aspectRatio,
      tone: measure("tone"), contrast: measure("contrast"),
      saturation: measure("saturation"), detailDistribution: measure("detailDistribution"),
    },
    rules: readStyleRules(input.rules),
  };
}

export function styleMeasurements(profile: StyleProfile): Partial<Record<keyof typeof styleLayers, string>> {
  const m = profile.measurements;
  return {
    palette: m.colors.map((c) => c.hex + " 约 " + c.percent + "%").join("、") + "，" + m.saturation,
    lighting: m.tone + "，" + m.contrast,
    composition: m.detailDistribution + "，参考画幅约 " + m.aspectRatio,
  };
}

export function formatStyleRules(rules: StyleRules, measured: Partial<Record<keyof typeof styleLayers, string>> = {}): string {
  const lines: string[] = [];
  for (const key of styleLayerKeys) {
    const text = [measured[key], rules[key]].filter(Boolean).join("。");
    if (text) lines.push(styleLayers[key] + " · " + text);
  }
  for (const key of reuseKeys) {
    if (rules.reuse[key]) lines.push(reuseFields[key] + " · " + rules.reuse[key]);
  }
  return lines.join("\n");
}

export function formatStyleProfile(profile: StyleProfile): string {
  return formatStyleRules(profile.rules, styleMeasurements(profile));
}
