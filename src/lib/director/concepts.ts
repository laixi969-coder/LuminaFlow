// Keep proposals readable in existing text nodes. Older free-form answers work unchanged.
type Draft = { id: string; text: string };
export const conceptFormat =
  "按五行交付，每行用下列名称开头并用｜分隔。焦点｜缩小时第一眼可辨认的独有细节。动作｜谁在做什么，静物则写物件间的可见关系。构图｜主体方位、机位、视线路径与净空。光色｜光源、材质和色彩关系。取舍｜如何回应受众顾虑，说明执行风险和补救动作。";
export const ballotFormat =
  "只返回 JSON 对象。winner 限 A、B、C。reason 逐案比较商品证据、渠道可读性与执行代价，写清胜出原因。evidence 从每案逐字摘录关键动作或构图。排除简报锁定项后，若有两案用同义改写或只换配色表达同一画面，overlap 指出最相近的两案、共用手法和具体改法，否则为 null。不要评分。" +
  '{"winner":"B","reason":"评选理由","evidence":{"A":"原文","B":"原文","C":"原文"},"overlap":{"pair":["A","C"],"shared":"相同手法","change":"改法"}}';

function parts(text: string) {
  const fields = new Map<string, string>();
  for (const line of text.split(/\n|[；;](?=\s*(?:焦点|动作|构图|光色|取舍)\s*[｜|:：])/)) {
    const pair = line.trim().match(/^(焦点|动作|构图|光色|取舍)\s*[｜|:：]\s*(.+)$/);
    if (pair) fields.set(pair[1], pair[2].trim());
  }
  return fields;
}

export function conceptVisual(text: string) {
  const fields = parts(text);
  return fields.size === 5
    ? ["焦点", "动作", "构图", "光色"].map((field) => fields.get(field)).join("。")
    : text;
}

export function contrastBrief(previous: Draft[]) {
  if (!previous.length) return "";
  return [
    "已用的画面仅作避重参考，不复述、不比较。优先遵守简报和商品锁定项。其余部分请另选可见动作或物件关系，同时改变视线路径、尺度或机位。换颜色和换形容词不算新构思。",
    ...previous.map(({ id, text }) => id + " · " + conceptVisual(text).slice(0, 160)),
  ].join("\n");
}

const compact = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/^方案[ABC][:、.]/i, "");

// Compare whole actions and compositions, never the number of isolated matching words.
// Normalize common equivalent directions but keep negation, left/right and subject order.
const canonical = (text: string) =>
  compact(text)
    .replace(/(?:放置在|位于|放在|置于)?(?:画面中心|(?:画面)?(?:正?中央|正中心|正中间|居中))/g, "居中")
    .replace(/(?:从)?(?:上往下|上向下|正上方)拍摄?|俯视拍摄|顶拍/g, "俯拍")
    .replace(/(?:从)?(?:下往上|下向上)拍摄?|仰视拍摄/g, "仰拍")
    .replace(/(?:由|从)左(?:往|向|到)右/g, "自左向右")
    .replace(/(?:由|从)右(?:往|向|到)左/g, "自右向左")
    .replace(/倒进|倒入|注入|倾入/g, "注入")
    .replace(/拿起|举起|抬起/g, "举起")
    .replace(/[。.!！]+$/g, "");

export function assertDistinct(text: string, previous: Draft[], brief: string) {
  const fields = parts(text);
  const locked = canonical(brief);
  const constrained =
    /(?:只|仅)(?:调整|改变|更换|修改|换|改)?(?:颜色|配色|色调|色彩)|(?:同一|统一|固定|锁定|沿用)(?:原有|原图|的)?(?:构图|动作)|(?:构图|动作)(?:必须|保持)?(?:一致|不变|相同|锁定)/.test(
      locked,
    );
  for (const draft of previous) {
    const other = parts(draft.text);
    const identical = canonical(text) === canonical(draft.text);
    const repeated = ["动作", "构图"].every((axis) => {
      const value = canonical(fields.get(axis) || "");
      return (
        value &&
        !/^(?:无|不变|同上|未指定|待定|略|N\/A)$/.test(value) &&
        value === canonical(other.get(axis) || "") &&
        !locked.includes(value)
      );
    });
    if (!identical && (!repeated || constrained)) continue;
    const detail = identical
      ? "内容重复"
      : "动作与构图重复 · " + fields.get("动作")!.slice(0, 48) + " · " + fields.get("构图")!.slice(0, 48);
    throw Error("与方案 " + draft.id + " " + detail + "。请重试当前方案，保留锁定项并更换动作或构图。");
  }
}

// Optional model excerpts are accepted only when present in the corresponding proposal.
// Keep review material in outputNote, separate from the selected production direction.
export function decisionNote(
  winner: string,
  reason: string,
  drafts: Draft[],
  evidence: unknown,
  overlap: unknown,
) {
  const quotes = new Map<string, string>();
  const excerpts = drafts.map(({ id, text }) => {
    const quote = evidence && typeof evidence === "object" && (evidence as Record<string, unknown>)[id];
    if (typeof quote === "string" && quote.trim() && text.includes(quote.trim())) quotes.set(id, quote.trim());
    const source = quotes.get(id) ?? parts(text).get("焦点") ?? text.trim();
    return id + "「" + source.slice(0, 60) + (source.length > 60 ? "…" : "") + "」";
  });
  const lines = [
    "评选依据 · 入选 " + winner + " · " + reason.trim().slice(0, 800),
    "原稿摘录 · " + excerpts.join("  "),
  ];
  if (overlap && typeof overlap === "object") {
    const { pair, shared, change } = overlap as Record<string, unknown>;
    if (
      Array.isArray(pair) &&
      pair.length === 2 &&
      pair[0] !== pair[1] &&
      pair.every((id) => quotes.has(id)) &&
      typeof shared === "string" &&
      shared.trim() &&
      typeof change === "string" &&
      change.trim()
    )
      lines.push(
        "模型提示 · " +
          pair.join(" 与 ") +
          " 可能雷同，请人工复核 · " +
          shared.trim().slice(0, 100) +
          "。建议 " +
          change.trim().slice(0, 120),
      );
  }
  return lines.join("\n");
}
