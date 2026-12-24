import { loadImage, newCanvas, sourceStamp } from "@/lib/artwork/layout";
import type { CanvasProject, StudioNodeData } from "@/types/studio";
import { quantities, quantityConflict } from "./commerce";
import type { DirectorPlan } from "./plan";

export const axes = [
  ["商品与事实", 25, "型号、规格、价格和事实可逐项追溯"],
  ["视觉审美", 20, "主体清楚，缩略图可读，画面与声音连贯"],
  ["品牌一致", 15, "标志、字体、色彩和语气符合品牌要求"],
  ["创意辨识", 15, "换成竞品后创意仍成立吗？"],
  ["营销表达", 15, "购买顾虑、卖点证据、渠道和行动明确"],
  ["交付完整", 10, "已逐件核对尺寸、文件、授权与修改意见"],
] as const;
export type QualityReport = {
  stamp: string;
  edition: number;
  reviewer: string;
  at: string;
  scores: number[];
  decision: "accept" | "reject";
  note: string;
};
export type Outcome = {
  edition: number;
  stamp: string;
  channel: string;
  impressions: number;
  clicks: number;
  orders: number;
  lessons: string;
};
export function grade(scores: number[]) {
  if (scores.length !== axes.length || scores.some((n) => !Number.isInteger(n) || n < 1 || n > 5))
    throw Error("请逐项评分（1 至 5）");
  return axes.reduce((sum, [, weight], i) => sum + (weight * scores[i]) / 5, 0);
}
export function validateOutcome(r: Outcome) {
  if (
    !r ||
    !Number.isSafeInteger(r.edition) ||
    r.edition < 1 ||
    typeof r.stamp !== "string" ||
    typeof r.channel !== "string" ||
    !r.channel.trim() ||
    r.channel.length > 80 ||
    typeof r.lessons !== "string" ||
    r.lessons.length > 400 ||
    [r.impressions, r.clicks, r.orders].some((n) => !Number.isSafeInteger(n) || n < 0) ||
    r.clicks > r.impressions ||
    r.orders > r.clicks
  )
    throw Error("请填写渠道及同口径非负整数，曝光 ≥ 点击 ≥ 成交");
}
export function validateReview(r: QualityReport) {
  if (
    !r ||
    !Number.isSafeInteger(r.edition) ||
    r.edition < 1 ||
    typeof r.stamp !== "string" ||
    typeof r.reviewer !== "string" ||
    !r.reviewer.trim() ||
    r.reviewer.length > 50 ||
    typeof r.note !== "string" ||
    !r.note.trim() ||
    r.note.length > 800 ||
    typeof r.at !== "string" ||
    !Number.isFinite(Date.parse(r.at)) ||
    !["accept", "reject"].includes(r.decision) ||
    !Array.isArray(r.scores)
  )
    throw Error("请填写复核人和可追溯的复核意见");
  grade(r.scores);
  if (r.decision === "accept" && r.scores[0] !== 5)
    throw Error("商品与事实须全部核实，其他高分不能抵消错款或错价");
}
const mediaHashes = new WeakMap<StudioNodeData, string>();
function fileStamp(data: StudioNodeData) {
  let hash = mediaHashes.get(data);
  if (!hash && data.outputUrl) {
    hash = sourceStamp(data.outputUrl);
    mediaHashes.set(data, hash);
  }
  return hash;
}
const hashes = new WeakMap<StudioNodeData, string>();
function fingerprint(data: StudioNodeData) {
  let hash = hashes.get(data);
  if (!hash) {
    hash = sourceStamp(
      JSON.stringify([
        data.label,
        data.content,
        data.inputStamp,
        data.reviewState,
        data.reviewPriority,
        data.outputNote,
        data.artwork?.layout,
        data.referenceRole,
        fileStamp(data),
      ]),
    );
    hashes.set(data, hash);
  }
  return hash;
}
export function proofStamp(p: CanvasProject) {
  const d = p.director!;
  return sourceStamp(
    JSON.stringify([
      d.mode,
      d.edition ?? 1,
      d.title,
      d.price,
      d.offer,
      d.productKey,
      d.facts,
      d.manifest,
      d.cut,
      p.nodes.map((n) => fingerprint(n.data)),
    ]),
  );
}
const normalized = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
function checkClaims(text: string, d: DirectorPlan) {
  const errors: string[] = [];
  const copy = normalized(text);
  const conflict = quantityConflict(text, d.facts?.verified);
  if (conflict) errors.push(conflict);
  const terms = [d.facts?.forbidden, d.facts?.pending]
    .filter(Boolean)
    .join("\n")
    .split(/[，,、;；\n]/)
    .map(normalized)
    .filter(Boolean);
  for (const term of terms) if (copy.includes(term)) errors.push("包含禁用或待核实内容「" + term + "」");
  const verified = normalized(
    (d.facts?.verified ?? "")
      .split("\n")
      .filter((line) => /[^｜|]+[｜|][^｜|]+/.test(line))
      .map((line) => line.split(/[｜|]/)[0])
      .join("\n"),
  );
  for (const raw of d.facts?.verified?.split("\n") ?? []) {
    if (raw.trim() && copy.includes(normalized(raw)) && !/[｜|]/.test(raw))
      errors.push("卖点未标明资料来源「" + raw + "」");
  }
  for (const m of copy.matchAll(
    /(?:\d+(?:\.\d+)?(?:小时|天|分钟|%)(?:不漏|防漏|续航|保温|保冷|见效|持久|有效)?|全网第一|唯一指定|永久有效|治疗|根治)/g,
  )) {
    if (!verified.includes(m[0])) errors.push("缺少证明「" + m[0] + "」");
  }
  if (d.offer)
    for (const match of copy.matchAll(
      /(?:¥(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)元|(?:售价|活动价|到手价|现价|价签)[:为]?(\d+(?:\.\d+)?))/g,
    )) {
      const amount = match[1] || match[2] || match[3];
      const prefix = copy.slice(0, match.index);
      if (
        !d.offer.hidden &&
        ((prefix.endsWith("满") && amount === d.offer.threshold) ||
          (prefix.endsWith("减") && amount === d.offer.discount))
      )
        continue;
      if (!d.price || Number(amount) !== Number(d.price)) errors.push("与价签不一致「" + match[0] + "」");
    }
  return errors;
}
export function qualityCheck(p: CanvasProject) {
  const d = p.director!;
  const errors = new Set<string>(),
    warnings = new Set<string>(),
    seen = new Set<string>();
  for (const n of p.nodes) {
    const a = n.data;
    if (a.reviewState === "open")
      (a.reviewPriority === "suggestion" ? warnings : errors).add(
        "尚有未解决批注 · " + (a.reviewEdition ? "V" + a.reviewEdition + " · " : "") + a.label,
      );
    if (/补边|放大|人工复核/.test(a.outputNote ?? "")) warnings.add(a.label + " · " + a.outputNote);
    const s = d.steps.find((step) => step.id === n.id);
    if (!s || (!s.deliver && s.purpose !== "script")) continue;
    if (a.outputUrl) {
      const id = fileStamp(a)!;
      if (seen.has(id)) warnings.add("成品重复 · " + a.label);
      seen.add(id);
    }
    const layout = a.artwork?.layout;
    const layers = layout?.layers.filter((l) => !l.hidden) ?? [];
    if (s.action === "layout") {
      const expected = {
        title: d.title,
        price: d.price ? "¥" + d.price : "",
        subtitle: d.design?.subtitle,
        cta: d.design?.cta,
        sellingPoint: d.design?.sellingPoint,
        brand: d.design?.logoUrl ? undefined : d.design?.logoText,
      };
      for (const [role, value] of Object.entries(expected)) {
        if (
          value &&
          !layers.some(
            (l) => l.kind === "text" && (!l.role || l.role === role) && l.text.trim() === value.trim(),
          )
        )
          errors.add(a.label + " · 缺失或改动「" + value + "」");
      }
      if (d.design?.logoUrl && !layers.some((l) => l.kind === "logo" && l.logo))
        errors.add(a.label + " · 缺少品牌标志");
      layout?.review?.warnings.forEach((msg) => warnings.add(a.label + " · " + msg));
    }
    const text = layout
      ? layers
          .filter((l) => l.kind === "text")
          .map((l) => l.text)
          .join("\n")
      : (a.content ?? "");
    for (const issue of checkClaims(text, d)) errors.add(a.label + " · " + issue);
  }
  if (d.cut) warnings.add("逐镜查看切点、包装和字幕遮挡，试听完整人声、停顿和同步。");
  if (d.steps.some((s) => s.action === "image") && !p.nodes.some((n) => n.data.referenceRole === "商品外观"))
    warnings.add("无商品原图，需人工核对实物与包装。");
  const stamp = proofStamp(p);
  const report = d.qualityReports?.at(-1);
  const current = report?.stamp === stamp ? report : undefined;
  return {
    errors: [...errors],
    warnings: [...warnings],
    stamp,
    current,
    approved: !errors.size && current?.decision === "accept",
  };
}
export function assertRelease(p: CanvasProject) {
  if (p.director?.mode !== "live") return;
  const q = qualityCheck(p);
  if (q.errors.length) throw Error(q.errors.join("；"));
  if (!q.approved) throw Error("请在交付清单中完成人工验收后下载客户包");
  validateReview(q.current!);
}
export async function detailPair(...urls: string[]) {
  return Promise.all(
    urls.map(async (url) => {
      const im = await loadImage(url);
      const w = Math.min(432, im.naturalWidth),
        h = Math.min(200, im.naturalHeight);
      const c = newCanvas(w, 3 * h);
      const ctx = c.getContext("2d")!;
      for (const [i, y] of [0.18, 0.5, 0.82].entries()) {
        const top = Math.min(im.naturalHeight - h, Math.max(0, Math.floor(im.naturalHeight * y - h / 2)));
        ctx.drawImage(im, Math.floor((im.naturalWidth - w) / 2), top, w, h, 0, i * h, w, h);
      }
      for (const quality of [0.92, 0.82, 0.7, 0.5]) {
        const out = c.toDataURL("image/jpeg", quality);
        if (out.length <= 360000) return out;
      }
      throw Error("商品细节图过大，请在编辑台裁出包装细节");
    }),
  );
}

export const skuAreas = ["轮廓与瓶盖", "标志", "规格与净含量", "颜色"];
export function skuFindings(data: unknown) {
  if (!Array.isArray(data)) return;
  const lines: string[] = [];
  for (const area of skuAreas) {
    const item = data.find((entry) => entry?.area === area);
    if (
      !item ||
      item.result !== "一致" ||
      [item.position, item.original, item.candidate].some(
        (v) => typeof v !== "string" || !v.trim() || /不清|模糊|看不|遮挡|无法|不确定|未知/.test(v),
      )
    )
      return;
    if (quantities(item.original).join(",") !== quantities(item.candidate).join(",")) return;
    lines.push(
      area +
        " · " +
        item.position +
        " · 原图 " +
        item.original +
        " · 待评 " +
        item.candidate +
        " · " +
        item.result,
    );
  }
  return lines.join("\n");
}
