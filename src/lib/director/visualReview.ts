import { loadImage, newCanvas, type PosterReview } from "@/lib/artwork/layout";
import { concreteEvidence } from "./quality";
import type { readReview } from "./run";

// The primary image stays in slot 1. Add the two feed views together when
// there is room. Never displace a user reference just to add a thumbnail.
export async function addFeedProof(url: string, refs: { referenceImages: string[]; evidence: string }) {
  if (refs.referenceImages.length >= 4) return;
  const im = await loadImage(url);
  const w = 168;
  const h = Math.round((w * im.naturalHeight) / im.naturalWidth);
  if (h < 1 || h > 672) return;
  const canvas = newCanvas(2 * w + 8, h);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, h);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(im, 0, 0, w, h);
  const copy = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < copy.data.length; i += 4) {
    const px = copy.data;
    px[i] = px[i + 1] = px[i + 2] = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
  }
  ctx.putImageData(copy, w + 8, 0);
  const pair = canvas.toDataURL("image/jpeg", 0.88);
  if (pair.length > 360000) return;
  refs.referenceImages.push(pair);
  refs.evidence +=
    "\n图 " +
    refs.referenceImages.length +
    " 是图 1 的 168px 宽缩略对照，左彩色、右灰度，白底。仅用于检查层次，不是另一份成品。";
}

export function visualReviewBrief(review?: PosterReview) {
  return [
    "对照图 1 的实际主次，说明哪个区域的具体细节首先吸引注意，缩小后信息如何传递，哪些商品或品牌线索无法直接套给竞品。不要从意向稿推断画面已有的元素。无字稿只看主体轮廓与环境，分镜按本镜任务判断。",
    "返回验收 JSON 时增加三个字符串字段 focus（区域、焦点及下一落点）、thumbnail（小图辨认依据）、identity（本商品或本镜独有的可见细节）。每项写独立的画面证据。无法确认填 manual。返修时指出问题区域、最小改法和保留项。",
    review &&
      [
        "程序实测 · " + review.placement,
        review.thumbnailTitlePx != null && "168px 宽时标题 " + review.thumbnailTitlePx + "px",
        review.minContrast != null && "字区最低 P10 对比度 " + review.minContrast + "∶1",
        ...review.warnings.slice(0, 4),
      ]
        .filter(Boolean)
        .join(" · "),
  ]
    .filter(Boolean)
    .join("\n");
}

export function visualAssessment(
  verdict: ReturnType<typeof readReview>,
  raw: Record<string, unknown>,
  review?: PosterReview,
) {
  if (verdict.decision !== "pass") return verdict;
  const manual = (reason: string) => ({
    decision: "manual" as const,
    reason: reason + "。" + verdict.reason,
  });
  if (verdict.fix || verdict.shot !== undefined) return manual("通过结论与返修要求冲突");
  const evidence = new Map<string, string>();
  for (const [key, label] of [
    ["focus", "阅读顺序"],
    ["thumbnail", "缩略辨认"],
    ["identity", "辨识细节"],
  ]) {
    const value = raw[key];
    if (!concreteEvidence(value, 5)) return manual("缺少" + label + "的明确画面证据，请对照成稿");
    evidence.set(label, value.trim().slice(0, 220));
  }
  if (new Set([...evidence.values()].map((line) => line.replace(/[\s。！!]/g, ""))).size !== 3)
    return manual("三个检查项的画面依据重复，请逐项核对");
  if (review?.warnings.length) return manual("本地校样仍有风险，请核对" + review.warnings.join("，"));
  const lines = Array.from(evidence, ([label, note]) => label + " · " + note);
  return { ...verdict, reason: [...lines, verdict.reason].join("\n") };
}
