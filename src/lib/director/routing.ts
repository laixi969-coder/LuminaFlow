import { noImages, noFilm, filmIntent, planFilm, imageOrders, onlyText, noteCopy } from "./brief";
import { visualLayout } from "@/data/designReviewSkills";
import { wantsLayoutReview } from "@/data/visualLayout";
import { OFFICIAL_SKILLS } from "@/data/skills";
import { getWorkflow } from "@/lib/skills/workflow";

export const skills = new Map(OFFICIAL_SKILLS.map((s) => [s.id, s]));
export const production = ["poster-production", "shop-gallery", "rednote-series", "short-video-storyboard"];
export const directorExamples = [
  ["商业海报", "给春山乌龙做一张小红书新品海报，售价28元，交付 PNG 和可编辑 SVG"],
  ["电商套图", "为一款便携咖啡杯做电商套图，突出防漏和轻量"],
  ["小红书图文", "写一篇雨天通勤的小红书图文，带一张封面"],
  ["广告短片", "拍一条 10 秒的竖屏耳机广告短片，从地铁喧闹切换到安静"],
  ["新品上市", "给桂花乌龙做新品上市推广，需要小红书图文、电商主图和 15 秒抖音广告"],
  ["多尺寸组图", "为这个杯子做 3 张不同的 1:1 电商主图和 2 张 9:16 抖音封面，不要视频"],
  ["多镜头广告", "拍一条 15 秒香水广告，3 个镜头，每个 5 秒，配旁白、字幕和音乐"],
  ["创意比稿", "为春山乌龙做三套创意比稿，择优制作一张海报，售价 28 元"],
  ["自主分镜", "给春山乌龙拍一条 15 秒竖屏广告，配旁白、字幕和音乐"],
];
export const isReviewOnly = (t: string) =>
  wantsLayoutReview(t) ||
  (!(onlyText(t) && !/评审|诊断|审稿|检查|分析|点评/.test(t)) &&
    /只(?:需|做|要|帮我)?(?:评审|审稿|检查|分析|点评|诊断)|不(?:用|要)?(?:改图|生图|出图)|^(?:请|帮我)?(?:评审|审稿|点评|检查|诊断)/.test(
      t.trim(),
    ));
const exact = (t: string) =>
  OFFICIAL_SKILLS.filter((s) => t.includes(s.name)).sort((a, b) => b.name.length - a.name.length);

// Keep user exclusions authoritative even when the model suggests extra work.
export function allowed(t: string, id: string) {
  const flow = getWorkflow(skills.get(id)!);
  if (isReviewOnly(t) || onlyText(t))
    return !flow.deliverables.some((d) => d.nodeType === "image" || d.nodeType === "video");
  if (noImages(t) && flow.deliverables.some((d) => d.nodeType === "image")) return false;
  if (noFilm(t) && flow.deliverables.some((d) => d.nodeType === "video")) return false;
  return true;
}

export function routeSkills(t: string): string[] {
  const ids = new Set<string>();
  if (isReviewOnly(t)) {
    for (const s of exact(t)) if (allowed(t, s.id)) ids.add(s.id);
    if (wantsLayoutReview(t)) ids.add(visualLayout.id);
    if (/品牌/.test(t) && (!ids.has(visualLayout.id) || /品牌(?:巡检|视觉巡检|合规|一致性|规范检查)/.test(t)))
      ids.add("brand-check");
    if (/商品一致/.test(t)) ids.add("sku-check");
    if (!ids.size || (!ids.has(visualLayout.id) && /构图|海报/.test(t))) ids.add("critique-composition");
    return [...ids].slice(0, 5);
  }
  if (onlyText(t)) {
    const named = exact(t).find((s) => s.name === t);
    if (named && allowed(t, named.id)) return [named.id];
    return ["commerce-video-structure"];
  }
  const [poster, shop, note, film] = production;
  const launch = /新品上市|上市推广|全案|全渠道|整套推广/.test(t);
  const red = /小红书|种草笔记|图文笔记/.test(t);
  const wantsPoster = /海报|主视觉|\bposter\b/i.test(t);
  const specific = exact(t).filter((s) => allowed(t, s.id));
  if (specific.length && !launch && !/[、，和及+]/.test(t)) return [specific[0].id];
  if (wantsPoster && !(/小红书.{0,4}海报/.test(t) && /图文/.test(t))) ids.add(poster);
  if (/电商|套图|商品组图|主图|白底图/.test(t)) ids.add(shop);
  if (red && (!wantsPoster || /图文|笔记|文案/.test(t))) ids.add(note);
  if ((filmIntent(t) || /一镜到底/.test(t)) && allowed(t, film)) ids.add(film);
  if (/封面/.test(t) && (!red || /抖音封面|视频封面/.test(t))) ids.add("video-thumb");
  if (/(?:个|段|\d)镜头/.test(t.replace(/\s/g, "")) && allowed(t, film)) ids.add(film);
  if (launch && !ids.size) for (const id of production) if (allowed(t, id)) ids.add(id);
  if (!ids.size && specific.length) for (const s of specific) ids.add(s.id);
  if (!ids.size) {
    // Rank catalog phrases, not the entire sentence. Favor specific names over boilerplate.
    const terms = t.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
    const pairs = Array.from(t.toLowerCase(), (_, i) => t.slice(i, i + 2).toLowerCase()).filter((x) =>
      /^[\u4e00-\u9fff]{2}$/.test(x),
    );
    const tokens = [...new Set([...pairs, ...terms])];
    const best = OFFICIAL_SKILLS.filter((s) => allowed(t, s.id))
      .map((s) => ({
        id: s.id,
        score: tokens.reduce(
          (sum, w) =>
            sum +
            (s.name.toLowerCase().includes(w)
              ? 5
              : (s.description + s.positiveTrigger).toLowerCase().includes(w)
                ? 1
                : 0),
          0,
        ),
      }))
      .sort((a, b) => b.score - a.score)[0];
    if (best?.score >= 5) ids.add(best.id);
  }
  return [...ids].slice(0, 5);
}

export function readSelection(value: unknown, request: string) {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > 5 ||
    value.some((id) => typeof id !== "string" || !skills.has(id))
  )
    throw Error("规划结果缺少有效技能，或与需求冲突。请调整需求或使用本地规划。");
  if (onlyText(request) && !isReviewOnly(request)) return routeSkills(request);
  if (wantsLayoutReview(request)) return routeSkills(request);
  if (isReviewOnly(request) || onlyText(request)) {
    if (value.some((id) => !allowed(request, id))) throw Error("规划结果与纯文字需求冲突");
    return [...new Set<string>(value)];
  }
  const orders = imageOrders(request),
    cut = planFilm(request)?.cut;
  const required = new Set(orders.map((x) => x.skill));
  if (cut) required.add("short-video-storyboard");
  if (
    !/不要小红书|无需小红书/.test(request) &&
    (noteCopy(request) || /小红书.{0,6}(?:图文|笔记)/.test(request))
  )
    required.add("rednote-series");
  if (/电商主图|店铺首图|电商套图/.test(request) && !/不要.{0,3}(?:主图|套图)/.test(request))
    required.add("shop-gallery");
  const filmRequested = filmIntent(request);
  const picked = value.filter((id) => {
    if (!allowed(request, id)) return false;
    if (required.has(id)) return true;
    if (
      (cut || (orders.length && !filmRequested)) &&
      getWorkflow(skills.get(id)!).deliverables.some((x) => x.nodeType === "video")
    )
      return false;
    if (
      (cut || orders.length) &&
      id === "shop-gallery" &&
      !/主图|首图|组图|套图|详情页|白底图|场景图/.test(request)
    )
      return false;
    if ((cut || orders.length) && id === "poster-production" && !/海报|主视觉|poster/i.test(request))
      return false;
    if (
      (orders.length || (cut && !/封面/.test(request))) &&
      ["rednote-cover", "video-thumb", "channel-relayout"].includes(id)
    )
      return false;
    if ((cut || orders.length) && id === "rednote-series" && !/图文|笔记|文案/.test(request)) return false;
    return true;
  });
  const ids = [...new Set<string>([...required, ...picked])];
  if (!ids.length) throw Error("规划结果与需求冲突，请重新规划");
  if (ids.length > 5) throw Error("交付类型超过五种，请分开制作");
  return ids;
}

// Advisory skills contribute text only. They may never add media or alter the manifest.
export function readGuides(value: unknown, selection: string[], request: string): string[] {
  if (value === undefined || onlyText(request) || isReviewOnly(request)) return [];
  if (
    !Array.isArray(value) ||
    value.length > 3 ||
    value.some((id) => typeof id !== "string" || !skills.has(id))
  )
    throw Error("策划步骤必须来自官方技能目录，最多三项");
  return [...new Set<string>(value)].filter(
    (id) =>
      !selection.includes(id) &&
      !["aesthetic-direction", "visual-prompt-studio", visualLayout.id].includes(id),
  );
}

export function routerInstructions() {
  return [
    "你是创意总监。只选用户要求的最终制作技能。系统另行添加审美、提示词和质检。不要增加未要求的媒介。仅返回 JSON 对象，selection 为 1 至 5 个有效 ID 的数组。视频需要多镜头时可加 shotCount 整数（1 至 12），按故事转折和节奏建议镜头数。需要专项策划时可按执行顺序提供 guides 数组，最多 3 个不同的官方技能 ID，只取文字建议，不生成媒体。例如故事型产品广告可先用 commerce-strategy 再用 director-emotion-shots。简单需求省略，不重复 selection 或系统自动步骤。不要返回其他字段。单幅海报用 poster-production，电商套图用 shop-gallery，小红书图文用 rednote-series，竖屏广告片用 short-video-storyboard。组合需求选多项，明确只审稿时仅选文字技能。抖音封面用 video-thumb，封面不代表视频。比稿由系统执行，不要额外选择创意技能。",
    "只诊断或优化现有排版时选 visual-layout。制作海报、主图、封面时系统自动检查排版，不要额外选它。",
    ...OFFICIAL_SKILLS.map((s) =>
      [
        s.id,
        s.name,
        getWorkflow(s)
          .deliverables.map((d) => d.nodeType)
          .join("/"),
      ].join(" "),
    ),
  ].join("\n");
}
