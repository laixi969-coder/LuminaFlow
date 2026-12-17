import { validMemory } from "@/lib/director/memory";
import { verifyPlan } from "@/lib/director/plan";
import { validateCanvasGraph } from "@/lib/canvasGraph";
import { flushStudioStorage } from "./studioStorage";
import { selectWorkspaceData, useStudioStore } from "./useStudioStore";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validField(key: string, value: unknown, initial: unknown) {
  if (Array.isArray(initial)) {
    if (!Array.isArray(value)) return false;
    return key === "favoriteSkillIds" ? value.every(id => typeof id === "string") : value.every(isRecord);
  }
  if (initial === null) return value === null || typeof value === "string";
  return typeof initial === "object" ? isRecord(value) : typeof value === typeof initial;
}

export function exportWorkspaceBackup() {
  const { version } = useStudioStore.persist.getOptions();
  const { apiConfig: _localConfig, ...state } = selectWorkspaceData(useStudioStore.getState());
  return JSON.stringify({ state, version }, null, 2);
}

async function parseBackup(raw: string) {
  const backup = JSON.parse(raw);
  if (!isRecord(backup) || !isRecord(backup.state) || !Array.isArray(backup.state.projects))
    throw new Error("备份缺少工作区项目");
  const { migrate, merge, version = 0 } = useStudioStore.persist.getOptions();
  const sourceVersion = backup.version ?? 0;
  if (typeof sourceVersion !== "number" || !Number.isInteger(sourceVersion) || sourceVersion < 0 || sourceVersion > version)
    throw new Error("不支持此工作区备份版本");

  const initial = useStudioStore.getInitialState();
  const fields: Record<string, unknown> = {};
  for (const [key, initialValue] of Object.entries(selectWorkspaceData(initial))) {
    if (key === "apiConfig" || !Object.hasOwn(backup.state, key)) continue;
    const value = backup.state[key];
    if (!validField(key, value, initialValue)) throw new Error("备份字段格式无效：" + key);
    if (key === "directorMemories" && (!Array.isArray(value) || !value.every(validMemory)))
      throw Error("备份中的品牌记忆无效");
    fields[key] = value;
  }
  const migrated = sourceVersion !== version ? await migrate!(fields, sourceVersion) : fields;
  const state = selectWorkspaceData(merge!(migrated, initial));
  for (const project of state.projects) {
    if (typeof project.id !== "string" || typeof project.name !== "string" || !Array.isArray(project.messages)) {
      throw new Error("备份中的画布结构无效");
    }
    validateCanvasGraph(project.nodes, project.edges);
    if(project.director) verifyPlan(project);
    for (const snap of project.historySnapshots ?? []) {
      if (!snap.director) continue;
      validateCanvasGraph(snap.nodes, snap.edges);
      verifyPlan({ ...project, nodes: snap.nodes, edges: snap.edges, director: snap.director });
    }
  }
  state.savedWorkflows = state.savedWorkflows.map(workflow => {
    const edges = workflow.edges ?? [];
    validateCanvasGraph(workflow.nodes, edges);
    return { ...workflow, edges };
  });
  return { sourceVersion, state };
}

export async function previewWorkspaceBackup(raw: string) {
  const { sourceVersion, state } = await parseBackup(raw);
  return { version: sourceVersion, projects: state.projects.length, assets: state.assets.length };
}

export async function restoreWorkspaceBackup(raw: string) {
  const { state } = await parseBackup(raw);
  // Publish through Zustand so subsequent actions persist the restored workspace.
  const previous = selectWorkspaceData(useStudioStore.getState());
  try {
    await useStudioStore.setState({ ...state, apiConfig: previous.apiConfig });
    await flushStudioStorage();
  } catch (error) {
    // A fresh browser may have no previous snapshot to rehydrate after a quota failure.
    await useStudioStore.setState(previous);
    throw error;
  }
}
