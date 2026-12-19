"use client";
import { projectTitle } from "@/lib/director/delivery";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Layers,
  Locate,
  Lock,
  MessageSquare,
  ScanText,
  Unlock,
} from "lucide-react";
import type { CanvasProject, StudioNode } from "@/types/studio";
import { useStudioStore } from "@/store/useStudioStore";
import { BulkText } from "./BulkText";

export type EditAction = "edit" | "split" | "type" | "mark" | "background";
export function Works({
  project,
  close,
  edit,
  review,
  exportFiles,
  reviewResults,
  locate,
  clone,
  preview,
}: {
  project: CanvasProject;
  close: () => void;
  edit: (id: string, action: EditAction) => void;
  review: (id: string) => void;
  exportFiles: () => void;
  reviewResults?: () => void;
  locate: (id: string) => void;
  clone: (n: StudioNode) => void;
  preview: (url: string) => void;
}) {
  const { updateNodeData, tasks } = useStudioStore();
  const [selected, setSelected] = useState("");
  const [compare, setCompare] = useState("");
  const [zoom, setZoom] = useState(300);
  const [bulk, setBulk] = useState(false);
  const all = project.nodes.filter((n) => n.data.outputUrl);
  const chosen = all.find((n) => n.id === selected) ?? all.at(-1);
  const other = all.find((n) => n.id === compare && n !== chosen);
  const items = chosen && other ? all.filter((n) => n === chosen || n === other) : all;
  function select(id: string) {
    if (other?.id === id && chosen) setCompare(chosen.id);
    setSelected(id);
  }
  const openNotes = project.nodes.filter((n) => n.data.reviewState === "open");
  const root =
    chosen && "?project=" + encodeURIComponent(project.id) + "&node=" + encodeURIComponent(chosen.id);
  const video = chosen?.data.outputMediaType === "video";
  return (
    <section className="fixed inset-0 z-40 flex flex-col bg-[var(--page)]" aria-label="作品模式">
      <header className="flex flex-wrap items-center gap-3 border-b border-[var(--border)] bg-[var(--bg)] p-4 text-sm">
        <button onClick={close} className="studio-secondary">
          <ArrowLeft size={15} />
          工作流
        </button>
        {reviewResults&&<button className="studio-secondary" onClick={reviewResults}>返回成品</button>}
        <h2 className="min-w-0 max-w-64 truncate text-base font-semibold" title={projectTitle(project)}>{projectTitle(project)}</h2>
        <span className="text-xs text-[var(--ink-3)]">
          {all.length} 件作品 · {openNotes.length} 条待处理
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2 sm:gap-3">
          {!other && (
            <input
              type="range"
              className="w-16 sm:w-24 accent-[var(--accent)]"
              aria-label="作品大小"
              min="210"
              max="640"
              step="10"
              value={zoom}
              onChange={(e) => setZoom(+e.target.value)}
            />
          )}
          <button className="studio-secondary" onClick={() => setBulk(!bulk)}>
            {bulk ? "返回作品" : "批量改字"}
          </button>
          <button className="studio-secondary" onClick={exportFiles}>
            <Download size={14} />
            交付文件
          </button>
        </div>
      </header>
      {bulk ? (
        <BulkText project={project} close={() => setBulk(false)} />
      ) : (
        <>
          <div className="flex-1 overflow-auto p-4 sm:p-8">
            {!chosen ? (
              <div className="mx-auto mt-[16vh] max-w-md space-y-4">
                <h2 className="text-2xl">先放入一张作品</h2>
                <p className="text-sm text-[var(--ink-2)]">
                  上传的素材和生成的图片、视频都会在这里出现。选中后可以比较版本、标注或编辑。
                </p>
                <button onClick={close} className="lf-btn-primary rounded-lg px-4 py-2 text-sm">
                  回到工作流
                </button>
              </div>
            ) : (
              <div
                className={"grid items-end gap-6 " + (other ? "md:grid-cols-2" : "")}
                style={
                  other
                    ? {}
                    : { gridTemplateColumns: "repeat(auto-fill,minmax(min(" + zoom + "px,100%),1fr))" }
                }
              >
                {items.map((n) => {
                  const d = n.data;
                  const count = project.edges.filter(
                    (e) => e.source === n.id && openNotes.some((note) => note.id === e.target),
                  ).length;
                  const demo = tasks.some((t) => t.id === d.generationTaskId && t.providerMode === "demo");
                  return (
                    <figure key={n.id} className="min-w-0">
                      <div
                        className={
                          "relative flex cursor-pointer items-center justify-center overflow-hidden rounded-lg border-2 bg-black/30 " +
                          (n === chosen
                            ? "border-[var(--accent)]"
                            : "border-transparent hover:border-[var(--border-strong)]")
                        }
                        style={{
                          height: other ? "min(60vh,740px)" : "min(60vh," + Math.round(zoom * 1.04) + "px)",
                        }}
                        tabIndex={0}
                        role="button"
                        aria-label={"选择作品 " + d.label}
                        aria-pressed={n === chosen}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") select(n.id);
                        }}
                        onClick={() => select(n.id)}
                        onDoubleClick={() => {
                          if (d.outputMediaType !== "video") preview(d.outputUrl!);
                        }}
                      >
                        {d.outputMediaType === "video" ? (
                          <video src={d.outputUrl} controls className="size-full object-contain" />
                        ) : (
                          <img className="size-full object-contain" src={d.outputUrl} alt={d.label} />
                        )}
                        {(d.approved || demo || count > 0) && (
                          <span className="absolute left-2 top-2 rounded bg-black/75 px-2 py-1 text-xs text-white">
                            {d.approved ? "已定稿　" : ""}
                            {demo ? "Demo　" : ""}
                            {count ? count + " 条意见" : ""}
                          </span>
                        )}
                      </div>
                      <figcaption className="mt-2 flex items-center gap-2 text-xs">
                        <span className="flex-1 truncate">{d.label}</span>
                        {n !== chosen && !other && (
                          <button className="studio-secondary" onClick={() => setCompare(n.id)}>
                            与选中稿比较
                          </button>
                        )}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            )}
          </div>
          {chosen && (
            <footer className="mx-auto mb-4 flex max-h-[35vh] max-w-[96vw] flex-wrap justify-center gap-2 overflow-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-3">
              {other && (
                <button onClick={() => setCompare("")} className="studio-secondary">
                  退出对比
                </button>
              )}
              {!video && (
                <>
                  <button className="studio-secondary" onClick={() => edit(chosen.id, "edit")}>
                    <Layers size={14} />
                    编辑
                  </button>
                  <button className="studio-secondary" onClick={() => edit(chosen.id, "type")}>
                    <ScanText size={14} />
                    改文字
                  </button>
                  <button className="studio-secondary" onClick={() => edit(chosen.id, "split")}>
                    拆分图层
                  </button>
                  <button className="studio-secondary" onClick={() => edit(chosen.id, "mark")}>
                    标记修改
                  </button>
                  <button className="studio-secondary" onClick={() => edit(chosen.id, "background")}>
                    去底
                  </button>
                  <Link className="studio-secondary" href={"/apps/upscale" + root}>
                    变清晰
                  </Link>
                  <button className="studio-secondary" onClick={() => clone(chosen)}>
                    <Copy size={14} />
                    画同款
                  </button>
                </>
              )}
              <button className="studio-secondary" onClick={() => review(chosen.id)}>
                <MessageSquare size={14} />
                反馈
              </button>
              {!chosen.data.remake && (
                <button
                  className="studio-secondary"
                  disabled={chosen.data.status === "running"}
                  aria-pressed={!!chosen.data.approved}
                  onClick={() => updateNodeData(project.id, chosen.id, { approved: !chosen.data.approved })}
                >
                  {chosen.data.approved ? (
                    <>
                      <Unlock size={14} />
                      解除锁定
                    </>
                  ) : (
                    <>
                      <Lock size={14} />
                      锁定定稿
                    </>
                  )}
                </button>
              )}
              {chosen.data.revisionNoteIds?.some((id) => openNotes.some((n) => n.id === id)) && (
                <button
                  className="studio-secondary"
                  onClick={() =>
                    chosen.data.revisionNoteIds?.forEach((id) =>
                      updateNodeData(project.id, id, { reviewState: "resolved" }),
                    )
                  }
                >
                  <Check size={14} />
                  采纳并解决对应意见
                </button>
              )}
              <button className="studio-secondary" onClick={() => locate(chosen.id)}>
                <Locate size={14} />
                定位节点
              </button>
              <a
                className="studio-secondary"
                download={chosen.data.label}
                href={chosen.data.outputUrl}
                target="_blank"
                rel="noreferrer"
              >
                原文件
              </a>
            </footer>
          )}
        </>
      )}
    </section>
  );
}
