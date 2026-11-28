"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Database,
  Download,
  Flame,
  HardDrive,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";

export function DashboardModal() {
  const {
    dashboardModalOpen,
    setDashboardModalOpen,
    credits,
    creditHistory,
    topUpDemoCredits,
    projects,
    products,
    assets,
    tasks,
    brandKits,
    emptyRecycleBin,
    addNotification,
  } = useStudioStore();

  const [tab, setTab] = useState<"credits" | "storage">("credits");
  const [notice, setNotice] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const storageBytes = useMemo(() => {
    if (typeof window === "undefined") return 0;
    try {
      const raw = window.localStorage.getItem("luminaflow-studio-v1") || "";
      return new Blob([raw]).size;
    } catch {
      return 0;
    }
  }, [dashboardModalOpen, projects.length, assets.length, tasks.length]);

  if (!dashboardModalOpen) return null;

  const storageKB = (storageBytes / 1024).toFixed(1);
  const storagePercent = Math.min(100, Math.round((storageBytes / (5 * 1024 * 1024)) * 100));
  const trashCount =
    projects.filter((p) => p.deleted).length +
    products.filter((p) => p.deleted).length +
    assets.filter((a) => a.deleted).length;

  const handleExportBackup = () => {
    try {
      const raw = window.localStorage.getItem("luminaflow-studio-v1") || "{}";
      const parsed = JSON.parse(raw);
      // Strip secret keys when exporting shareable workspace backup unless user explicitly keeps them
      if (parsed?.state?.apiConfig) {
        parsed.state.apiConfig = {
          ...parsed.state.apiConfig,
          llmApiKey: "",
          imageApiKey: "",
          imageSecretKey: "",
          videoApiKey: "",
          videoSecretKey: "",
        };
      }
      const blob = new Blob([JSON.stringify(parsed, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `luminaflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice("已导出脱敏工作区备份（不含 API 密钥）");
    } catch {
      setNotice("导出备份失败");
    }
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed?.state) throw new Error("无效备份格式");
        const existingRaw = window.localStorage.getItem("luminaflow-studio-v1");
        const existing = existingRaw ? JSON.parse(existingRaw) : null;
        if (existing?.state?.apiConfig) {
          parsed.state.apiConfig = existing.state.apiConfig;
        }
        window.localStorage.setItem("luminaflow-studio-v1", JSON.stringify(parsed));
        addNotification({
          title: "工作区备份已恢复",
          body: "已导入本地备份数据，正在刷新界面。",
          category: "system",
        });
        window.location.reload();
      } catch {
        setNotice("备份文件格式无效，请检查 JSON 文件");
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)]">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Flame className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
            <h2 className="text-base font-medium text-[var(--ink-1)]">仪表盘 · 算力与存储管理</h2>
          </div>
          <button
            onClick={() => setDashboardModalOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 gap-3 border-b border-[var(--border)] bg-[var(--page)] px-6 py-4 sm:grid-cols-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-3">
            <div className="text-[11px] text-[var(--ink-3)]">剩余算力额度</div>
            <div className="mt-1 font-mono text-lg font-medium text-[var(--ink-1)] tabular-nums">
              {credits}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-3">
            <div className="text-[11px] text-[var(--ink-3)]">累计生成任务</div>
            <div className="mt-1 font-mono text-lg font-medium text-[var(--ink-1)] tabular-nums">
              {tasks.length}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-3">
            <div className="text-[11px] text-[var(--ink-3)]">画布 / 套件</div>
            <div className="mt-1 font-mono text-lg font-medium text-[var(--ink-1)] tabular-nums">
              {projects.filter((p) => !p.deleted).length} / {brandKits.length}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-3">
            <div className="text-[11px] text-[var(--ink-3)]">本地存储占用</div>
            <div className="mt-1 font-mono text-lg font-medium text-[var(--ink-1)] tabular-nums">
              {storageKB} KB
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-[var(--border)] px-6 py-2">
          <button
            onClick={() => setTab("credits")}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
              tab === "credits" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
            }`}
          >
            <Flame className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>算力明细</span>
          </button>
          <button
            onClick={() => setTab("storage")}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors ${
              tab === "storage" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
            }`}
          >
            <HardDrive className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>存储管理</span>
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {notice && (
            <div className="rounded-lg border border-[var(--up)]/30 bg-[var(--up)]/10 px-3.5 py-2 text-xs text-[var(--up)]">
              {notice}
            </div>
          )}

          {tab === "credits" ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4">
                <div>
                  <div className="text-xs font-medium text-[var(--ink-1)]">本地模拟算力配额</div>
                  <div className="mt-0.5 text-[11px] text-[var(--ink-3)]">
                    LuminaFlow 为本地优先架构，接入自有 API Key 后无平台抽佣；模拟额度仅用于流程演练
                  </div>
                </div>
                <button
                  onClick={() => {
                    topUpDemoCredits(500);
                    setNotice("已补充 +500 本地模拟算力额度");
                  }}
                  className="flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--on-accent)] hover:bg-white"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>补充 500</span>
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[var(--ink-2)]">近期变动明细</div>
                {creditHistory.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--ink-3)]">暂无明细记录</div>
                ) : (
                  creditHistory.slice(0, 20).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <div className="text-[var(--ink-1)]">{tx.title}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
                          {new Date(tx.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className={tx.delta >= 0 ? "text-[var(--up)]" : "text-[var(--ink-1)]"}>
                          {tx.delta >= 0 ? `+${tx.delta}` : tx.delta}
                        </div>
                        <div className="text-[11px] text-[var(--ink-3)]">余额 {tx.balanceAfter}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 font-medium text-[var(--ink-1)]">
                    <Database className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                    浏览器本地持久化配额
                  </span>
                  <span className="font-mono text-[var(--ink-2)] tabular-nums">
                    {storageKB} KB / 5120 KB ({storagePercent}%)
                  </span>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[var(--page)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200"
                    style={{ width: `${Math.max(2, storagePercent)}%` }}
                  />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
                  <div>商品档案：{products.filter((p) => !p.deleted).length}</div>
                  <div>素材入库：{assets.filter((a) => !a.deleted).length}</div>
                  <div>回收站项：{trashCount}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                  onClick={handleExportBackup}
                  className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] px-4 py-3 text-xs font-medium text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                >
                  <Download className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                  <span>导出工作区备份</span>
                </button>
                <input
                  ref={importRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImportBackup}
                  className="hidden"
                />
                <button
                  onClick={() => importRef.current?.click()}
                  className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] px-4 py-3 text-xs font-medium text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                >
                  <Upload className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                  <span>导入备份恢复</span>
                </button>
                <button
                  disabled={trashCount === 0}
                  onClick={() => {
                    emptyRecycleBin();
                    setNotice("已彻底清空回收站，释放本地存储空间");
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] px-4 py-3 text-xs font-medium text-[var(--down)] hover:bg-[var(--panel-3)] disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                  <span>清空回收站 ({trashCount})</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
