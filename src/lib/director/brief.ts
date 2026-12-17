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
export function cutRequest(request: string): Cut | undefined {
  if (noFilm(request) || onlyText(request)) return;
  const t = normalized(request);
  const count = t.match(new RegExp("(" + number + ")(?:个|段)?(?:分镜头?|镜头|镜(?!头))"));
  if (!count) return;
  const n = integer(count[1]);
  if (n < 1 || n > 12 || /[.\-]\d+(?:个|段)?(?:分镜|镜头|镜)/.test(t))
    throw Error("支持 1 至 12 个镜头，请分段制作");
  const each = t.match(
    new RegExp("每(?:个|段|一)?(?:镜头|镜|段)?(?:时长|为|约)?(" + number + ")(?:秒|s)", "i"),
  );
  const total = t.replace(each?.[0] ?? "", "").match(new RegExp("(" + number + ")(?:秒|s)", "i"));
  const duration = total ? integer(total[1]) : n * (each ? integer(each[1]) : 5);
  if (each && duration !== n * integer(each[1]))
    throw Error("镜头数量乘以每镜时长与总时长不符，请核对后再制作");
  const seconds = Array.from({ length: n }, (_, i) => Math.floor(duration / n) + (i < duration % n ? 1 : 0));
  if (seconds.some((s) => s < 1 || s > 10) || /\d+\.\d+秒/.test(t))
    throw Error("合片要求每镜 1 至 10 整秒，请调整镜头数或时长");
  const film = groups(request)
    .filter((x) => !/封面|主图|首图|海报/.test(x))
    .join("，");
  const asked = (key: string) =>
    new RegExp(key, "i").test(t) &&
    !new RegExp("(?:不需要|不要|不用|无需|不含|不加|无)(?:加|带)?(?:" + key + ")", "i").test(t);
  return {
    seconds,
    ratio: aspect(film, "9:16"),
    narration: asked("旁白|配音|口播"),
    captions: asked("字幕"),
    music: asked("音乐|配乐|BGM"),
  };
}

export function summary(t: string, mediaCost?: (action: "image" | "video") => number) {
  if (onlyText(t)) return "";
  const orders = imageOrders(t);
  const parts = orders.map((x) => x.count + " 张 " + x.ratio + " " + x.name);
  const cut = cutRequest(t);
  if (cut)
    parts.push(
      cut.ratio + " · " + cut.seconds.length + " 镜共 " + cut.seconds.reduce((a, b) => a + b, 0) + " 秒",
    );
  if (compareIdeas(t)) parts.push("三案择优");
  if (mediaCost) {
    const count = orders.reduce((sum, x) => sum + x.count, 0);
    const credits =
      count * mediaCost("image") + (cut?.seconds.length || 0) * (mediaCost("image") + mediaCost("video"));
    if (credits) parts.push("上述图像与分镜预计 " + credits + " 媒体积分");
  }
  return parts.join(" / ");
}
