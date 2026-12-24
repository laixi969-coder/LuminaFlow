import { validMemory } from "@/lib/director/memory";
import { verifyPlan } from "@/lib/director/plan";
import { validateCanvasGraph } from "@/lib/canvasGraph";
import { flushStudioStorage } from "./studioStorage";
import { selectWorkspaceData, useStudioStore } from "./useStudioStore";
import type { CanvasProject, CanvasSnapshot } from "@/types/studio";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validField(key: string, value: unknown, initial: unknown) {
  if (Array.isArray(initial)) {
    if (!Array.isArray(value)) return false;
    return key === "favoriteSkillIds" ? value.every((id) => typeof id === "string") : value.every(isRecord);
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
  if (
    typeof sourceVersion !== "number" ||
    !Number.isInteger(sourceVersion) ||
    sourceVersion < 0 ||
    sourceVersion > version
  )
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
  const detached: string[] = [];
  // Manual canvas edits may invalidate a plan without invalidating the graph.
  // Keep its original record for recovery, but never execute it on restore.
  function inspect(project: CanvasProject, graph: CanvasProject | CanvasSnapshot) {
    validateCanvasGraph(graph.nodes, graph.edges);
    if (!graph.director) {
      if (graph.detachedPlan) detached.push(graph === project ? project.name : project.name + " · 历史快照");
      return;
    }
    try {
      verifyPlan({ ...project, ...graph });
    } catch {
      detached.push(graph === project ? project.name : project.name + " · 历史快照");
      Object.assign(graph, { detachedPlan: graph.director, director: undefined });
    }
  }
  const isolated: string[] = [];
  const healthy = state.projects.filter((project) => {
    try {
      if (
        typeof project.id !== "string" ||
        typeof project.name !== "string" ||
        !Array.isArray(project.messages)
      ) {
        throw new Error("备份中的画布结构无效");
      }
      inspect(project, project);
      for (const snap of project.historySnapshots ?? []) inspect(project, snap);
      return true;
    } catch (error) {
      if (state.projects.length === 1) throw error;
      isolated.push((project.name || project.id || "未命名项目") + " · " + (error as Error).message);
      return false;
    }
  });
  if (state.projects.length && !healthy.length) throw Error("备份中没有可恢复的画布，请保留原文件");
  state.projects = healthy;
  state.savedWorkflows = state.savedWorkflows.map((workflow) => {
    const edges = workflow.edges ?? [];
    validateCanvasGraph(workflow.nodes, edges);
    return { ...workflow, edges };
  });
  return { sourceVersion, state, detached, isolated };
}

export async function previewWorkspaceBackup(raw: string) {
  const { sourceVersion, state, detached, isolated } = await parseBackup(raw);
  return {
    version: sourceVersion,
    projects: state.projects.length,
    assets: state.assets.length,
    ...(isolated.length ? { isolated } : {}),
    ...(detached.length ? { detached } : {}),
  };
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
