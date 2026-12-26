"use client";

import { useEffect, useMemo, useState } from "react";
import type { CanvasProject } from "@/types/studio";
import type { DirectorStep } from "@/lib/director/plan";
import { previewPoster, type PosterPriority, type PosterProof } from "@/store/directorSessions";

const options = [
  { priority: "title-first", name: "标题优先" },
  { priority: "price-first", name: "价格优先" },
] as const;

type Sample = { proof: PosterProof; issue?: never } | { proof?: never; issue: string };

export function usePosterChoices(
  project: CanvasProject,
  step: DirectorStep,
  title: string,
  price: string,
  enabled: boolean,
) {
  const [open, setOpen] = useState(false);
  const [priority, select] = useState<PosterPriority>();
  const show = enabled && !!price.trim() && (open || !!priority);
  const draft = useMemo(
    () => (show ? { project, step, title, price } : undefined),
    [show, project, step, title, price],
  );
  const [samples, setSamples] = useState<{ draft: typeof draft; values: Sample[] }>();
  useEffect(() => {
    if (!draft) {
      setSamples(undefined);
      return;
    }
    let cancelled = false;
    // Do not render a full-size PNG on every keystroke. A late result cannot replace a newer draft.
    const timer = setTimeout(async () => {
      const values: Sample[] = [];
      for (const { priority } of options) {
        try {
          values.push({
            proof: await previewPoster(draft.project, draft.step, draft.title, draft.price, priority),
          });
        } catch (error) {
          values.push({ issue: error instanceof Error ? error.message : "无法生成样张" });
        }
        if (cancelled) return;
      }
      setSamples({ draft, values });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft]);
  const values = samples?.draft === draft ? samples?.values : undefined;
  const selected = values?.find((s) => s.proof?.priority === priority)?.proof;
  function reset() {
    select(undefined);
    setOpen(false);
  }
  return { open, setOpen, priority, select, selected, values, reset };
}

export function PosterChoices({
  choices,
  current,
  hasPrice,
  disabled,
}: {
  choices: ReturnType<typeof usePosterChoices>;
  current: PosterPriority;
  hasPrice: boolean;
  disabled: boolean;
}) {
  const { open, setOpen, priority, select, values } = choices;
  const review = choices.selected?.output.artwork.layout.review;
  return (
    <div className="shrink-0 text-sm">
      <button className="studio-secondary w-full" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "收起样张" : "对照版式"} · 本地预览
      </button>
      {open &&
        (!hasPrice ? (
          <p>填写价签后可对照标题优先与价格优先。</p>
        ) : !values ? (
          <p role="status">正在用当前底图排样…</p>
        ) : (
          <div className="mt-2 grid grid-cols-2 gap-2">
            {options.map((option, i) => {
              const { proof, issue } = values[i];
              return (
                <button
                  key={option.priority}
                  className="min-w-0 overflow-hidden rounded-lg border border-[var(--border-strong)] text-xs aria-pressed:border-[var(--accent)] aria-pressed:text-[var(--accent)]"
                  disabled={!proof || disabled}
                  aria-pressed={priority === option.priority}
                  onClick={() => select(priority === option.priority ? undefined : option.priority)}
                >
                  {proof && (
                    <img
                      className="h-36 w-full bg-black/30 object-contain"
                      src={proof.output.outputUrl}
                      alt=""
                    />
                  )}
                  <span className="block py-2">
                    {option.name}
                    {current === option.priority ? " · 当前" : ""}
                  </span>
                  {issue && <span className="block px-2 pb-2 text-[var(--ink-2)]">{issue}</span>}
                </button>
              );
            })}
          </div>
        ))}
      {review && review.warnings.length > 0 && (
        <p role="status">{review.warnings.join("。")}</p>
      )}
      {priority && (
        <button className="mt-2 text-xs text-[var(--accent)]" onClick={() => select(undefined)}>
          取消版式选择
        </button>
      )}
    </div>
  );
}
