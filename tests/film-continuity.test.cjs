const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("jiti").createJiti(__filename, {
  alias: { "@": require("node:path").resolve(__dirname, "../src") },
});
const { filmAssessment } = load("@/lib/director/filmReview");
const { readReview, planRepair } = load("@/lib/director/run");
const { inspectEdit } = load("@/app/api/remake/assemble/continuity");

const first = { from: 1, to: 2, tail: "银色瓶盖位于左上", head: "银色瓶盖向左推出", result: "match" };
const second = { from: 2, to: 3, tail: "正面标签居中", head: "背标特写切入", result: "planned" };
const reason = "第一镜瓶身左侧高光与第二镜瓶盖位置相符，最后按脚本切换到背标。";
const overview = "720×1280 · 成片共抽取 15 帧";
function assess(raw, seconds = [3, 4, 8]) {
  return filmAssessment(readReview(JSON.stringify(raw)), raw, seconds, overview);
}

test("review notes time each adjacent cut and preserve deliberate scene changes", () => {
  const result = assess({ decision: "pass", reason, cuts: [first, second] });
  assert.equal(result.decision, "pass");
  assert.match(result.reason, /3s · 1→2 镜（连贯）银色瓶盖位于左上 → 银色瓶盖向左推出/);
  assert.match(result.reason, /7s · 2→3 镜（设计转场）正面标签居中 → 背标特写切入/);
  assert.equal(
    assess({ decision: "pass", reason: "商品正面瓶盖可辨，标签清晰无变形" }, [5]).decision,
    "pass",
  );
  assert.equal(assess({ decision: "pass", reason: "还行" }, [5]).decision, "manual");
});

test("missing, conflicting or unverified cut evidence cannot be turned into a pass by an automatic legend", () => {
  for (const cuts of [
    undefined,
    [first],
    [first, first],
    [second, first],
    [first, { ...second, tail: "" }],
    [first, { ...second, result: "unclear" }],
    [first, { ...second, result: "break", shot: 3 }],
  ]) {
    assert.equal(assess({ decision: "pass", reason, cuts }).decision, "manual");
  }
});

test("a reported jump can only regenerate the clip supported by the adjacent evidence", () => {
  const { makePlan } = load("@/lib/director/plan");
  const { routeSkills } = load("@/lib/director/routing");
  const request = "拍一条15秒香水广告，3镜分别3/4/8秒，配字幕";
  const project = makePlan({ request, mode: "live", strategy: "auto", selection: routeSkills(request) });
  const check = project.director.steps.find((step) => step.purpose === "film");
  const raw = {
    decision: "repair",
    fix: "clip",
    shot: 2,
    frame: "首帧",
    reason: "第二镜银色瓶盖多出一层，请保持首镜单层外形。",
    cuts: [{ ...first, head: "瓶盖突然变成两层", result: "break", shot: 2 }, second],
  };
  const target = (result) => planRepair(project, check, readReview(JSON.stringify(assess(result))));
  assert.equal(target(raw).target.shot, 1);
  for (const invalid of [
    { ...raw, frame: undefined },
    { ...raw, frame: "末帧" },
    { ...raw, shot: 1 },
    { ...raw, shot: 4 },
    { ...raw, cuts: [{ ...raw.cuts[0], shot: 3 }, second], shot: 3 },
    { ...raw, cuts: [raw.cuts[0], { ...second, result: "break", shot: 3 }] },
  ])
    assert.equal(target(invalid), undefined);
});

test("a subtle movement that returns to its starting pose is distinct from a true hold", () => {
  const stride = 32 * 18;
  const pixels = new Uint8Array(stride * 48).fill(64);
  // A 35-frame oscillation returns to the same values after the 1.5 second freeze window.
  for (let f = 0; f < 48; f++) {
    const level = Math.min(f % 35, 35 - (f % 35));
    for (let j = 0; j < stride; j++) pixels[f * stride + j] += Math.floor((level + (j % 8)) / 8);
  }
  assert.deepEqual(inspectEdit(pixels, [2]), []);
  assert.deepEqual(inspectEdit(pixels.fill(64), [2]), ["镜头 1 疑似定格"]);
});

test("a copied prompt, uncertainty or a contradictory repair instruction cannot sign off a review", () => {
  for (const patch of [
    { reason: "此处填写具体镜号和可见依据" },
    { reason: "第二镜无法辨认瓶盖，证据不足，请人工复核" },
    { frame: "首帧" },
    { cuts: [first, { ...second, tail: "出镜末帧可见细节", head: "入镜首帧可见细节" }] },
    { cuts: [first, { ...second, head: "无法判断" }] },
  ])
    assert.equal(assess({ decision: "pass", reason, cuts: [first, second], ...patch }).decision, "manual");
  assert.equal(assess({ decision: "pass", reason, cuts: [first] }, [5]).decision, "manual");
  assert.equal(
    assess({ decision: "pass", reason: "银色瓶盖清楚，后景按设计模糊。", cuts: [] }, [5]).decision,
    "pass",
  );
  for (const extra of [{ fix: "image" }, { shot: 1 }, { reason: "说明已核对的可见证据" }])
    assert.equal(readReview(JSON.stringify({ decision: "pass", reason, ...extra })).decision, "manual");
});
