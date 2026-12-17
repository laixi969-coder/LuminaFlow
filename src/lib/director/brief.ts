// A repeated output is a separate obligation, even when the skill is the same.
export type ImageOrder = { skill: string; name: string; ratio: string; count: number };
export type Cut = { seconds: number[]; ratio: string; narration: boolean; captions: boolean; music: boolean };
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
export const onlyText = (t: string) =>
  (/(?:给|做|写|出|要|拟|秒|生成|设计).*(?:广告|短片|视频|口播|拍摄)(?:的)?(?:分镜)?(?:脚本|文案|策划案)(?:[,。！!]|$)/.test(
    normalized(t),
  ) &&
    !/拍摄成片|同时制作|并制作|附带|带上|和脚本|以及脚本|主图|海报|封面|(?:剪|做|拍|输出|交付)(?:成|一条)?(?:视频|成片|短片)(?!脚本|文案)/.test(
      t,
    )) ||
  /只(?:要|写|需|做|出).{0,30}(?:脚本|分镜表|文字稿)(?:$|[，。；,;])/.test(t) ||
  /只(?:写|做|要)(?:[0-9一二三四五六七八九十两]+(?:秒|个?镜头)的?)*(?:脚本|文字|文案|分镜)(?![和及与、](?:[0-9一二三四五六七八九十两]+张)?(?:主图|海报|封面|视频|图片))/.test(
    normalized(t),
  );
export const noFilm = (t: string) => {
  const text = normalized(t);
  return (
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
export function imageOrders(request: string): ImageOrder[] {
  const list: ImageOrder[] = [];
  for (const text of groups(request)) {
    if (excludeImage.test(text)) continue;
    const m = text.match(new RegExp("(" + number + ")张", "g"));
    const count = m ? integer(m[0].slice(0, -1)) : 1;
    const name = text.match(/(?:电商|商品|店铺|小红书|抖音|短视频|视频)?(?:主图|首图|封面|海报)/)?.[0];
    if (!name || (!m && !/\d+:\d+|抖音封面|视频封面|小红书封面/.test(text))) continue;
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
      ratio: aspect(text, shop ? "1:1" : poster || red ? "3:4" : "9:16"),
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

export function planFilm(request: string, suggestion?: number, maxShots = 12) {
  if (noFilm(request) || onlyText(request)) return;
  const t = normalized(request);
  const perShot = t.match(new RegExp("(" + number + ")(?:秒|s)(?:一个镜头|一镜)(?!到底)", "i"));
  const plain = perShot ? t.replace(perShot[0], "") : t;
  const count = plain.match(new RegExp("(" + number + ")(?:个|段)?(?:分镜头?|镜头|镜(?!头))"));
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
  const post = narration || captions || music;
  const segment = each ? integer(each[1]) : undefined;
  const fixed = count ? integer(count[1]) : single ? 1 : undefined;
  if (single && fixed !== 1) throw Error("一镜到底与指定镜头数冲突");
  if ((fixed !== undefined && (fixed < 1 || fixed > 12)) || /[.\-]\d+(?:个|段)?(?:分镜|镜头|镜)/.test(t))
    throw Error("支持 1 至 12 个镜头，请分段制作");
  if (segment !== undefined && (segment < 1 || segment > 10)) throw Error("每镜时长需为 1 至 10 整秒");
  const duration = total ? integer(total[1]) : fixed ? fixed * (segment ?? 5) : segment ? 3 * segment : 15;
  if (duration < 1 || duration > 120 || /\d+\.\d+(?:秒|s)|-\d+(?:秒|s)/i.test(t))
    throw Error("成片时长需为 1 至 120 整秒");
  if (segment && (duration % segment || (fixed && duration !== fixed * segment)))
    throw Error("镜头数量乘以每镜时长与总时长不符，请核对后再制作");
  // Native single takes can exceed the per-clip limit of the local editor.
  if (single && !post && !segment) return;
  // Leave a short, unedited take on its native video path.
  if (
    !count &&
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
  const seconds = Array.from({ length: n }, (_, i) => Math.floor(duration / n) + (i < duration % n ? 1 : 0));
  const film = groups(request)
    .filter((x) => !/封面|主图|首图|海报/.test(x))
    .join("，");
  const ratio = aspect(film, /横屏|横版|宽屏|横向/.test(film) ? "16:9" : "9:16");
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
    cut: { seconds, ratio, narration, captions, music } satisfies Cut,
    reason,
    locked: !!(fixed || segment),
  };
}
