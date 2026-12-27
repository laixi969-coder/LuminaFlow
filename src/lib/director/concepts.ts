// Keep proposals readable in existing text nodes. Older free-form answers work unchanged.
type Draft = { id: string; text: string };
const conceptFields = new Map([
  ["焦点", "缩小后还能认出的商品细节"],
  ["动作", "可见的动作或静物之间的关系"],
  ["构图", "机位、视线路径和文字净空"],
  ["光色", "光源、材质与配色的关系"],
  ["取舍", "一个执行风险和对应补救动作"],
]);
export const conceptFormat = [
  "只写五行，每行以字段名和竖线开头，接一句具体描述。完成取舍后立即结束。",
  ...Array.from(conceptFields, ([name, hint]) => name + "要交代" + hint + "。"),
  "五个行首依次为 焦点｜ 动作｜ 构图｜ 光色｜ 取舍｜。",
].join("\n");
export const ballotFormat =
  "只返回一个 JSON 对象。winner 填 A、B、C 中的一项。reason 用 120 字以内逐案比较商品证据、渠道可读性与执行代价。evidence 是以 A、B、C 为键的对象，每个值为对应方案中逐字摘录的一段动作或构图。排除简报锁定项后，若有两案用同义改写或只换配色表达同一画面，overlap 填含 pair（两个方案字母的数组）、shared（共用手法）、change（具体改法）的对象，否则填 null。不要评分。";

function parts(text: string, checkDraft = false) {
  const fields = new Map<string, string>();
  // Markdown hard breaks can put the actual value on the line after its label.
  const lines = text
    .replace(/\*\*/g, "")
    .replace(/[；;](?=\s*(?:焦点|动作|构图|光色|取舍)\s*[｜|:：])/g, "\n");
  const field = /^[ \t]*(?:[-*][ \t]+)?(焦点|动作|构图|光色|取舍)[ \t]*[｜|:：]\s*(.+)$/gm;
  for (const [, name, desc] of lines.matchAll(field)) {
    if (checkDraft && fields.has(name) && fields.get(name) !== desc.trim())
      throw Error("方案中有多份不同的「" + name + "」，请重试并只提交一案。");
    fields.set(name, desc.trim());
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
    ...previous.map(({ id, text }) => {
      const fields = parts(text);
      // Showing entire earlier pitches also primes the next model to copy their wording.
      const action = fields.get("动作")?.split(/[，。；]/)[0];
      const used = action && !/镜头|机位|画面/.test(action) ? action : fields.get("焦点");
      return id + " 已用 · " + (used || text).slice(0, 48);
    }),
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
    .replace(/视觉构图/g, "构图")
    .replace(/倒进|倒入|注入|倾入/g, "注入")
    .replace(/拿起|举起|抬起/g, "举起")
    .replace(/[。.!！]+$/g, "");

// A copied focal description plus multiple identical staging instructions is
// stronger evidence than shared product nouns. Ignore facts fixed by the brief.
function copiedStaging(a: Map<string, string>, b: Map<string, string>, locked: string) {
  const focus = canonical(a.get("焦点") || "");
  if (focus.length < 8 || locked.includes(focus) || focus !== canonical(b.get("焦点") || "")) return false;
  const clauses = (fields: Map<string, string>) =>
    new Set(
      canonical(fields.get("构图") || "")
        .split(/[,。;、]/)
        .filter((s) => s.length >= 4 && !locked.includes(s)),
    );
  const left = clauses(a),
    right = clauses(b);
  const shared = [...left].filter((s) => right.has(s)).length;
  return shared >= 2 && shared * 2 > Math.max(left.size, right.size);
}

export function readConcept(text: string, previous: Draft[], brief: string) {
  if (text.includes(conceptFormat)) throw Error("方案复述了写作要求，请重试并描述具体画面。");
  const fields = parts(text, true);
  // Some local models loop over the whole answer. Compare and forward one copy only.
  if (fields.size === conceptFields.size)
    text = Array.from(fields, ([name, value]) => name + "｜" + value).join("\n");
  for (const [name, value] of fields) {
    if (canonical(conceptFields.get(name) || "") === canonical(value))
      throw Error("方案复述了「" + name + "」的写作要求，请重试并描述具体画面。");
  }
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
    if (!identical && (constrained || (!repeated && !copiedStaging(fields, other, locked)))) continue;
    const axis = repeated ? "动作" : "焦点";
    const detail = identical
      ? "内容重复"
      : axis + "与构图重复 · " + fields.get(axis)!.slice(0, 48) + " · " + fields.get("构图")!.slice(0, 48);
    throw Error("与方案 " + draft.id + " " + detail + "。请重试当前方案，保留锁定项并更换动作或构图。");
  }
  return text;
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
    if (typeof quote === "string" && quote.trim() && text.includes(quote.trim()))
      quotes.set(id, quote.trim());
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
