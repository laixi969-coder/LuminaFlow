import type { CanvasProject } from "@/types/studio";
import { chosenDirection, completed, verifyPlan } from "./plan";
import { numericCopy, stripOffer } from "./commerce";
import { qualityCheck } from "./quality";

// Kept outside BrandKit: other teams and unrelated tools may serialize the entire kit.
export type BrandMemory = {
  teamId: string;
  brandKitId: string;
  text: string;
  projectId: string;
  channel?: string;
  edition?: number;
  variant?: NonNullable<NonNullable<CanvasProject["director"]>["design"]>["variant"];
};

export function validMemory(value: unknown): value is BrandMemory {
  if (!value || typeof value !== "object") return false;
  const m = value as Partial<BrandMemory>;
  return (
    [m.teamId, m.brandKitId, m.projectId, m.text].every((x) => typeof x === "string" && x.trim()) &&
    (m.channel === undefined || (typeof m.channel === "string" && m.channel.length <= 60)) &&
    (m.edition === undefined || (Number.isSafeInteger(m.edition) && m.edition > 0)) &&
    (m.variant === undefined || ["product", "brand", "emotion"].includes(m.variant)) &&
    m.text!.length <= 400
  );
}
// Older outcome entries allowed a date in the same field as the channel name.
function channelKey(channel = "") {
  const value = channel.normalize("NFKC").trim().toLowerCase();
  return (value.replace(/[\s·|,，/]*(?:20\d\d[-./年])?\d{1,2}[-./月]\d{1,2}日?$/, "") || value)
    .replace(/\s+/g, "")
    .replace(/^(?:xhs|rednote)$/, "小红书")
    .replace(/^douyin$/, "抖音");
}

function channelMatches(channel: string, request: string) {
  const key = channelKey(channel);
  if (!key) return false;
  const text = request
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\b(?:xhs|rednote)\b/g, "小红书")
    .replace(/\bdouyin\b/g, "抖音")
    .replace(/\s+/g, "");
  for (let at = text.indexOf(key); at >= 0; at = text.indexOf(key, at + key.length)) {
    const before = text.slice(0, at),
      after = text.slice(at + key.length);
    if (/^[a-z0-9]+$/.test(key) && (/[a-z0-9]$/.test(before) || /^[a-z0-9]/.test(after))) continue;
    if (
      /(?:不(?:要|用|需|需要)?|无需|别|排除|取消|禁止|参考|借鉴)(?:做|发|发布|投放|投|上|在|包含|用于|生成)?(?:到|在)?$/.test(
        before,
      )
    )
      continue;
    if (/(?:不要|不做|不投|无需|排除|取消)[^,。;!?]{1,24}[和、与及]$/.test(before)) continue;
    if (
      /^(?:[、和与及][^,。;!?]{1,24})?(?:都|均)?(?:除外|不要|不用|不做|不投|无需|取消)(?:了)?(?:[,。;!?]|$)/.test(
        after,
      )
    )
      continue;
    return true;
  }
  return false;
}

export function memoryFor(records: BrandMemory[], teamId: string, brandKitId?: string | null, channel = "") {
  const key = channelKey(channel);
  return brandKitId
    ? records.find((m) => m.teamId === teamId && m.brandKitId === brandKitId && channelKey(m.channel) === key)
    : undefined;
}
export function remember(records: BrandMemory[], teamId: string, p: CanvasProject, text: string, channel = "") {
  const d = verifyPlan(p);
  if (
    !p.brandKitId ||
    p.teamId !== teamId ||
    p.deleted ||
    d.mode !== "live" ||
    !chosenDirection(p) ||
    !d.steps.every((s) => completed(p, s))
  )
    throw Error("只能从当前团队已验收的品牌项目保存记忆");
  const entry = {
    channel: channel.trim(),
    edition: d.edition ?? 1,
    ...(d.design?.variant ? { variant: d.design.variant } : {}),
    teamId,
    brandKitId: p.brandKitId,
    projectId: p.id,
    text: text.trim(),
  };
  if (!validMemory(entry)) throw Error("请填写 1 至 400 字的品牌创作约定");
  return [
    entry,
    ...records.filter(
      (m) =>
        m.teamId !== teamId || m.brandKitId !== p.brandKitId || channelKey(m.channel) !== channelKey(channel),
    ),
  ];
}

// Undo only the touched slot and never overwrite an intervening edit.
export function undoMemory(records: BrandMemory[], before?: BrandMemory, after?: BrandMemory) {
  const target = after ?? before;
  if (!target || memoryFor(records, target.teamId, target.brandKitId, target.channel) !== after) return records;
  const rest = records.filter((m) => m !== after);
  return before ? [before, ...rest] : rest;
}

type BrandHint = {
  id: string;
  channel: string;
  text: string;
  projectId: string;
  edition: number;
  saved?: BrandMemory;
};

function mentionsOldPrice(text: string, d: NonNullable<CanvasProject["director"]>) {
  const normalized = numericCopy(text);
  if (stripOffer(text) !== text || /[$€£]\d|\d+(?:\.\d+)?(?:折|块钱)/.test(normalized)) return true;
  // An unlabelled number like “继续用 28” is ambiguous. Preserve explicit measurements such as 28mm.
  const prices = [d.price, d.offer?.original, d.offer?.promotion, d.offer?.regular, d.offer?.final]
    .filter(Boolean)
    .map(Number);
  const bare = /(?<![a-z\d.])\d+(?:\.\d+)?(?![\da-z%°:×]|\.\d|像素|毫升|克|秒|张|岁|度|号|天)/gi;
  return Array.from(normalized.matchAll(bare)).some(([value]) => prices.includes(Number(value)));
}

// Read results from the approved source on demand. Copying them into a durable
// brand rule would make a revoked approval or a changed proof impossible to detect.
export function brandHints(
  records: BrandMemory[],
  projects: CanvasProject[],
  team: string,
  brand: string | null | undefined,
  request: string,
  sourceId?: string,
) {
  const hints: BrandHint[] = [];
  if (!brand) return hints;
  if (!sourceId)
    for (const saved of records) {
      if (saved.teamId !== team || saved.brandKitId !== brand) continue;
      const channel = saved.channel?.trim() || "";
      if (channel && !channelMatches(channel, request)) continue;
      const id = "brand-" + channelKey(channel);
      if (hints.some((h) => h.id === id)) continue;
      hints.push({
        id,
        channel,
        saved,
        text: stripOffer(saved.text).trim(),
        projectId: saved.projectId,
        edition: saved.edition ?? 1,
      });
    }
  const candidates = projects.filter(
    (p) =>
      !p.deleted &&
      p.teamId === team &&
      p.brandKitId === brand &&
      (!sourceId || p.id === sourceId) &&
      p.director?.mode === "live" &&
      Array.isArray(p.director.qualityReports) &&
      Array.isArray(p.director.outcomes) &&
      p.director.qualityReports?.at(-1)?.decision === "accept" &&
      p.director.outcomes?.some((o) => typeof o?.channel === "string" && channelMatches(o.channel, request)),
  );
  const approvalTime = (p: CanvasProject) => Date.parse(p.director!.qualityReports!.at(-1)!.at);
  const seen = new Set<string>();
  for (const p of candidates.sort((a, b) => approvalTime(b) - approvalTime(a))) {
    try {
      const d = verifyPlan(p);
      const edition = d.edition ?? 1;
      const q = qualityCheck(p);
      if (!q.approved || q.current?.edition !== edition || !d.steps.every((s) => completed(p, s))) continue;
      for (const outcome of [...d.outcomes!].reverse()) {
        if (
          outcome.edition !== edition ||
          outcome.stamp !== q.stamp ||
          !channelMatches(outcome.channel, request)
        )
          continue;
        const channel = channelKey(outcome.channel);
        if (seen.has(channel)) continue;
        seen.add(channel);
        const text = outcome.lessons.trim();
        if (!text || mentionsOldPrice(text, d)) continue;
        hints.push({ id: "lesson-" + channel, channel, text, projectId: p.id, edition });
      }
    } catch {
      // A damaged historical project must not stop a new brief or seed recommendations.
    }
  }
  return hints;
}

export function memoryInputs(hints: BrandHint[], source?: CanvasProject) {
  const style = source && stripOffer(chosenDirection(source) ?? "").trim();
  const common = hints.find((h) => h.saved && !h.channel);
  const specific = hints.filter((h) => h.saved && h.channel);
  const advice = hints
    .filter((h) => h.text)
    .map(
      (h) => (h.channel ? "仅用于" + h.channel : "通用") + (h.saved ? "品牌约定" : "复盘建议") + " · " + h.text,
    )
    .join("\n");
  return {
    memory: source ? [style, advice].filter(Boolean).join("\n") : undefined,
    brandMemory: source ? undefined : advice || undefined,
    variant: source
      ? source.director?.design?.variant
      : ((specific.length === 1 ? specific[0].saved?.variant : undefined) ?? common?.saved?.variant),
  };
}
