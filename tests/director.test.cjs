const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createJiti } = require("jiti");
const values = new Map();
global.window = new EventTarget();
global.localStorage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: (key) => values.delete(key),
};
const load = createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { routeSkills, skills, directorExamples, readSelection } = load("@/lib/director/routing");
const { makePlan, verifyPlan, cost, completed } = load("@/lib/director/plan");
const { readReview, runDirector, editPlan, invalidate } = load("@/lib/director/run");
const { useStudioStore: store } = load("@/store/useStudioStore");
const { exportWorkspaceBackup, restoreWorkspaceBackup } = load("@/store/workspaceBackup");
const plan = (request, options = {}) =>
  makePlan({ request, selection: routeSkills(request), mode: "preview", strategy: "auto", ...options });
const deliveries = (p) =>
  p.director.steps.filter((s) => s.deliver).map((s) => p.nodes.find((n) => n.id === s.id).data.label);
beforeEach(() => {
  values.clear();
  store.setState(store.getInitialState(), true);
});

test("catalog names resolve to the original skills and can build valid plans", () => {
  for (const skill of skills.values()) {
    const ids = routeSkills(skill.name);
    assert.ok(ids.includes(skill.id), skill.name);
    const p = plan(skill.name, { references: [{ name: "商品图", url: "/images/studio/cyber-audio.webp" }] });
    verifyPlan(p);
    assert.ok(deliveries(p).length, skill.name);
  }
});
test("one-line campaigns produce only the requested media and preserve role, price and duration", () => {
  const cases = directorExamples.map(([, t]) => plan(t));
  assert.deepEqual(deliveries(cases[0]), ["可编辑海报"]);
  assert.equal(cases[0].director.title, "春山乌龙");
  assert.equal(cases[0].director.price, "28");
  assert.deepEqual(deliveries(cases[1]), ["店铺首图", "使用场景图", "详情页模块"]);
  assert.ok(deliveries(cases[2]).includes("小红书发布文案"));
  assert.equal(cases[3].nodes.find((n) => n.data.nodeType === "video").data.duration, "10s");
  assert.equal(cases[4].nodes.find((n) => n.data.nodeType === "video").data.duration, "15s");
  assert.ok(!deliveries(cases[4]).includes("使用场景图"));
  assert.equal(cost(cases[4].director.steps), 3 * 11 + 28);
  const p = plan("给咖啡做海报", { references: [{ name: "原图", url: "/cup.jpg", role: "构图" }] });
  assert.equal(p.nodes.find((n) => n.data.nodeType === "upload").data.referenceRole, "构图");
});
test("review only never generates media and missing inputs or illegal plans cannot run", () => {
  assert.throws(() => plan("只评审海报"), /待审图片/);
  const p = plan("只评审海报和品牌", { references: [{ name: "待审稿", url: "/draft.jpg" }] });
  assert.equal(cost(p.director.steps), 0);
  assert.throws(() => readSelection(["poster-production"], "只评审海报"));
  assert.throws(() => readSelection(["unknown"], "海报"));
  assert.throws(() => readSelection(["short-video-storyboard"], "不需要视频"));
  p.edges[0].source = p.edges[0].target;
  assert.throws(() => verifyPlan(p), /依赖/);
});
test("a branch reset preserves other deliverables and immutable originals", () => {
  const p = plan(directorExamples[4][1]);
  const images = p.nodes.filter((n) => n.data.nodeType === "image");
  for (const n of images) {
    n.data.status = "done";
    n.data.outputUrl = "/" + n.id;
  }
  const reset = invalidate(p, images[0].id, "增加留白");
  assert.equal(reset.find((n) => n.id === images[0].id).data.outputUrl, undefined);
  assert.ok(images[0].data.outputUrl);
  assert.equal(reset.find((n) => n.id === images[1].id).data.outputUrl, images[1].data.outputUrl);
  assert.throws(() => readReview("应该还可以"));
  assert.throws(() => readReview('{"decision":"pass"}'));
  assert.equal(readReview('{"decision":"repair","reason":"移开价签"}').decision, "repair");
});
function open(p) {
  return store.getState().createProject("试作", p.nodes, p.edges, p.director).id;
}
const get = (id) => store.getState().projects.find((p) => p.id === id);
const start = (id, signal = new AbortController().signal) => runDirector(id, signal);
test("checkpoint, single step, rehydration and repeated starts preserve progress", async () => {
  const id = open(plan("做一张海报", { strategy: "confirm" }));
  assert.match(await start(id), /确认创意方向/);
  const count = () => get(id).director.steps.filter((s) => completed(get(id), s)).length;
  assert.equal(count(), 1);
  await restoreWorkspaceBackup(exportWorkspaceBackup());
  assert.equal(count(), 1);
  editPlan(id, { strategy: "step" });
  await start(id);
  assert.equal(count(), 2);
  const abort = new AbortController();
  abort.abort();
  await start(id, abort.signal);
  assert.equal(count(), 2);
});
test("bad or unaffordable media calls are stopped before submission", async (t) => {
  const id = open(plan("做一张海报", { mode: "live" }));
  editPlan(id, { budget: 10 });
  const sent = [];
  t.mock.method(global, "fetch", async (url, options) => {
    sent.push(url);
    return Response.json({ llm: true, image: true, video: true, content: "文字成稿", providerMode: "live" });
  });
  await assert.rejects(start(id), /积分上限/);
  assert.ok(!sent.includes("/api/generate"));
  assert.equal(get(id).director.spent, 0);
});
test("resuming an accepted task queries the original job, never resubmits media", async (t) => {
  const id = open(plan("做一张海报", { mode: "live" }));
  const c = new AbortController(),
    calls = [];
  t.mock.method(global, "fetch", async (url, options) => {
    calls.push(url);
    if (url === "/api/generate") {
      c.abort();
      return Response.json({
        status: "running",
        providerMode: "live",
        externalPoll: { protocol: "fal", kind: "image", taskId: "task1" },
      });
    }
    if (url === "/api/generate/poll") {
      assert.equal(JSON.parse(options.body).externalPoll.taskId, "task1");
      return Response.json({ status: "failed", error: "任务终止" });
    }
    return Response.json({ llm: true, image: true, video: true, content: "文字成稿", providerMode: "live" });
  });
  await start(id, c.signal);
  await store.persist.rehydrate();
  await assert.rejects(start(id), /任务终止/);
  assert.equal(calls.filter((v) => v === "/api/generate").length, 1);
  assert.equal(calls.filter((v) => v === "/api/generate/poll").length, 1);
  assert.equal(get(id).director.spent, 11);
});
test("model routing accepts catalog IDs, rejects fabricated skills and requires a real text channel", async (t) => {
  const { MockAgent } = require("undici");
  const { publicConnection } = load("@/lib/providers/addresses");
  const { POST } = load("@/app/api/agent/route");
  const mock = new MockAgent();
  mock.disableNetConnect();
  t.after(() => mock.close());
  t.mock.method(publicConnection, "dispatch", mock.dispatch.bind(mock));
  const origin = "http://localhost:3000";
  async function send(apiConfig = {}) {
    return POST(
      new Request(origin + "/api/agent", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({
          director: "plan",
          prompt: "面向通勤女性做咖啡杯新品推广，需要套图与社交笔记",
          apiConfig,
        }),
      }),
    );
  }
  assert.equal((await send()).status, 409);
  const config = { llmApiKey: "test", llmBaseUrl: "https://director.example/v1", llmModel: "test" };
  for (const content of ['["shop-gallery","rednote-series"]', '["missing-skill"]']) {
    mock
      .get("https://director.example")
      .intercept({ path: "/v1/chat/completions", method: "POST" })
      .reply(200, { choices: [{ message: { content } }] });
  }
  assert.deepEqual((await (await send(config)).json()).selection, ["shop-gallery", "rednote-series"]);
  assert.equal((await send(config)).status, 502);
});

test("a price revision creates an independent local project without billable steps", () => {
  const { signature, pricePlan } = load("@/lib/director/plan");
  const { sourceStamp } = load("@/lib/artwork/layout");
  const p = plan(directorExamples[0][1], { mode: "live" });
  const s = p.director.steps.find((s) => s.action === "layout");
  const base = p.nodes.find((n) => n.id === s.inputs[0]);
  const poster = p.nodes.find((n) => n.id === s.id);
  base.data.outputUrl = "/test.webp";
  Object.assign(poster.data, {
    status: "done",
    outputMediaType: "image",
    outputUrl: "/poster.png",
    inputStamp: signature(p, s),
    artwork: { sourceId: base.id, sourceStamp: sourceStamp(base.data.outputUrl), layout: { layers: [] } },
  });
  const q = pricePlan("只把春山乌龙海报的价格从28元改为19.90元", [p], "");
  assert.equal(verifyPlan(q).price, "19.90");
  assert.equal(p.director.price, "28");
  assert.equal(q.nodes[0].data.outputUrl, base.data.outputUrl);
  assert.deepEqual(
    q.director.steps.map((s) => s.action),
    ["layout"],
  );
  assert.equal(cost(q.director.steps), 0);
});

test("a disconnected submission cannot be silently replayed", async (t) => {
  const id = open(plan("做一张海报", { mode: "live" }));
  editPlan(id, { budget: 100 });
  let media = 0;
  t.mock.method(global, "fetch", async (url) => {
    if (url === "/api/generate") {
      media++;
      throw new TypeError("offline");
    }
    return Response.json({ llm: true, image: true, content: "方向", providerMode: "live" });
  });
  await assert.rejects(start(id), /连接中断/);
  await assert.rejects(start(id), /未知/);
  assert.equal(media, 1);
});
