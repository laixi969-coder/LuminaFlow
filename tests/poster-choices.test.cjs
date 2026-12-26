const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const load = require("jiti").createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
global.window = Object.assign(new EventTarget(), { location: { href: "http://localhost/" } });
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { useStudioStore: store } = load("@/store/useStudioStore");
const { makePlan, signature, completed } = load("@/lib/director/plan");
const { routeSkills } = load("@/lib/director/routing");
const { composePoster } = load("@/lib/director/files");
const { previewPoster, reviseStep } = load("@/store/directorSessions");

beforeEach(() => store.setState(store.getInitialState(), true));

async function setup(t) {
  const ctx = new Proxy(
    {
      measureText(s) {
        return { width: [...s].length * Number(this.font.match(/([\d.]+)px/)[1]) };
      },
      getImageData(x, y, w, h) {
        return { data: new Uint8ClampedArray(w * h * 4).fill(255) };
      },
    },
    { get: (target, key) => target[key] ?? (() => {}) },
  );
  let renders = 0;
  global.document = {
    createElement: () => ({ getContext: () => ctx, toDataURL: () => "data:image/png;base64," + ++renders }),
  };
  global.Image = class {
    naturalWidth = 720;
    naturalHeight = 960;
    async decode() {}
  };
  t.mock.method(global, "fetch", async (url) => {
    assert.equal(url, "/api/activity");
    return Response.json({});
  });
  const request = "给春山乌龙做一张3:4海报和一张1:1海报，售价28元";
  const work = makePlan({ request, selection: routeSkills(request), mode: "live", strategy: "auto" });
  const d = work.director;
  d.priceFirst = false;
  d.spent = 22;
  const node = (id) => work.nodes.find((n) => n.id === id);
  for (const step of d.steps) {
    const data = node(step.id).data;
    data.status = "done";
    if (step.action === "layout") Object.assign(data, await composePoster(d, node(step.inputs[0])));
    else if (step.action === "image")
      Object.assign(data, { outputUrl: "/" + step.id + ".jpg", outputMediaType: "image" });
    else data.content = "标题优先";
    data.inputStamp = signature(work, step);
  }
  const { id } = store.getState().createProject(request, work.nodes, work.edges, d);
  const project = () => store.getState().projects.find((p) => p.id === id);
  const [first, second] = d.steps.filter((s) => s.action === "layout");
  const data = (step) => project().nodes.find((n) => n.id === step.id).data;
  const change = (proof, title = d.title, price = d.price) =>
    reviseStep(id, first.id, { kind: "poster", title, price, proof });
  const sample = (title = d.title, price = d.price) =>
    previewPoster(project(), first, title, price, "price-first");
  return { id, first, second, project, data, sample, change };
}

test("local priority previews do not save, unlock or re-run any other deliverable", async (t) => {
  const { id, first, second, project, data, sample, change } = await setup(t);
  store.getState().updateNodeData(id, second.id, { approved: true });
  const other = data(second);
  const snapshot = project();
  const priceFirst = await sample();
  const titleFirst = await previewPoster(project(), first, "春山乌龙", "28", "title-first");
  assert.equal(project(), snapshot);
  assert.equal(project().historySnapshots.length, 0);
  assert.throws(() => change(titleFirst), /未修改/);
  change(priceFirst);
  assert.equal(project().director.edition, 2);
  assert.equal(project().historySnapshots.length, 1);
  assert.equal(project().director.priceFirst, false);
  assert.equal(project().director.spent, 22);
  assert.equal(project().director.manualRevision, true);
  assert.equal(data(second), other);
  assert.equal(data(first).outputUrl, priceFirst.output.outputUrl);
  assert.ok(data(first).artwork.layout.layers.find((l) => l.role === "price").priority);
  assert.equal(project().director.steps.find((s) => s.id === first.id).layoutPriority, "price-first");
  const pending = project().director.steps.filter((s) => !completed(project(), s));
  assert.ok(pending.length && pending.every((s) => s.action === "check" && s.inputs.includes(first.id)));
});

test("price and title edits share one edition while the selected priority stays local", async (t) => {
  const { first, second, project, data, sample, change } = await setup(t);
  const choice = await sample("午后只需28元", "25");
  assert.throws(() => change(choice, "另一标题", "25"), /重新选择/);
  change(choice, "午后只需28元", "25");
  const layers = data(first).artwork.layout.layers;
  assert.equal(layers.find((l) => l.role === "price").text, "¥25");
  assert.equal(layers.find((l) => l.role === "title").text.replace("\n", ""), "午后只需25元");
  assert.equal(data(second).status, "idle");
  assert.equal(project().director.steps.find((s) => s.id === second.id).layoutPriority, undefined);
  assert.equal(project().historySnapshots.length, 1);
  assert.equal(project().historySnapshots[0].director.price, "28");
});

test("old sample cannot bypass lock or replace a poster after the source image changes", async (t) => {
  const { id, first, project, sample, change } = await setup(t);
  await assert.rejects(sample("春山乌龙", ""), /填写价签/);
  const choice = await sample();
  store.getState().updateNodeData(id, first.id, { approved: true });
  assert.throws(() => change(choice), /定稿/);
  store.getState().updateNodeData(id, first.id, { approved: false });
  store.getState().updateNodeData(id, first.inputs[0], { outputUrl: "/another.jpg" });
  await assert.rejects(sample(), /底图/);
  assert.throws(() => change(choice), /完成|底图/);
  assert.equal(project().historySnapshots.length, 0);
});
