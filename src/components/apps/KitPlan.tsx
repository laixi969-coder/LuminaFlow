"use client";
import type { kitPlan } from "@/lib/kit";
import { slotDirections } from "@/lib/kit";
import { refreshTask } from "@/lib/api/taskProgress";
import { useStudioStore } from "@/store/useStudioStore";
export function KitPlan({
  plan,
  onSelect,
  busy,
  canReference,
}: {
  plan: ReturnType<typeof kitPlan>;
  onSelect: (s: string) => void;
  busy: boolean;
  canReference: boolean;
}) {
  const update = useStudioStore((s) => s.updateTask);
  const { first, trial, remaining, pending, saved } = plan;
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
      {first?.kit && !first.kit.accepted && (
        <div className="flex items-center gap-2">
          <img src={first.outputUrl} className="size-16 rounded object-contain" alt="试拍预览" />
          <button
            type="button"
            disabled={busy}
            className="studio-secondary"
            onClick={() => update(first.id, { kit: { ...first.kit!, accepted: true } })}
          >
            采纳{first.kit.slot}
          </button>
        </div>
      )}
      {saved.map((t) => (
        <div key={t.id} className="flex items-center justify-between">
          <span>
            {t.kit!.trial ? "已采纳" : "已完成"} · {t.kit!.slot}
          </span>
          <button disabled={busy} onClick={() => update(t.id, { kit: { ...t.kit!, accepted: false } })}>
            重新制作此位
          </button>
        </div>
      ))}
      {first && <p className="text-[var(--warn)]">未采纳时，整组制作会重新生成这个图位。</p>}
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
