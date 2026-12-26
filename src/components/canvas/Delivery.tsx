"use client";
import { useEffect, useRef, useState } from "react";
import { QualityPanel } from "./QualityPanel";
import { qualityCheck } from "@/lib/director/quality";
import { Download, X } from "lucide-react";
import type { CanvasProject } from "@/types/studio";
import {
  deliveryItems,
  editionLabel,
  packageName,
  productionState,
  projectTitle,
} from "@/lib/director/delivery";
import { deliveryArchive } from "@/lib/director/files";
import { printLabel, printLayout, proofPpi } from "@/lib/artwork/print";
import { saveBlob } from "@/lib/download";
import { activity, journey } from "@/lib/operations/activity";
import { useStudioStore } from "@/store/useStudioStore";
import { useDirectorSessions } from "@/store/directorSessions";

type Props = { project: CanvasProject; onClose: () => void; choose: () => void };
export function Delivery({ project: p, onClose, choose }: Props) {
  const state = productionState(p);
  const check = state?.ready ? qualityCheck(p) : undefined;
  const [internal, setInternal] = useState(false);
  const [packing, setPacking] = useState(false);
  const [sheets, setSheets] = useState<Record<string, ReturnType<typeof printLayout>>>({});
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useDirectorSessions((s) => !!s[p.id]?.controller);
  const last = useRef("");
  const key = p.id + "." + p.director?.edition;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (state?.ready && last.current !== key) {
      journey(p, "check");
      last.current = key;
    }
  }, [key, state?.ready, p]);
  async function pack() {
    setPacking(true);
    setMessage("");
    try {
      const file = await deliveryArchive(p, internal);
      const current = useStudioStore.getState().projects.find((q) => q.id === p.id);
      if (!dialog.current?.open) return;
      if (
        !current ||
        current.deleted ||
        current.director !== p.director ||
        current.name !== p.name ||
        current.nodes.length !== p.nodes.length ||
        current.nodes.some((n, i) => n.data !== p.nodes[i].data) ||
        !productionState(current)?.ready
      )
        throw Error("制作内容已变化，请核对新版本后重新打包");
      saveBlob(file, packageName(p, internal));
      if (p.director?.mode === "live")
        activity("export", internal ? "studio-zip" : "client-zip", p.id, p.teamId);
      if (!internal) journey(p, "download");
      setMessage("已发起下载 · " + packageName(p, internal));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "打包失败，请检查素材后再试");
    } finally {
      setPacking(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      onCancel={onClose}
      className="lf-delivery m-auto max-h-[90dvh] w-[min(94vw,580px)] overflow-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] p-5 text-sm text-[var(--ink-1)] backdrop:bg-black/70 sm:p-7"
      aria-label="交付清单"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">核对交付清单</h2>
        <button aria-label="关闭交付清单" className="studio-secondary" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      {state && (
        <p className="mt-1 break-words text-[var(--ink-2)]">
          {projectTitle(p)} · {editionLabel(state.plan)}
        </p>
      )}
      {state?.ready ? (
        <>
          <div className="lf-switch my-5" role="group" aria-label="文件范围">
            <button
              disabled={packing}
              aria-pressed={!internal}
              onClick={() => {
                setInternal(false);
                setMessage("");
              }}
            >
              客户成品
            </button>
            <button
              disabled={packing}
              aria-pressed={internal}
              onClick={() => {
                setInternal(true);
                setMessage("");
              }}
            >
              团队档案
            </button>
          </div>
          {state.plan.mode === "preview" && (
            <p className="text-[var(--accent)]">本地预演 · 仅供看样，视频为静帧。</p>
          )}
          {state.plan.print && (
            <p className="my-2 text-xs leading-5 text-[var(--ink-2)]">
              {printLabel(state.plan.print)}。透明区铺白，文字随图合成。按成品像素估算清晰度，不含出血或 CMYK
              分色。
            </p>
          )}
          <div className="divide-y divide-[var(--border)]">
            {deliveryItems(p).map(({ node: n, step, formats, stem }) => (
              <div key={n.id} className="flex items-center gap-3 py-3">
                {n.data.outputUrl && n.data.outputMediaType === "image" && (
                  <img
                    className="size-12 shrink-0 object-contain"
                    src={n.data.outputUrl}
                    alt={n.data.label}
                    onLoad={({ currentTarget: image }) => {
                      if (!state.plan.print || !formats.includes("PDF")) return;
                      const sheet = printLayout(
                        { width: image.naturalWidth, height: image.naturalHeight, sourceScale: 1 },
                        state.plan.print,
                      );
                      setSheets((prev) => ({ ...prev, [n.id]: sheet }));
                    }}
                  />
                )}
                <span className="min-w-0 flex-1 break-words">
                  {stem}{" "}
                  <small className="text-[var(--ink-3)]">
                    {step.expectedRatio} {step.width && step.width + "×" + step.height} {n.data.duration}
                  </small>
                  <span className="mt-1 block text-xs text-[var(--ink-2)]">{formats.join(" · ")}</span>
                  {formats.includes("PDF") && sheets[n.id] && (
                    <small
                      className={
                        "mt-1 block text-xs leading-5 " +
                        (sheets[n.id].ppi < proofPpi ? "text-[var(--warn)]" : "text-[var(--ink-2)]")
                      }
                    >
                      <span className="inline-block">
                        画面 {sheets[n.id].imageW.toFixed(1)} × {sheets[n.id].imageH.toFixed(1)} mm
                      </span>{" "}
                      <span className="inline-block">{Math.round(sheets[n.id].ppi)} ppi</span>
                      {sheets[n.id].ppi < proofPpi && <span className="inline-block"> · 近看可能模糊</span>}
                    </small>
                  )}
                </span>
              </div>
            ))}
          </div>
          {check && <QualityPanel key={check.stamp} p={p} check={check} busy={packing || busy} />}
          <p className="border-t border-[var(--border)] py-3 text-xs text-[var(--ink-2)]">
            {internal
              ? "另含制作计划.json、制作与验收记录.txt，含原始简报、审稿意见和渠道复盘，请仅供团队使用。"
              : "仅包含约定成品。制作计划、内部提示词和验收记录留在团队档案。"}
          </p>
          <p className="mb-4 break-all rounded-lg bg-[var(--panel-2)] p-3">{packageName(p, internal)}</p>
          <button
            disabled={packing || busy || (!internal && state.plan.mode === "live" && !check?.approved)}
            onClick={pack}
            className="lf-btn-primary flex min-h-11 w-full items-center justify-center gap-2 rounded-lg"
          >
            <Download size={16} />
            {packing || busy
              ? "正在校验文件…"
              : internal
                ? "下载团队档案 ZIP"
                : state.plan.mode === "preview"
                  ? "下载预演成品 ZIP"
                  : check?.approved
                    ? "下载客户成品 ZIP"
                    : "验收通过后可下载客户成品 ZIP"}
          </button>
          <p role="status" className="mt-2 break-words text-xs">
            {message}
          </p>
        </>
      ) : (
        <p className="py-6">制作或验收尚未完成，请回到工作流处理剩余步骤。</p>
      )}
      <button
        disabled={packing}
        className="mt-3 text-xs text-[var(--ink-2)] underline underline-offset-4"
        onClick={choose}
      >
        自选节点导出 PPTX、PDF 等格式
      </button>
    </dialog>
  );
}
