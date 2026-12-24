"use client";
import { useMemo } from "react";
import { useStudioStore } from "@/store/useStudioStore";
import { useDirectorSessions } from "@/store/directorSessions";
import { journey } from "@/lib/operations/activity";
import { productionState, projectTitle, editionLabel, hasPoster } from "@/lib/director/delivery";
import type { CanvasProject } from "@/types/studio";
import Link from "next/link";
import { ArrowRight, Copy, Trash2, Layers } from "lucide-react";

export function ProjectList({ items, compact = false }: { items: CanvasProject[]; compact?: boolean }) {
  const sessions = useDirectorSessions();
  const tasks = useStudioStore((s) => s.tasks);
  const { duplicateProject, deleteProject } = useStudioStore.getState();
  const rows = useMemo(
    () =>
      items
        .map((p) => {
          const state = productionState(p);
          const { plan, main, next, ready } = state ?? {};
          const busy = !!sessions[p.id]?.controller;
          const notes = p.nodes.filter((n) => n.data.reviewState === "open").length;
          const polling =
            next?.data.generationTaskId &&
            tasks.find(
              (t) => t.id === next.data.generationTaskId && t.externalPoll && t.status === "running",
            );
          const cover = main?.data.outputUrl
            ? main
            : (p.nodes.find((n) => !!n.data.outputUrl && n.data.nodeType !== "upload") ??
              p.nodes.find((n) => !!n.data.outputUrl));
          const action = ready
            ? notes
              ? "处理意见"
              : "查看成品"
            : busy
              ? "查看进度"
              : polling
                ? "续查任务"
                : next
                  ? "继续制作"
                  : "打开画布";
          const status = notes
            ? notes + " 条待处理意见"
            : ready
              ? state!.outputs.every((n) => n.data.approved)
                ? "已定稿"
                : plan?.mode === "preview"
                  ? "预演完成"
                  : "待核对交付"
              : next
                ? (busy
                    ? "制作中"
                    : polling
                      ? "已受理"
                      : next.data.status === "running"
                        ? "待核实"
                        : next.data.status === "error"
                          ? "待处理"
                          : "待继续") +
                  " · " +
                  next.data.label
                : p.director
                  ? "检查制作计划"
                  : "detachedPlan" in p ? "旧计划已隔离 · 自由画布" : "自由画布";
          const detail = plan
            ? [
                editionLabel(plan),
                hasPoster(plan) && plan.price && "¥" + plan.price,
                ready ? state!.outputs.length + " 项交付" : state!.done + " / " + plan.steps.length + " 步",
                plan.mode === "preview" ? "本地预演" : "正式项目",
              ]
                .filter(Boolean)
                .join(" · ")
            : new Date(p.updatedAt).toLocaleDateString();
          return {
            p,
            cover,
            action,
            status,
            detail,
            review: !!(ready && notes),
            pending: !!(next || notes),
            priority: notes || (next && !busy) ? 0 : busy ? 1 : 2,
          };
        })
        .sort((a, b) => a.priority - b.priority || b.p.updatedAt.localeCompare(a.p.updatedAt)),
    [items, sessions, tasks],
  );
  return (
    <div className="lf-projects">
      {rows.slice(0, compact ? 3 : undefined).map(({ p, cover, action, status, detail, review, pending }) => (
        <div key={p.id} className="lf-project">
          <Link
            href={"/canvas/" + p.id + (review ? "#review" : "")}
            onClick={() => {
              if (pending) journey(p, "resume");
            }}
            className="lf-project-link"
          >
            <div className="lf-cover">
              {cover?.data.outputUrl ? (
                cover.data.outputMediaType === "video" ? (
                  <video muted preload="metadata" src={cover.data.outputUrl} />
                ) : (
                  <img loading="lazy" src={cover.data.outputUrl} alt="" />
                )
              ) : (
                <Layers size={24} />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="truncate font-medium">{projectTitle(p)}</h3>
              <small>{detail}</small>
            </div>
            <span>{status}</span>
            <span className="flex items-center gap-2">
              {action}
              <ArrowRight size={15} />
            </span>
          </Link>
          {!compact && (
            <div className="flex gap-1">
              <button
                className="studio-secondary"
                aria-label={"复制画布 " + p.name}
                title="复制画布"
                onClick={() => duplicateProject(p.id)}
              >
                <Copy size={15} />
              </button>
              <button
                disabled={!!sessions[p.id]?.controller}
                className="studio-secondary"
                aria-label={"移入回收站 " + p.name}
                title="移入回收站"
                onClick={() => deleteProject(p.id)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
