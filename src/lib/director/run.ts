import type { CanvasProject, StudioNode, StudioNodeData } from "@/types/studio";
import { useStudioStore as store } from "@/store/useStudioStore";
import { flushStudioStorage } from "@/store/studioStorage";
import { operationHeaders } from "@/lib/operations/activity";
import { refreshTask, submissionNotice } from "@/lib/api/taskProgress";
import {
  inputImages,
  referenceInstructions,
  referenceLimit,
  requireSupportedImages,
} from "@/lib/skills/references";
import { reviewImages } from "@/lib/skills/referenceStyle";
import { loadImage } from "@/lib/artwork/layout";
import { composePoster, sample } from "./files";
import { completed, signature, mediaCost, verifyPlan, type DirectorPlan, type DirectorStep } from "./plan";

function project(id: string) {
  const p = store.getState().projects.find((p) => p.id === id && !p.deleted);
  if (!p?.director) throw Error("创作计划已关闭");
  return p as CanvasProject & { director: DirectorPlan };
}
export function editPlan(id: string, patch: Partial<DirectorPlan>, nodes?: StudioNode[]) {
  store.setState((state) => ({
    projects: state.projects.map((p) =>
      p.id === id && p.director
        ? {
            ...p,
            updatedAt: new Date().toISOString(),
            nodes: nodes ?? p.nodes,
            director: { ...p.director, ...patch },
          }
        : p,
    ),
  }));
}
const node = (p: CanvasProject, id: string) => p.nodes.find((n) => n.id === id)!;
export function invalidate(p: CanvasProject, first: string, fix?: string) {
  const d = verifyPlan(p);
  const ids = new Set([first]);
  for (const s of d.steps) if (s.inputs.some((i) => ids.has(i))) ids.add(s.id);
  return p.nodes.map((n) => {
    if (!ids.has(n.id)) return n;
    if (n.data.approved || (n.data.status === "running" && !(fix && n.data.nodeType === "text")))
      throw Error("请先解除定稿或等待运行中的操作结束");
    const step = d.steps.find((s) => s.id === n.id)!;
    const data: StudioNodeData = {
      ...n.data,
      content: n.data.nodeType === "text" ? step.instruction : undefined,
      status: "idle",
      inputStamp: undefined,
      outputUrl: undefined,
      outputMediaType: undefined,
      generationTaskId: undefined,
      artwork: undefined,
      outputNote: undefined,
    };
    if (n.id === first && fix) data.prompt = (data.prompt || "") + "\n返修要求 · " + fix;
    return { ...n, data };
  });
}

export function readReview(raw: string) {
  let value;
  try {
    value = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ""));
  } catch {}
  if (
    !value ||
    !["pass", "manual", "repair"].includes(value.decision) ||
    typeof value.reason !== "string" ||
    !value.reason.trim()
  )
    throw Error("未取得明确的验收结论，请重试评审");
  return {
    decision: value.decision as "pass" | "repair" | "manual",
    reason: value.reason.trim().slice(0, 1200) as string,
  };
}
async function post(path: string, body: object, p: CanvasProject) {
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: operationHeaders(p.teamId, p.id),
    body: JSON.stringify({ ...body, apiConfig: store.getState().apiConfig }),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "调用失败");
  return data;
}
async function textStep(p: CanvasProject, s: DirectorStep, inputs: StudioNode[], brief: string) {
  const d = p.director!,
    n = node(p, s.id);
  const images = inputImages(inputs);
  if (s.action === "check" && images[0]) images[0].role = "待审稿";
  if (d.mode === "preview") {
    if (s.action === "check") {
      const im = await loadImage(images[0].url);
      return JSON.stringify({
        decision: "pass",
        reason: "本地读图成功 · " + im.naturalWidth + " × " + im.naturalHeight + "。未进行 AI 视觉评审。",
      });
    }
    return [
      "预演 · " + n.data.label,
      brief,
      s.instruction,
      images.length && (await reviewImages(images, true)).evidence,
    ]
      .filter(Boolean)
      .join("\n");
  }
  requireSupportedImages(images, 4);
  const refs = await reviewImages(images, true);
  const titleLock =
    (inputs[0]?.data.artwork || s.skill === "cjk-typesetting") &&
    [
      "最终海报标题",
      d.title,
      "最终价签",
      d.price ? "¥" + d.price : "不显示",
      "若原需求有旧金额，以此为准。",
    ].join(" ");
  const prompt = [
    s.action === "write" ? n.data.content || s.instruction : s.instruction,
    brief,
    titleLock,
    referenceInstructions(images),
    refs.evidence,
    ...inputs
      .filter((i) => i.id !== d.brief && i.data.nodeType === "text")
      .map((i) => i.data.content?.slice(0, 1100)),
  ]
    .filter(Boolean)
    .join("\n");
  const res = await post(
    "agent",
    { director: s.action, skill: { id: s.skill }, prompt, referenceImages: refs.referenceImages },
    p,
  );
  if (res.providerMode !== "live" || typeof res.content !== "string" || !res.content.trim())
    throw Error("未取得真实文字结果");
  return res.content;
}

async function submitMedia(p: CanvasProject, s: DirectorStep, inputs: StudioNode[], brief: string) {
  const n = node(p, s.id),
    video = s.action === "video";
  const images = inputImages(inputs);
  const prompt = [
    n.data.label,
    n.data.prompt,
    referenceInstructions(images),
    brief.slice(0, 2400),
    ...inputs
      .filter((i) => i.data.nodeType === "text" && i.id !== p.director!.brief)
      .map((i) => i.data.content?.slice(0, 950)),
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 4000);
  const appSlug = video ? "video-generate" : "image-generate";
  const result = await post(
    "generate",
    {
      appSlug,
      appName: n.data.label,
      prompt,
      model: n.data.model,
      aspectRatio: n.data.aspectRatio,
      quality: n.data.quality || "2K",
      duration: n.data.duration,
      referenceImageUrl: images[0]?.url,
      additionalImages: images.slice(1).map((i) => i.url),
      requireLive: true,
    },
    p,
  );
  submissionNotice(result, video);
  if (result.providerMode !== "live") throw Error("未取得真实媒体结果");
  const state = store.getState(),
    id = n.data.generationTaskId!,
    creditsUsed = mediaCost(s.action);
  state.addTask({
    id,
    origin: { projectId: p.id, nodeId: s.id, teamId: p.teamId },
    appSlug,
    appName: n.data.label,
    prompt,
    status: result.status,
    providerMode: "live",
    providerLabel: result.providerLabel,
    creditsUsed,
    outputUrl: result.outputUrl,
    outputMediaType: result.outputMediaType,
    externalPoll: result.externalPoll,
    createdAt: new Date().toISOString(),
  });
  state.deductCredits(creditsUsed, "创意总监 · " + n.data.label);
  if (result.status === "running") return;
  if (result.outputMediaType !== s.action) throw Error("媒体类型与计划不一致");
  state.addAsset({
    name: n.data.label,
    url: result.outputUrl,
    type: video ? "video" : "image",
    source: "创意总监 · " + p.name,
  });
  return { outputUrl: result.outputUrl, outputMediaType: result.outputMediaType };
}

const active = new Set<string>();
export async function runDirector(id: string, signal: AbortSignal) {
  if (active.has(id)) throw Error("本项目正在运行");
  active.add(id);
  try {
    const initial = project(id),
      d = verifyPlan(initial);
    const update = (step: string, patch: Partial<StudioNodeData>) =>
      store.getState().updateNodeData(id, step, patch);
    if (d.mode === "live" && d.steps.some((s) => s.action !== "layout")) {
      const api = store.getState().apiConfig;
      for (const s of d.steps) {
        if (!mediaCost(s.action) || completed(initial, s)) continue;
        const input = s.inputs.map((i) => node(initial, i));
        const limit =
          s.action === "video"
            ? 1
            : referenceLimit(api.imageProtocol, node(initial, s.id).data.model || api.imageModel);
        requireSupportedImages(inputImages(input), limit);
      }
      const channels = await post("env-status", {}, initial);
      const missing = [
        !channels.llm && "对话",
        !channels.image && d.steps.some((s) => s.action === "image") && "图片",
        !channels.video && d.steps.some((s) => s.action === "video") && "视频",
      ].filter(Boolean);
      if (missing.length) throw Error("请先在 API 配置中设置" + missing.join("、") + "通道");
    }
    let executed = 0;
    while (!signal.aborted) {
      const p = project(id),
        plan = verifyPlan(p);
      if (plan.mode !== d.mode) throw Error("执行模式已改变，停止本次任务");
      const s = plan.steps.find((s) => !completed(p, s));
      if (!s) return plan.mode === "preview" ? "预演完成，可下载样稿" : "已完成制作与检查，可打包交付";
      const n = node(p, s.id),
        v = n.data;
      const task = store.getState().tasks.find((t) => t.id === v.generationTaskId);
      if (task?.status === "running" && task.externalPoll) {
        for (let i = 0; i < 45 && !signal.aborted; i++) {
          if ((await refreshTask(task.id))?.status !== "running") break;
          await new Promise((r) => setTimeout(r, 4000));
        }
        if (store.getState().tasks.find((t) => t.id === task.id)?.status === "running")
          return "任务已受理。继续时只查询原任务";
        if (node(project(id), s.id).data.status === "error")
          throw Error(node(project(id), s.id).data.outputNote || "生成失败");
        continue;
      }
      if (v.status === "running") {
        if (task?.status === "succeeded" && task.outputUrl) {
          update(s.id, { status: "done", outputUrl: task.outputUrl, outputMediaType: task.outputMediaType });
          continue;
        }
        if (v.generationTaskId) throw Error("提交状态未知，已停止自动重发。核对通道记录后再手动重置");
        update(s.id, { status: "idle" });
        continue;
      }
      if (v.status === "done") {
        editPlan(id, { checkpoint: undefined }, invalidate(p, s.id));
        continue;
      }
      if (v.approved) throw Error("请先解除定稿");
      if (plan.strategy === "step" && executed) return "已完成一步，下一步为" + v.label;
      const first = plan.steps.find((s) => s.action === "image");
      const checkpoint =
        (s.skill === "visual-prompt-studio" && plan.steps[0].skill === "aesthetic-direction") ||
        (first && plan.steps[plan.steps.indexOf(first) + 1] === s);
      if (plan.strategy === "confirm" && checkpoint && plan.checkpoint !== s.id) {
        editPlan(id, { checkpoint: s.id });
        return s.skill === "visual-prompt-studio" ? "请确认创意方向后继续" : "请确认首张样稿后继续";
      }
      const inputs = s.inputs.map((i) => node(p, i));
      const brief = node(p, plan.brief).data.content?.trim() || "";
      if (
        !brief ||
        inputs.some((i) => i.data.status !== "done" || (i.data.nodeType === "upload" && !i.data.outputUrl))
      )
        throw Error("请补全项目简报与上游素材");
      const media = mediaCost(s.action),
        charge = plan.mode === "live" ? media : 0;
      if (charge && plan.spent + charge > plan.budget)
        throw Error("本次生成将超出媒体积分上限，请调整预算后继续");
      if (charge)
        requireSupportedImages(
          inputImages(inputs),
          s.action === "video"
            ? 1
            : referenceLimit(
                store.getState().apiConfig.imageProtocol,
                v.model || store.getState().apiConfig.imageModel,
              ),
        );
      const runId = charge ? crypto.randomUUID() : undefined;
      const stamp = signature(p, s);
      if (charge) editPlan(id, { spent: plan.spent + charge });
      update(s.id, { status: "running", inputStamp: stamp, generationTaskId: runId, outputNote: "执行中" });
      executed++;
      try {
        let patch: Partial<StudioNodeData> | undefined;
        if (media) {
          if (plan.mode === "preview")
            patch = {
              outputUrl: await sample(plan, n, inputImages(inputs)[0]?.url),
              outputMediaType: "image",
              outputNote: "本地预演",
            };
          else {
            await flushStudioStorage();
            if (signal.aborted) {
              editPlan(id, { spent: plan.spent });
              update(s.id, { status: "idle", generationTaskId: undefined });
              break;
            }
            patch = await submitMedia(project(id), s, inputs, brief);
            if (!patch) continue;
          }
        } else if (s.action === "layout")
          patch = await composePoster(
            plan,
            inputs[0],
            inputs[1].id !== plan.brief ? inputs[1].data.content : undefined,
          );
        else {
          const raw = await textStep(p, s, inputs, brief);
          if (s.action === "check") {
            const verdict = readReview(raw);
            if (verdict.decision !== "pass") {
              const current = project(id);
              const source = inputs[0].data.artwork?.sourceId || inputs[0].id;
              const tries = plan.retries[source] || 0;
              if (verdict.decision === "repair" && tries < 2 && plan.strategy !== "step" && !signal.aborted) {
                const nodes = invalidate(current, source, verdict.reason);
                editPlan(id, { retries: { ...plan.retries, [source]: tries + 1 } }, nodes);
                continue;
              }
              update(s.id, { content: verdict.reason });
              throw Error("请人工复核 · " + verdict.reason);
            }
            patch = { content: verdict.reason };
          } else patch = { content: raw };
        }
        const latest = node(project(id), s.id)?.data;
        if (latest?.status !== "running" || latest.generationTaskId !== runId || latest.inputStamp !== stamp)
          throw Error("任务已变更，停止写入");
        update(s.id, { outputNote: undefined, ...patch, status: "done" });
      } catch (error) {
        const unknown =
          runId && error instanceof TypeError && !store.getState().tasks.some((t) => t.id === runId);
        const reason = unknown
          ? "连接中断，无法确定是否受理。请先核对通道记录，避免重复生成。"
          : error instanceof Error
            ? error.message
            : "执行失败";
        if (node(project(id), s.id)?.data.inputStamp === stamp)
          update(s.id, { status: unknown ? "running" : "error", outputNote: reason });
        throw Error(reason);
      }
    }
    return "已暂停，继续时保留已完成的步骤";
  } finally {
    active.delete(id);
  }
}
