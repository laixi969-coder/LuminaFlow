"use client";

import { activity, workspaceHeaders } from "@/lib/operations/activity";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  CalendarClock,
  BookOpen,
  Building2,
  Compass,
  Flame,
  FolderKanban,
  LayoutGrid,
  ListChecks,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  SlidersHorizontal,
  Terminal,
  User,
  Workflow,
  X,
} from "lucide-react";
import { hasStudioStorageError } from "@/store/studioStorage";
import { useStudioStore } from "@/store/useStudioStore";
import { ApiConfigModal } from "@/components/modals/ApiConfigModal";
import { SkillMarketplaceModal } from "@/components/modals/SkillMarketplaceModal";
import { TasksDrawer } from "@/components/modals/TasksDrawer";
import { DashboardModal } from "@/components/modals/DashboardModal";
import { NotificationsPopover } from "@/components/modals/NotificationsPopover";
import { AccountModal } from "@/components/modals/AccountModal";
import { CommandPalette } from "@/components/modals/CommandPalette";
import { CommissionClock } from "@/components/skills/CommissionClock";
import { ToastHost } from "@/components/shell/ToastHost";

interface AppShellProps {
  children: React.ReactNode;
  hideSidebar?: boolean;
  fullBleed?: boolean;
}

function BrandMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M2.5 6.5V2.5H6.5" stroke="var(--ink-1)" strokeWidth="1.6" strokeLinecap="square" />
      <path d="M13.5 2.5H17.5V6.5" stroke="var(--ink-1)" strokeWidth="1.6" strokeLinecap="square" />
      <path d="M2.5 13.5V17.5H6.5" stroke="var(--ink-1)" strokeWidth="1.6" strokeLinecap="square" />
      <path d="M13.5 17.5H17.5V13.5" stroke="var(--ink-1)" strokeWidth="1.6" strokeLinecap="square" />
      <circle cx="10" cy="10" r="2.6" fill="var(--accent)" />
    </svg>
  );
}

export function AppShell({ children, hideSidebar = false, fullBleed = false }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    credits,
    projects,
    tasks,
    notifications,
    apiConfig,
    setApiModalOpen,
    setTasksDrawerOpen,
    setDashboardModalOpen,
    setNotificationsOpen,
    setAccountModalOpen,
    setCommandPaletteOpen,
    createProject,
  } = useStudioStore();

  const [ready,setReady]=useState(false);
  const [storageError,setStorageError]=useState(false);
  useEffect(()=>{
    const unsubscribe=useStudioStore.persist.onFinishHydration(()=>setReady(true));
    setReady(useStudioStore.persist.hasHydrated());
    setStorageError(hasStudioStorageError());
    const failed=()=>setStorageError(true);
    window.addEventListener("luminaflow-storage-error",failed);
    return ()=>{unsubscribe();window.removeEventListener("luminaflow-storage-error",failed);};
  },[]);
  const [serverLive,setServerLive]=useState(false);
  useEffect(() => {
    if (ready) activity("visit", pathname.split("/")[1] || "home", undefined, useStudioStore.getState().activeTeamId);
  }, [ready, pathname]);
  useEffect(()=>{
    if (!ready) return;
    const controller=new AbortController();
    fetch("/api/env-status",{signal:controller.signal,headers:workspaceHeaders(useStudioStore.getState().activeTeamId)}).then(r=>r.ok?r.json():null).then(s=>{
      if(s && !controller.signal.aborted)setServerLive(Boolean(s.llmConfigured||s.imageConfigured||s.videoConfigured));
    }).catch(()=>{});
    return ()=>controller.abort();
  },[ready]);
  const activeProjects = projects.filter((p) => !p.deleted).slice(0, 8);
  const runningTasks = tasks.filter((t) => t.status === "running" || t.status === "queued").length;
  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const hasLiveApi = Boolean(
    serverLive || apiConfig.llmApiKey ||
      apiConfig.imageApiKey ||
      apiConfig.videoApiKey ||
      apiConfig.imageProtocol === "comfyui" ||
      apiConfig.videoProtocol === "comfyui"
  );

  const handleNewCanvas = () => {
    const p = createProject();
    setMobileNavOpen(false);
    router.push(`/canvas/${p.id}`);
  };

  const navItems = [
    { href: "/", label: "主页", icon: Terminal },
    { href: "/workspace", label: "工作台", icon: FolderKanban },
  ];

  const createItems = [
    { href: "/skills", label: "技能工作台", icon: SlidersHorizontal },
    { href: "/commissions", label: "设计委托", icon: CalendarClock },
    { href: "/templates", label: "爆款模板", icon: Compass },
    { href: "/apps", label: "应用市场", icon: LayoutGrid },
    { href: "/learn", label: "学习中心", icon: BookOpen },
  ];

  const renderNavLinks = (collapsed: boolean) => (
    <>
      <div className="space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileNavOpen(false)}
              className={`relative flex h-9 items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 text-[13.5px] transition-colors duration-150 ${
                active
                  ? "bg-[var(--panel-2)] font-medium text-[var(--ink-1)] shadow-[inset_0_1px_0_rgba(238,240,246,0.06)]"
                  : "text-[var(--ink-2)] hover:bg-[var(--bg)] hover:text-[var(--ink-1)]"
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-[var(--accent)]"
                />
              )}
              <Icon
                className={`h-4 w-4 shrink-0 ${active ? "text-[var(--accent)]" : "text-[var(--ink-3)]"}`}
                strokeWidth={1.6}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </div>

      <div className="mt-6 space-y-0.5">
        {!collapsed && (
          <div className="mb-2 px-2.5 text-[11px] font-medium tracking-wide text-[var(--ink-3)]">
            创作
          </div>
        )}
        {createItems.map((item) => {
          const Icon = item.icon;
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileNavOpen(false)}
              className={`relative flex h-9 items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 text-[13.5px] transition-colors duration-150 ${
                active
                  ? "bg-[var(--panel-2)] font-medium text-[var(--ink-1)] shadow-[inset_0_1px_0_rgba(238,240,246,0.06)]"
                  : "text-[var(--ink-2)] hover:bg-[var(--bg)] hover:text-[var(--ink-1)]"
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-[var(--accent)]"
                />
              )}
              <Icon
                className={`h-4 w-4 shrink-0 ${active ? "text-[var(--accent)]" : "text-[var(--ink-3)]"}`}
                strokeWidth={1.6}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}

      </div>

      <div className="mt-6 space-y-0.5">
        <div className="mb-2 flex items-center justify-between px-2.5">
          {!collapsed && (
            <span className="text-[11px] font-medium tracking-wide text-[var(--ink-3)]">画布</span>
          )}
          <button
            onClick={handleNewCanvas}
            title="新建画布"
            aria-label="新建画布"
            className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-3)] transition-colors hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
        {activeProjects.map((proj) => {
          const active = pathname === `/canvas/${proj.id}`;
          return (
            <Link
              key={proj.id}
              href={`/canvas/${proj.id}`}
              onClick={() => setMobileNavOpen(false)}
              className={`relative flex h-9 items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 text-[13px] transition-colors duration-150 ${
                active
                  ? "bg-[var(--panel-2)] font-medium text-[var(--ink-1)]"
                  : "text-[var(--ink-2)] hover:bg-[var(--bg)] hover:text-[var(--ink-1)]"
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-[var(--accent)]"
                />
              )}
              <Workflow
                className={`h-4 w-4 shrink-0 ${active ? "text-[var(--accent)]" : "text-[var(--ink-3)]"}`}
                strokeWidth={1.5}
              />
              {!collapsed && <span className="truncate">{proj.name}</span>}
            </Link>
          );
        })}
      </div>
    </>
  );

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[var(--page)] text-[var(--ink-1)]">
      {/* WCAG 2.4.1 Skip to content */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-lg focus:bg-[var(--accent)] focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--on-accent)]"
      >
        跳至主内容
      </a>

      {/* Desktop Sidebar */}
      {!hideSidebar && (
        <aside
          className={`hidden shrink-0 flex-col border-r border-[var(--border)] bg-[var(--rail)] transition-[width] duration-200 ease-[var(--ease-out)] md:flex ${
            sidebarCollapsed ? "w-16" : "w-60"
          }`}
        >
          <div className="flex h-14 items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2.5 overflow-hidden whitespace-nowrap">
              <BrandMark />
              {!sidebarCollapsed && (
                <span className="truncate text-[15px] font-semibold tracking-tight text-[var(--ink-1)]">
                  LuminaFlow
                </span>
              )}
            </Link>
            <button
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              title={sidebarCollapsed ? "展开导航" : "收起导航"}
              aria-label={sidebarCollapsed ? "展开导航" : "收起导航"}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-3)] transition-colors hover:bg-[var(--bg)] hover:text-[var(--ink-1)]"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <PanelLeftClose className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
          </div>

          <nav aria-label="主导航" className="flex-1 overflow-y-auto px-3 py-2">
            {renderNavLinks(sidebarCollapsed)}
          </nav>

          <div className="border-t border-[var(--border)] p-3">
            <button
              onClick={() => setApiModalOpen(true)}
              className="flex h-9 w-full items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--panel-2)]"
            >
              <span className="flex items-center gap-2 truncate">
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    hasLiveApi ? "bg-[var(--up)]" : "bg-[var(--ink-3)]"
                  }`}
                />
                {!sidebarCollapsed && (
                  <span className="truncate text-[var(--ink-2)]">
                    {hasLiveApi ? "接口已连接" : "本地预览模式"}
                  </span>
                )}
              </span>
              {!sidebarCollapsed && (
                <span className="font-mono text-[11px] text-[var(--ink-3)]">API</span>
              )}
            </button>
          </div>
        </aside>
      )}

      {/* Mobile Drawer Sidebar */}
      {!hideSidebar && mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-50 flex bg-black/70 backdrop-blur-xs md:hidden"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="lf-enter flex h-full w-64 flex-col border-r border-[var(--border-strong)] bg-[var(--rail)]"
          >
            <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-4">
              <Link
                href="/"
                onClick={() => setMobileNavOpen(false)}
                className="flex items-center gap-2.5"
              >
                <BrandMark />
                <span className="text-[15px] font-semibold tracking-tight text-[var(--ink-1)]">
                  LuminaFlow
                </span>
              </Link>
              <button
                onClick={() => setMobileNavOpen(false)}
                aria-label="关闭菜单"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-2)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav aria-label="移动端主导航" className="flex-1 overflow-y-auto px-3 py-3">
              {renderNavLinks(false)}
            </nav>
            <div className="border-t border-[var(--border)] p-3">
              <button
                onClick={() => {
                  setMobileNavOpen(false);
                  setApiModalOpen(true);
                }}
                className="flex h-9 w-full items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--ink-2)] hover:text-[var(--ink-1)]"
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      hasLiveApi ? "bg-[var(--up)]" : "bg-[var(--ink-3)]"
                    }`}
                  />
                  <span>{hasLiveApi ? "已接入实调 API" : "本地预览模式"}</span>
                </span>
                <span className="font-mono text-[11px] text-[var(--accent)]">API 配置</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {!fullBleed && (
          <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--rail)]/85 px-4 backdrop-blur-md sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              {!hideSidebar && (
                <button
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="打开导航菜单"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--ink-2)] md:hidden"
                >
                  <Menu className="h-4 w-4" />
                </button>
              )}
              {hideSidebar && (
                <Link href="/" className="flex items-center gap-2.5 whitespace-nowrap">
                  <BrandMark />
                  <span className="text-[15px] font-semibold tracking-tight text-[var(--ink-1)]">
                    LuminaFlow
                  </span>
                </Link>
              )}

              {/* Global Cmd+K Quick Launcher */}
              <button
                onClick={() => setCommandPaletteOpen(true)}
                className="hidden h-9 items-center gap-2.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--ink-3)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-2)] lg:flex"
              >
                <Search className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>快速跳转应用、画布或教程</span>
                <span className="ml-2 flex items-center gap-0.5">
                  <span className="lf-kbd">⌘</span>
                  <span className="lf-kbd">K</span>
                </span>
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Link
                href="/enterprise"
                className={`hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs transition-colors lg:flex ${
                  pathname === "/enterprise"
                    ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-2)] hover:border-[var(--border-strong)] hover:text-[var(--ink-1)]"
                }`}
              >
                <Building2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>定制服务</span>
              </Link>

              <button
                onClick={() => setApiModalOpen(true)}
                className="hidden h-9 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--ink-1)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--panel-2)] sm:flex"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    hasLiveApi ? "bg-[var(--up)]" : "bg-[var(--ink-3)]"
                  }`}
                />
                <span>API 配置</span>
                <span className="hidden font-mono text-[11px] text-[var(--ink-3)] md:inline">
                  {hasLiveApi ? "Live" : "Demo"}
                </span>
              </button>

              <button
                onClick={() => setDashboardModalOpen(true)}
                title="仪表盘 · 算力与存储管理"
                className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-xs text-[var(--ink-2)] tabular-nums transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--panel-2)]"
              >
                <Flame className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.6} />
                <span className="text-[var(--ink-1)]">{credits}</span>
              </button>

              <button
                onClick={() => setTasksDrawerOpen(true)}
                title="生成任务队列"
                className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--ink-2)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
              >
                <ListChecks className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                <span className="hidden sm:inline">生成任务</span>
                {runningTasks > 0 && (
                  <span className="flex items-center gap-1 font-mono text-xs font-semibold text-[var(--accent)] tabular-nums">
                    <span className="lf-live-dot h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                    {runningTasks}
                  </span>
                )}
              </button>

              <button
                onClick={() => setNotificationsOpen(true)}
                title="消息中心"
                aria-label="消息中心"
                className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--ink-2)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
              >
                <Bell className="h-4 w-4" strokeWidth={1.5} />
                {unreadNotifs > 0 && (
                  <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                )}
              </button>

              <button
                onClick={() => setAccountModalOpen(true)}
                title="账户与团队"
                aria-label="账户与团队"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--ink-2)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
              >
                <User className="h-4 w-4" strokeWidth={1.5} />
              </button>

              <button
                onClick={handleNewCanvas}
                className="lf-btn-primary flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-xs"
              >
                <Plus className="h-4 w-4" strokeWidth={2} />
                <span className="hidden sm:inline">新建画布</span>
              </button>
            </div>
          </header>
        )}

        <main
          id="main-content"
          className={`min-h-0 flex-1 ${fullBleed ? "overflow-hidden" : "overflow-y-auto"}`}
        >
          {storageError&&<p role="alert" className="bg-[var(--bg)] p-2 text-sm text-[var(--down)]">{ready?"设备未能保存最新修改，请先导出工作区备份，再清理浏览器存储空间。":"读取本地工作区失败，请检查浏览器存储后重新加载。"}</p>}
          {ready?children:<div className="p-6 text-sm text-[var(--ink-3)]">{storageError?<button className="studio-secondary" onClick={()=>window.location.reload()}>重新加载</button>:"正在读取本地工作区…"}</div>}
        </main>
      </div>

      {/* Global Modals, Command Palette & Live Toast */}
      <ApiConfigModal />
      <SkillMarketplaceModal />
      <TasksDrawer />
      <DashboardModal />
      <NotificationsPopover />
      <AccountModal />
      <CommandPalette />
      <CommissionClock />
      <ToastHost />
    </div>
  );
}
