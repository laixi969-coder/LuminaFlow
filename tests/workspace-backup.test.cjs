const assert = require("node:assert/strict");
const path = require("node:path");
const { beforeEach, test } = require("node:test");
const { createJiti } = require("jiti");

// Start Zustand with a fresh browser storage per test process.
const values = new Map();
global.window = new EventTarget();
global.localStorage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: key => values.delete(key),
};
const load = createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { useStudioStore: store } = load("@/store/useStudioStore");
const { exportWorkspaceBackup, restoreWorkspaceBackup } = load("@/store/workspaceBackup");

beforeEach(() => {
  values.clear();
  return store.setState(store.getInitialState(), true);
});

test("provider changes retire only the affected credentials and persist the new selection", async () => {
  const { updateApiConfig } = store.getState();
  const config = () => store.getState().apiConfig;
  updateApiConfig({
    llmBaseUrl: "https://writer.example/v1", llmApiKey: "writer-key",
    imageProtocol: "kling", imageBaseUrl: "https://media.example", imageApiKey: "image-ak", imageSecretKey: "image-sk",
    videoApiKey: "video-ak", videoSecretKey: "video-sk",
  });
  updateApiConfig({ llmBaseUrl: "https://WRITER.example:443/v2", imageModel: "other-model" });
  assert.equal(config().llmApiKey, "writer-key");
  assert.equal(config().imageApiKey, "image-ak");

  updateApiConfig({ llmBaseUrl: "https://second.example/v1", imageProtocol: "jimeng" });
  await store.persist.rehydrate();
  assert.equal(config().llmApiKey, "");
  assert.deepEqual([config().imageApiKey, config().imageSecretKey], ["", ""]);
  assert.deepEqual([config().videoApiKey, config().videoSecretKey], ["video-ak", "video-sk"]);

  updateApiConfig({ videoBaseUrl: "https://new-video.example", videoApiKey: "new-ak" });
  assert.deepEqual([config().videoApiKey, config().videoSecretKey], ["new-ak", ""]);
  updateApiConfig({ llmBaseUrl: "http://127.0.0.1:11434/v1", llmApiKey: "ollama-local" });
  assert.equal(config().llmApiKey, "ollama-local");
});

test("backup uses the hydrated workspace and leaves out local provider configuration", () => {
  store.getState().createProject("退稿样张");
  store.getState().updateApiConfig({ llmApiKey: "fixture-secret", comfyWorkflowJson: "fixture-private-workflow" });
  values.set(store.persist.getOptions().name, "lf-idb:fixture-revision");
  const text = exportWorkspaceBackup();
  const backup = JSON.parse(text);
  assert.ok(backup.state.projects.some(project => project.name === "退稿样张"));
  assert.equal(backup.state.apiConfig, undefined);
  assert.doesNotMatch(text, /fixture-secret|fixture-private-workflow/);
});

test("a legacy restore persists new data, preserves local credentials and ignores foreign state methods", async () => {
  store.getState().updateApiConfig({ llmApiKey: "fixture-local", llmBaseUrl: "https://local-config.example" });
  const config = store.getState().apiConfig;
  const backup = JSON.parse(exportWorkspaceBackup());
  backup.version = 3;
  backup.state.credits = 352;
  backup.state.projects = [];
  backup.state.apiConfig = { llmBaseUrl: "https://import.example", llmApiKey: "fixture-import" };
  backup.state.createProject = "foreign-field";

  await restoreWorkspaceBackup(JSON.stringify(backup));
  store.getState().addNotification({ title: "已恢复", body: "合成备份", category: "system" });
  await store.persist.rehydrate();
  assert.deepEqual(store.getState().apiConfig, config);
  assert.equal(store.getState().credits, 352);
  assert.equal(typeof store.getState().createProject, "function");
  assert.deepEqual(store.getState().projects, []);
});

test("unrecognized versions and invalid workspace lists leave the existing workspace intact", async () => {
  const before = store.getState();
  for (const backup of [{ state: [] }, { state: { projects: {} } },
    { version: 999, state: { projects: [] } }, { state: { projects: [], assets: [null] } },
    { version: 4, state: { projects: [{ id: "incomplete" }] } }]) {
    await assert.rejects(restoreWorkspaceBackup(JSON.stringify(backup)));
    assert.equal(store.getState(), before);
  }
});

test("a failed large restore keeps the previous workspace in memory and on disk", async () => {
  store.getState().createProject("恢复前的项目");
  const backup = JSON.parse(exportWorkspaceBackup());
  backup.state.projects = [];
  backup.state.designPreference = "x".repeat(1900000);
  // This fixture has no IndexedDB, so publishing a large revision fails.
  await assert.rejects(restoreWorkspaceBackup(JSON.stringify(backup)), /无法保存工作区/);
  await store.persist.rehydrate();
  assert.ok(store.getState().projects.some(project => project.name === "恢复前的项目"));
});

test("a persisted remake resumes its accepted job after a polling outage", async (t) => {
  const { runRemake } = load("@/lib/remake/run");
  const reference = { taskId: "cover-1", protocol: "fal", kind: "image" };
  const outputUrl = "https://media.example/cover.png";
  let submissions = 0, polls = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url === "/api/activity") return new Response(null, { status: 204 });
    if (url === "/api/generate") {
      submissions++;
      return Response.json({ status: "running", providerMode: "live", outputMediaType: "image", externalPoll: reference });
    }
    assert.equal(url, "/api/generate/poll");
    assert.deepEqual(JSON.parse(init.body).externalPoll, reference);
    polls++;
    return polls === 1
      ? Response.json({ error: "暂时无法读取进度" }, { status: 502 })
      : Response.json({ status: "succeeded", outputMediaType: "image", outputUrl });
  });
  const timeout = globalThis.setTimeout;
  t.mock.method(globalThis, "setTimeout", (fn, ms, ...args) => timeout(fn, ms === 4000 ? 0 : ms, ...args));
  store.setState({ pushToast: () => {} });
  const node = (id, data) => ({ id, type: "studioNode", position: { x: 0, y: 0 }, data: { label: id, ...data } });
  const project = store.getState().createProject("同款封面", [
    node("source", { nodeType: "upload", status: "done", outputUrl: "https://media.example/subject.png" }),
    node("cover", { nodeType: "image", remake: true, prompt: "封面" }),
  ], [{ id: "edge", source: "source", target: "cover" }]);
  const credits = store.getState().credits;
  await runRemake(project.id, "cover");
  const pending = store.getState().tasks[0];
  assert.equal(pending.status, "running");
  assert.deepEqual(pending.externalPoll, reference);
  await store.persist.rehydrate();
  await runRemake(project.id, "cover");
  const final = store.getState();
  assert.deepEqual([submissions, polls, credits - final.credits], [1, 2, 11]);
  assert.deepEqual([final.tasks[0].id, final.tasks[0].status, final.tasks[0].outputUrl], [pending.id, "succeeded", outputUrl]);
  assert.equal(final.projects.find((p) => p.id === project.id).nodes.find((n) => n.id === "cover").data.outputUrl, outputUrl);
});

test("canvas and workflow imports validate graph records before updating the workspace", () => {
  const before = store.getState();
  assert.throws(() => before.importProjectJson({ nodes: [null] }), /画布节点/);
  assert.throws(() => before.importWorkflow({ nodes: [], edges: [{}] }), /画布连线/);
  assert.equal(store.getState(), before);
  const node = { id: "n1", position: { x: 0, y: 0 }, data: { nodeType: "text", label: "制作说明" } };
  assert.deepEqual(before.importProjectJson({ name: "草稿", nodes: [node] }).nodes, [node]);
});

function task(id, status) {
  return {
    id, status, appSlug: "image-generate", appName: "图片", prompt: "夏日",
    creditsUsed: 11, providerMode: "live", createdAt: new Date().toISOString(),
    externalPoll: status === "running" ? { taskId: id, kind: "image", protocol: "fal" } : undefined,
  };
}

test("unfinished tasks survive history pressure, reload, and legacy import until they finish", async () => {
  const { addTask, updateTask } = store.getState();
  addTask(task("first", "running"));
  for (let i = 0; i < 100; i++) addTask(task("done" + i, "succeeded"));
  await store.persist.rehydrate();
  assert.equal(store.getState().tasks.length, 101);
  for (let i = 0; i < 101; i++) addTask(task("waiting" + i, i % 2 ? "queued" : "running"));
  const backup = JSON.parse(exportWorkspaceBackup());
  await restoreWorkspaceBackup(JSON.stringify({ ...backup, version: 3 }));
  const list = () => store.getState().tasks;
  assert.equal(list().length, 202);
  assert.equal(list().find(t => t.id === "first").externalPoll.taskId, "first");
  updateTask("first", { status: "succeeded", outputUrl: "/first.png" });
  updateTask("waiting1", { status: "failed" });
  await store.persist.rehydrate();
  assert.equal(list().length, 200);
  assert.deepEqual(list().slice(0, 2).map(t => t.id), ["waiting1", "first"]);
  assert.ok(!list().some(t => ["done0", "done1"].includes(t.id)));
});

const { submissionNotice, refreshTask } = load("@/lib/api/taskProgress");

test("a quick submission needs a real file or matching poll reference and distinguishes demo video", () => {
  const pending = task("ref", "running");
  assert.match(submissionNotice(pending, false), /已提交/);
  assert.throws(() => submissionNotice(pending, true));
  assert.throws(() => submissionNotice({ status: "running" }, true));
  assert.throws(() => submissionNotice({ status: "succeeded" }, false));
  assert.match(submissionNotice({ status: "succeeded", outputUrl: "/out.png" }, false), /完成/);
  assert.match(submissionNotice({ status: "succeeded", outputUrl: "/demo.png", providerMode: "demo" }, true), /Demo 视频静帧/);
});

test("concurrent queries resume one canvas run after reload without resubmitting or duplicating assets", async t => {
  const project = store.getState().projects[0];
  const node = project.nodes.find(n => n.data.nodeType === "image");
  const origin = { projectId: project.id, nodeId: node.id, teamId: project.teamId };
  const start = id => {
    const s = store.getState();
    s.updateNodeData(project.id, node.id, { generationTaskId: id, status: "running" });
    s.addTask({ ...task(id, "running"), origin });
  };
  let polls = 0;
  const credits = store.getState().credits;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/api/generate/poll");
    const ref = JSON.parse(options.body).externalPoll;
    if (++polls <= 2) return Response.json({ error: "切回原通道" }, { status: 400 });
    return Response.json({ status: "succeeded", outputUrl: "/" + ref.taskId, outputMediaType: ref.kind });
  });
  start("first");
  store.getState().deductCredits(11);
  await store.persist.rehydrate();
  await refreshTask("first");
  assert.match(store.getState().tasks[0].outputText, /切回/);
  await refreshTask("first");
  await Promise.all([refreshTask("first"), refreshTask("first")]);
  await refreshTask("first");
  const current = () => store.getState().projects[0].nodes.find(n => n.id === node.id)?.data;
  assert.equal(polls, 3);
  assert.equal(current().status, "done");
  assert.equal(current().outputUrl, "/first");
  assert.equal(store.getState().assets.length, 1);
  assert.equal(store.getState().credits, credits - 11);
  start("late");
  start("new");
  await refreshTask("late");
  assert.equal(current().outputUrl, "/first");
  assert.equal(current().generationTaskId, "new");
  store.getState().removeNodeFromProject(project.id, node.id);
  await refreshTask("new");
  assert.equal(current(), undefined);
  assert.equal(store.getState().tasks[0].outputUrl, "/new");
  store.getState().addTask(task("legacy", "running"));
  await refreshTask("legacy");
  assert.equal(store.getState().tasks[0].outputUrl, "/legacy");
});

test("backup preview validates the legacy format without publishing on preview or cancellation", async () => {
  const { previewWorkspaceBackup } = load("@/store/workspaceBackup");
  const before = store.getState();
  const disk = new Map(values);
  const raw = JSON.stringify({ version: 3, state: { projects: [], assets: [] } });
  assert.deepEqual(await previewWorkspaceBackup(raw), { version: 3, projects: 0, assets: 0 });
  await assert.rejects(previewWorkspaceBackup('{"state":{"projects":[]},"version":999}'));
  await assert.rejects(previewWorkspaceBackup('{"state":{"projects":[{}]}}'));
  assert.equal(store.getState(), before);
  assert.deepEqual(values, disk);
  await restoreWorkspaceBackup(raw);
  await store.persist.rehydrate();
  assert.equal(store.getState().projects.length, 0);
});

test("resumed video remains queryable on missing output and reaches a terminal state only once", async t => {
  const project = store.getState().projects[0];
  const node = store.getState().addNodeToProject(project.id, "video", { x: 1, y: 1 });
  const start = id => {
    const s = store.getState();
    s.updateNodeData(project.id, node.id, { status: "running", generationTaskId: id });
    s.addTask({ ...task(id, "running"), origin: { projectId: project.id, nodeId: node.id },
      externalPoll: { kind: "video", protocol: "kling", taskId: id } });
  };
  const responses = [
    { status: "succeeded", outputMediaType: "video" },
    { status: "succeeded", outputMediaType: "video", outputUrl: "/result.mp4" },
    { status: "failed", error: "供应商明确失败" },
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json(responses.shift()));
  start("video-1");
  const data = () => store.getState().projects[0].nodes.find(n => n.id === node.id).data;
  assert.equal((await refreshTask("video-1")).status, "running");
  assert.equal((await refreshTask("video-1")).status, "succeeded");
  assert.equal(data().outputUrl, "/result.mp4");
  assert.equal(data().outputMediaType, "video");
  start("video-2");
  assert.equal((await refreshTask("video-2")).status, "failed");
  assert.equal(data().status, "error");
  assert.equal(data().outputNote, "供应商明确失败");
  assert.equal(store.getState().assets.length, 1);
});
