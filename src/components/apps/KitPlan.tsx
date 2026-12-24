"use client";
import { useEffect, useState } from "react";
import { loadImage, newCanvas } from "@/lib/artwork/layout";
import type { GenerationTask } from "@/types/studio";
import type { kitPlan } from "@/lib/kit";
import { slotDirections } from "@/lib/kit";
import { refreshTask } from "@/lib/api/taskProgress";
import { useStudioStore } from "@/store/useStudioStore";
async function compareSlots(items: GenerationTask[], anchor?: GenerationTask) {
  const warnings: Record<string, string> = {};
  const snapshots: { task: GenerationTask; pixels: Uint8ClampedArray; mean: number[] }[] = [];
  for (const task of items) {
    try {
      const image = await loadImage(task.outputUrl!);
      const ctx = newCanvas(32, 32).getContext("2d")!;
      ctx.drawImage(image, 0, 0, 32, 32);
      const pixels = ctx.getImageData(0, 0, 32, 32).data;
      const mean = [0, 0, 0];
      for (let i = 0; i < pixels.length; i += 4) for (let c = 0; c < 3; c++) mean[c] += pixels[i + c] / 1024;
      const near = snapshots.find((s) => {
        let diff = 0;
        for (let i = 0; i < pixels.length; i++) diff += Math.abs(s.pixels[i] - pixels[i]);
        return diff / (1024 * 3) < 6;
      });
      const ref = snapshots.find((s) => s.task === anchor);
      if (near) warnings[task.id] = "与" + near.task.kit!.slot + "构图近似，请核对是否重复";
      else if (ref && mean.some((v, c) => Math.abs(v - ref.mean[c]) > 65))
        warnings[task.id] = "与试拍整体色调差异较大，请核对光色";
      snapshots.push({ task, pixels, mean });
    } catch {
      warnings[task.id] = "无法自动比对，请查看原图";
    }
  }
  return warnings;
}
export function KitPlan({
  original,
  plan,
  onSelect,
  busy,
  canReference,
}: {
  original?: string;
  plan: ReturnType<typeof kitPlan>;
  onSelect: (s: string) => void;
  busy: boolean;
  canReference: boolean;
}) {
  const update = useStudioStore((s) => s.updateTask);
  const { first, trial, remaining, pending, saved, review, approvedTrial } = plan;
  const [warnings, warn] = useState<Record<string, string>>({});
  const items = [...saved, ...review, ...(first ? [first] : [])].sort(
    (a, b) => Number(b === approvedTrial) - Number(a === approvedTrial),
  );
  const group = items.map((t) => t.id).join(",");
  useEffect(() => {
    let active = true;
    void compareSlots(items, approvedTrial).then((result) => {
      if (active) warn(result);
    });
    return () => {
      active = false;
    };
  }, [group]);
  function reject(t: GenerationTask) {
    const reason = window.prompt("退回" + t.kit!.slot + "，请填写返修要求");
    if (reason?.trim())
      update(t.id, {
        kit: { ...t.kit!, accepted: false, decision: "rejected", reason: reason.trim().slice(0, 500) },
      });
  }
  return (
    <section className="space-y-2 rounded-xl border border-[var(--accent)]/40 p-3 text-xs">
      <div className="flex justify-between">
        <strong>先看一张</strong>
        <span className="text-[var(--ink-2)]">待制作 {remaining.length} 张</span>
      </div>
      {trial && (
        <>
          <select
            aria-label="试拍图位"
            className="studio-field"
            disabled={busy}
            onChange={(e) => onSelect(e.target.value)}
            value={trial}
          >
            {remaining.map((slot) => (
              <option key={slot}>{slot}</option>
            ))}
          </select>
          <p className="text-[var(--ink-2)]">{slotDirections[trial]}</p>
        </>
      )}
      <p>对照原图和试拍，检查商品、包装字样、构图分工和光色。仅采纳后可送入画布。</p>
      <div className="grid grid-cols-2 gap-2">
        {original && (
          <figure>
            <img src={original} className="aspect-square w-full rounded object-contain" alt="商品原图" />
            <figcaption>商品原图</figcaption>
          </figure>
        )}
        {items.map((t) => (
          <figure key={t.id}>
            <img
              src={t.outputUrl}
              className="aspect-square w-full rounded object-contain"
              alt={t.kit!.slot}
            />
            <figcaption>
              {t.kit!.trial ? "试拍 · " : ""}
              {t.kit!.slot} · {t.kit!.accepted ? "已采纳" : "待核对"}
            </figcaption>
            <p className="text-[var(--ink-2)]">{slotDirections[t.kit!.slot]}</p>
            {warnings[t.id] && <p className="text-[var(--warn)]">{warnings[t.id]}</p>}
            <div className="flex flex-wrap gap-2">
              {!t.kit!.accepted && (
                <button
                  type="button"
                  className="studio-secondary"
                  disabled={busy}
                  onClick={() => update(t.id, { kit: { ...t.kit!, accepted: true, decision: "accepted" } })}
                >
                  采纳{t.kit!.slot}
                </button>
              )}
              <button type="button" disabled={busy} onClick={() => reject(t)}>
                退回此位
              </button>
            </div>
          </figure>
        ))}
      </div>
      {saved.length > 0 && (
        <p className="text-[var(--ink-2)]">
          {canReference ? "后续使用商品原图与已采纳的试拍光色参考。" : "保留已采纳图位，后续只使用商品原图。"}{" "}
          修改制作参数后将另起一组。
        </p>
      )}
      {pending.map((t) => (
        <button key={t.id} onClick={() => void refreshTask(t.id)} className="studio-secondary">
          {t.kit!.slot} · 查询进度
        </button>
      ))}
    </section>
  );
}
