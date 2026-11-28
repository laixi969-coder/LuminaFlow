"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Compass,
  FolderKanban,
  LayoutGrid,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Workflow,
  X,
} from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";
import { AI_APPS } from "@/data/apps";
import { TUTORIALS } from "@/data/tutorials";

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  run: () => void;
}

export function CommandPalette() {
  const router = useRouter();
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    projects,
    createProject,
    setApiModalOpen,
    setSkillModalOpen,
    setDashboardModalOpen,
  } = useStudioStore();

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen(!useStudioStore.getState().commandPaletteOpen);
      } else if (e.key === "Escape" && useStudioStore.getState().commandPaletteOpen) {
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setCommandPaletteOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const close = () => {
      setCommandPaletteOpen(false);
      setQuery("");
    };
    const list: CommandItem[] = [
      {
        id: "act-new-canvas",
        group: "快捷操作",
        label: "新建空白节点画布",
        hint: "立即进入无限画布创作",
        icon: Plus,
        run: () => {
          const p = createProject();
          close();
          router.push(`/canvas/${p.id}`);
        },
      },
      {
        id: "act-api",
        group: "快捷操作",
        label: "打开 API 适配层配置",
        hint: "可灵 / 即梦 / Fal.ai / 本地 ComfyUI",
        icon: Settings2,
        run: () => {
          close();
          setApiModalOpen(true);
        },
      },
      {
        id: "act-skills",
        group: "快捷操作",
        label: "浏览与新建技能目录",
        hint: "26 个内置视觉与电商 Skill",
        icon: SlidersHorizontal,
        run: () => {
          close();
          setSkillModalOpen(true);
        },
      },
      {
        id: "act-dash",
        group: "快捷操作",
        label: "仪表盘 · 算力与存储管理",
        hint: "查看算力明细或导出备份 JSON",
        icon: Compass,
        run: () => {
          close();
          setDashboardModalOpen(true);
        },
      },
      ...projects
        .filter((p) => !p.deleted)
        .slice(0, 6)
        .map((p) => ({
          id: `proj-${p.id}`,
          group: "画布项目",
          label: p.name,
          hint: `${p.nodes.length} 节点`,
          icon: Workflow,
          run: () => {
            close();
            router.push(`/canvas/${p.id}`);
          },
        })),
      ...AI_APPS.map((app) => ({
        id: `app-${app.slug}`,
        group: "垂直 AI 应用",
        label: app.name,
        hint: `${app.category} · ${app.tagline.slice(0, 26)}`,
        icon: LayoutGrid,
        run: () => {
          close();
          router.push(`/apps/${app.slug}`);
        },
      })),
      {
        id: "ws-products",
        group: "工作台分区",
        label: "工作台 · 商品档案与品牌套件",
        hint: "管理 SPU/SKU、素材与团队套件",
        icon: FolderKanban,
        run: () => {
          close();
          router.push("/workspace");
        },
      },
      ...TUTORIALS.slice(0, 5).map((tut) => ({
        id: `tut-${tut.id}`,
        group: "学习中心",
        label: tut.title,
        hint: `${tut.category} · ${tut.readMinutes} 分钟`,
        icon: BookOpen,
        run: () => {
          close();
          router.push(`/learn/${tut.id}`);
        },
      })),
    ];

    if (!query.trim()) return list.slice(0, 14);
    const q = query.toLowerCase();
    return list
      .filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          it.hint.toLowerCase().includes(q) ||
          it.group.toLowerCase().includes(q)
      )
      .slice(0, 16);
  }, [
    createProject,
    projects,
    query,
    router,
    setApiModalOpen,
    setCommandPaletteOpen,
    setDashboardModalOpen,
    setSkillModalOpen,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, commandPaletteOpen]);

  if (!commandPaletteOpen) return null;

  return (
    <div
      onClick={() => setCommandPaletteOpen(false)}
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="全局快捷命令面板"
        className="lf-enter w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] shadow-[var(--shadow-lg)]"
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIndex((i) => (i + 1) % Math.max(1, items.length));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIndex((i) => (i - 1 + Math.max(1, items.length)) % Math.max(1, items.length));
              } else if (e.key === "Enter" && items[selectedIndex]) {
                e.preventDefault();
                items[selectedIndex].run();
              }
            }}
            placeholder="搜索 18 个应用、画布项目、教程或快捷操作..."
            className="w-full bg-transparent text-sm text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none"
          />
          <button
            onClick={() => setCommandPaletteOpen(false)}
            aria-label="关闭命令面板"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-3)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--ink-3)]">
              未找到匹配项，试试输入“导演台”“灯光”“套图”或“画布”
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={item.run}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                    active
                      ? "bg-[var(--panel-2)] text-[var(--ink-1)]"
                      : "text-[var(--ink-2)] hover:bg-[var(--panel-2)]/60"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                        active
                          ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-3)]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[var(--ink-1)]">
                        {item.label}
                      </div>
                      <div className="truncate text-[11px] text-[var(--ink-3)]">{item.hint}</div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--page)] px-2 py-0.5 text-[10px] text-[var(--ink-3)]">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--rail)] px-4 py-2 text-[11px] text-[var(--ink-3)]">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="lf-kbd">↑</span>
              <span className="lf-kbd">↓</span> 导航
            </span>
            <span className="flex items-center gap-1">
              <span className="lf-kbd">↵</span> 打开
            </span>
          </div>
          <span className="flex items-center gap-1">
            <span className="lf-kbd">Esc</span> 关闭
          </span>
        </div>
      </div>
    </div>
  );
}
