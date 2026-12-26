const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("jiti").createJiti(__filename, {
  alias: { "@": require("node:path").resolve(__dirname, "../src") },
});
const { brandHints, memoryFor, memoryInputs, remember, undoMemory } = load("@/lib/director/memory");
const { makePlan, signature } = load("@/lib/director/plan");
const { qualityCheck } = load("@/lib/director/quality");

const team = "tea";
const kit = { id: "spring", name: "春山", forbiddenRules: "不得遮挡瓶标" };
const make = (extra = {}) =>
  makePlan({
    request: "给春山乌龙做一张电商主图，售价28元",
    selection: ["shop-gallery"],
    brand: kit,
    mode: "live",
    strategy: "auto",
    ...extra,
  });
function finished(id = "source", at = "2026-12-10T00:00:00Z") {
  const p = { id, teamId: team, brandKitId: kit.id, ...make() };
  const d = p.director;
  for (const step of d.steps) {
    const data = p.nodes.find((node) => node.id === step.id).data;
    data.status = "done";
    if (data.nodeType === "text") data.content = "以竹影衬托茶罐，售价28元";
    else {
      data.outputUrl = "/spring.png";
      data.outputMediaType = "image";
    }
    data.inputStamp = signature(p, step);
  }
  const stamp = qualityCheck(p).stamp;
  d.qualityReports = [
    {
      stamp,
      at,
      edition: 1,
      decision: "accept",
      reviewer: "岚",
      note: "核对商品外观",
      scores: [5, 4, 4, 4, 4, 4],
    },
  ];
  d.outcomes = ["小红书 2026-12-11", "抖音"].map((channel, i) => ({
    stamp,
    edition: 1,
    channel,
    impressions: 100,
    clicks: 10,
    orders: 2,
    lessons: i ? "展示开盖动作" : "窗边实拍",
  }));
  assert.ok(qualityCheck(p).approved);
  return p;
}

test("brand rules are keyed by team, brand and channel without tightening manual save requirements", () => {
  const p = finished();
  delete p.director.qualityReports;
  let records = remember([], team, p, "包装保留原色");
  records = remember(records, team, p, "早期构图", "小红书");
  records = remember(records, team, p, "竖屏跟拍", "抖音");
  records = remember(records, team, p, "标题下置", " XHS ");
  assert.equal(records.length, 3);
  assert.equal(memoryFor(records, team, kit.id, "小红书").text, "标题下置");
  assert.equal(memoryFor(records, team, kit.id).text, "包装保留原色");
  assert.equal(memoryFor(records, team, kit.id, "抖音").text, "竖屏跟拍");
  const hints = brandHints(records, [p], team, kit.id, "小红书封面，不要抖音");
  assert.equal(hints.length, 2);
  assert.match(memoryInputs(hints).brandMemory, /标题下置/);
  assert.match(memoryInputs(hints).brandMemory, /包装保留原色/);
  assert.doesNotMatch(memoryInputs(hints).brandMemory, /竖屏|窗边/);
  assert.equal(brandHints(records, [p], "other", kit.id, "小红书").length, 0);
});

test("approval, edition, current proof and channel must all match before a lesson can be reused", () => {
  const p = finished();
  const read = (item, request = "给新品做小红书封面") => brandHints([], [item], team, kit.id, request);
  assert.deepEqual(
    read(p).map((h) => h.text),
    ["窗边实拍"],
  );
  assert.deepEqual(
    read(p, "给我做抖音封面，小红书不要").map((h) => h.text),
    ["展示开盖动作"],
  );
  assert.deepEqual(read(p, "做新品海报"), []);
  assert.deepEqual(brandHints([], [p], team, null, "小红书"), []);
  for (const change of [
    (q) => {
      q.teamId = "other";
    },
    (q) => {
      q.brandKitId = "other";
    },
    (q) => {
      q.deleted = true;
    },
    (q) => {
      q.director.mode = "preview";
    },
    (q) => {
      q.director.outcomes[0].edition++;
    },
    (q) => {
      q.director.outcomes[0].stamp = "old";
    },
    (q) => {
      q.director.qualityReports[0].edition++;
    },
    (q) => {
      q.director.qualityReports[0].decision = "reject";
    },
    (q) => {
      q.nodes.find((n) => n.data.outputUrl).data.outputUrl = "/changed.png";
    },
  ]) {
    const q = structuredClone(p);
    change(q);
    assert.deepEqual(read(q), [], change.toString());
  }
});

test("manual project selection takes precedence, respects opt-out and never inherits a prior offer", () => {
  const p = finished();
  const recent = finished("later", "2026-12-24T00:00:00Z");
  recent.director.outcomes[0].lessons = "浅景深特写";
  const records = remember([], team, p, "使用原木背景，原价39元");
  const match = (source) => brandHints(records, [p, recent], team, kit.id, "做小红书封面", source);
  const all = match();
  assert.match(memoryInputs(all).brandMemory, /浅景深特写/);
  assert.doesNotMatch(memoryInputs(all).brandMemory, /39|窗边/);
  const selected = memoryInputs(match(p.id), p);
  assert.match(selected.memory, /竹影/);
  assert.match(selected.memory, /窗边/);
  assert.doesNotMatch(selected.memory, /浅景深|28|39|开盖|原木/);
  assert.doesNotMatch(memoryInputs([], p).memory, /窗边|28/);
  p.director.outcomes[0].lessons = "试用28mm镜头";
  assert.equal(match(p.id)[0].text, "试用28mm镜头");
  for (const unsafe of [
    "建议保留售价28元",
    "直接写￥２８",
    "满100减20",
    "采用券后价28",
    "全店8折",
    "继续用 28",
  ]) {
    p.director.outcomes[0].lessons = unsafe;
    assert.deepEqual(match(p.id), []);
  }
});

test("long notes remain behind current locks and can coexist without the old single-entry cutoff", () => {
  const p = finished();
  let records = remember([], team, p, "通用方向" + "竹影".repeat(190));
  records = remember(records, team, p, "缩略图先认商品", "小红书");
  const hints = brandHints(records, [p], team, kit.id, "做小红书封面");
  const draft = make({ ...memoryInputs(hints), request: "给春山乌龙做电商主图，售价19元" });
  const brief = draft.nodes[0].data.content;
  assert.ok(brief.indexOf("不得遮挡瓶标") < brief.indexOf("缩略图先认商品"));
  assert.match(brief, /锁定价签 ¥19/);
  assert.match(brief, /缩略图先认商品/);
  assert.match(brief, /通用方向/);
  assert.match(brief, /窗边实拍/);
  assert.doesNotMatch(brief, /开盖|28元/);
});

test("undo creation, deletion and update preserve other channels and cannot revert a later edit", () => {
  const p = finished();
  const [original] = remember([], team, p, "标题下置", "小红书");
  const [newer] = remember([original], team, p, "右侧留白", "小红书");
  const both = remember([newer], team, p, "故事开场", "抖音");
  const reverted = undoMemory(both, original, newer);
  assert.equal(memoryFor(reverted, team, kit.id, "小红书"), original);
  assert.equal(memoryFor(reverted, team, kit.id, "抖音"), both[0]);
  assert.deepEqual(undoMemory(reverted, undefined, both[0]), [original]);
  assert.deepEqual(undoMemory([], original), [original]);
  assert.deepEqual(undoMemory(both, original), both);
  assert.deepEqual(undoMemory(both, undefined, original), both);
});

test("matching recognizes aliases, references and excluded channel lists", () => {
  const p = finished();
  const texts = (request) => brandHints([], [p], team, kit.id, request).map((h) => h.text);
  assert.deepEqual(texts("做 XHS 图文，参考抖音视频"), ["窗边实拍"]);
  assert.deepEqual(texts("做淘宝主图，不要小红书和抖音"), []);
  assert.deepEqual(texts("小红书和抖音都不要，只要淘宝"), []);
  assert.deepEqual(texts("做小红书不要加价签"), ["窗边实拍"]);
  assert.deepEqual(texts("做小红书和抖音").sort(), ["展示开盖动作", "窗边实拍"].sort());
});
