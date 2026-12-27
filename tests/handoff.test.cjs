const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createJiti } = require("jiti");
const load = createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const local = new Map();
global.window = new EventTarget();
global.localStorage = {
  getItem: (k) => local.get(k) ?? null,
  setItem: (k, v) => local.set(k, v),
  removeItem: (k) => local.delete(k),
};
const realFetch = global.fetch;
const pixel =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const kit = {
  id: "kit1",
  name: "茶园",
  scope: "team",
  primaryColor: "#112233",
  secondaryColor: "#fefefe",
  accentColor: "#224422",
  logoImage: pixel,
  logoText: "茶园",
  fixedModelImage: pixel,
  fontFamily: "sans-serif",
  toneOfVoice: "清晰",
  forbiddenRules: "不可虚构",
  updatedAt: "2025-01-01",
};
global.fetch = async (url) => {
  if (url === "/api/activity") return new Response();
  if (url === "/fixtures/remote.png?signature=private") return realFetch(pixel);
  if (url.startsWith("data:")) return realFetch(url);
  throw Error("未预期的外部请求");
};
const { useStudioStore: store } = load("@/store/useStudioStore");
const { exportWorkspaceBackup, previewWorkspaceBackup, restoreWorkspaceBackup } =
  load("@/store/workspaceBackup");
const { exportHandoff, exportFeedback } = load("@/lib/handoff");
const { sourceStamp, newArtwork } = load("@/lib/artwork/layout");
const { makePlan, verifyPlan, signature } = load("@/lib/director/plan");
const { productionState } = load("@/lib/director/delivery");
const { directorExamples, routeSkills } = load("@/lib/director/routing");
const { affectedPlan, mediaInputStamp } = load("@/lib/affectedNodes");
const state = () => store.getState();
const get = (id) => state().projects.find((p) => p.id === id);
beforeEach(() => {
  local.clear();
  store.setState(store.getInitialState(), true);
});
function open(request = directorExamples[0][1], mode = "preview") {
  const p = makePlan({ request, selection: routeSkills(request), brand: kit, mode, strategy: "auto" });
  return state().createProject("交付项目", p.nodes, p.edges, p.director, kit.id);
}
function finished() {
  const p = open();
  const url = "/fixtures/remote.png?signature=private";
  for (const step of p.director.steps) {
    const data = p.nodes.find((n) => n.id === step.id).data;
    data.status = "done";
    if (data.nodeType === "text") data.content = "原策划";
    else
      Object.assign(data, { outputUrl: url, outputMediaType: "image", generationTaskId: "private-receipt" });
    if (step.action === "layout") {
      data.approved = true;
      data.artwork = { sourceId: step.inputs[0], sourceStamp: sourceStamp(url), layout: newArtwork() };
    }
    data.inputStamp = signature(p, step);
  }
  state().saveCanvasSnapshot(p.id, "第一稿");
  return get(p.id);
}
test("one manually changed plan and its snapshot no longer break restore of other projects, including trash", async () => {
  const ok = open();
  const damaged = open();
  state().removeNodeFromProject(damaged.id, damaged.director.steps.at(-1).id);
  state().saveCanvasSnapshot(damaged.id, "手动编辑");
  state().deleteProject(damaged.id);
  const raw = exportWorkspaceBackup();
  const preview = await previewWorkspaceBackup(raw);
  assert.equal(preview.detached.length, 2);
  assert.equal(get(damaged.id).director, undefined);
  assert.equal(get(damaged.id).detachedPlan.price, "28");
  await restoreWorkspaceBackup(raw);
  assert.ok(verifyPlan(get(ok.id)));
  assert.equal(get(damaged.id).director, undefined);
  assert.equal(get(damaged.id).detachedPlan.price, "28");
  assert.equal(get(damaged.id).deleted, true);
  assert.ok(get(damaged.id).historySnapshots[0].detachedPlan);
  assert.ok(get(damaged.id).nodes.length);
  await restoreWorkspaceBackup(exportWorkspaceBackup());
  assert.ok(verifyPlan(get(ok.id)));
});
test("project copy and portable package both retain layout, approval, plan and history without task authorization", async () => {
  const p = finished();
  state().updateApiConfig({ llmApiKey: "private-key" });
  const localCopy = state().duplicateProject(p.id);
  assert.equal(localCopy.brandKitId, kit.id);
  const file = await exportHandoff(p, kit);
  assert.doesNotMatch(JSON.stringify(file), /private-key|private-receipt|signature=private/);
  assert.equal(file.media.length, 1);
  const incoming = state().importProjectJson(JSON.parse(JSON.stringify(file)));
  assert.notEqual(incoming.brandKitId, kit.id);
  assert.equal(state().brandKits.find((b) => b.id === incoming.brandKitId).logoImage, pixel);
  assert.equal(state().apiConfig.llmApiKey, "private-key");
  assert.equal(incoming.director.design.logoUrl, pixel);
  for (const copy of [localCopy, incoming]) {
    assert.notEqual(copy.id, p.id);
    assert.equal(copy.director.price, "28");
    assert.equal(copy.historySnapshots.length, 1);
    assert.ok(productionState(copy).ready);
    assert.ok(verifyPlan({ ...copy, ...copy.historySnapshots[0] }));
    assert.ok(copy.nodes.every((n) => !n.data.generationTaskId && !p.nodes.some((old) => old.id === n.id)));
    const { data } = copy.nodes.find((n) => n.data.artwork);
    assert.equal(data.approved, true);
    const source = copy.nodes.find((n) => n.id === data.artwork.sourceId);
    assert.equal(data.artwork.sourceStamp, sourceStamp(source.data.outputUrl));
  }
});
test("an invalid package cannot overwrite a local project or register its brand", async () => {
  const file = await exportHandoff(finished(), kit);
  const prior = state();
  assert.throws(() => state().importProjectJson({ ...file, version: 999 }), /版本/);
  assert.throws(() => state().importProjectJson({ ...file, media: [] }), /缺少素材/);
  file.project.edges[0].target = "missing";
  assert.throws(() => state().importProjectJson(file), /断开/);
  assert.equal(state(), prior);
});
test("asynchronous reviewers merge once each, preserving node targets and rejecting conflicting revisions", async () => {
  const p = finished();
  const pack = await exportHandoff(p, kit);
  const target = p.director.manifest[0].id;
  function review(name, content) {
    const copy = state().importProjectJson(pack);
    const node = state().addNodeToProject(copy.id, "text", undefined, {
      label: "修改意见",
      content,
      status: "done",
      reviewState: "open",
    });
    state().setProjectGraph(copy.id, get(copy.id).nodes, [
      ...copy.edges,
      { id: "review", source: copy.director.manifest[0].id, target: node.id },
    ]);
    return exportFeedback(get(copy.id), name);
  }
  const one = review("设计", "标题换行");
  const two = review("运营", "价格有误");
  assert.equal(state().applyFeedback(p.id, one), 1);
  assert.equal(state().applyFeedback(p.id, one), 0);
  assert.equal(state().applyFeedback(p.id, two), 1);
  const after = get(p.id);
  for (const n of after.nodes.filter((n) => n.data.reviewState))
    assert.ok(after.edges.some((e) => e.source === target && e.target === n.id));
  assert.equal(after.nodes.filter((n) => n.data.reviewState).length, 2);
  assert.ok(productionState(after).ready);
  one.comments[0].text = "冲突";
  assert.throws(() => state().applyFeedback(p.id, one), /不同版本/);
  assert.equal(after, get(p.id));
  state().updateNodeData(p.id, target, { outputUrl: pixel });
  assert.throws(() => state().applyFeedback(p.id, two), /版本已变化/);
});
test("saved methods clear old deliverables, approval and charges while preserving the examples' delivery specs", () => {
  for (const [, request] of directorExamples) {
    const p = open(request);
    state().updateNodeData(p.id, p.director.steps.at(-1).id, { approved: true, outputUrl: "/old" });
    state().saveProjectAsWorkflow(p.id, "新款", "清空旧稿");
    const template = state().savedWorkflows[0];
    assert.ok(template.nodes.every((n) => !n.data.outputUrl && !n.data.approved));
    const q = state().createProjectFromTemplate(template, {
      request: "给龙井做" + template.recipe.brief + "，售价 25 元",
      brand: kit,
      product: { name: "龙井", sku: "NEW", imageUrl: pixel },
    });
    assert.ok(verifyPlan(q));
    assert.ok(q.nodes.some((n) => n.data.outputUrl === pixel));
    assert.ok(q.nodes.every((n) => !n.data.approved && n.data.outputUrl !== "/old"));
    assert.equal(q.director.spent, 0);
    assert.equal(q.brandKitId, kit.id);
    assert.doesNotMatch(JSON.stringify(q), /春山乌龙|桂花乌龙/);
    const specs = (project) => project.director.manifest.map(({ id, ...item }) => item);
    assert.deepEqual(specs(q), specs(p), request);
  }
});
test("local assembly has no inference cost, tracks clip edits and keeps references on duplication", () => {
  const nodes = [
    {
      id: "c",
      data: {
        label: "片段",
        nodeType: "upload",
        outputMediaType: "video",
        status: "done",
        outputUrl: "data:video/mp4;base64,AA==",
      },
    },
    {
      id: "a",
      data: {
        label: "旁白",
        nodeType: "audio",
        timeline: { tracks: { voice: { url: "data:audio/wav;base64,AA==" } } },
      },
    },
    {
      id: "f",
      data: {
        label: "合片",
        nodeType: "video-compose",
        timeline: { clips: [{ id: "c", start: 0, seconds: 1 }] },
      },
    },
  ];
  const edges = ["a", "c"].map((source) => ({ id: "e" + source, source, target: "f" }));
  const p = state().createProject("时间线", nodes, edges);
  assert.deepEqual(
    affectedPlan(p, {}, "", []).map((x) => x.credits),
    [0],
  );
  Object.assign(nodes[2].data, {
    status: "done",
    outputUrl: "clip",
    inputStamp: mediaInputStamp(nodes[2], nodes.slice(0, 2), {}, ""),
  });
  assert.deepEqual(affectedPlan(p, {}, "", []), []);
  nodes[1].data.timeline.tracks.voice.gain = 0.4;
  assert.deepEqual(
    affectedPlan(p, {}, "", []).map((x) => x.credits),
    [0],
  );
  const copy = state().duplicateProject(p.id);
  assert.equal(copy.nodes[2].data.timeline.clips[0].id, copy.nodes[0].id);
});

test("graph undo restores the plan, old broken plans and corrupted projects remain isolated", async () => {
  const first = open();
  const second = open();
  state().removeNodeFromProject(first.id, first.director.steps[0].id);
  assert.ok(get(first.id).detachedPlan);
  state().setProjectGraph(first.id, first.nodes, first.edges);
  assert.ok(verifyPlan(get(first.id)));
  const archive = JSON.parse(exportWorkspaceBackup());
  const stale = archive.state.projects.find((p) => p.id === second.id);
  stale.nodes.pop();
  archive.state.projects.push({ ...stale, id: "broken", name: "损坏案例", nodes: [null] });
  const raw = JSON.stringify(archive);
  const preview = await previewWorkspaceBackup(raw);
  assert.ok(preview.isolated.some((s) => s.includes("损坏案例")));
  assert.ok(preview.detached.length === 1);
  await restoreWorkspaceBackup(raw);
  assert.ok(verifyPlan(get(first.id)));
  assert.ok(get(second.id).detachedPlan);
  assert.equal(get("broken"), undefined);
});

test("an unchanged canvas edit survives transfer but a stale one stays invalid", async () => {
  const media = "data:video/mp4;base64,AA==";
  const p = state().createProject(
    "竖版高清",
    [
      {
        id: "m",
        type: "studioNode",
        position: { x: 0, y: 0 },
        data: {
          nodeType: "upload",
          label: "源片",
          status: "done",
          outputUrl: media,
          outputMediaType: "video",
        },
      },
      {
        id: "c",
        type: "studioNode",
        position: { x: 450, y: 0 },
        data: {
          nodeType: "video-compose",
          label: "交付",
          aspectRatio: "9:16",
          status: "done",
          outputUrl: media,
          outputMediaType: "video",
          timeline: { fullHD: true, clips: [{ id: "m", start: 0, seconds: 2 }] },
        },
      },
    ],
    [{ id: "e", source: "m", target: "c" }],
  );
  const [source, target] = p.nodes;
  target.data.inputStamp = mediaInputStamp(target, [source], {}, "");
  const transfer = async () => state().importProjectJson(await exportHandoff(p));
  assert.deepEqual(affectedPlan(await transfer(), {}, "", []), []);
  target.data.timeline.fullHD = false;
  assert.deepEqual(
    affectedPlan(await transfer(), {}, "", []).map((s) => s.label),
    ["交付"],
  );
});
