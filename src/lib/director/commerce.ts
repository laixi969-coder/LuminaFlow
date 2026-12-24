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

export function readOffer(request: string): Offer {
  const t = request.normalize("NFKC").replace(/\s+/g, "");
  const one = (pattern: RegExp) => {
    const values = [...new Set(Array.from(t.matchAll(pattern), (m) => m[1]))];
    if (values.length > 1) throw Error("同类价格有多个金额，请分开制作或只保留一个最终价签");
    if (values[0] && !/^\d{1,10}(?:\.\d{1,2})?$/.test(values[0])) throw Error("请确认金额，最多两位小数");
    return values[0];
  };
  const labeled = (name: string) =>
    one(new RegExp("(?:" + name + ")(?:为|是|仅|:)?¥?(\\d+(?:\\.\\d+)?)", "g"));
  const hidden =
    /(?:不(?:要|用|需要)?|禁止|无需|别)(?:展示|显示|写|加|露出|标出|印|标注|带|放|标)?(?:商品|任何|活动|到手)?(?:价签|价格|金额|售价)|无价签|隐藏(?:价格|价签)|去掉(?:价签|价格)|不标价/.test(
      t,
    );
  const original = labeled("原价|划线价|日常价"),
    promotion = labeled("活动价|促销价|特价|优惠价|秒杀价|折后价|现价|限时价"),
    final = labeled("到手价|实付价|券后价"),
    regular = labeled("售价|定价|价格|价签");
  const threshold = one(/满¥?(\d+(?:\.\d+)?)(?=元|减)/g),
    discount = one(/(?:立减|减)¥?(\d+(?:\.\d+)?)(?=元|[,。;]|$)/g);
  const selected = t.match(
    /(?:只|仅)(?:显示|展示|保留|写|标注|标)(原价|活动价|到手价|售价|优惠价|券后价)/,
  )?.[1];
  const named = {
    原价: original,
    活动价: promotion,
    优惠价: promotion,
    到手价: final,
    券后价: final,
    售价: regular,
  };
  let display = selected
    ? named[selected as keyof typeof named]
    : (final ?? promotion ?? regular ?? original);
  if (!hidden && !selected && !final && promotion && regular && promotion !== regular)
    throw Error("存在两个销售金额，请指定只展示活动价或售价");
  if (selected && !display && !hidden) throw Error("请写清要展示的" + selected + "金额");
  if (!display && !hidden && !threshold && !discount) {
    const amounts = [
      ...new Set(Array.from(t.matchAll(/(?:¥(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)元)/g), (m) => m[1] || m[2])),
    ];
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

// Normalize package mass and volume independently. Do not infer a size from a SKU or a price.
export function quantities(text: string) {
  const values: string[] = [];
  for (const [, amount, unit] of text
    .normalize("NFKC")
    .toLowerCase()
    .matchAll(/(\d+(?:\.\d+)?)\s*(毫升|千克|公斤|升|克|(?:ml|kg|g|l)(?![a-z]))/g)) {
    const large = /^(?:千克|公斤|升|kg|l)$/.test(unit);
    const value = Number((Number(amount) * (large ? 1000 : 1)).toFixed(6));
    values.push(value + (/^(?:毫升|升|ml|l)$/.test(unit) ? "mL" : "g"));
  }
  return values;
}

export function quantityConflict(text: string, records?: string) {
  if (!records) return;
  const expected = new Set(
    records.split("\n").flatMap((line) => {
      const fact = line.split(/[｜|]/)[0];
      return /净含量|净重|规格|容量/.test(fact) ? quantities(fact) : [];
    }),
  );
  if (!expected.size) return;
  const wrong = quantities(text).find((value) => !expected.has(value));
  if (wrong) return "规格「" + wrong + "」与商品资料不一致，请核对 " + [...expected].join("、");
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
  return text.replace(
    /([¥￥]\s*|(?:活动价|到手价|特价|售价|促销价|价格|价签|现价|优惠价|券后价|实付价)[:：为]?\s*[¥￥]?\s*|(?<![\d.]))(\d+(?:\.\d+)?)(\s*元)?/g,
    (raw, prefix, n, suffix) => {
      if ((!prefix && !suffix) || Number(n) !== Number(old)) return raw;
      return price ? prefix + price + (suffix ?? "") : "";
    },
  );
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
