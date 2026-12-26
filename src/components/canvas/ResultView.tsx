"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Lock, MessageSquare, Workflow, Images } from "lucide-react";
import {
  editionLabel,
  deliveryItems,
  localLayout,
  productionState,
  projectTitle,
  revisionScope,
} from "@/lib/director/delivery";
import { journey } from "@/lib/operations/activity";
import { scriptText, shots } from "@/lib/director/film";
import { useStudioStore } from "@/store/useStudioStore";
import { currentPriority, reviseStep, startDirector, useDirectorSessions } from "@/store/directorSessions";
import type { CanvasProject } from "@/types/studio";
import { FilmCuts } from "./FilmCuts";
import { PosterChoices, usePosterChoices } from "./PosterChoices";

type Props = {
  initialOutput: string;
  covered: boolean;
  project: CanvasProject;
  close: () => void;
  gallery: () => void;
  exportFiles: () => void;
  review: (id: string) => void;
  edit: (id: string) => void;
};
export function ResultView({
  initialOutput,
  covered,
  project: p,
  close,
  gallery,
  exportFiles,
  review,
  edit,
}: Props) {
  const plan = p.director!;
  const state = productionState(p)!;
  const busy = useDirectorSessions((s) => !!s[p.id]?.controller);
  const update = useStudioStore((s) => s.updateNodeData);
  const latest = plan.repairs?.at(-1);
  const revised = plan.steps.find((s) => s.id === latest?.target);
  const [selected, select] = useState(initialOutput || (revised?.deliver ? revised.id : ""));
  const [shotIndex, pick] = useState(revised?.shot ?? 0);
  const [before, compare] = useState(false);
  const [title, setTitle] = useState(plan.title);
  const [price, setPrice] = useState(plan.price);
  const [reason, setReason] = useState("");
  const [confirmBudget, setConfirmBudget] = useState(false);
  const [error, setError] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const seen = useRef(false);
  const node = state.outputs.find((n) => n.id === selected) ?? state.main!;
  const data = node.data;
  const item = deliveryItems(p).find((i) => i.node.id === node.id)!;
  const { step } = item;
  const preview = plan.mode === "preview";
  const poster = step.action === "layout";
  const clips = plan.steps.filter((s) => s.action === "video" && s.shot !== undefined);
  const film =
    !!plan.cut && (step.action === "assemble" || (step.shot !== undefined && step.action === "video"));
  const clip = film ? clips[step.shot ?? shotIndex] : undefined;
  const target = clip ?? step;
  const choices = usePosterChoices(p, step, title, price, poster && !before);
  const current = currentPriority(data);
  const copyChanged = poster && (title.trim() !== plan.title || price.trim() !== plan.price);
  const changed = copyChanged || (poster && !!choices.priority && choices.priority !== current);
  const scope = revisionScope(p, target.id, copyChanged);
  const copyLocked = poster && (copyChanged ? scope.locked : revisionScope(p, target.id, true).locked);
  const snapshot = p.historySnapshots?.find(
    (s) => s.director && (s.director.edition ?? 1) < (plan.edition ?? 1),
  );
  const previous = snapshot?.nodes.find((n) => n.id === node.id);
  const priorPlan = before ? snapshot?.director : undefined;
  const original =
    previous?.data.outputUrl && previous.data.outputUrl !== data.outputUrl ? previous.data : undefined;
  const shown = before && original ? original : data;
  const proof = !before && changed ? choices.selected : undefined;
  const needsCheck = !preview && scope.steps.some((s) => s.action === "check");
  const [loaded, setLoaded] = useState("");
  const text = data.nodeType === "text";
  useEffect(() => {
    if (covered || seen.current || before || (!text && loaded !== node.id) || !state.ready) return;
    function viewed() {
      if (document.visibilityState === "visible" && !seen.current) {
        journey(p, "view");
        seen.current = true;
      }
    }
    viewed();
    document.addEventListener("visibilitychange", viewed);
    return () => document.removeEventListener("visibilitychange", viewed);
  }, [p, node.id, loaded, text, before, state.ready, covered]);
  function choose(id: string) {
    choices.reset();
    select(id);
    compare(false);
    setError("");
    setReason("");
    setConfirmBudget(false);
  }
  function change() {
    try {
      if (clip) {
        if (!preview && !confirmBudget) throw Error("请先核对新增预算");
        reviseStep(p.id, clip.id, { kind: "clip", reason, budget: Math.max(plan.budget, scope.required) });
      } else {
        if (choices.priority && !proof) throw Error("请等待当前样张完成，或取消版式选择");
        reviseStep(p.id, step.id, { kind: "poster", price, title, proof });
        choices.reset();
        setError("");
        const saved = useStudioStore.getState().projects.find((item) => item.id === p.id)?.director;
        if (saved) {
          setTitle(saved.title);
          setPrice(saved.price);
        }
      }
      void startDirector(p.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法修改");
    }
  }
  function seekTo(index: number) {
    if (plan.cut && video.current)
      video.current.currentTime = plan.cut.seconds.slice(0, index).reduce((a, b) => a + b, 0);
  }
  function jump(i: number) {
    if (step.action === "assemble" && video.current) {
      seekTo(i);
    } else choose(clips[i].id);
    pick(i);
    setConfirmBudget(false);
    setReason("");
    compare(false);
  }
  let copy = data.content;
  if (step.purpose === "script" && plan.cut) {
    try {
      copy = scriptText(shots(copy!, plan.cut), plan.cut);
    } catch {
      copy = data.content;
    }
  }
  const rail = state.outputs.filter(
    (n) => !film || !clips.some((c) => c.id === n.id) || n.id === clips[0]?.id,
  );
  const lock = () => {
    update(p.id, node.id, { approved: !data.approved });
    if (!data.approved) journey(p, "approve");
  };
  return (
    <section role="dialog" aria-modal="true" className="lf-result" aria-label="成品审稿">
      <header>
        <Link className="studio-secondary" href="/workspace?tab=projects">
          <ArrowLeft size={15} />
          项目
        </Link>
        <h1 title={projectTitle(p)} className="min-w-0 flex-1 truncate font-semibold">
          {projectTitle(p)}
        </h1>
        <span className="text-xs text-[var(--accent)]">{editionLabel(priorPlan ?? plan)}</span>
        <button onClick={gallery} className="studio-secondary">
          <Images size={15} />
          所有作品
        </button>
        <button onClick={close} className="studio-secondary">
          <Workflow size={15} />
          工作流
        </button>
      </header>
      <div className="lf-proof">
        <div className="lf-stage">
          <div className="flex min-w-0 items-center justify-between gap-3 px-1 text-xs text-[var(--ink-2)]">
            <span className="truncate">
              {data.label}　{step.expectedRatio}
            </span>
            {original && (
              <button className="studio-secondary shrink-0" onClick={() => compare(!before)}>
                {before ? "查看当前版" : "对比上一版"}
              </button>
            )}
            <span className="shrink-0">{before ? "上一版" : proof && changed ? "未保存样张" : item.formats.join(" + ")}</span>
          </div>
          <div className="lf-frame">
            {text ? (
              <article className="h-full w-full overflow-y-auto whitespace-pre-wrap break-words p-4 text-sm leading-loose">
                {copy}
              </article>
            ) : shown.outputMediaType === "video" ? (
              <video
                ref={video}
                key={node.id + String(before)}
                controls
                playsInline
                onLoadedMetadata={() => {
                  if (step.action === "assemble") seekTo(shotIndex);
                }}
                src={shown.outputUrl}
                onLoadedData={() => setLoaded(node.id)}
                onError={() => setError("视频不可用，请回到工作流检查原片链接。")}
              />
            ) : (
              <img
                src={proof?.output.outputUrl ?? shown.outputUrl}
                alt={shown.label}
                onLoad={() => setLoaded(node.id)}
                onError={() => setError("图片不可用，请检查原始素材。")}
              />
            )}
          </div>
          {film && (
            <div className="lf-shots" aria-label="分镜">
              {clips.map((c, i) => {
                const frame = p.nodes.find((n) => n.id === c.inputs[0]);
                const at = plan.cut!.seconds.slice(0, i).reduce((a, b) => a + b, 0);
                return (
                  <button key={c.id} disabled={before} aria-pressed={clip === c} onClick={() => jump(i)}>
                    {frame?.data.outputUrl && <img src={frame.data.outputUrl} alt="" />}第 {i + 1} 镜{" "}
                    <small>{at}s</small>
                  </button>
                );
              })}
            </div>
          )}
          {rail.length > 1 && (
            <div className="lf-shots" aria-label="切换成品">
              {rail.map((n) => (
                <button
                  key={n.id}
                  disabled={changed}
                  aria-pressed={n === node || (film && step.action === "video" && n.id === clips[0]?.id)}
                  onClick={() => choose(n.id)}
                >
                  {film && n.id === clips[0]?.id ? (preview ? "分镜静帧" : "片段") : n.data.label}
                  {n.data.nodeType === "image-editor" && <small>{plan.steps.find((s) => s.id === n.id)?.expectedRatio}</small>}
                </button>
              ))}
            </div>
          )}
        </div>
        <aside>
          <div className="flex items-center justify-between gap-3 text-xs text-[var(--ink-2)]">
            <span>{preview ? "本地预演 · 仅供看样" : localLayout(plan) ? "本地改价" : "真实制作"}</span>
            <span>
              已完成 {state.done} / {plan.steps.length}
            </span>
          </div>
          {poster ? (
            <>
              <h2>标题与价签</h2>
              <div className="grid grid-cols-[1fr_96px] gap-2">
                <label>
                  海报标题
                  <input
                    disabled={busy || before || copyLocked}
                    maxLength={60}
                    value={priorPlan?.title ?? title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label>
                  价签（元）
                  <input
                    disabled={busy || before || copyLocked}
                    inputMode="decimal"
                    value={priorPlan?.price ?? price}
                    onChange={(e) => {
                      setPrice(e.target.value);
                      if (!e.target.value.trim()) choices.select(undefined);
                    }}
                  />
                </label>
              </div>
              {!before && (
                <PosterChoices
                  choices={choices}
                  current={current}
                  hasPrice={!!price.trim()}
                  disabled={busy || scope.locked}
                />
              )}
              <p>
                {copyLocked && !scope.locked && "其他画幅已定稿，标题和金额暂不可改。"}
                {choices.priority && "版式只用于当前画幅。"}
                {scope.steps.filter((s) => s.action === "layout").length > 1
                  ? "同步所有海报的标题与价签。"
                  : ""}
                沿用底图 · 新增 0 媒体积分。
                <br />
                影响范围 ·{" "}
                {plan.steps
                  .filter(
                    (s) =>
                      (s.action === "layout" && (copyChanged || s.id === step.id)) ||
                      (price.trim() !== plan.price && (s.deliver || s.purpose === "script") &&
                        s.action === "write" &&
                        plan.price &&
                        p.nodes.find((n) => n.id === s.id)?.data.content?.includes(plan.price)),
                  )
                  .map((s) =>
                    [p.nodes.find((n) => n.id === s.id)?.data.label, s.expectedRatio]
                      .filter(Boolean)
                      .join(" "),
                  )
                  .join("、")}
                。{needsCheck ? "重新验收会调用视觉模型，费用另计。" : "本地排样，不调用模型。"}
              </p>
              {changed && !before && (
                <div className="flex gap-2">
                  <button
                    className="studio-secondary"
                    onClick={() => {
                      choices.reset();
                      setPrice(plan.price);
                      setTitle(plan.title);
                      setError("");
                    }}
                  >
                    取消修改
                  </button>
                  <button
                    className="lf-btn-primary flex-1 rounded-lg"
                    disabled={busy || before || scope.locked || (!!choices.priority && !proof)}
                    onClick={change}
                  >
                    {needsCheck ? "应用并送审 · 视觉另计" : "应用修改"}
                  </button>
                </div>
              )}
            </>
          ) : clip ? (
            <>
              <h2>
                第 {(clip.shot ?? 0) + 1} 镜 · {plan.cut!.seconds[clip.shot!]} 秒
              </h2>
              <p>
                {preview ? "静帧示意 · 真实返修" : "只返修这段视频"}预计 {scope.credits}{" "}
                媒体积分。保留关键帧和其他镜头。
                {preview ? "预演会保存意见并复用静帧，不会生成新视频。" : "随后合片和复核，视觉评审另计。"}
              </p>
              {!before && step.action === "assemble" && clips.length > 1 && data.outputUrl && (
                <FilmCuts
                  key={node.id + "-" + plan.edition}
                  url={data.outputUrl}
                  seconds={plan.cut!.seconds}
                  selected={shotIndex}
                  jump={jump}
                />
              )}
              {!before && latest?.target === clip.id && <p>本次返修 · {latest.reason}</p>}
              <label>
                本镜修改意见
                <textarea
                  disabled={scope.locked || busy || before}
                  rows={2}
                  maxLength={500}
                  placeholder="例如，放慢推镜速度，保留瓶身全貌"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              {reason.trim() && !preview && !before && (
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    checked={confirmBudget}
                    onChange={(e) => setConfirmBudget(e.target.checked)}
                  />
                  已预留 {plan.spent} 分，本次预计增加 {scope.credits} 分，确认媒体上限为{" "}
                  {Math.max(plan.budget, scope.required)} 分
                </label>
              )}
              <button
                className="studio-secondary"
                disabled={busy || scope.locked || before || !reason.trim() || (!preview && !confirmBudget)}
                onClick={change}
              >
                {preview ? "预演单镜返修" : "确认返修此镜"}
              </button>
            </>
          ) : (
            <>
              <h2>{data.label}</h2>
              <p>
                {text ? "核对文案，标注意见后可返回工作流修订。" : "按原始画幅显示，可在编辑台继续修改。"}
              </p>
            </>
          )}
          {!before && scope.locked && (
            <p>
              {data.approved
                ? "当前作品已定稿，请先解除定稿再修改。"
                : "相关作品已定稿，请在所有作品中解除锁定后再修改。"}
            </p>
          )}
          {error && (
            <p role="alert" className="text-[var(--down)]">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              disabled={busy || changed || before}
              className="studio-secondary"
              aria-pressed={!!data.approved}
              onClick={lock}
            >
              <Lock size={14} />
              {data.approved ? "解除定稿" : "锁定定稿"}
            </button>
            <button disabled={before} className="studio-secondary" onClick={() => review(node.id)}>
              <MessageSquare size={14} />
              修改意见
            </button>
            {data.outputMediaType === "image" && (
              <button disabled={before || changed} className="studio-secondary" onClick={() => edit(node.id)}>
                编辑图层
              </button>
            )}
          </div>
          <div className="lf-proof-cta">
            <button
              disabled={busy || before || changed}
              className="lf-btn-primary flex min-h-11 w-full items-center justify-center gap-2 rounded-lg disabled:opacity-40"
              onClick={exportFiles}
            >
              <Download size={16} />
              核对交付清单 · {state.outputs.length} 项
            </button>
          </div>
          <details>
            <summary className="cursor-pointer text-xs">原始简报与制作进度</summary>
            <p>{plan.request}</p>
            <p>{plan.steps.map((s) => p.nodes.find((n) => n.id === s.id)?.data.label).join(" → ")}</p>
          </details>
        </aside>
      </div>
    </section>
  );
}
