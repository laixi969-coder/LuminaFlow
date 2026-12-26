import { concreteEvidence } from "./quality";
import type { readReview } from "./run";

// Seek inside a frame on each side of a 24 fps edit. The review sheets and player use the same times.
export const halfFrame = 1 / 48;

export function filmReviewPrompt(count: number) {
  return [
    "核对商品外观、动作和字幕。按脚本设计的景别、场景、光色变化可以保留，不能凭画面差异推断跳轴或运动错误。",
    count > 1 &&
      `JSON 增加 cuts 数组，按顺序逐一检查全部 ${count - 1} 个相邻切点。每项如 {"from":1,"to":2,"tail":"出镜末帧可见细节","head":"入镜首帧可见细节","result":"match"}。result 限 match（连贯）、planned（脚本指定变化）、unclear（无法判断）、break（明确错误）。break 需在该项加 shot 指出两镜中有误的一镜，无法归因用 unclear 并转 manual。`,
    "repair 时顶层 shot 须指向唯一有误的镜头，另填 frame 指出该镜的问题帧（首帧、15%、50%、85%、末帧）。切点错误须对应出镜末帧或入镜首帧。仅 repair 时填写 issue，限 subject（主体）、motion（动作）、picture（画面）。reason 以「第 N 镜」开头，只写这一镜的可见缺陷和改法。字幕、文字、音轨问题或证据不足必须 manual。",
  ]
    .filter(Boolean)
    .join("\n");
}

type Verdict = ReturnType<typeof readReview>;

// A free-form reason can contradict the numbered target, even when the cuts array is valid.
function namedShots(text: string) {
  const numbers = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];
  const mentions = text.matchAll(
    /第(\d+|[零一二三四五六七八九十]+)个?镜|(?:镜头|shot)#?(\d+|[零一二三四五六七八九十]+(?=[,。:、]|$))/gi,
  );
  return new Set(
    Array.from(mentions, (m) => {
      const value = m[1] || m[2];
      return /^\d+$/.test(value) ? Number(value) : numbers.indexOf(value);
    }),
  );
}

// A contact sheet is evidence for the reviewer, not a substitute for the reviewer's findings.
export function filmAssessment(
  verdict: Verdict,
  raw: { cuts?: unknown; frame?: unknown; issue?: unknown },
  seconds: number[],
  overview: string,
) {
  if (verdict.decision === "manual") return verdict;
  const manual = (reason: string) => ({ decision: "manual", reason: reason + "。" + verdict.reason });
  if (!concreteEvidence(verdict.reason, 10)) return manual("成片评审缺少具体画面依据，请对照原片核实");
  const reasonText = verdict.reason.normalize("NFKC").replace(/\s+/g, "");
  const mentions = namedShots(reasonText);
  if ([...mentions].some((n) => n < 1 || n > seconds.length)) return manual("评审引用了成片中不存在的镜头");
  if (seconds.length === 1 && raw.cuts !== undefined && (!Array.isArray(raw.cuts) || raw.cuts.length))
    return manual("单镜成片收到多镜切点，请核实评审对象");
  if (
    verdict.decision === "pass" &&
    (verdict.shot !== undefined ||
      verdict.fix !== undefined ||
      raw.frame != null ||
      raw.issue != null ||
      /验收不通过|建议(?:重拍|返修|重做)|(?:必须|(?<!不)需要)(?:重拍|返修|重做)/.test(reasonText))
  )
    return manual("通过结论与返修要求冲突");
  const repair = verdict.decision === "repair";
  if (
    (repair || verdict.decision === "replan") &&
    /字幕|错字|错价|旁白|口播|配音|配乐|音轨|音画同步|音量|无需(?:返修|重做|重拍)|(?:没有|不存在)问题/.test(
      reasonText,
    )
  )
    return manual("评审涉及后期或结论冲突，未自动重做视频");
  if (
    repair &&
    (verdict.fix !== "clip" ||
      !verdict.shot ||
      verdict.shot > seconds.length ||
      mentions.size !== 1 ||
      !mentions.has(verdict.shot) ||
      typeof raw.frame !== "string" ||
      !["首帧", "15%", "50%", "85%", "末帧"].includes(raw.frame))
  )
    return manual("未能定位到可返修的镜号和问题帧");
  const notes: string[] = [];
  const problemFrames = new Set<string>();
  if (seconds.length > 1) {
    const cuts = raw.cuts;
    if (!Array.isArray(cuts) || cuts.length !== seconds.length - 1)
      return manual("相邻镜头的切点证据不全，请逐处核实");
    let time = 0;
    for (const [i, cut] of cuts.entries()) {
      time += seconds[i];
      const label = `${time}s · ${i + 1}→${i + 2} 镜`;
      if (
        cut?.from !== i + 1 ||
        cut?.to !== i + 2 ||
        [cut.tail, cut.head].some((s) => !concreteEvidence(s, 4)) ||
        !["match", "planned", "break"].includes(cut.result)
      )
        return manual(label + " 两侧画面的依据不足");
      const broken = cut.result === "break";
      if (
        broken &&
        (![cut.from, cut.to].includes(cut.shot) ||
          (verdict.decision !== "replan" && (!repair || cut.shot !== verdict.shot)))
      )
        return manual(label + " 发现问题，但无法唯一确认返修镜头");
      if (broken) problemFrames.add(cut.shot === cut.from ? "末帧" : "首帧");
      if (!broken && cut.shot !== undefined) return manual(label + " 衔接判断与返修镜号冲突");
      const result = broken ? "异常" : cut.result === "planned" ? "设计转场" : "连贯";
      if (!repair || broken)
        notes.push(`${label}（${result}）${cut.tail.trim().slice(0, 32)} → ${cut.head.trim().slice(0, 32)}`);
    }
    if (repair && problemFrames.size && !problemFrames.has(String(raw.frame)))
      return manual("问题帧与切点所在镜头不符，请核对首尾画面");
  }
  // A defect within a shot has no cut evidence. Require an explicit video-only classification.
  if (
    repair &&
    (raw.issue !== undefined || !problemFrames.size) &&
    raw.issue !== "subject" &&
    raw.issue !== "motion" &&
    raw.issue !== "picture"
  )
    return manual("缺少明确的主体、动作或画面问题，未自动重做视频");
  const reason = (repair ? `第 ${verdict.shot} 镜 · ${raw.frame} · ` : "") + verdict.reason;
  if (verdict.decision === "pass") notes.push(overview);
  return { ...verdict, reason: [reason, ...notes].join("\n") };
}
