import type { BrandKit } from "@/types/studio";
import type { PosterDesign } from "@/lib/artwork/poster";

export type Offer = {
  original?: string;
  promotion?: string;
  final?: string;
  threshold?: string;
  discount?: string;
  regular?: string;
  hidden: boolean;
  display: string;
};

// Resolve thousands before collapsing whitespace. A following unit or pixel
// dimension belongs to the next field ("¥28,350 mL" or "¥28,1080×1440").
const digit = "[0-9０-９]";
const nextUnit =
  "毫升|毫克|千克|公斤|升|克|斤|件|瓶|包|袋|盒|支|粒|片|罐|枚|秒|张|像素|[×xX*%％]|[mM][lLgG]|[kK][gG]|[gGlL]";
const grouped = String.raw`(?<!${digit})${digit}{1,3}(?:[,，]${digit}{3})+(?!${digit}|(?:[.．]${digit}+)?\s*(?:${nextUnit}))`;
const groups = new RegExp(grouped, "g");
export const ungroupAmounts = (text: string) => text.replace(groups, (v) => v.replace(/[,，]/g, ""));

export const numericCopy = (text: string) =>
  ungroupAmounts(text)
    .normalize("NFKC")
    .split(/(?<=\d)\s+(?=\d)/)
    .map((s) => s.replace(/\s+/g, ""))
    .join(" ");

const labels = {
  original: "原价|划线价|日常价|吊牌价|市场价",
  promotion:
    "活动价|促销价|特价|优惠价|秒杀价|折后价|现价|限时价|会员价|新客价|新人价|首发价|首单价|直播价|早鸟价|团购价",
  final: "券后到手价|券后到手|到手价|实付价|券后价|最终价|到手|实付|券后",
  regular: "售价|定价|价格|价签",
};
const allLabels = Object.values(labels).join("|");
const number = String.raw`\d+(?:\.\d+)?`;
const amount = "(" + number + ")";
const promotionWords = "仅需|只需|低至|只要";
const qualifier = `(?:为|是|:)?(?:${promotionWords}|仅)?`;
const pricePrefix = `(?:(?:${allLabels})${qualifier}¥?|¥)`;
const negativePrice = new RegExp(`${pricePrefix}[-−]¥?[0-9]|(?:^|[,;:。])[-−](?:¥[0-9]|${number}元)`);
const invalidAmount = new RegExp(
  `${pricePrefix}${number}(?:折|%|:[0-9]|,${number}元|美元|美金|欧元|英镑|港元|日元|USD|EUR|GBP|HKD|JPY)`,
  "i",
);
function priceError(t: string) {
  if (negativePrice.test(t)) return "价签金额不能为负数";
  if (invalidAmount.test(t) || /[$€£]\d|\d元\d(?:[角毛分]|$)/.test(t))
    return "请用明确的人民币金额填写价签，核对币种与数字格式";
}
const tagged = (names: string) => `(?:${names})${qualifier}¥?${amount}(?![0-9]|[.][0-9]|${nextUnit})`;
const minimum = "满¥?" + amount + "(?=元|立?减)";
// In “满100减20限时” the threshold gives the discount its unit. Outside
// that pair require a currency or punctuation boundary to exclude e.g. 减20克.
const saving = `(?:(?<=满¥?${number}元?)立?减|立?减(?=¥?${number}(?:元|[,。;!?]|$)))¥?${amount}`;
// Only recognise 块 as currency with a price cue. “3块巧克力” is a quantity.
const visibleAmount = `(?:${grouped}|${digit}+)(?:[.．]${digit}+)?`;
const colloquial = String.raw`(?:${promotionWords})\s*(?=${visibleAmount}\s*块(?:钱|[，,。！!；;]|$))`;
const currency = "¥" + amount + "|" + colloquial + amount + "块钱?|" + amount + "元";
const prices = new RegExp([minimum, saving, tagged(allLabels), currency].join("|"), "g");
// “到手即用” describes the product; “到手仅需29” names a price.
const priceLabels = allLabels
  .split("|")
  .filter((label) => label !== "到手")
  .join("|");
const priceHint = new RegExp(
  [priceLabels, tagged("到手"), "¥|[$€£]\\d|\\d元|金额|不标价", colloquial, minimum, saving].join("|"),
);
export const mentionsOffer = (request: string) => priceHint.test(numericCopy(request));

// Editing and clean-plate prompts must preserve surrounding copy verbatim.
const visibleLabel = String.raw`(?:${allLabels})\s*[:：为是]?\s*(?:${promotionWords}|仅)?\s*[¥￥]?\s*`;
const visibleSuffix = String.raw`\s*(?:元|块钱|块(?=[，,。！!；;]|$))`;
const printedOffer = new RegExp(
  [
    String.raw`满\s*[¥￥]?\s*${visibleAmount}\s*元?\s*立?减\s*[¥￥]?\s*${visibleAmount}(?:\s*元)?`,
    String.raw`(?:${visibleLabel}|${colloquial}|[¥￥]\s*)${visibleAmount}(?![.．]${digit}|${digit}|${nextUnit})(?:${visibleSuffix})?`,
    String.raw`${visibleAmount}\s*元`,
  ].join("|"),
  "g",
);
export const stripOffer = (text: string) => text.replace(printedOffer, "");

export function offerConflicts(text: string, offer: Offer) {
  const errors: string[] = [];
  const t = numericCopy(text);
  const error = priceError(t);
  if (error) errors.push(error);
  for (const [raw, threshold, discount, labeled, yen, spoken, yuan] of t.matchAll(prices)) {
    const expected = threshold ? offer.threshold : discount ? offer.discount : offer.display;
    const actual = threshold || discount || labeled || yen || spoken || yuan;
    if (offer.hidden || !expected || Number(actual) !== Number(expected))
      errors.push("与价签不一致「" + raw + "」");
  }
  return errors;
}

export function readOffer(request: string): Offer {
  const t = numericCopy(request);
  const error = priceError(t);
  if (error) throw Error(error);
  const one = (pattern: RegExp) => {
    const values = [...new Set(Array.from(t.matchAll(pattern), (m) => m[1]))];
    if (values.length > 1) throw Error("同类价格有多个金额，请分开制作或只保留一个最终价签");
    if (values[0] && !/^\d{1,10}(?:\.\d{1,2})?$/.test(values[0])) throw Error("请确认金额，最多两位小数");
    return values[0];
  };
  const selected = t.match(new RegExp(`(?:只|仅)(?:显示|展示|保留|写|标注|标)(${allLabels})`))?.[1];
  const selectedRole = (Object.keys(labels) as Array<keyof typeof labels>).find(
    (role) => selected && labels[role].split("|").includes(selected),
  );
  const labeled = (names: string) =>
    one(new RegExp(tagged(selected && names.split("|").includes(selected) ? selected : names), "g"));
  const hidden =
    /(?:不(?:要|用|需要)?|禁止|无需|别)(?:展示|显示|写|加|露出|标出|印|标注|带|放|标)?(?:商品|任何|活动|到手)?(?:价签|价格|金额|售价)|无价签|隐藏(?:价格|价签)|去掉(?:价签|价格)|不标价/.test(
      t,
    );
  const original = labeled(labels.original),
    promotion = labeled(labels.promotion),
    final = labeled(labels.final),
    regular = labeled(labels.regular);
  const threshold = one(new RegExp(minimum, "g")),
    discount = one(new RegExp(saving, "g"));
  const named = { original, promotion, final, regular };
  let display = selectedRole ? named[selectedRole] : (final ?? promotion ?? regular ?? original);
  if (!hidden && !selected && !final && promotion && regular && promotion !== regular)
    throw Error("存在两个销售金额，请指定只展示活动价或售价");
  if (selected && !display && !hidden) throw Error("请写清要展示的" + selected + "金额");
  if (!display && !hidden) {
    const amounts = [...new Set(Array.from(t.matchAll(prices), (m) => m[4] || m[5] || m[6]).filter(Boolean))];
    if (amounts.length > 1) throw Error("有多个金额，请标明活动价、原价和希望展示的价格");
    display = amounts[0];
  }
  if (display && !/^\d{1,10}(?:\.\d{1,2})?$/.test(display)) throw Error("请确认价签金额，最多两位小数");
  return {
    original,
    promotion,
    final,
    regular,
    threshold,
    discount,
    hidden,
    display: hidden ? "" : (display ?? ""),
  };
}
export const extractPrice = (text: string) => readOffer(text).display;

export function posterDesign(t: string, brand?: BrandKit | null): PosterDesign | undefined {
  const field = (key: string) =>
    t
      .match(
        new RegExp(
          "(?:" +
            key +
            ")\\s*" +
            '(?:为|是|[:：])?\\s*(?:[「“《"]([^」”》"]{1,90})[」”》"]|([^，。；,;\\n]{1,60}))',
        ),
      )
      ?.slice(1)
      .find(Boolean)
      ?.trim();
  const design: PosterDesign = {
    subtitle: field("副标题|副标语"),
    cta: field("按钮(?:文案)?|购买引导|行动号召|CTA"),
    sellingPoint: field("卖点文案|卖点文字|利益点"),
    fontFamily: brand?.fontFamily,
    background: /黑底白字/.test(t) ? "#000000" : /白底黑字/.test(t) ? "#ffffff" : brand?.primaryColor,
    ink: /黑底白字/.test(t) ? "#ffffff" : /白底黑字/.test(t) ? "#000000" : brand?.secondaryColor,
    accent: brand?.accentColor,
    logoUrl: brand?.logoImage,
    logoText: brand?.logoText,
  };
  return Object.values(design).some(Boolean) ? design : undefined;
}

// Counts remain attached to each size. Otherwise a pack of 150 mL × 2 and
// one of 50 mL × 3 would also approve 150 mL × 3 and 50 mL × 2.
const measure =
  /(?<![a-z0-9_.-])(?:(\d{1,5})\s*(?:瓶|支|袋|包|罐|片|粒|盒)?\s*[×*x]\s*)?(\d+(?:\.\d+)?)\s*(毫升|毫克|千克|公斤|市斤|斤|升|克|(?:ml|kg|mg|g|l)(?=x\s*\d|[^a-z0-9]|$))(?:\s*[×*x]\s*(\d{1,5})(?![\d.]))?/gi;
function packageDetails(text: string) {
  const sizes: Array<{ size: string; count?: number; total?: string; sum: boolean }> = [];
  const counts: number[] = [];
  const totals = new Map<string, number>();
  // Only join grouped measures at the start of a value. In “售价 28，350mL”
  // the comma separates two different facts.
  const t = text
    .normalize("NFKC")
    .replace(
      /(^\s*|(?:净含量|净重|规格|容量|总量|每瓶|合计|共计)\s*:?\s*)(\d{1,3}(?:,\d{3})+)/gm,
      (_, prefix, n) => prefix + n.replace(/,/g, ""),
    );
  const rest = t.replace(measure, (raw, before, amount, unit, after, index) => {
    const prefix = t.slice(0, index);
    if (unit === "G" && /^[2-6]$/.test(amount) && !/(净重|净含量|规格)[:\s]*$/.test(prefix)) return raw;
    const u = unit.toLowerCase();
    const multiplier = /^(?:千克|公斤|升|kg|l)$/.test(u)
      ? 1000
      : /^(?:市斤|斤)$/.test(u)
        ? 500
        : /^(?:毫克|mg)$/.test(u)
          ? 0.001
          : 1;
    const value = Number(amount) * multiplier;
    const dimension = /^(?:毫升|升|ml|l)$/.test(u) ? "mL" : "g";
    const format = (v: number) => Number(v.toFixed(6)) + dimension;
    const count = before || after ? Number(before || 1) * Number(after || 1) : undefined;
    totals.set(dimension, (totals.get(dimension) ?? 0) + value * (count ?? 1));
    sizes.push({
      size: format(value),
      count,
      total: count === undefined ? undefined : format(value * count),
      sum: /(?:共计|总计|合计|总|共)(?:净含量|净重|容量|量)?[:\s]*$/.test(prefix),
    });
    return " ";
  });
  // Count-marked packaging only. “满2件减10元” and “第二件半价” are offers.
  for (const m of rest.matchAll(
    /(?<![a-z0-9_.-])(\d{1,5})\s*(?:瓶|支|袋|包|罐|片|粒|盒|件|枚|卷|条|套)(?:装|\s*\/\s*(?:盒|箱|袋|包|罐|瓶))/gi,
  ))
    counts.push(Number(m[1]));
  // Only add explicitly joined components of one fact, never alternative sizes
  // from separate rows, or mass and volume from different parts of a kit.
  const sum =
    totals.size === 1 && sizes.length > 1 && sizes.length === t.split("+").length && !/[或、,;/]/.test(t)
      ? [...totals].map(([unit, value]) => Number(value.toFixed(6)) + unit)
      : sizes.map((s) => s.total ?? s.size);
  return { sizes, counts, sum };
}

export function quantities(text: string) {
  const { sizes, counts } = packageDetails(text);
  return [
    ...sizes.map((s) => s.size + (s.count !== undefined ? "×" + s.count : "")),
    ...counts.map((n) => n + "件装"),
  ].sort();
}

export function quantityConflict(text: string, records?: string) {
  if (!records) return;
  const facts = records
    .split("\n")
    .map((line) => line.split(/[｜|]/)[0])
    .filter((fact) => /净含量|净重|规格|容量|包装|件数/.test(fact))
    .map(packageDetails);
  if (!facts.length) return;
  const expected = {
    sizes: facts.flatMap((f) => f.sizes),
    counts: facts.flatMap((f) => f.counts),
  };
  const actual = packageDetails(text);
  if (expected.sizes.length) {
    for (const a of actual.sizes) {
      if (a.sum && a.count === undefined) {
        const totals = facts.flatMap((f) => f.sum);
        if (!totals.includes(a.size))
          return "总量「" + a.size + "」与商品资料不一致，请核对 " + totals.join("、");
        continue;
      }
      const same = expected.sizes.filter((s) => a.size === s.size);
      if (!same.length)
        return (
          "规格「" + a.size + "」与商品资料不一致，请核对 " + expected.sizes.map((s) => s.size).join("、")
        );
      if (a.count !== undefined && same.every((s) => s.count !== undefined && a.count !== s.count))
        return (
          "规格「" +
          a.size +
          "×" +
          a.count +
          "」与商品资料不一致，请核对 " +
          same.map((s) => s.size + "×" + s.count).join("、")
        );
    }
  }
  const counts = (pack: typeof expected) =>
    pack.counts.concat(pack.sizes.flatMap((s) => (s.count === undefined ? [] : [s.count])));
  const allowed = counts(expected);
  const wrong = counts(actual).find((n) => !allowed.includes(n));
  if (allowed.length && wrong !== undefined)
    return "包装数量「" + wrong + "」与商品资料不一致，请核对 " + allowed.join("、");
}

export type CopyFacts = { verified: string; pending: string; forbidden: string; audience: string };
export function copyGuidance(f?: CopyFacts) {
  return [
    f?.audience && "受众与购买顾虑：" + f.audience,
    f?.verified && "已核实资料（保留数字、单位和用途）：" + f.verified,
    f?.pending && "待核实，禁止写作事实：" + f.pending,
    f?.forbidden && "禁止使用：" + f.forbidden,
    "从目标人群的一个真实购买顾虑出发，用商品独有细节或已核实资料证明卖点，交代下一步。不能套用到任意竞品，不虚构体验、规格、测试、排名或效果。小红书写具体场景与选购取舍，电商按利益点、证据和规格组织，短片让镜头展示动作和结果。",
  ]
    .filter(Boolean)
    .join("\n");
}

export function updateAmount(text: string, old: string, price: string) {
  if (!old || old === price) return text;
  const pattern = new RegExp(
    String.raw`((?:满|立减|减)\s*[¥￥]?\s*|[¥￥]\s*|${visibleLabel}|${colloquial}|(?<![\d.０-９．]))(${visibleAmount})(?![.．]${digit}|${digit}|${nextUnit})(${visibleSuffix})?`,
    "g",
  );
  return text.replace(pattern, (raw, prefix, n, suffix) => {
    if (
      /^(满|立减|减)/.test(prefix) ||
      (!prefix && !suffix?.includes("元")) ||
      Number(ungroupAmounts(n).normalize("NFKC")) !== Number(old)
    )
      return raw;
    return price ? prefix + price + (suffix ?? "") : "";
  });
}
export function changeOffer(offer: Offer | undefined, old: string, price: string) {
  const next: Offer = { ...offer, hidden: !price, display: price };
  for (const k of ["original", "regular", "promotion", "final"] as const)
    if (old && next[k] && Number(next[k]) === Number(old)) next[k] = price || undefined;
  return next;
}
export function changeDesign(design: PosterDesign | undefined, old: string, price: string) {
  if (!design) return;
  const next = { ...design };
  for (const k of ["subtitle", "sellingPoint", "cta"] as const)
    if (next[k]) next[k] = updateAmount(next[k], old, price).trim();
  return next;
}
