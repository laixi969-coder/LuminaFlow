import type { ApiProviderConfig, CanvasProject, GenerationTask, StudioNode } from "@/types/studio";
import { referenceLimit } from "./skills/references";
import { sourceStamp } from "./artwork/layout";

const media = (n: StudioNode) => ["image", "video", "video-compose"].includes(n.data.nodeType);
// Unsequenced clips play in connection order, independently of canvas z-order.
export function timelineParents(graph: Pick<CanvasProject, "nodes" | "edges">, id: string) {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  return graph.edges.filter((edge) => edge.target === id)
    .map((edge) => byId.get(edge.source))
    .filter((node): node is StudioNode => !!node);
}

export const isTimelineVideo = ({ data }: StudioNode) =>
  data.nodeType === "video" || data.nodeType === "video-compose" ||
  (data.nodeType === "upload" && data.outputMediaType === "video");

export function timelineRatio(target: StudioNode, parents: StudioNode[]) {
  return target.data.aspectRatio || parents.find(isTimelineVideo)?.data.aspectRatio || "9:16";
}

export function checkTimelineInputs(parents: StudioNode[], scheduled = new Set<string>()) {
  const clips = parents.filter(isTimelineVideo);
  if (!clips.length) throw Error("请先连接视频片段再合成");
  for (const { id, data } of clips)
    if (!scheduled.has(id) && (data.status !== "done" || !data.outputUrl || data.outputMediaType !== "video"))
      throw Error("请先完成视频片段「" + data.label + "」");
  for (const { data } of parents)
    if (data.nodeType === "audio" && !Object.values(data.timeline?.tracks ?? {}).some(t => t?.url))
      throw Error("请在「" + data.label + "」中添加音轨");
}

// Match the inputs read by runSingleNode. Ignore changes to position, selection,
// UI status, and the result of the node itself. Never store raw provider settings.
export function assemblyStamp(node: StudioNode, parents: StudioNode[]) {
  const d = node.data;
  // Explicit edits precede newly connected clips. Audio connections do not set shot order.
  const saved = new Map(d.timeline?.clips?.map(({ id }, i) => [id, i]));
  const rank = (n: StudioNode) => isTimelineVideo(n) ? (saved.get(n.id) ?? saved.size) : saved.size + 1;
  const ordered = [...parents].sort((a, b) => rank(a) - rank(b));
  return sourceStamp(JSON.stringify([
    timelineRatio(node, parents),
    d.timeline,
    ordered.map(({ id, data }) =>
      [id, data.outputUrl && sourceStamp(data.outputUrl), data.duration, data.timeline, data.content]),
  ]));
}

export function mediaInputStamp(node: StudioNode, parents: StudioNode[], api: ApiProviderConfig, accent: string) {
  const d = node.data;
  if (d.nodeType === "video-compose") return assemblyStamp(node, parents);
  const video = d.nodeType === "video";
  const protocol = video ? api.videoProtocol : api.imageProtocol;
  return sourceStamp(JSON.stringify([
    d.nodeType, d.prompt || d.label, d.model, d.aspectRatio, d.quality, d.duration, accent,
    protocol, video ? api.videoModel : api.imageModel, video ? api.videoBaseUrl : api.imageBaseUrl,
    video ? api.videoQualityMode : null, Boolean(video ? api.videoApiKey : api.imageApiKey),
    protocol === "comfyui" ? [api.comfyBaseUrl, api.comfyWorkflowJson] : null,
    parents.map(({ id, data }) => [
      id, data.nodeType, data.content || data.prompt || [data.label, data.focalLength],
      data.outputMediaType, data.outputUrl && sourceStamp(data.outputUrl), data.generationTaskId,...(data.referenceRole?[data.referenceRole]:[]),
    ]),
  ]));
}

export type AffectedStep = { id: string; label: string; credits: number; reason: string; stamp: string };

export function affectedPlan(project: CanvasProject, api: ApiProviderConfig, accent: string, tasks: GenerationTask[]) {
  const nodes = new Map(project.nodes.map(n => [n.id, n]));
  if (nodes.size !== project.nodes.length) throw new Error("画布有重复节点编号，请先检查连线");
  const parents = new Map(project.nodes.map(n => [n.id, new Set<string>()]));
  for (const { source, target } of project.edges) {
    if (!nodes.has(source) || !nodes.has(target)) throw new Error(`连线缺少节点 · ${source} → ${target}`);
    parents.get(target)!.add(source);
  }
  const pending = new Set(tasks.filter(t => t.status === "queued" || t.status === "running").map(t => t.id));
  const remaining = new Set(project.nodes);
  const changed = new Set<string>();
  const steps: AffectedStep[] = [];
  while (remaining.size) {
    const ready = [...remaining].filter(n =>
      [...parents.get(n.id)!].every(id => !remaining.has(nodes.get(id)!)));
    if (!ready.length) throw new Error("连线形成循环，请检查 " + [...remaining].map(n => n.data.label).join("、"));
    for (const node of ready) {
      remaining.delete(node);
      const d = node.data;
      const links = parents.get(node.id)!;
      const inputs = d.nodeType === "video-compose"
        ? timelineParents(project, node.id)
        : project.nodes.filter(n => links.has(n.id));
      const downstream = inputs.some(n => changed.has(n.id));
      if (d.status === "running" || (d.generationTaskId && pending.has(d.generationTaskId)))
        throw new Error(`${d.label} 仍在执行，请先查询任务`);
      if(d.approved && d.outputUrl)continue;
      if (!media(node)) {
        if (downstream && !d.artwork && !d.reviewState) throw new Error(`${d.label} 无法自动更新，请单独运行此分支`);
        continue;
      }
      if (d.remake) throw new Error(`${d.label} 属于同款流程，请使用同款运行`);
      if (d.nodeType === "video-compose") {
        checkTimelineInputs(inputs, changed);
        const stamp = mediaInputStamp(node, inputs, api, accent);
        if (!downstream && d.status === "done" && d.outputUrl && d.inputStamp === stamp) continue;
        changed.add(node.id);
        steps.push({ id: node.id, label: d.label, stamp, credits: 0,
          reason: downstream ? "上游将更新" : "按时间线合成" });
        continue;
      }
      if (d.outputUrl && !d.inputStamp) throw new Error(`${d.label} 缺少上次输入记录，请先单独运行`);
      for (const parent of inputs) {
        const p = parent.data;
        if (media(parent)) continue;
        if (p.nodeType === "upload" && p.outputUrl && p.outputMediaType !== "video") continue;
        if (["text", "script"].includes(p.nodeType) && (p.content || p.prompt) && p.status !== "error") continue;
        throw new Error(`${d.label} 无法确定上游「${p.label}」的输入，请先检查素材`);
      }
      const limit = d.nodeType === "video" ? 1 : referenceLimit(api.imageProtocol, d.model || api.imageModel);
      if (
        inputs.filter((n) => ["upload", "image"].includes(n.data.nodeType)).length > limit ||
        inputs.some((n) => ["video", "video-compose"].includes(n.data.nodeType))
      )
        throw new Error(`${d.label} 最多支持 ${limit} 张参考图，请检查连线`);
      if (!d.prompt?.trim() && !inputs.length && !d.inputStamp)
        throw new Error(`${d.label} 缺少制作说明`);
      const stamp = mediaInputStamp(node, inputs, api, accent);
      if (!downstream && d.status === "done" && d.outputUrl && d.inputStamp === stamp) continue;
      changed.add(node.id);
      steps.push({ id: node.id, label: d.label, stamp, credits: d.nodeType === "video" ? 28 : 11,
        reason: downstream ? "上游将更新" : d.status !== "done" || !d.outputUrl ? "尚未完成" : "输入已修改" });
    }
  }
  return steps;
}
