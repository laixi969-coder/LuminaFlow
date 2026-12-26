const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("jiti").createJiti(__filename, {
  alias: { "@": require("node:path").resolve(__dirname, "../src") },
});
const { filmAssessment } = load("@/lib/director/filmReview");
const { readReview, planRepair } = load("@/lib/director/run");
const { makePlan } = load("@/lib/director/plan");
const { routeSkills } = load("@/lib/director/routing");
const { inspectEdit } = load("@/app/api/remake/assemble/continuity");

const request = "拍一条10秒香水广告，2镜分别5/5秒，配字幕";
const work = makePlan({ request, mode: "live", strategy: "auto", selection: routeSkills(request) });
const review = work.director.steps.find((s) => s.purpose === "film");
const normalCut = { from: 1, to: 2, tail: "银色瓶盖位于左上", head: "银色瓶盖向左推出", result: "match" };
const repair = {
  decision: "repair",
  fix: "clip",
  shot: 2,
  frame: "50%",
  issue: "subject",
  reason: "第二镜瓶盖多出一层，请恢复瓶盖原貌。",
  cuts: [normalCut],
};
function assess(raw, seconds = [5, 5]) {
  return filmAssessment(readReview(JSON.stringify(raw)), raw, seconds, "实测图例");
}

test("conflicting shot numbers, post-production issues and vague diagnoses cannot schedule a paid clip", () => {
  const target = (patch) =>
    planRepair(work, review, readReview(JSON.stringify(assess({ ...repair, ...patch }))));
  assert.equal(target({}).target.shot, 1);
  for (const patch of [
    { reason: "第 １ 镜瓶身严重变形，请重新生成第一镜" },
    { reason: "第三镜标签严重变形，请重新生成第三镜" },
    { reason: "第二镜字幕显示成了错价，请改为 28 元" },
    { reason: "第二镜旁白有爆音，请重新配音" },
    { reason: "第二镜不存在问题，无需返修。" },
    { reason: "整体效果很一般，请重新生成视频。" },
    { issue: "subtitle" },
    { issue: undefined },
  ])
    assert.equal(target(patch), undefined);
});

test("single-shot decisions must concern the actual shot and contradicting passes stop", () => {
  assert.equal(
    assess({ decision: "pass", reason: "镜头一直保持瓶盖清楚，不需要返修。" }, [5]).decision,
    "pass",
  );
  const raw = { ...repair, shot: 1, cuts: [] };
  assert.equal(assess(raw, [5]).decision, "manual");
  assert.equal(assess({ ...raw, reason: "第 1 镜瓶盖多出一层，请恢复单层瓶盖" }, [5]).decision, "repair");
  for (const reason of ["第三镜瓶盖与侧面反光保持一致", "第一镜瓶口严重变形，建议返修。"])
    assert.equal(assess({ decision: "pass", reason }, [5]).decision, "manual");
});

test("a blackout split evenly across two shots is checked as a continuous gap", () => {
  const stride = 32 * 18;
  const frames = new Uint8Array(stride * 48).fill(80);
  frames.fill(0, 22 * stride, 26 * stride);
  assert.deepEqual(inspectEdit(frames, [1, 1]), []);
  frames.fill(0, 21 * stride, 27 * stride);
  assert.deepEqual(inspectEdit(frames, [1, 1]), ["镜头 1→2 切点疑似黑场"]);
});
