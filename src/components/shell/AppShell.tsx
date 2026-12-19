"use client";
import { projectTitle } from "@/lib/director/delivery";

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
import { useDirectorSessions, pauseDirector } from "@/store/directorSessions";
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
  const sessions = useDirectorSessions();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const menuButton = React.useRef<HTMLButtonElement>(null);
  const drawer = React.useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = drawer.current;
    if (!mobileNavOpen || !dialog) return;
    dialog.showModal();
    const desktop = window.matchMedia("(min-width: 48rem)");
    const dismiss = () => { if (desktop.matches) setMobileNavOpen(false); };
    desktop.addEventListener("change", dismiss);
    return () => {
      desktop.removeEventListener("change", dismiss);
      dialog.close();
      menuButton.current?.focus();
    };
  }, [mobileNavOpen]);

  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    credits,
    projects,
    activeTeamId,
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
  const activeProjects = projects.filter((p) => !p.deleted && (p.teamId ?? "team-personal") === activeTeamId).slice(0, 8);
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
    { href: "/about", label: "了解 LuminaFlow", icon: Building2 },
  ];

  const renderNavLinks = (collapsed: boolean) => {
    const link = ({ href, label, icon: Icon }: (typeof navItems)[number]) => {
      const active = pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
      return (
        <Link
          key={href}
          href={href}
          aria-label={label}
          title={label}
          aria-current={active ? "page" : undefined}
          onClick={() => setMobileNavOpen(false)}
          className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors md:min-h-10 ${
            active
              ? "bg-[var(--panel-2)] font-semibold text-[var(--ink-1)]"
              : "text-[var(--ink-2)] hover:bg-[var(--bg)] hover:text-[var(--ink-1)]"
          } ${collapsed ? "justify-center" : ""}`}
        >
          <Icon
            size={18}
            className={active ? "text-[var(--accent)]" : "text-[var(--ink-3)]"}
            strokeWidth={active ? 2 : 1.7}
          />
          {!collapsed && <span className="truncate">{label}</span>}
        </Link>
      );
    };
    return (
      <>
        <div className="space-y-1">{navItems.map(link)}</div>
        <div className="mt-5 space-y-1">
          {!collapsed && <div className="mb-2 px-3 text-meta font-medium text-[var(--ink-3)]">创作</div>}
          {createItems.map(link)}
        </div>
        <div className="mt-5 space-y-1 border-t border-[var(--border)] pt-4">
          <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between pl-3 pr-1"}`}>
            {!collapsed && <span className="text-meta font-medium text-[var(--ink-3)]">画布</span>}
            <button
              onClick={handleNewCanvas}
              title="新建画布"
              aria-label="新建画布"
              className="grid size-8 place-items-center rounded-lg text-[var(--ink-2)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
            >
              <Plus size={17} />
            </button>
          </div>
          {activeProjects.map((project) =>
            link({ href: "/canvas/" + project.id, label: projectTitle(project), icon: Workflow })
          )}
        </div>
      </>
    );
  };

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
            sidebarCollapsed ? "w-[4.5rem]" : "w-56 xl:w-60"
          }`}
        >
          <div className={`flex h-16 shrink-0 items-center px-4 ${sidebarCollapsed ? "justify-center" : "justify-between"}`}>
            {!sidebarCollapsed && (
              <Link href="/" className="flex items-center gap-2.5 overflow-hidden whitespace-nowrap">
                <BrandMark />
                <span className="truncate text-lg font-semibold tracking-tight">LuminaFlow</span>
              </Link>
            )}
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
              title={hasLiveApi ? "接口已连接 · API 配置" : "本地预览模式 · API 配置"}
              aria-label={hasLiveApi ? "接口已连接 · API 配置" : "本地预览模式 · API 配置"}
              className="flex h-10 w-full items-center justify-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--panel-2)]"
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
                <span className="font-mono text-meta text-[var(--ink-3)]">API</span>
              )}
            </button>
          </div>
        </aside>
      )}

      {/* Mobile Drawer Sidebar */}
      {!hideSidebar && mobileNavOpen && (
        <dialog
          ref={drawer}
          aria-label="主导航"
          onCancel={() => setMobileNavOpen(false)}
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent text-[var(--ink-1)] backdrop:bg-black/70"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="lf-enter flex h-full w-72 max-w-full flex-col border-r border-[var(--border-strong)] bg-[var(--rail)]"
          >
            <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-4">
              <Link
                href="/"
                onClick={() => setMobileNavOpen(false)}
                className="flex items-center gap-2.5"
              >
                <BrandMark />
                <span className="text-base font-semibold tracking-tight text-[var(--ink-1)]">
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
                <span className="font-mono text-meta text-[var(--accent)]">API 配置</span>
              </button>
            </div>
          </aside>
        </dialog>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {!fullBleed && (
          <header className="flex min-h-[3.75rem] shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--rail)] px-3 sm:min-h-16 sm:px-5">
            <div className="flex min-w-0 items-center gap-0 sm:gap-2.5">
              {!hideSidebar && (
                <button
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="打开导航菜单"
                  ref={menuButton}
                  aria-expanded={mobileNavOpen}
                  className="grid size-11 shrink-0 place-items-center rounded-lg text-[var(--ink-2)] md:hidden"
                >
                  <Menu className="h-4 w-4" />
                </button>
              )}
              {hideSidebar && (
                <Link href="/" aria-label="LuminaFlow 主页" className="flex items-center gap-2.5 whitespace-nowrap">
                  <BrandMark />
                  <span className="hidden text-lg font-semibold tracking-tight sm:inline">
                    LuminaFlow
                  </span>
                </Link>
              )}

              {/* Global Cmd+K Quick Launcher */}
              <button
                onClick={() => setCommandPaletteOpen(true)}
                aria-label="快速跳转应用、画布或教程"
                title="快速跳转应用、画布或教程"
                className="flex size-11 shrink-0 items-center justify-center gap-2.5 whitespace-nowrap rounded-lg text-xs text-[var(--ink-2)] transition-colors hover:bg-[var(--panel-2)] sm:size-10 xl:w-auto xl:border xl:border-[var(--border)] xl:bg-[var(--bg)] xl:px-3"
              >
                <Search size={17} strokeWidth={1.7} />
                <span className="hidden xl:inline">快速跳转应用、画布或教程</span>
                <span className="ml-2 hidden items-center gap-0.5 xl:flex">
                  <span className="lf-kbd">⌘</span>
                  <span className="lf-kbd">K</span>
                </span>
              </button>
            </div>

            <div className="lf-shell-actions flex shrink-0 items-center gap-0.5 lg:gap-2">
              <Link
                href="/enterprise"
                className={`hidden h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs transition-colors lg:flex ${
                  pathname === "/enterprise"
                    ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-2)] hover:border-[var(--border-strong)] hover:text-[var(--ink-1)]"
                }`}
              >
                <Building2 className="size-4" strokeWidth={1.5} />
                <span>定制服务</span>
              </Link>

              <button
                onClick={() => setApiModalOpen(true)}
                className="hidden h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--ink-1)] transition-colors hover:bg-[var(--panel-2)] sm:flex"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    hasLiveApi ? "bg-[var(--up)]" : "bg-[var(--ink-3)]"
                  }`}
                />
                <span>API 配置</span>
                <span className="hidden font-mono text-meta text-[var(--ink-3)] lg:inline">
                  {hasLiveApi ? "Live" : "Demo"}
                </span>
              </button>

              <button
                onClick={() => setDashboardModalOpen(true)}
                aria-label={`算力余额 ${credits}，打开仪表盘`}
                title="仪表盘 · 算力与存储管理"
                className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 sm:px-2.5 font-mono text-xs text-[var(--ink-2)] tabular-nums transition-colors hover:bg-[var(--panel-2)]"
              >
                <Flame className="size-4 text-[var(--accent)]" strokeWidth={1.6} />
                <span className="hidden max-w-14 truncate text-[var(--ink-1)] min-[24rem]:inline">{credits}</span>
              </button>

              <button
                onClick={() => setTasksDrawerOpen(true)}
                aria-label={runningTasks ? "生成任务 · " + runningTasks + " 项进行中" : "生成任务"}
                title="生成任务队列"
                className="relative flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 sm:px-2.5 text-xs text-[var(--ink-2)] transition-colors hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
              >
                <ListChecks className="size-[18px] text-[var(--ink-3)]" strokeWidth={1.5} />
                <span className="hidden lg:inline">生成任务</span>
                {runningTasks > 0 && (
                  <span className="flex items-center gap-1 font-mono text-xs font-semibold text-[var(--accent)] tabular-nums max-lg:absolute max-lg:right-1 max-lg:top-2">
                    <span className="lf-live-dot h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                    <span className="hidden lg:inline">{runningTasks}</span>
                  </span>
                )}
              </button>

              <button
                onClick={() => setNotificationsOpen(true)}
                title="消息中心"
                aria-label="消息中心"
                className="relative flex size-10 items-center justify-center rounded-lg text-[var(--ink-2)] transition-colors hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
              >
                <Bell className="size-[18px]" strokeWidth={1.5} />
                {unreadNotifs > 0 && (
                  <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                )}
              </button>

              <button
                onClick={() => setAccountModalOpen(true)}
                title="账户与团队"
                aria-label="账户与团队"
                className="flex size-10 items-center justify-center rounded-lg text-[var(--ink-2)] transition-colors hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
              >
                <User className="size-[18px]" strokeWidth={1.5} />
              </button>

              <button
                onClick={handleNewCanvas}
                aria-label="新建画布"
                className="studio-secondary ml-1 flex h-10 min-w-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-sm sm:px-3.5"
              >
                <Plus className="size-[18px]" strokeWidth={2} />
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
      <div className="fixed bottom-4 right-4 z-40 space-y-2">
        {Object.entries(sessions).map(([id,session])=>{
          if(!session.controller||pathname==="/canvas/"+id)return null;
          const p=useStudioStore.getState().projects.find(p=>p.id===id);
          return <div key={id} className="flex max-w-[90vw] items-center gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2 text-xs shadow-xl">
            <Link href={"/canvas/"+id} className="truncate text-[var(--accent)]">制作中 · {p?.name}</Link>
            <button className="studio-secondary shrink-0" onClick={()=>pauseDirector(id)}>暂停</button>
          </div>;
        })}
      </div>
      <AccountModal />
      <CommandPalette />
      <CommissionClock />
      <ToastHost />
    </div>
  );
}
