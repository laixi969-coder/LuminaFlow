"use client";
import React, { useState } from "react";
import { Check, ChevronDown, Download, LoaderCircle, LocateFixed, Play, Square } from "lucide-react";
import { useReactFlow } from "@xyflow/react";
import type { CanvasProject } from "@/types/studio";
import { skills } from "@/lib/director/routing";
import { memoryFor, remember, undoMemory, type BrandMemory } from "@/lib/director/memory";
import {
  chosenDirection,
  completed,
  verifyPlan,
  cost,
  mediaCost,
  type DirectorPlan,
} from "@/lib/director/plan";
import { editPlan } from "@/lib/director/run";
import { scriptText, shots } from "@/lib/director/film";
import { productionState, revisionScope, editionLabel } from "@/lib/director/delivery";
import { useStudioStore } from "@/store/useStudioStore";

import {
  useDirectorSessions,
  startDirector,
  pauseDirector,
  reviseStep,
  showDirectorMessage,
} from "@/store/directorSessions";

const field =
  "min-h-9 min-w-0 rounded-md border border-[var(--border-strong)] bg-[var(--panel-2)] px-2 text-xs text-[var(--ink-1)]";
function RememberBrand({ project: p }: { project: CanvasProject }) {
  const kit = useStudioStore((s) => s.brandKits.find((b) => b.id === p.brandKitId));
  const team = useStudioStore((s) => s.activeTeamId);
  const records = useStudioStore((s) => s.directorMemories);
  const [channel, setChannel] = useState("");
  const saved = memoryFor(records, team, p.brandKitId, channel);
  const [text, setText] = useState(saved?.text ?? "");
  const [custom, setCustom] = useState(false);
  const [undo, setUndo] = useState<{ before?: BrandMemory; after: BrandMemory }>();
  const [status, setStatus] = useState("");
  if (!kit || team !== p.teamId) return null;
  const channels = records.filter((m) => m.teamId === team && m.brandKitId === kit.id && m.channel);
  return (
    <details className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs leading-relaxed">
      <summary className="cursor-pointer">品牌记忆 · {kit.name}</summary>
      <p className="my-2 text-[var(--ink-2)]">
        通用规则和各渠道分别保存。下次提到渠道时会带入对应约定，可在首页逐条关闭。
      </p>
      <select
        className={field + " mb-2 w-full"} aria-label="品牌记忆适用渠道"
        value={custom ? "new" : "saved:" + channel}
        onChange={(event) => {
          const value = event.target.value;
          const next = value.slice(6);
          setCustom(value === "new");
          setChannel(next);
          setText(value === "new" ? "" : memoryFor(records, team, kit.id, next)?.text ?? "");
          setStatus("");
        }}
      >
        <option value="saved:">通用</option>
        {channels.map((m) => <option key={m.channel} value={"saved:" + m.channel}>{m.channel}</option>)}
        <option value="new">新增渠道…</option>
      </select>
      {custom && (
        <>
          <input className={field + " mb-2 w-full"} aria-label="新渠道名称" placeholder="例如小红书"
            value={channel} maxLength={60} onChange={(e) => setChannel(e.target.value)} />
          {channel.trim() && saved && <p>该渠道已有约定，请在上方选择后编辑。</p>}
        </>
      )}
      <textarea
        className={field + " w-full min-h-20 resize-y"}
        aria-label="品牌记忆内容"
        value={text}
        maxLength={400}
        placeholder="例如，柔和侧光，保留包装原色，标题区留白"
        onChange={(e) => {
          setText(e.target.value);
          setStatus("");
        }}
      />
      <div className="mt-1 flex flex-wrap gap-2">
        <button
          className="studio-secondary"
          onClick={() => {
            setText(chosenDirection(p)?.slice(0, 400) ?? "");
            setStatus("请去掉只适用于本次活动的信息");
          }}
        >
          引用本次方向
        </button>
        <button
          className="studio-secondary"
          disabled={
            !text.trim() ||
            (custom && (!channel.trim() || !!saved)) ||
            (saved?.text === text.trim() &&
              saved?.channel === channel.trim() &&
              saved?.projectId === p.id &&
              saved.edition === (p.director?.edition ?? 1))
          }
          onClick={() => {
            try {
              const current = useStudioStore.getState();
              const directorMemories = remember(current.directorMemories, current.activeTeamId, p, text, channel);
              useStudioStore.setState({ directorMemories });
              setUndo({ before: saved, after: directorMemories[0] });
              setCustom(false);
              setChannel(channel.trim());
              setStatus("已保存 · " + (channel.trim() || "通用"));
            } catch (e) {
              setStatus(e instanceof Error ? e.message : "未能保存");
            }
          }}
        >
          {saved && !custom ? "更新品牌记忆" : "保存品牌记忆"}
        </button>
        {undo && saved === undo.after && !custom && (
          <button className="studio-secondary" onClick={() => {
            const next = undoMemory(useStudioStore.getState().directorMemories, undo.before, undo.after);
            useStudioStore.setState({ directorMemories: next });
            const restored = memoryFor(next, team, kit.id, channel) ?? memoryFor(next, team, kit.id);
            setChannel(restored?.channel || "");
            setText(restored?.text || "");
            setUndo(undefined);
            setStatus("已撤销上次保存");
          }}>
            撤销保存
          </button>
        )}
      </div>
      {status && (
        <p role="status" className="mt-1 text-[var(--accent)]">
          {status}
        </p>
      )}
    </details>
  );
}

export function DirectorPanel({
  project: p,
  onDeliver,
  onReview,
}: {
  project: CanvasProject;
  onDeliver: () => void;
  onReview: () => void;
}) {
  const run = useDirectorSessions((s) => s[p.id]);
  const setMessage = (message: string) => showDirectorMessage(p.id, message);
  const { fitView } = useReactFlow();
  const tasks = useStudioStore((s) => s.tasks);
  const [opened, setOpened] = useState("");
  let plan: DirectorPlan;
  try {
    plan = verifyPlan(p);
  } catch (e) {
    return (
      <p role="alert" className="p-5 text-sm">
        {e instanceof Error ? e.message : "计划无效"}
      </p>
    );
  }
  const { steps, mode, strategy } = plan;
  const preview = mode === "preview",
    busy = Boolean(run?.controller);
  const get = (id: string) => p.nodes.find((n) => n.id === id)!;
  const results = steps.filter((s) => s.deliver);
  const done = steps.filter((s) => completed(p, s));
  const pending = steps.find((s) => !done.includes(s));
  const layout = steps.find((s) => s.action === "layout");
  const next = pending && get(pending.id);
  const localOnly = steps.every((s) => s.action === "layout");
  const error = (e: unknown) => setMessage(e instanceof Error ? e.message : "操作失败");
  const set = (patch: Partial<DirectorPlan>) => {
    editPlan(p.id, patch);
    setMessage("");
  };
  const progress = productionState(p)!;
  const receipt = tasks.find((t) => t.id === next?.data.generationTaskId);
  const polling = receipt?.status === "running" && !!receipt.externalPoll;
  const unknown = next?.data.status === "running" && !!next.data.generationTaskId && !receipt && !busy;
  const stopped = !!pending && !preview && !localOnly && !polling && plan.budget === 0;
  const charge = pending && !preview && next?.data.status !== "running" ? mediaCost(pending.action) : 0;
  const needed = charge && plan.cut && !plan.spent ? progress.remaining : plan.spent + charge;
  const insufficient = !!charge && needed > plan.budget;
  const images = steps.filter((s) => s.action === "image"),
    videos = steps.filter((s) => s.action === "video");
  return (
    <section className="flex min-h-0 flex-1 flex-col text-sm" aria-label="创意总监">
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <header className="flex items-center justify-between">
          <h2 className="font-semibold">创意总监</h2>
          <span className="text-xs text-[var(--accent)]">
            {preview ? "本地预演" : localOnly ? "本地改价" : "真实通道"} ·{" "}
            {new Set(steps.map((s) => s.skill)).size} 项技能
          </span>
        </header>
        <p className="my-3 break-words text-sm leading-relaxed">{plan.request}</p>
        {steps.some((s) => s.purpose === "film") && (
          <p className="mb-2 text-xs text-[var(--ink-2)]">
            成片每镜抽取 5 个时间点送视觉模型检查，连续动作和声音细节请播放复核。
          </p>
        )}
        {plan.cut && (
          <p className="mb-2 text-xs text-[var(--accent)]">
            {plan.planningNote && plan.planningNote + " · "}
            {plan.cut.ratio} · {plan.cut.seconds.length} 镜共 {plan.cut.seconds.reduce((a, b) => a + b, 0)} 秒
            <br />
            每镜 {plan.cut.seconds.join(" / ")} 秒
          </p>
        )}
        {plan.cut && (
          <p className="mb-2 text-xs text-[var(--ink-2)]">
            {preview ? "仅预演分镜" : "合成 MP4"} ·{" "}
            {[plan.cut.narration && "自备旁白", plan.cut.captions && "字幕", plan.cut.music && "自备配乐"]
              .filter(Boolean)
              .join(" / ") || (/静音|无声|去掉原声|不要原声/.test(plan.request) ? "静音" : "原片音轨")}
          </p>
        )}
        <p className="text-xs leading-relaxed text-[var(--ink-2)]">
          交付 ·{" "}
          {results
            .map((s) =>
              [
                get(s.id).data.label,
                s.expectedRatio,
                s.width && s.width + "×" + s.height,
                s.formats?.join("+"),
              ]
                .filter(Boolean)
                .join(" "),
            )
            .join("、")}
        </p>
        <div className="mt-4 flex items-center justify-between text-xs">
          <b>制作进度</b>
          <span className="tabular-nums">
            {done.length} / {steps.length}
          </span>
        </div>
        <div className="my-2 h-1 overflow-hidden rounded bg-[var(--panel-3)]">
          <div
            className="h-full bg-[var(--accent)]"
            style={{ width: (done.length / steps.length) * 100 + "%" }}
          />
        </div>
        {plan.revisions?.length ? (
          <details open className="my-3 text-xs leading-relaxed">
            <summary className="cursor-pointer text-[var(--accent)]">
              重规划记录 · {plan.revisions.length} 次
            </summary>
            {plan.revisions.map((r) => (
              <p key={r.id} className="my-2">
                {get(r.id).data.label} · {skills.get(steps.find((s) => s.id === r.id)!.skill)?.name}
                <br />
                {r.reason}
                <br />
                调整 {r.affected} 步 · 新增 {r.credits} 媒体积分
              </p>
            ))}
            <p>重规划前的成果保存在画布历史中。</p>
          </details>
        ) : null}
        {plan.repairs?.length ? (
          <details className="my-3 text-xs leading-relaxed">
            <summary className="cursor-pointer text-[var(--accent)]">
              返修记录 · {plan.repairs.length} 次
            </summary>
            {plan.repairs.map((r, i) => (
              <p key={i} className="py-1">
                {get(r.target).data.label} ·{" "}
                {r.credits ? "预计 " + r.credits + " 媒体积分" : preview ? "本地预演" : "本地排版"}
                <br />
                {r.reason}
              </p>
            ))}
          </details>
        ) : null}
        <div className="divide-y divide-[var(--border)]">
          {steps.map((s, i) => {
            const n = get(s.id),
              v = n.data,
              passed = done.includes(s),
              current = pending === s,
              open = opened === s.id;
            let details = v.prompt || v.content || s.instruction;
            if (open && passed && s.purpose === "script" && plan.cut) {
              try {
                details = scriptText(shots(v.content!, plan.cut), plan.cut);
              } catch {
                details = "逐镜脚本格式已改变，请修正内容或重置脚本。";
              }
            }
            return (
              <div key={s.id}>
                <button
                  className="flex w-full items-center gap-3 py-3 text-left"
                  aria-expanded={open}
                  onClick={() => setOpened(open ? "" : s.id)}
                >
                  <span
                    className={
                      "w-5 text-xs tabular-nums " +
                      (passed
                        ? "text-[var(--auto)]"
                        : current
                          ? "text-[var(--accent)]"
                          : "text-[var(--ink-3)]")
                    }
                  >
                    {passed ? (
                      <Check size={16} />
                    ) : v.status === "running" ? (
                      <LoaderCircle className="animate-spin" size={15} />
                    ) : (
                      String(i + 1).padStart(2, "0")
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="break-words">{v.label}</span>
                    <small className="text-[var(--ink-3)]">
                      {skills.get(s.skill)?.name}
                      {v.aspectRatio && " · " + v.aspectRatio}
                      {v.duration && " · " + v.duration}
                    </small>
                  </span>
                  {v.outputMediaType !== "video" && v.outputUrl ? (
                    <img className="h-10 w-10 rounded object-contain" src={v.outputUrl} alt={v.label} />
                  ) : current ? (
                    <small className="text-[var(--accent)]">
                      {v.status === "error" ? "待处理" : v.status === "running" ? "运行中" : "下一步"}
                    </small>
                  ) : null}
                  <ChevronDown size={14} className={open ? "rotate-180" : ""} />
                </button>
                {open && (
                  <div className="space-y-2 pb-3 pl-8 text-xs leading-relaxed text-[var(--ink-2)]">
                    <p>输入 · {s.inputs.map((i) => get(i).data.label).join("、")}</p>
                    <p className="whitespace-pre-wrap break-words">{details}</p>
                    {v.outputUrl &&
                      (v.outputMediaType === "video" ? (
                        <video controls src={v.outputUrl} className="max-h-60 w-full" />
                      ) : (
                        <img src={v.outputUrl} alt="步骤预览" className="max-h-60 w-full object-contain" />
                      ))}
                    {v.outputNote && <p>{v.outputNote}</p>}
                    <div className="flex flex-wrap gap-2">
                      <button
                        className="studio-secondary"
                        onClick={() => fitView({ nodes: [{ id: s.id }], duration: 250, maxZoom: 1 })}
                      >
                        <LocateFixed size={14} />
                        定位
                      </button>
                      {s.action === "check" &&
                        v.status === "error" &&
                        v.outputNote?.startsWith("请人工复核") && (
                          <button
                            disabled={busy}
                            className="studio-secondary"
                            onClick={() => {
                              useStudioStore.getState().updateNodeData(p.id, s.id, {
                                status: "done",
                                content: "人工复核通过。原意见 · " + v.content,
                                outputNote: "人工确认",
                                directorRepair: undefined,
                              });
                              setMessage("已记录人工确认");
                            }}
                          >
                            我已复核，接受当前稿
                          </button>
                        )}
                      {(passed || v.status === "error") && (
                        <button
                          className="studio-secondary"
                          disabled={busy}
                          onClick={() => {
                            try {
                              const scope = revisionScope(p, s.id);
                              if (
                                !window.confirm(
                                  "将重置「" +
                                    v.label +
                                    "」及相关步骤（共 " +
                                    scope.steps.length +
                                    " 步）。" +
                                    (preview
                                      ? "本地预演不调用模型。"
                                      : "重新执行这些步骤预计 " +
                                        scope.credits +
                                        " 媒体积分，文字与评审另计。"),
                                )
                              )
                                return;
                              reviseStep(p.id, s.id, { kind: "reset" });
                              setMessage("已重置本步骤与依赖它的步骤，继续后重新执行。");
                            } catch (e) {
                              error(e);
                            }
                          }}
                        >
                          重置此分支
                        </button>
                      )}
                      {v.status === "running" &&
                        !busy &&
                        v.generationTaskId &&
                        !useStudioStore.getState().tasks.some((t) => t.id === v.generationTaskId) && (
                          <button
                            className="studio-secondary"
                            onClick={() =>
                              useStudioStore
                                .getState()
                                .updateNodeData(p.id, s.id, { status: "idle", generationTaskId: undefined })
                            }
                          >
                            已核实未受理，允许重试
                          </button>
                        )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="max-h-[52%] space-y-3 overflow-y-auto border-t border-[var(--border)] bg-[var(--panel-1)] p-4 text-xs">
        {layout && pending && !done.includes(layout) && !get(layout.id).data.approved && (
          <div className="grid grid-cols-[1fr_90px] gap-2">
            <label>
              海报标题
              <input
                disabled={busy}
                className={field + " mt-1 w-full"}
                maxLength={60}
                value={plan.title}
                onChange={(e) => set({ title: e.target.value })}
              />
            </label>
            <label>
              价签（元）
              <input
                disabled={busy}
                inputMode="decimal"
                className={field + " mt-1 w-full"}
                value={plan.price}
                onChange={(e) => set({ price: e.target.value })}
              />
            </label>
          </div>
        )}
        <div className="flex items-center justify-between gap-1">
          <select
            className={field}
            disabled={busy}
            aria-label="执行方式"
            value={strategy}
            onChange={(e) => set({ strategy: e.target.value as DirectorPlan["strategy"] })}
          >
            <option value="auto">全自动</option>
            <option value="confirm">关键节点确认</option>
            <option value="step">逐步执行</option>
          </select>
          {localOnly ? (
            <span>本地排样 · 0 积分</span>
          ) : preview ? (
            <span>真实制作预计 {cost(steps)} 媒体积分</span>
          ) : (
            <label>
              媒体上限{" "}
              <input
                type="number"
                disabled={busy}
                min={0}
                className={field + " w-20"}
                value={plan.budget}
                onChange={(e) => {
                  const budget = Number(e.target.value);
                  if (Number.isSafeInteger(budget) && budget >= 0) set({ budget });
                }}
              />
            </label>
          )}
        </div>
        <p className="leading-relaxed text-[var(--ink-2)]">
          {localOnly
            ? "单独保存，原稿不变。"
            : preview
              ? "无模型调用 · 图片与文字为示意，视频为静帧。"
              : `预计 ${cost(steps)} 媒体积分，已预留 ${plan.spent}。对话与实际费用另计，每项自动返修最多两轮。`}
        </p>
        {!preview && !pending && p.brandKitId && chosenDirection(p) && (
          <RememberBrand key={p.id + "-" + p.brandKitId} project={p} />
        )}
        {!localOnly && images.length + videos.length > 0 && (
          <details>
            <summary className="cursor-pointer text-[var(--ink-2)]">
              费用明细 · {editionLabel(plan)} ·{" "}
              {preview ? "本次 0 积分" : "剩余步骤预计 " + progress.remaining + " 分"}
            </summary>
            <p className="my-2 leading-relaxed">
              首轮图片 {images.length} 张 / {cost(images)} 分，视频 {videos.length} 段 / {cost(videos)} 分。
              {preview
                ? "预演不产生消费。"
                : "已预留 " +
                  plan.spent +
                  " 分，预留与供应商实收不同。实际费用请核对供应商账单。暂停不会取消已受理任务。"}
            </p>
          </details>
        )}
        {next && (
          <p className="break-words">
            当前 · {next.data.label}　{done.length} 步已完成
            {polling
              ? " · 已受理，续查不重复提交"
              : unknown
                ? " · 回执待核实，请展开当前步骤核实通道记录"
                : ""}
          </p>
        )}
        {insufficient ? (
          <p className="text-[var(--accent)]">媒体提交前已暂停，请将上限调整至至少 {needed} 分后继续。</p>
        ) : (
          stopped && (
            <p className="text-[var(--accent)]">媒体上限为 0，文字和评审仍可能计费，媒体提交前暂停。</p>
          )
        )}
        {(run?.message || next?.data.status === "error") && (
          <p role="status" className="break-words text-[var(--accent)]">
            {run?.message || next?.data.outputNote}
          </p>
        )}
        {run?.controller ? (
          <button className="studio-secondary w-full" onClick={() => pauseDirector(p.id)}>
            <Square size={14} />
            暂停制作
          </button>
        ) : pending ? (
          <button
            disabled={unknown || insufficient}
            onClick={() => startDirector(p.id)}
            className="lf-btn-primary flex min-h-10 w-full items-center justify-center gap-2 rounded-lg text-sm"
          >
            <Play size={15} />
            {insufficient
              ? "等待调整媒体上限"
              : unknown
                ? "先核对受理状态"
                : polling
                  ? "续查原任务并继续"
                  : stopped
                    ? "只运行文字步骤 · 可能计费"
                    : done.length
                      ? plan.checkpoint === pending.id
                        ? "确认并继续"
                        : "继续制作"
                      : preview
                        ? "运行预演"
                        : "确认开始制作"}
          </button>
        ) : (
          <div className="flex gap-2">
            <button className="studio-secondary" onClick={onReview}>
              查看成品
            </button>
            <button
              className="lf-btn-primary flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg text-sm"
              onClick={onDeliver}
            >
              <Download size={16} />
              核对交付清单
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
