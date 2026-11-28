"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";

export function ToastHost() {
  const { toasts, dismissToast } = useStudioStore();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 right-5 z-[70] flex w-80 max-w-[calc(100vw-2.5rem)] flex-col gap-2"
    >
      {toasts.map((t) => {
        const tone = t.tone || "info";
        return (
          <div
            key={t.id}
            className="lf-enter pointer-events-auto flex items-center justify-between gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-xs text-[var(--ink-1)] shadow-[var(--shadow-lg)]"
          >
            <div className="flex items-center gap-2.5">
              {tone === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--up)]" strokeWidth={1.75} />
              ) : tone === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-[var(--down)]" strokeWidth={1.75} />
              ) : tone === "warn" ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-[var(--warn)]" strokeWidth={1.75} />
              ) : (
                <Info className="h-4 w-4 shrink-0 text-[var(--auto)]" strokeWidth={1.75} />
              )}
              <span className="leading-snug">{t.message}</span>
            </div>
            <button
              onClick={() => dismissToast(t.id)}
              aria-label="关闭提示"
              className="shrink-0 rounded p-0.5 text-[var(--ink-3)] hover:text-[var(--ink-1)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
