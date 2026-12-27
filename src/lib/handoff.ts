import type { BrandKit, CanvasProject, StudioNode, StudioEdge } from "@/types/studio";
import { validateCanvasGraph } from "./canvasGraph";
import { completed, signature, verifyPlan } from "./director/plan";
import { sourceStamp } from "./artwork/layout";
import { assemblyStamp, timelineParents } from "./affectedNodes";

type Graph = Pick<CanvasProject, "nodes" | "edges" | "director">;
type Base = { project: string; revision: string };
type ReviewCopy = { origin: Base; localRevision: string; originalIds: Record<string, string> };
export type SharedProject = CanvasProject & { reviewCopy?: ReviewCopy };
type ProjectFile = {
  format: "luminaflow-project";
  version: 1;
  origin: Base;
  project: CanvasProject;
  brand?: BrandKit;
  media: string[];
};
type Comment = { priority?: "blocking" | "suggestion"; id: string; text: string; target?: string };
type Notes = { format: "luminaflow-feedback"; version: 1; origin: Base; author: string; comments: Comment[] };

const id = () => crypto.randomUUID();
const maxBytes = 128 * 1024 * 1024;
const fileType =
  /^(?:image\/(?:png|jpeg|jpg|webp|avif|gif)|video\/(?:mp4|webm|quicktime)|audio\/(?:mpeg|mp3|wav|x-wav|aac|mp4|ogg|flac|webm|x-m4a|aiff|x-aiff))$/i;

// The file contains one project, never a workspace, provider config, job receipt or pending authorization.
const privateField =
  /^(?:__proto__|constructor|prototype|apiConfig|externalPoll|generationTaskId|remakeTask|pendingConfirmation|reviewCopy|detachedPlan|.*(?:apiKey|secretKey|accessToken|password|authorization))$/i;
function clean<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (key, item) => (privateField.test(key) ? undefined : item)));
}

// Copying IDs and embedding media both change the inputs to a local edit.
// Both operations preserve node order. Never revalidate an already stale cut.
function transferEdits(before: Graph, after: Graph) {
  const stamp = (graph: Graph, node: StudioNode) => assemblyStamp(node, timelineParents(graph, node.id));
  before.nodes.forEach((node, index) => {
    if (
      node.data.nodeType !== "video-compose" ||
      node.data.status !== "done" ||
      !node.data.inputStamp ||
      node.data.remake ||
      before.director?.steps.some((s) => s.id === node.id)
    )
      return;
    const copy = after.nodes[index];
    if (node.data.inputStamp === stamp(before, node)) copy.data.inputStamp = stamp(after, copy);
  });
}

export function copyGraph(graph: Graph, ids = new Map<string, string>()) {
  const ref = (old: string) => {
    if (!ids.has(old)) ids.set(old, id());
    return ids.get(old)!;
  };
  const {
    nodes,
    edges,
    director: plan,
  } = structuredClone({ nodes: graph.nodes, edges: graph.edges, director: graph.director });
  for (const node of nodes) {
    node.id = ref(node.id);
    if (node.parentId) node.parentId = ref(node.parentId);
    const d = node.data;
    delete d.generationTaskId;
    delete d.remakeTask;
    if (d.status === "running") {
      d.status = "idle";
      d.outputNote = "原任务不随副本迁移，请先回原工作区核对回执。";
    }
    if (d.artwork) d.artwork.sourceId = ref(d.artwork.sourceId);
    if (d.revisionNoteIds) d.revisionNoteIds = d.revisionNoteIds.map(ref);
    for (const clip of d.timeline?.clips ?? []) clip.id = ref(clip.id);
  }
  for (const edge of edges) {
    edge.id = id();
    edge.source = ref(edge.source);
    edge.target = ref(edge.target);
  }
  if (plan) {
    plan.brief = ref(plan.brief);
    for (const s of plan.steps) {
      s.id = ref(s.id);
      s.inputs = s.inputs.map(ref);
    }
    for (const item of plan.manifest ?? []) item.id = ref(item.id);
    for (const item of plan.repairs ?? []) item.target = ref(item.target);
    for (const item of plan.revisions ?? []) item.id = ref(item.id);
    if (plan.checkpoint) plan.checkpoint = ref(plan.checkpoint);
    plan.retries = Object.fromEntries(Object.entries(plan.retries).map(([key, value]) => [ref(key), value]));
    // User-defined clip order references node IDs. Refresh a valid assembly's signature after remapping.
    const before = graph as CanvasProject;
    const after = { nodes, edges, director: plan } as CanvasProject;
    graph.director?.steps.forEach((step, i) => {
      if (step.action === "assemble" && completed(before, step))
        nodes.find((n) => n.id === plan.steps[i].id)!.data.inputStamp = signature(after, plan.steps[i]);
    });
  }
  const copy = { nodes, edges, director: plan };
  transferEdits(graph, copy);
  return copy;
}

export function projectCopy(p: CanvasProject, teamId: string, origin?: Base): SharedProject {
  const ids = new Map<string, string>();
  const graph = copyGraph({ nodes: p.nodes, edges: p.edges, director: p.director }, ids);
  const result: SharedProject = {
    ...graph,
    id: id(),
    name: p.name,
    description: p.description,
    brandKitId: p.brandKitId,
    teamId,
    updatedAt: new Date().toISOString(),
    messages: [],
    historySnapshots: (p.historySnapshots ?? []).map((s) => ({
      ...copyGraph(s, ids),
      id: id(),
      createdAt: s.createdAt,
      label: s.label,
    })),
  };
  const messages = (entries: CanvasProject["messages"]) =>
    entries.map((message) => ({
      ...message,
      pendingConfirmation: undefined,
      referencedNodeIds: message.referencedNodeIds?.flatMap((key) => ids.get(key) ?? []),
    }));
  result.messages = messages(p.messages);
  result.chatSessions = p.chatSessions?.map((chat) => ({ ...chat, messages: messages(chat.messages) }));
  result.activeChatSessionId = p.activeChatSessionId;
  if (origin) {
    if (result.director?.mode === "live") result.director.strategy = "confirm";
    result.reviewCopy = {
      origin,
      localRevision: revision(result),
      originalIds: Object.fromEntries(p.nodes.map((n) => [ids.get(n.id)!, n.id])),
    };
  }
  return result;
}

function checkGraph(p: CanvasProject, graph: Graph) {
  validateCanvasGraph(graph.nodes, graph.edges);
  const nodes = new Set(graph.nodes.map((n) => n.id));
  if (
    nodes.size !== graph.nodes.length ||
    nodes.has("") ||
    graph.nodes.length > 2000 ||
    graph.edges.length > 10000 ||
    graph.edges.some((e) => !nodes.has(e.source) || !nodes.has(e.target))
  )
    throw Error("交接项目存在重复节点或断开的连线");
  for (const { data } of graph.nodes) {
    if (
      ![
        "image",
        "text",
        "video",
        "audio",
        "script",
        "video-compose",
        "image-editor",
        "director",
        "upload",
      ].includes(data.nodeType) ||
      [data.content, data.prompt, data.outputUrl, data.referenceLink].some(
        (s) => s != null && typeof s !== "string",
      ) ||
      (data.referenceLink && !/^https?:\/\//i.test(data.referenceLink)) ||
      (data.artwork && (!nodes.has(data.artwork.sourceId) || !Array.isArray(data.artwork.layout?.layers))) ||
      (data.timeline?.clips &&
        (!Array.isArray(data.timeline.clips) || data.timeline.clips.some((c) => !nodes.has(c.id))))
    )
      throw Error("交接项目的节点或素材引用无效");
  }
  if (graph.director) verifyPlan({ ...p, ...graph });
}

function checkProject(p: CanvasProject) {
  if (
    !p ||
    typeof p.id !== "string" ||
    typeof p.name !== "string" ||
    !Array.isArray(p.messages) ||
    !Array.isArray(p.historySnapshots ?? []) ||
    (p.historySnapshots?.length ?? 0) > 20 ||
    !Array.isArray(p.chatSessions ?? [])
  )
    throw Error("交接项目或历史记录格式无效");
  checkGraph(p, p);
  for (const s of p.historySnapshots ?? []) checkGraph(p, s);
}

// Replace only media references. Instructions, URLs in prose and node IDs are opaque text.
function mapMedia(p: CanvasProject, brand: BrandKit | undefined, replace: (url: string) => string) {
  for (const graph of [p, ...(p.historySnapshots ?? [])]) {
    const design = graph.director?.design;
    if (design?.logoUrl) design.logoUrl = replace(design.logoUrl);
    for (const { data: d } of graph.nodes) {
      if (d.outputUrl) d.outputUrl = replace(d.outputUrl);
      if (d.remakeStyleImage) d.remakeStyleImage = replace(d.remakeStyleImage);
      for (const track of Object.values(d.timeline?.tracks ?? {}))
        if (track?.url) track.url = replace(track.url);
    }
  }
  if (brand?.logoImage) brand.logoImage = replace(brand.logoImage);
  if (brand?.fixedModelImage) brand.fixedModelImage = replace(brand.fixedModelImage);
}

async function inlineFile(url: string, remaining: number) {
  if (!/^(?:data:|blob:|https?:\/\/|\/(?!\/))/i.test(url)) throw Error("素材地址格式无效");
  const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw Error("交接素材读取失败，请检查有效期和跨域权限，或重新上传。");
  const blob = await response.blob();
  const mime = blob.type.split(";")[0];
  if (!fileType.test(mime) || !blob.size) throw Error("交接包仅支持可读取的图片、视频和音频文件");
  if (blob.size > remaining) throw Error("交接包内素材合计超过 128 MB，请减少素材后重试");
  let data = "";
  const bytes = new Uint8Array(await blob.arrayBuffer());
  for (let i = 0; i < bytes.length; i += 32768) data += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { data: "data:" + mime + ";base64," + btoa(data), size: blob.size };
}

export async function exportHandoff(p: CanvasProject, brand?: BrandKit): Promise<ProjectFile> {
  checkProject(p);
  if (p.nodes.some((n) => n.data.status === "running")) throw Error("请先完成或暂停制作，再交接项目");
  if (brand && p.brandKitId !== brand.id) throw Error("请使用此项目关联的品牌");
  const project = clean(p);
  const kit = brand ? clean(brand) : undefined;
  const urls = new Map<string, string>();
  mapMedia(project, kit, (url) => {
    urls.set(url, "");
    return url;
  });
  let remaining = maxBytes;
  for (const url of urls.keys()) {
    const inline = await inlineFile(url, remaining);
    remaining -= inline.size;
    urls.set(url, inline.data);
  }
  mapMedia(project, kit, (url) => urls.get(url)!);
  // Only refresh signatures that were valid before media moved. Never revive stale results.
  const before: Graph[] = [p, ...(p.historySnapshots ?? [])];
  [project, ...(project.historySnapshots ?? [])].forEach((graph, i) => {
    const prior = { ...p, ...before[i] };
    const current = { ...project, ...graph };
    transferEdits(prior, current);
    for (const step of graph.director?.steps ?? [])
      if (completed(prior, step))
        graph.nodes.find((n) => n.id === step.id)!.data.inputStamp = signature(current, step);
    for (const {
      data: { artwork },
    } of graph.nodes) {
      if (!artwork) continue;
      const old = prior.nodes.find((n) => n.id === artwork.sourceId)?.data.outputUrl;
      if (old && artwork.sourceStamp === sourceStamp(old)) artwork.sourceStamp = sourceStamp(urls.get(old)!);
    }
  });
  const media = [...new Set(urls.values())];
  mapMedia(project, kit, (value) => "media:" + media.indexOf(value));
  return {
    format: "luminaflow-project",
    version: 1,
    project,
    brand: kit,
    media,
    origin: { project: p.id, revision: revision(p) },
  };
}

export function importHandoff(raw: unknown, teamId: string) {
  const file = clean(raw) as ProjectFile;
  if (
    !file ||
    file.format !== "luminaflow-project" ||
    file.version !== 1 ||
    !Array.isArray(file.media) ||
    !file.origin ||
    file.origin.project !== file.project?.id ||
    typeof file.origin.revision !== "string"
  )
    throw Error("不支持此交接包版本");
  let bytes = 0;
  for (const url of file.media) {
    if (
      typeof url !== "string" ||
      !url.startsWith("data:") ||
      !fileType.test(url.slice(5, url.indexOf(";"))) ||
      !/^data:[^;,]+;base64,[A-Za-z0-9+/]+=*$/.test(url)
    )
      throw Error("交接素材格式无效");
    bytes += Math.floor((url.length * 3) / 4);
    if (bytes > maxBytes + file.media.length * 64) throw Error("交接包素材超过上限");
  }
  const { project: p, brand } = file;
  if (
    brand &&
    (brand.id !== p.brandKitId ||
      [
        brand.name,
        brand.primaryColor,
        brand.secondaryColor,
        brand.accentColor,
        brand.fontFamily,
        brand.logoText,
        brand.toneOfVoice,
        brand.forbiddenRules,
      ].some((x) => typeof x !== "string") ||
      (brand.rules && (!Array.isArray(brand.rules) || brand.rules.some((x) => typeof x.text !== "string"))))
  )
    throw Error("交接品牌无效");
  checkProject(p);
  mapMedia(p, brand, (value) => {
    if (typeof value !== "string" || !/^media:\d+$/.test(value) || !file.media[Number(value.slice(6))])
      throw Error("交接包缺少素材，请重新导出");
    return file.media[Number(value.slice(6))];
  });
  const project = projectCopy(p, teamId, file.origin);
  if (brand) brand.id = id();
  project.brandKitId = brand?.id ?? null;
  checkProject(project);
  return { project, brand };
}

// Review notes and the position of nodes are allowed to change between independent reviews.
function revision(p: CanvasProject) {
  const ids = new Set(p.nodes.filter((n) => !n.data.reviewState).map((n) => n.id));
  return sourceStamp(
    JSON.stringify([
      p.director?.edition ?? 1,
      p.director?.price,
      p.director?.title,
      p.nodes
        .filter((n) => ids.has(n.id))
        .map((n) => [
          n.id,
          n.data.nodeType,
          n.data.content,
          n.data.prompt,
          n.data.outputUrl && sourceStamp(n.data.outputUrl),
          n.data.artwork,
          n.data.timeline,
          n.data.aspectRatio,
        ]),
      p.edges.filter((e) => ids.has(e.target) && ids.has(e.source)).map((e) => [e.source, e.target]),
    ]),
  );
}

export function exportFeedback(p: SharedProject, author: string): Notes {
  const base = p.reviewCopy;
  if (!base || base.localRevision !== revision(p))
    throw Error("交接稿已发生改动，请导出新交接包或在原版本提交意见");
  if (!author.trim() || author.trim().length > 40) throw Error("请填写 1 至 40 字的审稿人姓名");
  const comments = p.nodes
    .filter((n) => n.data.reviewState === "open" && !Object.hasOwn(base.originalIds, n.id))
    .map((n) => {
      const source = p.edges.find((e) => e.target === n.id)?.source;
      return {
        id: n.id,
        priority: n.data.reviewPriority,
        target: source ? base.originalIds[source] : undefined,
        text: n.data.content?.trim() || "",
      };
    });
  if (!comments.length) throw Error("请先用「画布检查」添加修改意见");
  return { format: "luminaflow-feedback", version: 1, origin: base.origin, author: author.trim(), comments };
}

export function mergeFeedback(p: CanvasProject, raw: unknown) {
  const file = raw as Notes;
  if (
    file?.format !== "luminaflow-feedback" ||
    file.version !== 1 ||
    !Array.isArray(file.comments) ||
    !file.comments.length ||
    file.comments.length > 500 ||
    typeof file.author !== "string" ||
    !file.author.trim() ||
    file.author.length > 40
  )
    throw Error("意见文件格式无效");
  if (file.origin?.project !== p.id) throw Error("这份意见属于另一个项目，请打开原项目");
  if (file.origin.revision !== revision(p)) throw Error("作品版本已变化，请用最新交接包重新审稿");
  const nodes: StudioNode[] = [...p.nodes],
    edges: StudioEdge[] = [...p.edges];
  for (const comment of file.comments) {
    if (
      !comment ||
      (comment.priority !== undefined && !["suggestion", "blocking"].includes(comment.priority)) ||
      typeof comment.id !== "string" ||
      !/^[\w.-]{1,128}$/.test(comment.id) ||
      typeof comment.text !== "string" ||
      !comment.text.trim() ||
      comment.text.length > 5000
    )
      throw Error("意见内容或标识无效");
    const target = p.nodes.find((n) => n.id === comment.target && !n.data.reviewState);
    if (comment.target !== undefined && !target) throw Error("找不到意见对应的作品");
    const key = "review-" + comment.id;
    const label = "修改意见 · " + file.author;
    const old = nodes.find((n) => n.id === key);
    if (old) {
      if (
        (old.data.reviewPriority ?? "blocking") !== (comment.priority ?? "blocking") ||
        old.data.content !== comment.text ||
        old.data.label !== label ||
        edges.find((e) => e.target === key)?.source !== comment.target
      )
        throw Error("同一条意见出现不同版本，未合并");
      continue;
    }
    const pos = target?.position ?? { x: 0, y: 0 };
    const offset = edges.filter((e) => e.source === target?.id).length;
    nodes.push({
      id: key,
      type: "studioNode",
      position: { x: pos.x + 340, y: pos.y + 100 + (target ? offset : nodes.length) * 160 },
      data: {
        label,
        nodeType: "text",
        content: comment.text,
        status: "done",
        reviewState: "open",
        reviewPriority: comment.priority ?? "blocking",
        reviewEdition: p.director?.edition ?? 1,
      },
    });
    if (target) edges.push({ id: id(), source: target.id, target: key });
  }
  return { nodes, edges, added: nodes.length - p.nodes.length };
}
