"use client";

import React, { useEffect, useRef, useState } from "react";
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

import { flushStudioStorage, studioStorage, studioStorageKey } from "@/store/studioStorage";
import { exportWorkspaceBackup, previewWorkspaceBackup, restoreWorkspaceBackup } from "@/store/workspaceBackup";
import { downloadLocal } from "@/lib/download";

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
  } = useStudioStore();

  const [tab, setTab] = useState<"credits" | "storage">("credits");
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    name: string; raw: string; version: number; projects: number; assets: number; detached?: string[]; isolated?:string[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  const [storageBytes, setStorageBytes] = useState<number | null>(null);
  useEffect(() => {
    if (!dashboardModalOpen) return;
    let active = true;
    async function measure() {
      await flushStudioStorage();
      const snapshot = await studioStorage.getItem(studioStorageKey);
      if (active) setStorageBytes(new Blob([snapshot ?? ""]).size);
    }
    void measure().catch(() => { if (active) setStorageBytes(null); });
    return () => { active = false; };
  }, [dashboardModalOpen, projects, products, assets, tasks, brandKits]);

  if (!dashboardModalOpen) return null;

  const storageSize = storageBytes === null ? "—" : (storageBytes / 1024).toFixed(1) + " KB";
  const trashCount =
    projects.filter((p) => p.deleted).length +
    products.filter((p) => p.deleted).length +
    assets.filter((a) => a.deleted).length;

  const handleExportBackup = async () => {
    setBusy(true);
    try {
      const filename = `luminaflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const raw = exportWorkspaceBackup();
      const { detached,isolated } = await previewWorkspaceBackup(raw);
      downloadLocal(raw, filename, "application/json");
      if(isolated){setNotice("已保留原始备份，仅以下画布无法恢复："+isolated.join("、"));return}
      setNotice(detached ? `已导出。恢复时将隔离 ${detached.length} 份失效计划，保留原画布与素材。` :
        "备份已通过恢复预检，API 配置与密钥仅保留在本机。");
    } catch (error) {
      setNotice("备份未通过检查，请保留当前工作区。" + (error instanceof Error ? error.message : ""));
    } finally {
      setBusy(false);
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busy) return;
    setBusy(true);
    setPending(null);
    setNotice(null);
    try {
      const raw = await file.text();
      setPending({ name: file.name, raw, ...await previewWorkspaceBackup(raw) });
    } catch (error) {
      setNotice(error instanceof Error && !(error instanceof SyntaxError) ? error.message : "备份文件格式无效，请检查 JSON 文件");
    } finally {
      setBusy(false);
    }
  };

  const confirmRestore = async () => {
    if (!pending || busy) return;
    setBusy(true);
    try {
      await restoreWorkspaceBackup(pending.raw);
      setPending(null);
      setNotice("工作区已恢复，已保留本机 API 配置。");
    } catch (error) {
      setNotice(error instanceof Error && !(error instanceof SyntaxError) ? error.message : "备份文件格式无效，请检查 JSON 文件");
    } finally {
      setBusy(false);
    }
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
            disabled={busy}
            onClick={() => { setPending(null); setDashboardModalOpen(false); }}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 gap-3 border-b border-[var(--border)] bg-[var(--page)] px-6 py-4 sm:grid-cols-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-3">
            <div className="text-meta text-[var(--ink-3)]">剩余算力额度</div>
            <div className="mt-1 font-mono text-lg font-medium text-[var(--ink-1)] tabular-nums">
              {credits}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-3">
            <div className="text-meta text-[var(--ink-3)]">本地任务记录</div>
            <div className="mt-1 font-mono text-lg font-medium text-[var(--ink-1)] tabular-nums">
              {tasks.length}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-3">
            <div className="text-meta text-[var(--ink-3)]">画布 / 套件</div>
            <div className="mt-1 font-mono text-lg font-medium text-[var(--ink-1)] tabular-nums">
              {projects.filter((p) => !p.deleted).length} / {brandKits.length}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-3">
            <div className="text-meta text-[var(--ink-3)]">本地存储占用</div>
            <div className="mt-1 font-mono text-lg font-medium text-[var(--ink-1)] tabular-nums">
              {storageSize}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border)] px-6 py-2">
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
                  <div className="mt-0.5 text-meta text-[var(--ink-3)]">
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
                        <div className="mt-0.5 font-mono text-meta text-[var(--ink-3)] tabular-nums">
                          {new Date(tx.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className={tx.delta >= 0 ? "text-[var(--up)]" : "text-[var(--ink-1)]"}>
                          {tx.delta >= 0 ? `+${tx.delta}` : tx.delta}
                        </div>
                        <div className="text-meta text-[var(--ink-3)]">余额 {tx.balanceAfter}</div>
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
                    本地工作区快照
                  </span>
                  <span className="font-mono text-[var(--ink-2)] tabular-nums">
                    {storageSize}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-meta text-[var(--ink-3)] tabular-nums">
                  <div>商品档案：{products.filter((p) => !p.deleted).length}</div>
                  <div>素材入库：{assets.filter((a) => !a.deleted).length}</div>
                  <div>回收站项：{trashCount}</div>
                </div>
              </div>

              {pending && (
                <section aria-label="恢复前预览" className="space-y-3 rounded-xl border border-[var(--accent)] p-4 text-xs">
                  <h3 className="break-all text-sm font-medium">恢复前预览 · {pending.name}</h3>
                  <p>备份版本 v{pending.version} · {pending.projects} 个画布 · {pending.assets} 份素材（含回收站）</p>
                  {pending.isolated&&<p role="alert" className="break-words text-[var(--warn)]">以下损坏画布将跳过，请保留原始备份。{pending.isolated.join("、")}</p>}
                  {pending.detached && <p role="alert" className="break-words text-[var(--accent)]">
                    {pending.detached.length} 份计划的节点或连线已改变，将保留为自由画布并隔离旧计划。
                    {pending.detached.slice(0, 4).join("、")}{pending.detached.length > 4 ? "…" : ""}
                  </p>}
                  <p className="leading-5 text-[var(--ink-2)]">
                    将替换整个工作区，包括当前 {projects.length} 个画布、{assets.length} 份素材、任务记录、技能和团队。
                    本机 API 配置及密钥会保留。建议先导出现有备份。
                  </p>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button className="studio-secondary" disabled={busy} onClick={() => setPending(null)}>取消</button>
                    <button className="studio-secondary" disabled={busy} onClick={handleExportBackup}>先导出现有备份</button>
                    <button className="lf-btn-primary rounded-lg px-3 py-2" disabled={busy} onClick={confirmRestore}>
                      {busy ? "正在恢复…" : "确认替换并恢复"}
                    </button>
                  </div>
                </section>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                  onClick={handleExportBackup}
                  disabled={busy}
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
                  disabled={busy || !!pending}
                  onClick={() => importRef.current?.click()}
                  className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] px-4 py-3 text-xs font-medium text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                >
                  <Upload className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                  <span>导入备份恢复</span>
                </button>
                <button
                  disabled={busy || !!pending || trashCount === 0}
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
