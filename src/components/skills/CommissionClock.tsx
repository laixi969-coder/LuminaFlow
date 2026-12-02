"use client";

import { useEffect } from "react";
import { flushStudioStorage, studioStorageKey } from "@/store/studioStorage";
import { useStudioStore } from "@/store/useStudioStore";

export async function executeCommission(id: string, scheduled: boolean) {
  const before = useStudioStore.getState().commissions.find((c) => c.id === id);
  if (!before) return null;
  const execute = async () => {
    await flushStudioStorage();
    await useStudioStore.persist.rehydrate();
    const job = useStudioStore.getState().commissions.find((c) => c.id === id);
    if (
      !job ||
      job.dueAt !== before.dueAt ||
      job.runs.length !== before.runs.length
    )
      return null;
    const result = useStudioStore.getState().runCommission(id, scheduled);
    await flushStudioStorage();
    return result;
  };
  if (navigator.locks)
    return navigator.locks.request("luminaflow-local-commissions", execute);
  return execute();
}

export function CommissionClock() {
  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key === studioStorageKey)
        void useStudioStore.persist.rehydrate();
    };
    let checking = false;
    const tick = async () => {
      if (
        checking ||
        document.visibilityState !== "visible" ||
        !useStudioStore.persist.hasHydrated()
      )
        return;
      checking = true;
      try {
        const due = useStudioStore
          .getState()
          .commissions.filter(
            (c) => !c.paused && Date.parse(c.dueAt) <= Date.now(),
          );
        for (const job of due) await executeCommission(job.id, true);
      } catch {
        useStudioStore
          .getState()
          .pushToast("委托暂未完成，请在设计委托里重试", "error");
      } finally {
        checking = false;
      }
    };
    window.addEventListener("storage", refresh);
    document.addEventListener("visibilitychange", tick);
    void tick();
    const timer = window.setInterval(tick, 15000);
    return () => {
      window.removeEventListener("storage", refresh);
      document.removeEventListener("visibilitychange", tick);
      clearInterval(timer);
    };
  }, []);
  return null;
}
