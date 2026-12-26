const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { createJiti } = require("jiti");
const values = new Map();
global.window = new EventTarget();
global.localStorage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: (key) => values.delete(key),
};
const load = createJiti(__filename, { alias: { "@": require("node:path").resolve(__dirname, "../src") } });
const { makePlan } = load("@/lib/director/plan");
const { editPlan, runDirector } = load("@/lib/director/run");
const { useStudioStore: store } = load("@/store/useStudioStore");

beforeEach(() => {
  values.clear();
  store.setState(store.getInitialState(), true);
});

function setup(t, reply) {
  const p = makePlan({
    request: "给春山乌龙做一张海报",
    selection: ["poster-production"],
    mode: "live",
    strategy: "auto",
    budget: 44,
  });
  const { id } = store.getState().createProject("回执", p.nodes, p.edges, p.director);
  const current = () => store.getState().projects.find((item) => item.id === id);
  const step = p.director.steps.find((s) => s.action === "image");
  const image = () => current().nodes.find((n) => n.id === step.id).data;
  let count = 0;
  t.mock.method(global, "fetch", async (url) => {
    if (url === "/api/generate") return reply(++count);
    if (url === "/api/activity") return Response.json({});
    if (url === "/api/env-status") return Response.json({ llm: true, image: true });
    assert.equal(url, "/api/agent");
    return Response.json({ content: "窗边茶罐", providerMode: "live" });
  });
  const run = () => runDirector(id, new AbortController().signal);
  return { id, run, current, image, count: () => count };
}

for (const [name, response] of [
  ["truncated acknowledgement", () => new Response('{"status":"running",')],
  ["gateway timeout", () => Response.json({ error: "网关等待超时" }, { status: 504 })],
  ["missing poll handle", () => Response.json({ providerMode: "live", status: "running" })],
  ["untrusted remote receipt", () => Response.json({ error: "结果地址与当前任务不一致" }, { status: 400 })],
]) {
  test(name + " retains the pending submission across reloads and never charges twice", async (t) => {
    const { run, count, current, image } = setup(t, response);
    await assert.rejects(run());
    const task = image().generationTaskId;
    await store.persist.rehydrate();
    await assert.rejects(run());
    assert.equal(count(), 1);
    assert.equal(current().director.spent, 11);
    assert.equal(image().status, "running");
    assert.ok(task && image().generationTaskId === task);
    assert.match(image().outputNote, /核对通道记录/);
  });
}

test("a local validation rejection releases only its own reservation", async (t) => {
  const { run, current, image } = setup(t, () => Response.json({ error: "请配置通道" }, { status: 409 }));
  await assert.rejects(run(), /请配置通道/);
  assert.equal(current().director.spent, 0);
  assert.equal(image().generationTaskId, undefined);
  assert.equal(image().status, "error");
});

test("a prompt changed while persisting the reservation cannot reach the provider", async (t) => {
  const { id, run, current, count, image } = setup(t, () =>
    Response.json({ error: "旧稿已发送" }, { status: 400 }),
  );
  const stop = store.subscribe(() => {
    if (image().status !== "running") return;
    stop();
    const step = current().director.steps.find((s) => s.action === "image");
    store.getState().updateNodeData(id, step.id, { prompt: "改为雨窗前的白瓷杯" });
  });
  t.after(stop);
  await assert.rejects(run());
  assert.equal(count(), 0);
  assert.equal(current().director.spent, 0);
  assert.equal(image().generationTaskId, undefined);
  assert.equal(image().prompt, "改为雨窗前的白瓷杯");
});

test("a lower limit set before dispatch stops the request and releases its reservation", async (t) => {
  const { id, run, current, count, image } = setup(t, () =>
    Response.json({ error: "不应提交" }, { status: 409 }),
  );
  const stop = store.subscribe(() => {
    if (image().status !== "running") return;
    stop();
    editPlan(id, { budget: 0 });
  });
  t.after(stop);
  await assert.rejects(run(), /积分上限/);
  assert.equal(count(), 0);
  assert.equal(current().director.spent, 0);
  assert.equal(current().director.budget, 0);
});

test("a lock added while decoding a submitted image cannot be bypassed by the next step", async (t) => {
  const { id, run, current, count } = setup(t, () =>
    Response.json({
      providerMode: "live",
      status: "succeeded",
      outputUrl: "/tea.png",
      outputMediaType: "image",
    }),
  );
  const layout = current().director.steps.find((s) => s.action === "layout");
  window.location = { href: "https://example.invalid" };
  global.Image = class {
    naturalWidth = 900;
    naturalHeight = 1200;
    async decode() {
      store.getState().updateNodeData(id, layout.id, { approved: true });
    }
  };
  t.after(() => {
    delete global.Image;
    delete window.location;
  });
  await assert.rejects(run(), /解除定稿/);
  assert.equal(count(), 1);
  assert.equal(current().nodes.find((n) => n.id === layout.id).data.approved, true);
});

test("storage failure before submission keeps the original budget available", async (t) => {
  const { run, current, count, image } = setup(t);
  t.mock.method(localStorage, "setItem", () => {
    throw Error("存储空间不足");
  });
  await assert.rejects(run(), /无法保存工作区/);
  assert.equal(count(), 0);
  assert.equal(current().director.spent, 0);
  assert.equal(image().generationTaskId, undefined);
  assert.equal(image().status, "error");
});

test("a reference rejected before dispatch releases its reservation without treating other 400s as safe retries", async (t) => {
  const { run, current, image } = setup(t, () =>
    Response.json({ error: "附加参考图格式或数量无效", submitted: false }, { status: 400 }),
  );
  await assert.rejects(run(), /附加参考图/);
  assert.equal(image().status, "error");
  assert.equal(image().generationTaskId, undefined);
  assert.equal(current().director.spent, 0);
});
