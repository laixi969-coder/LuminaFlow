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

test("canvas and workflow imports validate graph records before updating the workspace", () => {
  const before = store.getState();
  assert.throws(() => before.importProjectJson({ nodes: [null] }), /画布节点/);
  assert.throws(() => before.importWorkflow({ nodes: [], edges: [{}] }), /画布连线/);
  assert.equal(store.getState(), before);
  const node = { id: "n1", position: { x: 0, y: 0 }, data: { nodeType: "text", label: "制作说明" } };
  assert.deepEqual(before.importProjectJson({ name: "草稿", nodes: [node] }).nodes, [node]);
});
