"use client";

import { studioImageUrl } from "@/data/studioImages";
import React from "react";

export type ExpandAlignment = "center" | "left" | "right" | "top" | "bottom";

interface VideoExpandStageProps {
  refImage: string | null;
  targetRatio: string;
  alignment: ExpandAlignment;
  onChangeAlignment: (a: ExpandAlignment) => void;
}

const ALIGN_LABELS: Array<{ id: ExpandAlignment; label: string }> = [
  { id: "center", label: "居中扩图" },
  { id: "left", label: "原片居左" },
  { id: "right", label: "原片居右" },
  { id: "top", label: "原片居上" },
  { id: "bottom", label: "原片居下" },
];

export function VideoExpandStage({
  refImage,
  targetRatio,
  alignment,
  onChangeAlignment,
}: VideoExpandStageProps) {
  const frameClass =
    targetRatio === "9:16"
      ? "w-56 aspect-[9/16]"
      : targetRatio === "1:1"
        ? "w-72 aspect-square"
        : targetRatio === "21:9"
          ? "w-full max-w-xl aspect-[21/9]"
          : "w-full max-w-lg aspect-video";

  const alignClass =
    alignment === "left"
      ? "items-center justify-start pl-3"
      : alignment === "right"
        ? "items-center justify-end pr-3"
        : alignment === "top"
          ? "items-start justify-center pt-3"
          : alignment === "bottom"
            ? "items-end justify-center pb-3"
            : "items-center justify-center";

  return (
    <div className="flex w-full max-w-2xl flex-col items-center gap-4">
      <div className="text-xs font-medium text-[var(--ink-1)]">
        画幅向外智能扩展视口 · 目标比例 <span className="font-mono text-[var(--accent)]">{targetRatio}</span>
      </div>

      <div
        className={`relative flex overflow-hidden rounded-xl border border-dashed border-[var(--accent)]/60 bg-[var(--bg)] p-3 ${frameClass} ${alignClass}`}
      >
        <div className="pointer-events-none absolute left-2.5 top-2 text-[10px] font-mono text-[var(--accent)]">
          AI OUTPAINT ZONE
        </div>
        <div className="relative flex h-3/5 w-3/5 items-center justify-center overflow-hidden rounded-lg border border-white/[0.2] bg-[var(--panel-2)]">
          <img src={refImage || studioImageUrl("outdoor-camping")} alt={refImage ? "原片画面" : "松林营地示例原片"} className="h-full w-full object-cover" />
          {!refImage && <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-white">示例原片</span>}
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-1.5">
        {ALIGN_LABELS.map((item) => (
          <button
            key={item.id}
            onClick={() => onChangeAlignment(item.id)}
            className={`h-8 rounded-lg border px-3 text-xs transition-colors ${
              alignment === item.id
                ? "border-[var(--accent)] bg-[var(--panel-3)] text-[var(--ink-1)]"
                : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-2)] hover:text-[var(--ink-1)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
