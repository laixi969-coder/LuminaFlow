import { operationHeaders, workspaceHeaders } from "@/lib/operations/activity";
import { pollGenerationTask } from "@/lib/api/pollGenerationTask";
import { useStudioStore } from "@/store/useStudioStore";
import type {
  ApiProviderConfig,
  CanvasProject,
  GenerationTask,
  StudioNode,
} from "@/types/studio";
import { assemble, asDataUrl } from "./proof";
import { remakeInputs } from "./recipe";
import { loadImage, newCanvas } from "@/lib/artwork/layout";

const active = new Set<string>();
const state = useStudioStore.getState;
const executable = (n: StudioNode) =>
  n.data.remake &&
  ["image", "video", "video-compose"].includes(n.data.nodeType);

async function post(path: string, body: unknown, project?: CanvasProject) {
  const response = await fetch(path, {
    method: "POST",
    headers: operationHeaders(project?.teamId ?? state().activeTeamId, project?.id),
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "生成请求未成功");
  return data;
}

export async function checkRemakeChannels(
  nodes: StudioNode[],
  apiConfig: ApiProviderConfig,
) {
  const configured = await post("/api/env-status", { apiConfig });
  const missing = [
    nodes.some((n) => n.data.nodeType === "image") &&
      !configured.image &&
      "图像",
    nodes.some((n) => n.data.nodeType === "video") &&
      !configured.video &&
      "视频",
  ].filter(Boolean);
  if (missing.length)
    throw new Error(
      "请在 API 配置中接入" + missing.join("和") + "生成通道，再运行同款流程。",
    );
}

async function signature(parts: unknown[]) {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

async function runStep(
  project: CanvasProject,
  node: StudioNode,
  force: boolean,
) {
  const store = state();
  const { parents, prompt, shots, reference, styleReference } = remakeInputs(
    node,
    project.nodes,
    project.edges,
  );
  if (
    parents.some(
      (p) =>
        ["image", "video", "upload", "image-editor"].includes(
          p.data.nodeType,
        ) &&
        (!p.data.outputUrl || p.data.status !== "done"),
    )
  )
    throw new Error("请先完成上游素材");
  const cfg = store.apiConfig;
  const { nodeType, aspectRatio = "3:4", duration = "5s", quality } = node.data;
  const video = nodeType === "video",
    compose = nodeType === "video-compose";
  if (!compose && !reference) throw new Error("请连接商品参考图或上游首帧");
  const inputs = parents
    .filter((n) => n.data.nodeType === "video")
    .map((n) => n.data.outputUrl!);
  const sig = await signature([
    prompt,
    reference,
    styleReference,
    inputs,
    aspectRatio,
    duration,
    quality,
    node.data.model,
    node.data.remakeNarration,
    parents
      .filter((n) => n.data.nodeType === "video")
      .map((n) => n.data.duration),
    video ? cfg.videoBaseUrl : cfg.imageBaseUrl,
    video ? cfg.videoModel : cfg.imageModel,
    video ? cfg.videoProtocol : cfg.imageProtocol,
  ]);
  if (
    !force &&
    node.data.status === "done" &&
    node.data.outputUrl &&
    node.data.remakeSignature === sig
  )
    return;
  const patch = (value: Partial<StudioNode["data"]>) =>
    state().updateNodeData(project.id, node.id, value);
  const pending = store.tasks.find(
    (t) =>
      t.id === node.data.remakeTask &&
      t.externalPoll &&
      t.status !== "failed" &&
      node.data.remakeSignature === sig,
  );
  const taskId = pending?.id || crypto.randomUUID();
  patch({
    status: "running",
    outputUrl: undefined,
    outputNote: pending ? "继续查询已提交任务" : "正在执行",
    remakeTask: taskId,
    remakeSignature: sig,
  });
  try {
    let url: string | undefined;
    const mediaType = video || compose ? "video" : "image";
    const appSlug = mediaType === "video" ? "video-remake" : "poster-remake";
    let providerLabel = pending?.providerLabel;
    const cost = compose ? 0 : video ? 28 : 11;
    if (!pending) {
      state().addTask({
        id: taskId,
        appSlug,
        appName: node.data.label,
        prompt,
        status: "queued",
        remake: true,
        creditsUsed: 0,
        providerMode: "live",
        createdAt: new Date().toISOString(),
      });
    }
    let poll: GenerationTask["externalPoll"] = pending?.externalPoll;
    if (pending?.status === "succeeded" && pending.outputUrl)
      url = pending.outputUrl;
    if (compose) {
      if (inputs.length === 0) throw new Error("合片节点缺少上游视频");
      const voices = node.data.remakeNarration
        ? shots.map((s) => s.voiceover)
        : [];
      url = await asDataUrl(
        await assemble(
          inputs,
          parents
            .filter((n) => n.data.nodeType === "video")
            .map((n) =>
              parseInt(
                shots[n.data.remakeShot ?? -1]?.duration ||
                  n.data.duration ||
                  "5",
              ),
            ),
          aspectRatio,
          false,
          voices,
          workspaceHeaders(project.teamId ?? store.activeTeamId, project.id),
        ),
      );
      providerLabel = "本地 FFmpeg";
    } else if (!poll) {
      let ref = reference;
      if (
        ref &&
        !video &&
        cfg.imageProtocol === "openai-compat" &&
        !/^https?:/.test(ref) &&
        !ref.startsWith("/images/studio/") &&
        !/^data:image\/(png|webp|jpeg);base64,/.test(ref)
      ) {
        const im = await loadImage(ref),
          scale = Math.min(1, 1600 / Math.max(im.width, im.height));
        const c = newCanvas(im.width * scale, im.height * scale);
        c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
        ref = c.toDataURL("image/webp", 0.92);
      }
      const data = await post("/api/generate", {
        appSlug,
        appName: node.data.label,
        prompt,
        aspectRatio,
        duration,
        quality,
        model: node.data.model,
        referenceImageUrl: ref,
        styleReferenceUrl:
          !video && styleReference !== reference ? styleReference : undefined,
        requireLive: true,
        apiConfig: cfg,
      }, project);
      if (data.providerMode !== "live" || data.outputMediaType !== mediaType)
        throw new Error("生成通道未返回所需媒体类型");
      providerLabel = data.providerLabel;
      if (data.status === "running" && data.externalPoll)
        poll = data.externalPoll;
      else if (data.status === "succeeded" && data.outputUrl)
        url = data.outputUrl;
      else throw new Error("通道未返回成品或可查询的任务");
      state().updateTask(taskId, {
        status: "running",
        externalPoll: poll,
        providerLabel,
        creditsUsed: cost,
      });
      state().deductCredits(cost, "模板同款 · " + node.data.label);
    }
    if (poll && !url) {
      for (let i = 0; i < 150; i++) {
        await new Promise((r) => setTimeout(r, 4000));
        const known = state().tasks.find((t) => t.id === taskId);
        if (known?.status === "succeeded" && known.outputUrl) {
          url = known.outputUrl;
          break;
        }
        const data = await pollGenerationTask(poll, cfg, {
          remake: true,
          team: project.teamId ?? store.activeTeamId,
          project: project.id,
        });
        if (data.status === "failed") {
          state().updateTask(taskId, { status: "failed", error: data.error });
          throw new Error(data.error);
        }
        if (data.status === "succeeded") {
          if (!data.outputUrl || data.outputMediaType !== mediaType)
            throw new Error("任务未返回所需成品");
          url = data.outputUrl;
          break;
        }
        patch({ outputNote: data.note || "等待供应商生成" });
      }
      if (!url) throw new Error("通道仍在处理，运行此节点可继续查询");
    }
    if (!url) throw new Error("缺少生成文件");
    patch({
      status: "done",
      outputUrl: url,
      outputMediaType: mediaType,
      outputNote: providerLabel || "制作完成",
      remakeTask: undefined,
    });
    const alreadySaved =
      state().tasks.find((t) => t.id === taskId)?.status === "succeeded";
    state().updateTask(taskId, {
      status: "succeeded",
      outputUrl: url,
      outputMediaType: mediaType,
      providerLabel,
    });
    if (!alreadySaved)
      state().addAsset({
        name: node.data.label,
        type: mediaType,
        url,
        source: project.name,
      });
  } catch (e) {
    const message = e instanceof Error ? e.message : "生成失败";
    const task = state().tasks.find((t) => t.id === taskId);
    if (!task?.externalPoll)
      state().updateTask(taskId, { status: "failed", error: message });
    else if (task.status === "running")
      state().updateTask(taskId, { outputText: message });
    patch({ status: "error", outputNote: message });
    throw e;
  }
}

export async function runRemake(projectId: string, only?: string) {
  if (active.has(projectId)) return;
  active.add(projectId);
  let current: StudioNode | undefined;
  try {
    const project = () =>
      state().projects.find((p) => p.id === projectId && !p.deleted);
    const plan = project();
    if (!plan) return;
    const pending = plan.nodes.filter(
      (n) => executable(n) && (!only || n.id === only),
    );
    while (pending.length) {
      const i = pending.findIndex(
        (n) =>
          !plan.edges.some(
            (e) => e.target === n.id && pending.some((p) => p.id === e.source),
          ),
      );
      if (i < 0) throw new Error("流程存在循环依赖");
      const next = pending.splice(i, 1)[0];
      const latest = project();
      current = latest?.nodes.find((n) => n.id === next.id);
      if (!latest || !current) return;
      await runStep(latest, current, !!only);
    }
    state().pushToast("同款制作完成，结果已存入素材库", "success");
  } catch (e) {
    const message = e instanceof Error ? e.message : "运行失败";
    if (current)
      state().updateNodeData(projectId, current.id, {
        status: "error",
        outputNote: message,
      });
    state().pushToast(message, "error");
  } finally {
    active.delete(projectId);
  }
}
