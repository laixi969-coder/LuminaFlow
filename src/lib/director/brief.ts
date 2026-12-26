import { filmSpec } from "@/lib/remake/format";
import type { PrintSettings } from "@/lib/artwork/print";
// A repeated output is a separate obligation, even when the skill is the same.
export type ImageOrder = {
  skill: string;
  name: string;
  ratio: string;
  count: number;
  width?: number;
  height?: number;
  formats?: ImageFormat[];
};
export type Cut = {
  seconds: number[];
  ratio: string;
  narration: boolean;
  captions: boolean;
  music: boolean;
  width?: number;
  height?: number;
};
export const ratios = ["1:1", "3:4", "4:3", "9:16", "16:9"];
const integer = (s: string) => {
  if (/^\d+$/.test(s)) return Number(s);
  const digits = "零一二三四五六七八九";
  const part = (x: string) => digits.indexOf(x.replace("两", "二"));
  const [a, b] = s.split("十");
  return b === undefined ? part(a) : (a ? part(a) : 1) * 10 + (b ? part(b) : 0);
};
const number = "[0-9零一二两三四五六七八九十]+";
const normalized = (t: string) => t.normalize("NFKC").replace(/\s+/g, "");
const negative = "(?:不含|不要|不做|不生成|不需要|不用|无需|去掉|排除)(?:制作|生成|做|生)?(?:任何)?";
const excludeFilm = new RegExp(negative + "(?:短视频|视频|短片|广告片)(?!封面)");
const excludeImage = new RegExp(negative + "[^,，。；]{0,7}(?:主图|首图|封面|海报)");
const refuseImages = new RegExp(
  negative + "(?:生成|制作|提供|输出)?(?:图片|图像|配图|生图|出图|图和视频|图或视频)",
);
const denyBoth = new RegExp(
  negative + "(?:图片?|图像|配图|视频|短片)(?:或|和|及|、|/)(?:图片?|图像|配图|视频|短片)",
);
export const noImages = (t: string) => refuseImages.test(normalized(t)) || denyBoth.test(normalized(t));
export const noteCopy = (t: string) => /小红书(?:发布|推广|种草|笔记)?文案/.test(normalized(t));
export const onlyText = (t: string) =>
  (noteCopy(t) &&
    !/图文|配图|封面|海报|主视觉|主图|首图|套图|组图|详情页|拍摄|视频|短片|广告片|镜头|秒|生图|出图|张|图片/.test(
      t,
    )) ||
  denyBoth.test(normalized(t)) ||
  (noImages(t) && (excludeFilm.test(normalized(t)) || /文案|文字|脚本|笔记/.test(t))) ||
  /(?:纯文字(?!海报|设计|排版)|纯文案|(?:只|仅)(?:需要?|要|写|出|做|输出|生成|交付)[^,;。!]{0,35}?(?:文案|文字稿|脚本|正文|分镜表|文字|标题)(?:$|[,;。!]))/.test(
    normalized(t),
  ) ||
  (/(?:给|做|写|出|要|拟|秒|生成|设计).*(?:广告|短片|视频|口播|拍摄)(?:的)?(?:分镜)?(?:脚本|文案|策划案)(?:[,。！!]|$)/.test(
    normalized(t),
  ) &&
    !/拍摄成片|同时制作|并制作|附带|带上|和脚本|以及脚本|主图|海报|封面|(?:剪|做|拍|输出|交付)(?:成|一条)?(?:视频|成片|短片)(?!脚本|文案)/.test(
      t,
    )) ||
  /只(?:要|写|需|做|出)[^，。；,;]{0,30}(?:脚本|分镜表|文字稿)(?:$|[，。；,;])/.test(t) ||
  /只(?:写|做|要)(?:[0-9一二三四五六七八九十两]+(?:秒|个?镜头)的?)*(?:脚本|文字|文案|分镜)(?![和及与、](?:[0-9一二三四五六七八九十两]+张)?(?:主图|海报|封面|视频|图片))/.test(
    normalized(t),
  );
export const noFilm = (t: string) => {
  const text = normalized(t);
  return (
    denyBoth.test(text) ||
    excludeFilm.test(text) ||
    /仅做图|只(?:做|要|生成)(?:\d+张)?(?:图片|静态图)/.test(text) ||
    (/视频封面/.test(text) && !/视频|短片|广告片|镜头/.test(text.replace(/(?:短)?视频封面/g, "")))
  );
};
export const compareIdeas = (t: string) =>
  /比稿|创意择优|(?:3|三)(?:个|套|种|版)?(?:不同的?)?(?:创意|方向|方案).{0,22}(?:择优|选出|选一|挑选)/.test(
    normalized(t),
  ) && !/(?:不|无需|取消)(?:要|用)?比稿/.test(normalized(t));
const groups = (t: string) =>
  normalized(t).split(
    /[,;。！!、+]|(?:以及|另外|还有|和|与|及|再加|另加|再做|加上|再来)(?=[0-9零一二两三四五六七八九十小电抖竖横])/,
  );
function aspect(t: string, fallback: string) {
  const found = t.match(/\d+:\d+/g) ?? [];
  if (found.some((r) => !ratios.includes(r)) || new Set(found).size > 1)
    throw Error("请为每组交付物分别指定一个支持的画幅，例如 3 张 1:1 主图和 2 张 9:16 封面");
  return (
    found[0] ||
    (/横屏|横版/.test(t) ? "16:9" : /竖屏/.test(t) ? "9:16" : /正?方形/.test(t) ? "1:1" : fallback)
  );
}
const formats = ["PNG", "JPEG", "SVG", "PSD", "PDF"] as const;
export type ImageFormat = (typeof formats)[number];
export const isImageFormat = (s: string): s is ImageFormat => formats.some((f) => f === s);

function pdfReference(prior: string, after: string) {
  const clause = prior.split(/[,;。!]/).at(-1)!;
  if (/交付|导出|输出|下载|另存|打包|转成|制作成/.test(clause)) return false;
  return (
    /参考|附件|上传|手册|资料|原稿|已有|给定|提供的|根据|参照|读取|阅读|对照|基于|\.$/.test(clause) ||
    /^(?:参考|中|里|内|上|附件|素材|作为|作参考|为准|提取|文档中)/.test(after)
  );
}

// One proof per delivered image. A3/A4 use the same minimum margin on both
// orientations. Never silently substitute a raster proof for a press file.
export function printSettings(request: string): PrintSettings {
  const input = request
    .normalize("NFKC")
    .toUpperCase()
    .split(/[,;。!]/)
    .filter((clause) => {
      const i = clause.lastIndexOf("PDF");
      return i < 0 || !pdfReference(clause.slice(0, i), clause.slice(i + 3).trim());
    })
    .join(",");
  const t = normalized(input).replace(
    /(?:无|不要|不用|无需|不需要|不含)(?:加|做|转)?(?:CMYK|矢量|出血|裁切线|可编辑)/g,
    "",
  );
  if (
    /CMYK|四色印刷|出血|裁切线|专色|PDF\/[AX]|合并(?:成|为)?(?:一份|一个)?PDF/.test(t) ||
    /(?:可编辑|矢量|分层|多页|可搜索|印刷级)(?:文字|文本|格式|文件|版|的|A[34]){0,3}PDF/.test(t) ||
    /PDF(?:需|要|可|格式|文件|必须|支持|为|版|\(){0,3}(?:可编辑|矢量|分层|多页|可搜索)/.test(t)
  )
    throw Error("仅支持每图一份 RGB 位图 PDF 校样，不支持可编辑、矢量、合并多页、印刷分色或出血要求");
  // "B5 修护精华" and product codes are not requests for B5 paper.
  const papers = [
    ...new Set(
      Array.from(input.matchAll(/(?<![A-Z0-9-])[AB]\d(?![0-9-])/g))
        .filter((m) => {
          const prior = input.slice(0, m.index).trimEnd();
          const after = input.slice(m.index + 2).trimStart();
          if (/(?:型号|货号|SKU)\s*:?$/.test(prior)) return false;
          return (
            /^(?:PDF|纸|印刷|打印|校样|版|横|竖|海报|幅面|尺寸|[,、/()]|$)/.test(after) ||
            /(?:纸张|纸型|打印|校样|尺寸|PDF)[为:（(]?$/.test(prior)
          );
        })
        .map((m) => m[0]),
    ),
  ];
  if (papers.length > 1 || (papers.length && !["A3", "A4"].includes(papers[0])))
    throw Error("请为整批 PDF 选一种纸张，仅支持 A3 或 A4");
  const paper = papers[0] === "A3" ? "A3" : papers[0] === "A4" ? "A4" : "native";
  const margin = paper === "native" ? 0 : 5;
  const margins = t.matchAll(
    /(?:边距|留白)[:为各]?([-−]?\d+(?:\.\d+)?)(MM|毫米|CM|厘米)|([-−]?\d+(?:\.\d+)?)(MM|毫米|CM|厘米)(?:边距|留白)/g,
  );
  if ([...margins].some((m) => Number(m[1] || m[3]) * (/CM|厘米/.test(m[2] || m[4]) ? 10 : 1) !== margin))
    throw Error("原图 PDF 无边距，A3 和 A4 最小边距固定为 5 mm。自定义边距请用自选节点导出");
  if ([...t.matchAll(/(\d+)(?:DPI|PPI)/g)].some((m) => paper !== "native" || Number(m[1]) !== 300))
    throw Error("原图 PDF 按 300 ppi 排版。A3 和 A4 按实际像素计算，不保证指定分辨率");
  return { paper, margin };
}

export function imageFormats(request: string): ImageFormat[] | undefined {
  const include = new Set<ImageFormat>(),
    exclude = new Set<ImageFormat>();
  const text = normalized(request).toUpperCase().replace(/JPG/g, "JPEG");
  for (const m of text.matchAll(/PNG|JPEG|SVG|PSD|PPTX?|PDF|TIFF|WEBP|AI源文件/g)) {
    const prior = text.slice(0, m.index);
    const denied =
      /(?:不要|不含|不需要|无需|不用|不交付|去掉|排除)(?:(?:PNG|JPEG|SVG|PSD|PDF)[和、及/+])*(?:可编辑|A[34])?$/.test(
        prior,
      );
    if (m[0] === "PDF" && !denied && pdfReference(prior, text.slice(m.index + 3))) continue;
    if (!isImageFormat(m[0])) {
      if (!denied && /交付|输出|导出|文件|格式/.test(prior.slice(-20)))
        throw Error("计划打包不支持 " + m[0] + "，请改用自选节点导出或调整格式");
      continue;
    }
    (denied ? exclude : include).add(m[0]);
  }
  for (const f of exclude) if (include.has(f)) throw Error("同时要求和排除了 " + f + "，请确认交付格式");
  if (!include.size && exclude.size) throw Error("请明确需要的交付格式，例如仅交付 SVG");
  return include.size ? [...include] : undefined;
}

export function imageOrders(request: string): ImageOrder[] {
  if (onlyText(request) || noImages(request)) return [];
  const list: ImageOrder[] = [];
  const parts: string[] = [];
  for (const part of groups(request)) {
    const last = parts.at(-1);
    if (
      last &&
      /主图|首图|封面|海报/.test(last) &&
      /^(?:画幅|尺寸|像素|比例|分辨率|大小|宽高比|为|是|设为|按|用|[:：])*(?:\d+(?::|x|×|\*)\d+|横屏|竖屏|横版|方形)/i.test(
        part,
      ) &&
      !/主图|封面|海报|视频|广告|短片/.test(part)
    ) {
      parts[parts.length - 1] += " " + part;
    } else parts.push(part);
  }
  for (const text of parts) {
    if (excludeImage.test(text)) continue;
    const m = text.match(new RegExp("(" + number + ")张", "g"));
    const count = m ? integer(m[0].slice(0, -1)) : 1;
    const name = text.match(/(?:电商|商品|店铺|小红书|抖音|短视频|视频)?(?:主图|首图|封面|海报)/)?.[0];
    // A multipack such as 2×150mL can precede the actual pixel dimensions.
    const pixels = text.match(
      /(\d+)[x×*](\d+)(?!\d|[.]\d|毫升|毫克|升|公斤|千克|克|斤|ml|kg|mg|g|l|片|支|瓶|包|袋|盒|粒|罐|枚|件|卷|套)/i,
    );
    if (!name || (!m && !pixels && !/\d+:\d+|抖音封面|视频封面|小红书封面|方形|横屏|竖屏|横版/.test(text)))
      continue;
    const width = pixels ? Number(pixels[1]) : undefined,
      height = pixels ? Number(pixels[2]) : undefined;
    const pixelRatio = ratios.find((r) => {
      const [x, y] = r.split(":").map(Number);
      return width && height && width * y === height * x;
    });
    if (
      pixels &&
      (!pixelRatio || !width || !height || Math.max(width, height) > 4096 || Math.min(width, height) < 64)
    )
      throw Error("图片宽高需为 64–4096 像素且符合支持的画幅");
    if (pixelRatio && aspect(text, pixelRatio) !== pixelRatio) throw Error("画幅与交付像素不一致");
    if (m && m.length > 1) throw Error("请分开写每一组图片的数量和画幅");
    if (!Number.isSafeInteger(count) || count < 1 || count > 40 || /[.\-]\d+张/.test(text))
      throw Error("请将图片数量设为 1 至 40 张正整数");
    const note =
      /小红书|种草笔记|图文笔记/.test(request) &&
      /图文|笔记|文案/.test(request) &&
      /封面/.test(name) &&
      !/抖音|视频/.test(name);
    const shop = /主图|首图/.test(name),
      poster = /海报/.test(name),
      red = note || /小红书/.test(name) || (/小红书/.test(request) && !/抖音|视频/.test(name));
    list.push({
      count,
      name,
      skill: shop
        ? "shop-gallery"
        : poster
          ? "poster-production"
          : note
            ? "rednote-series"
            : red
              ? "rednote-cover"
              : "video-thumb",
      width,
      height,
      formats: imageFormats(text),
      ratio: pixelRatio ?? aspect(text, shop ? "1:1" : poster || red ? "3:4" : "9:16"),
    });
  }
  return list;
}
// A model can suggest pacing. Explicit timings, deliverables and the spending cap win.
export function filmIntent(request: string) {
  const t = normalized(request).replace(/(?:短)?视频封面/g, "");
  return (
    !onlyText(request) &&
    !noFilm(request) &&
    /视频|短片|广告片|宣传片|运镜|抖音广告|镜头|分镜|秒.{0,12}广告|广告.{0,12}秒|(?:拍|制作|做)(?:一条|一支).{0,16}广告|\bvideo\b/i.test(
      t,
    )
  );
}

export function nativeSeconds(t: string) {
  const m = normalized(t).match(new RegExp("(" + number + ")(?:秒|s)", "i"));
  return m ? String(integer(m[1])) : "5";
}

function numberShots(request: string) {
  return request
    .normalize("NFKC")
    .replace(
      new RegExp("镜头\\s*(" + number + ")(?:\\s*:\\s*|\\s+)(?=" + number + "\\s*(?:秒|s))", "ig"),
      "第$1镜",
    );
}
function videoSpec(request: string) {
  return filmSpec(
    groups(numberShots(request))
      .filter((x) => !/封面|主图|首图|海报/.test(x))
      .join("，"),
  );
}
export const filmRatio = (request: string) => videoSpec(request).ratio;

// Parse an explicit edit before using the first duration as the campaign total.
// “前 3 秒突出卖点” alone is a direction, not a complete cut list.
function requestedEdit(t: string, count?: number) {
  const timing = new RegExp("(" + number + ")(?:秒|s)", "ig");
  const all = [...t.matchAll(timing)].map((m) => integer(m[1]));
  const shots = new RegExp("第(" + number + ")镜(?:头)?[:为]?(" + number + ")(?:秒|s)", "ig");
  const labeled = [...t.matchAll(shots)];
  const totalFrom = (rest: string) => {
    const times = rest.match(timing);
    if (times && times.length > 1) throw Error("请把总时长和各镜时长分别写清");
    return times && integer(times[0].slice(0, -1));
  };
  if (labeled.length > 1) {
    if (labeled.some((m, i) => integer(m[1]) !== i + 1)) throw Error("请按镜头顺序列出各镜时长");
    return { seconds: labeled.map((m) => integer(m[2])), total: totalFrom(t.replace(shots, "")) };
  }
  const listed = t.match(
    new RegExp("(" + number + "(?:秒|s)?(?:[,、/+]" + number + "(?:秒|s)?)+(?:秒|s))", "i"),
  );
  if (listed) {
    const seconds = listed[1].split(/[,、/+]/).map((v) => integer(v.replace(/(?:秒|s)$/i, "")));
    if (!t.replace(listed[0], "").match(timing) && seconds.length === (count ?? 0) + 1)
      return { seconds: seconds.slice(1), total: seconds[0] };
    return { seconds, total: totalFrom(t.replace(listed[0], "")) };
  }
  if (all.length < 2) return;
  if (count && all.length === count + 1) return { seconds: all.slice(1), total: all[0] };
  if (all.length > 2 && all[0] === all.slice(1).reduce((sum, v) => sum + v, 0))
    return { seconds: all.slice(1), total: all[0] };
  if (
    /(?:分别|时长分配)/.test(t) ||
    (/开头|开场|前|开篇|第一镜|首镜/.test(t.split("秒")[0]) && (!count || count === all.length))
  )
    return { seconds: all };
}

export function planFilm(request: string, suggestion?: number, maxShots = 12) {
  if (noFilm(request) || onlyText(request)) return;
  const t = normalized(numberShots(request));
  const perShot = t.match(new RegExp("(" + number + ")(?:秒|s)(?:一个镜头|一镜)(?!到底)", "i"));
  const plain = perShot ? t.replace(perShot[0], "") : t;
  const count = plain.match(new RegExp("(?<!第)(" + number + ")(?:个|段)?(?:分镜头?|镜头|镜(?!头))"));
  const single = /一镜到底|单镜头|不切镜|不要分镜|单个镜头/.test(plain);
  if (!count && !filmIntent(request) && !single) return;
  const each =
    perShot ??
    t.match(new RegExp("每(?:一?个|段|一)?(?:镜头|镜|段)?(?:时长|为|约)?(" + number + ")(?:秒|s)", "i"));
  const total = t.replace(each?.[0] ?? "", "").match(new RegExp("(" + number + ")(?:秒|s)", "i"));
  const audioTerms = "(?:旁白|配音|口播|字幕|背景音乐|音乐|配乐|BGM)";
  const requested = t.replace(
    new RegExp(
      "(?:不需要|不要|不用|无需|不含|不加|不带|去掉|无|不)(?:添加|加|带)?" +
        audioTerms +
        "(?:(?:、|,|和|及|与|或|/|\\+)" +
        audioTerms +
        ")*",
      "ig",
    ),
    "",
  );
  const asked = (key: string) => new RegExp(key, "i").test(requested);
  const narration = asked("旁白|配音|口播"),
    captions = asked("字幕"),
    music = asked("音乐|配乐|BGM");
  const fast = /快切|快节奏|卡点|蒙太奇/.test(t);
  const slow = /慢节奏|舒缓|长镜头|沉浸/.test(t);
  const sequence = fast || /多镜头|多场景|分镜拍摄|自动分镜/.test(t);
  const spec = videoSpec(request);
  const post =
    narration || captions || music || !!spec.width || /静音|无声(?:版|短片|视频)|去掉原声|不要原声/.test(t);
  const segment = each ? integer(each[1]) : undefined;
  const requestedCount = count ? integer(count[1]) : single ? 1 : undefined;
  const edit = !each ? requestedEdit(t, requestedCount) : undefined;
  const fixed = requestedCount ?? edit?.seconds.length;
  if (
    edit &&
    (edit.seconds.length !== fixed || edit.seconds.some((s) => !Number.isSafeInteger(s) || s < 1 || s > 10))
  )
    throw Error("请核对逐镜时长和镜头数量，每镜需为 1 至 10 整秒");
  if (single && fixed !== 1) throw Error("一镜到底与指定镜头数冲突");
  if ((fixed !== undefined && (fixed < 1 || fixed > 12)) || /[.\-]\d+(?:个|段)?(?:分镜|镜头|镜)/.test(t))
    throw Error("支持 1 至 12 个镜头，请分段制作");
  if (segment !== undefined && (segment < 1 || segment > 10)) throw Error("每镜时长需为 1 至 10 整秒");
  const duration = edit
    ? edit.seconds.reduce((a, b) => a + b, 0)
    : total
      ? integer(total[1])
      : fixed
        ? fixed * (segment ?? 5)
        : segment
          ? 3 * segment
          : 15;
  if (edit?.total != null && duration !== edit.total) throw Error("逐镜时长之和与总时长不符，请核对后再制作");
  if (duration < 1 || duration > 120 || /\d+\.\d+(?:秒|s)|-\d+(?:秒|s)/i.test(t))
    throw Error("成片时长需为 1 至 120 整秒");
  if (segment && (duration % segment || (fixed && duration !== fixed * segment)))
    throw Error("镜头数量乘以每镜时长与总时长不符，请核对后再制作");
  // Native single takes can exceed the per-clip limit of the local editor.
  if (single && !post && !segment) return;
  // Leave a short, unedited take on its native video path.
  if (
    !fixed &&
    !segment &&
    !post &&
    !sequence &&
    (duration <= 10 || (!total && !/一条|一支|拍摄|做个|拍个|自动制作/.test(t)))
  )
    return;
  const min = Math.max(sequence && !fixed ? 2 : 1, Math.ceil(duration / 10));
  const preferred = Math.min(12, Math.max(min, Math.round(duration / (fast ? 3 : slow ? 8 : 5))));
  const feasible =
    suggestion !== undefined &&
    Number.isSafeInteger(suggestion) &&
    suggestion >= min &&
    suggestion <= Math.min(12, duration);
  const ideal = feasible ? suggestion : preferred;
  const n = fixed ?? (segment ? duration / segment : Math.max(min, Math.min(ideal, maxShots)));
  if (!Number.isInteger(n) || n < 1 || n > 12 || duration < n || duration > 10 * n)
    throw Error("合片要求每镜 1 至 10 整秒，请调整镜头数或时长");
  const seconds =
    edit?.seconds ??
    Array.from({ length: n }, (_, i) => Math.floor(duration / n) + (i < duration % n ? 1 : 0));
  const reason =
    n > maxShots
      ? "预算不足，保留必要镜头"
      : fixed || segment
        ? "按指定镜头与时长"
        : n < ideal
          ? "在预算内减少镜头，保留总时长与交付要求"
          : feasible
            ? "根据创意规划安排镜头"
            : fast
              ? "按快切节奏分镜"
              : slow
                ? "按舒缓节奏分镜"
                : "按叙事节奏自动分镜";
  return {
    cut: { seconds, ...spec, narration, captions, music } satisfies Cut,
    reason,
    locked: !!(fixed || segment),
  };
}
