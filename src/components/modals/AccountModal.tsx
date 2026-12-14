"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Globe, Plus, Settings2, Users, X } from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";

export function AccountModal() {
  const {
    accountModalOpen,
    setAccountModalOpen,
    teams,
    activeTeamId,
    switchTeam,
    addTeam,
    locale,
    setLocale,
    setApiModalOpen,
    setDashboardModalOpen,
  } = useStudioStore();

  const [newTeamName, setNewTeamName] = useState("");
  const [creatingTeam, setCreatingTeam] = useState(false);

  const [pairing, setPairing] = useState<{ team: string; value: string } | null>(null);
  useEffect(() => {
    setPairing(null);
  }, [accountModalOpen, activeTeamId]);
  async function showWorkspaceCode() {
    try {
      const res = await fetch("/api/workspace-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ team: activeTeamId }),
      });
      const body = await res.json();
      setPairing({ team: activeTeamId, value: res.ok ? body.ref : body.error || "暂时无法取得识别码" });
    } catch {
      setPairing({ team: activeTeamId, value: "暂时无法取得识别码，请重试。" });
    }
  }
  if (!accountModalOpen) return null;

  const activeTeam = teams.find((t) => t.id === activeTeamId) || teams[0];

  const handleCreateTeam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    addTeam(newTeamName.trim(), "专业团队版");
    setNewTeamName("");
    setCreatingTeam(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)]">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--panel-3)] text-sm font-medium text-[var(--ink-1)]">
              创
            </div>
            <div>
              <div className="text-sm font-medium text-[var(--ink-1)]">本地创作者</div>
              <div className="text-meta text-[var(--ink-3)]">
                {activeTeam?.name} · {activeTeam?.plan}
              </div>
            </div>
          </div>
          <button
            aria-label="关闭账户与团队"
            onClick={() => setAccountModalOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="space-y-5 p-5">
          <div className="space-y-1 text-xs">
            <button onClick={showWorkspaceCode} className="text-[var(--accent)] hover:underline">
              显示当前工作区识别码
            </button>
            {pairing?.team === activeTeamId && (
              <div className="select-all font-mono" role="status">
                {pairing.value}
              </div>
            )}
          </div>
          {/* Team Switcher */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[var(--ink-2)]">
                <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
                切换工作团队
              </span>
              <button
                onClick={() => setCreatingTeam(!creatingTeam)}
                className="flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
              >
                <Plus className="h-3 w-3" /> 新建团队
              </button>
            </div>

            {creatingTeam && (
              <form onSubmit={handleCreateTeam} className="flex gap-2">
                <input
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="输入团队空间名称"
                  className="h-8 flex-1 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  className="h-8 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--on-accent)]"
                >
                  创建
                </button>
              </form>
            )}

            <div className="space-y-1.5">
              {teams.map((team) => (
                <button
                  key={team.id}
                  onClick={() => switchTeam(team.id)}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                    team.id === activeTeamId
                      ? "border-[var(--accent)] bg-[var(--panel-3)] text-[var(--ink-1)]"
                      : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                  }`}
                >
                  <div>
                    <div className="font-medium">{team.name}</div>
                    <div className="text-meta text-[var(--ink-3)]">
                      {team.plan} · {team.members.length} 位成员
                    </div>
                  </div>
                  {team.id === activeTeamId && <Check className="h-4 w-4 text-[var(--accent)]" />}
                </button>
              ))}
            </div>
          </div>

          {/* Locale Toggle */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-2)]">
              <Globe className="h-3.5 w-3.5" strokeWidth={1.5} />
              界面语言偏好
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "zh-CN", label: "简体中文" },
                  { id: "zh-TW", label: "繁體中文" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  onClick={() => setLocale(item.id)}
                  className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                    locale === item.id
                      ? "border-[var(--accent)] bg-[var(--panel-3)] text-[var(--ink-1)]"
                      : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-4 text-xs">
            <button
              onClick={() => {
                setAccountModalOpen(false);
                setApiModalOpen(true);
              }}
              className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
            >
              <Settings2 className="h-3.5 w-3.5 text-[var(--ink-3)]" />
              <span>API 通道设置</span>
            </button>
            <button
              onClick={() => {
                setAccountModalOpen(false);
                setDashboardModalOpen(true);
              }}
              className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
            >
              <span>算力与存储</span>
            </button>
            <Link
              href="/workspace?tab=brand-kits"
              onClick={() => setAccountModalOpen(false)}
              className="col-span-2 flex h-9 items-center justify-center rounded-lg bg-[var(--accent)] font-medium text-[var(--on-accent)] hover:bg-white"
            >
              前往工作台管理团队与品牌套件
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
