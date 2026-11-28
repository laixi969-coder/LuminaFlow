"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Compass,
  FolderKanban,
  LayoutGrid,
  ListChecks,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  SlidersHorizontal,
  Terminal,
  Workflow,
} from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";
import { ApiConfigModal } from "@/components/modals/ApiConfigModal";
import { SkillMarketplaceModal } from "@/components/modals/SkillMarketplaceModal";
import { TasksDrawer } from "@/components/modals/TasksDrawer";

interface AppShellProps {
  children: React.ReactNode;
  hideSidebar?: boolean;
  fullBleed?: boolean;
}

function BrandMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[#ededed]"
    >
      <path d="M2 6V2H6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      <path d="M12 2H16V6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      <path d="M2 12V16H6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      <path d="M12 16H16V12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      <circle cx="9" cy="9" r="2.2" fill="currentColor" />
    </svg>
  );
}

export function AppShell({ children, hideSidebar = false, fullBleed = false }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    credits,
    projects,
    tasks,
    apiConfig,
    setApiModalOpen,
    setTasksDrawerOpen,
    setSkillModalOpen,
    createProject,
  } = useStudioStore();

  const activeProjects = projects.filter((p) => !p.deleted).slice(0, 8);
  const runningTasks = tasks.filter((t) => t.status === "running" || t.status === "queued").length;
  const hasLiveApi = Boolean(
    apiConfig.llmApiKey ||
      apiConfig.imageApiKey ||
      apiConfig.videoApiKey ||
      apiConfig.imageProtocol === "comfyui" ||
      apiConfig.videoProtocol === "comfyui"
  );

  const handleNewCanvas = () => {
    const p = createProject();
    router.push(`/canvas/${p.id}`);
  };

  const navItems = [
    { href: "/", label: "工作主页", icon: Terminal },
    { href: "/workspace", label: "工作台", icon: FolderKanban },
  ];

  const createItems = [
    { href: "/templates", label: "工作流模板", icon: Compass },
    { href: "/apps", label: "应用市场", icon: LayoutGrid },
  ];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#141415] text-[#ededed]">
      {!hideSidebar && (
        <aside
          className={`flex shrink-0 flex-col border-r border-white/[0.08] bg-[#0f0f10] transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            sidebarCollapsed ? "w-16" : "w-60"
          }`}
        >
          {/* Top Brand Row */}
          <div className="flex h-14 items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
              <BrandMark />
              {!sidebarCollapsed && (
                <span className="truncate text-[15px] font-medium tracking-tight text-[#ededed]">
                  LuminaFlow
                </span>
              )}
            </Link>
            <button
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              title={sidebarCollapsed ? "展开导航" : "收起导航"}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#85858b] transition-colors duration-150 hover:bg-[#19191b] hover:text-[#ededed] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#3b82f6]"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <PanelLeftClose className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
          </div>

          {/* Primary Navigation */}
          <nav className="flex-1 overflow-y-auto px-3 py-2">
            <div className="space-y-0.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[14px] font-normal transition-colors duration-150 ${
                      active
                        ? "bg-[#232325] font-medium text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "text-[#a1a1a6] hover:bg-[#19191b] hover:text-[#ededed]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#85858b]" strokeWidth={1.5} />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>

            <div className="mt-6 space-y-0.5">
              {!sidebarCollapsed && (
                <div className="mb-2 px-2.5 text-xs font-normal text-[#85858b]">创作工具</div>
              )}
              {createItems.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[14px] font-normal transition-colors duration-150 ${
                      active
                        ? "bg-[#232325] font-medium text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "text-[#a1a1a6] hover:bg-[#19191b] hover:text-[#ededed]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#85858b]" strokeWidth={1.5} />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
              <button
                onClick={() => setSkillModalOpen(true)}
                className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[14px] font-normal text-[#a1a1a6] transition-colors duration-150 hover:bg-[#19191b] hover:text-[#ededed]"
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#85858b]" strokeWidth={1.5} />
                {!sidebarCollapsed && <span className="truncate">技能目录</span>}
              </button>
            </div>

            {/* Canvas Projects */}
            <div className="mt-6 space-y-0.5">
              <div className="mb-2 flex items-center justify-between px-2.5">
                {!sidebarCollapsed && (
                  <span className="text-xs font-normal text-[#85858b]">画布项目</span>
                )}
                <button
                  onClick={handleNewCanvas}
                  title="新建画布"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-[#85858b] transition-colors duration-150 hover:bg-[#232325] hover:text-[#ededed]"
                >
                  <Plus className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
              {activeProjects.map((proj) => {
                const active = pathname === `/canvas/${proj.id}`;
                return (
                  <Link
                    key={proj.id}
                    href={`/canvas/${proj.id}`}
                    className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors duration-150 ${
                      active
                        ? "bg-[#232325] font-medium text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "text-[#a1a1a6] hover:bg-[#19191b] hover:text-[#ededed]"
                    }`}
                  >
                    <Workflow className="h-4 w-4 shrink-0 text-[#85858b]" strokeWidth={1.5} />
                    {!sidebarCollapsed && <span className="truncate">{proj.name}</span>}
                  </Link>
                );
              })}
            </div>
          </nav>

          {/* Provider Status Footer */}
          <div className="border-t border-white/[0.08] p-3">
            <button
              onClick={() => setApiModalOpen(true)}
              className="flex h-9 w-full items-center justify-between rounded-lg border border-white/[0.08] bg-[#19191b] px-2.5 text-xs transition-colors duration-150 hover:bg-[#232325]"
            >
              <span className="flex items-center gap-2 truncate">
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    hasLiveApi ? "bg-[#4cc38a]" : "bg-[#85858b]"
                  }`}
                />
                {!sidebarCollapsed && (
                  <span className="truncate text-[#a1a1a6]">
                    {hasLiveApi ? "接口已连接" : "本地预览模式"}
                  </span>
                )}
              </span>
              {!sidebarCollapsed && (
                <span className="font-mono text-[11px] text-[#85858b]">API</span>
              )}
            </button>
          </div>
        </aside>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {!fullBleed && (
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#141415] px-6">
            <div className="flex items-center gap-3">
              {hideSidebar && (
                <Link href="/" className="flex items-center gap-2.5">
                  <BrandMark />
                  <span className="text-[15px] font-medium text-[#ededed]">LuminaFlow</span>
                </Link>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setApiModalOpen(true)}
                className="flex h-9 items-center gap-2 rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-[13px] font-normal text-[#ededed] transition-colors duration-150 hover:bg-[#232325]"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    hasLiveApi ? "bg-[#4cc38a]" : "bg-[#85858b]"
                  }`}
                />
                <span>API 配置</span>
                <span className="font-mono text-xs text-[#85858b]">
                  {hasLiveApi ? "Live" : "Demo"}
                </span>
              </button>

              <button
                onClick={() => setTasksDrawerOpen(true)}
                className="flex h-9 items-center gap-2 rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-[13px] text-[#a1a1a6] transition-colors duration-150 hover:bg-[#232325] hover:text-[#ededed]"
              >
                <ListChecks className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
                <span>任务队列</span>
                {runningTasks > 0 && (
                  <span className="font-mono text-xs font-medium text-[#3b82f6] tabular-nums">
                    {runningTasks}
                  </span>
                )}
              </button>

              <div
                title="本地模拟算力配额"
                className="flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#19191b] px-3 font-mono text-xs text-[#a1a1a6] tabular-nums"
              >
                <span>额度</span>
                <span className="text-[#ededed]">{credits}</span>
              </div>

              <button
                onClick={handleNewCanvas}
                className="flex h-9 items-center gap-1.5 rounded-lg bg-[#ededed] px-3.5 text-[13px] font-medium text-[#111112] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition-colors duration-150 hover:bg-white active:scale-[0.98]"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                <span>新建画布</span>
              </button>
            </div>
          </header>
        )}

        <main className={`min-h-0 flex-1 ${fullBleed ? "overflow-hidden" : "overflow-y-auto"}`}>
          {children}
        </main>
      </div>

      {/* Global Modals */}
      <ApiConfigModal />
      <SkillMarketplaceModal />
      <TasksDrawer />
    </div>
  );
}
