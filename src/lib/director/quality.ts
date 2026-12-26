import { detailWindows, samplePixels } from "@/lib/artwork/subject";
import type { NormalizedBox } from "@/lib/artwork/spaceMeasure";
import { loadImage, newCanvas, sourceStamp } from "@/lib/artwork/layout";
import type { CanvasProject, StudioNodeData } from "@/types/studio";
import {
  numericCopy,
  offerConflicts,
  quantities,
  quantityConflict,
  readOffer,
  mentionsOffer,
} from "./commerce";
import type { DirectorPlan, DirectorStep } from "./plan";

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
// Reuse work only for the exact same media. A restored draft or an editor
// can update content, layers or the URL without replacing the data object.
const mediaHashes = new WeakMap<StudioNodeData, { url: string; stamp: string }>();
export function mediaStamp(data: StudioNodeData) {
  const url = data.outputUrl;
  if (!url) return;
  const cached = mediaHashes.get(data);
  if (cached?.url === url) return cached.stamp;
  const stamp = sourceStamp(url);
  mediaHashes.set(data, { url, stamp });
  return stamp;
}
// An editable poster is only valid for the planned base, even when another
// image in the same project has the same dimensions and a valid stamp.
export function posterBaseUrl(p: CanvasProject, step: DirectorStep) {
  const art = p.nodes.find((n) => n.id === step.id)?.data.artwork;
  const base = p.nodes.find((n) => n.id === step.inputs[0])?.data;
  if (art && base?.outputUrl && art.sourceId === step.inputs[0] && art.sourceStamp === mediaStamp(base))
    return base.outputUrl;
}

function fingerprint(data: StudioNodeData) {
  return sourceStamp(
    JSON.stringify([
      data.label,
      data.content,
      data.inputStamp,
      data.reviewState,
      data.reviewPriority,
      data.outputNote,
      data.artwork?.layout,
      data.referenceRole,
      mediaStamp(data),
    ]),
  );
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
      ...(d.print ? [d.print] : []),
      p.nodes.map((n) => fingerprint(n.data)),
    ]),
  );
}
const normalized = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
const claims =
  /(\d+(?:\.\d+)?(?:小时|天|分钟|%))(?:不漏|防漏|续航|保温|保冷|见效|持久|有效)?|全网第一|唯一指定|永久有效|治疗|根治/g;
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
  // Compare complete claims. "24小时保温" cannot substantiate "4小时保温".
  const verified = new Set<string>();
  const sourcedFacts: string[] = [];
  for (const raw of d.facts?.verified?.split("\n") ?? []) {
    const [fact, source] = raw.split(/[｜|]/);
    if (!source?.trim()) {
      if (fact.trim() && copy.includes(normalized(fact))) errors.push("卖点未标明资料来源「" + fact + "」");
      continue;
    }
    sourcedFacts.push(fact);
    for (const m of numericCopy(fact).matchAll(claims)) {
      verified.add(m[0]);
      if (m[1]) verified.add(m[1]);
    }
  }
  const numbers = numericCopy(text);
  for (const m of numbers.matchAll(claims)) {
    if (!verified.has(m[0])) errors.push("缺少证明「" + m[0] + "」");
  }
  if (d.offer) errors.push(...offerConflicts(text, d.offer));
  else if (mentionsOffer(text)) {
    // Copy-only plans may have no offer. Never treat a model-invented price
    // or a number in a source's name as an approved price.
    try {
      const confirmed = d.price ? readOffer("售价" + d.price) : readOffer(sourcedFacts.join("，"));
      for (const conflict of offerConflicts(text, confirmed))
        errors.push(confirmed.display ? conflict : "请先核实价格并填写资料来源 · " + conflict);
    } catch {
      errors.push("资料中的金额不明确，请核对价格");
    }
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
      const id = mediaStamp(a)!;
      if (seen.has(id)) warnings.add("成品重复 · " + a.label);
      seen.add(id);
    }
    const layout = a.artwork?.layout;
    const layers = layout?.layers.filter((l) => !l.hidden) ?? [];
    if (s.action === "layout") {
      if (a.status === "done" && !posterBaseUrl(p, s)) errors.add(a.label + " · 海报底图已修改，请重新排样");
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
          !layers.some((l) => {
            if (l.kind !== "text" || (l.role && l.role !== role)) return false;
            const copy = l.text.trim();
            return copy === value.trim() || (role === "title" && copy.replace("\n", "") === value.trim());
          })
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
  const current = report?.stamp === stamp && report.edition === (d.edition ?? 1) ? report : undefined;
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
export async function packageDetail(url: string, frame?: NormalizedBox) {
  const im = await loadImage(url);
  const iw = im.naturalWidth,
    ih = im.naturalHeight;
  const region =
    frame &&
    frame.x >= 0 &&
    frame.y >= 0 &&
    frame.width > 0 &&
    frame.height > 0 &&
    frame.x + frame.width <= 1 &&
    frame.y + frame.height <= 1
      ? frame
      : { x: 0, y: 0, width: 1, height: 1 };
  const pw = Math.max(1, Math.floor(iw * region.width)),
    ph = Math.max(1, Math.floor(ih * region.height));
  const { method, windows } = detailWindows(samplePixels(im, 320, region), pw, ph);
  const sw = Math.max(1, Math.round(windows[0].width * pw)),
    sh = Math.max(1, Math.round(windows[0].height * ph));
  const scale = Math.min(1, 768 / sw, 1024 / (sh * windows.length));
  const w = Math.max(1, Math.round(sw * scale)),
    h = Math.max(1, Math.round(sh * scale));
  const canvas = newCanvas(w, (h + 2) * windows.length - 2);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#999";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const centers: string[] = [];
  for (const [i, box] of windows.entries()) {
    const x = Math.min(iw - sw, Math.floor(iw * region.x + pw * box.x));
    const y = Math.min(ih - sh, Math.floor(ih * region.y + ph * box.y));
    const top = i * (h + 2);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, top, w, h);
    ctx.drawImage(im, x, y, sw, sh, 0, top, w, h);
    centers.push(Math.round((100 * (x + sw / 2)) / iw) + "%、" + Math.round((100 * (y + sh / 2)) / ih) + "%");
  }
  for (const quality of [0.92, 0.82, 0.7, 0.5]) {
    const image = canvas.toDataURL("image/jpeg", quality);
    if (image.length <= 360000)
      return {
        image,
        evidence:
          { alpha: "透明轮廓全景", matte: "纯色底前景全景", texture: "上中下三处纹理，主体位置待确认" }[
            method
          ] +
          "。局部中心（距左、距顶）" +
          centers.join(" / "),
      };
  }
  throw Error("商品细节图过大，请在编辑台裁出包装细节");
}

// Reject empty answers and literal examples from the review prompts before
// adding automatic captions or measurements that could make them look specific.
export function concreteEvidence(value: unknown, minimum = 1): value is string {
  if (typeof value !== "string") return false;
  const text = value.normalize("NFKC").replace(/[\s。!.？?…—-]+/g, "");
  return (
    text.length >= minimum &&
    !/无法(?:辨认|确认|判断|看清)|看不清|不能确认|不确定|证据不足|待核实|请人工复核|^manual|^(?:此处|请)填写/i.test(
      text,
    ) &&
    !/^(?:一致|相同|同上|不详|看图|无信息|N\/?A|说明已核对的可见证据|原图可见文字|待评图可见文字|出镜末帧可见细节|入镜首帧可见细节)$/i.test(
      text,
    )
  );
}

export const skuAreas = ["轮廓与瓶盖", "标志", "规格与净含量", "颜色"];
export function skuFindings(data: unknown) {
  if (!Array.isArray(data) || data.length !== skuAreas.length) return;
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const area of skuAreas) {
    const item = data.find((entry) => entry?.area === area);
    if (
      !item ||
      item.result !== "一致" ||
      [item.position, item.original, item.candidate].some(
        (v) => !concreteEvidence(v) || /不清|模糊|看不|遮挡|无法|未知|未能|难以|疑似|不一致/.test(v),
      )
    )
      return;
    const key = JSON.stringify([item.original, item.candidate])
      .normalize("NFKC")
      .replace(/[\s。!]+/g, "");
    if (seen.has(key)) return;
    seen.add(key);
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
