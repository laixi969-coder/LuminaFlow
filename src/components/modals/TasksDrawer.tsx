"use client";

import React, { useState } from "react";
import { CheckCircle2, Clock, RefreshCw, X, XCircle } from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";
import { pollGenerationTask } from "@/lib/api/pollGenerationTask";
import type { GenerationTask } from "@/types/studio";

export function TasksDrawer() {
  const { tasksDrawerOpen, setTasksDrawerOpen, tasks, updateTask, addAsset, apiConfig } =
    useStudioStore();
  const [pollingId, setPollingId] = useState<string | null>(null);

  if (!tasksDrawerOpen) return null;

  const handlePollTask = async (task: GenerationTask) => {
    if (!task.externalPoll) return;
    setPollingId(task.id);
    try {
      const data = await pollGenerationTask(task.externalPoll, apiConfig);
      if (data.status === "failed") {
        updateTask(task.id, { status: "failed", error: data.error });
      } else if (data.status === "succeeded") {
        updateTask(task.id, {
          status: "succeeded",
          outputUrl: data.outputUrl,
          outputMediaType: data.outputMediaType,
          outputText: data.note,
        });
        if (data.outputUrl) {
          addAsset({
            name: `${task.appName} · 异步成片`,
            type: data.outputMediaType === "video" ? "video" : "image",
            url: data.outputUrl,
            source: task.providerLabel || "Live API",
          });
        }
      } else {
        updateTask(task.id, { outputText: data.note });
      }
    } catch (error) {
      updateTask(task.id, { outputText: error instanceof Error ? error.message : "暂时无法查询任务进度" });
    } finally {
      setPollingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--bg)]">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div>
            <h2 className="text-sm font-medium text-[var(--ink-1)]">生成任务队列</h2>
            <p className="mt-0.5 text-xs text-[var(--ink-3)]">
              成功永久保留 · 进行中 24h · 失败 30 天
            </p>
          </div>
          <button
            onClick={() => setTasksDrawerOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {tasks.length === 0 ? (
            <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--ink-3)]">
              暂无生成任务
            </div>
          ) : (
            tasks.map((task) => (
              <div
                key={task.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {task.status === "succeeded" ? (
                      <CheckCircle2 className="h-4 w-4 text-[var(--up)]" strokeWidth={1.5} />
                    ) : task.status === "failed" ? (
                      <XCircle className="h-4 w-4 text-[var(--down)]" strokeWidth={1.5} />
                    ) : (
                      <Clock className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} />
                    )}
                    <span className="text-xs font-medium text-[var(--ink-1)]">{task.appName}</span>
                    <span className="font-mono text-[11px] text-[var(--ink-3)]">
                      {task.providerLabel || (task.providerMode === "live" ? "Live" : "Demo")}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-[var(--ink-3)] tabular-nums">
                    -{task.creditsUsed}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-xs text-[var(--ink-2)]">{task.prompt}</p>

                {task.status === "running" && task.externalPoll && (
                  <div className="mt-3 flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs">
                    <span className="text-[var(--ink-2)]">{task.outputText || "云端渲染中"}</span>
                    <button
                      onClick={() => handlePollTask(task)}
                      disabled={pollingId === task.id}
                      className="flex items-center gap-1 text-[var(--accent)] hover:underline"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${pollingId === task.id ? "animate-spin" : ""}`}
                        strokeWidth={1.5}
                      />
                      <span>查询状态</span>
                    </button>
                  </div>
                )}

                {task.outputUrl &&
                  (task.outputMediaType === "video" ? (
                    <video
                      src={task.outputUrl}
                      controls
                      className="mt-3 max-h-48 w-full rounded-lg border border-[var(--border)] bg-black"
                    />
                  ) : (
                    <img
                      src={task.outputUrl}
                      alt={task.appName}
                      className="mt-3 h-36 w-full rounded-lg border border-[var(--border)] object-cover"
                    />
                  ))}

                {task.error && <p className="mt-2 text-xs text-[var(--down)]">{task.error}</p>}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
