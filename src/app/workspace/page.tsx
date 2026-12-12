"use client";

import { BrandMemory } from "@/components/skills/BrandMemory";
import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  Copy,
  Download,
  Edit3,
  Image as ImageIcon,
  Inbox,
  LayoutGrid,
  List,
  Package,
  Palette,
  Plus,
  Puzzle,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { useStudioStore } from "@/store/useStudioStore";
import type { BrandKit, ProductItem, WorkflowTemplate } from "@/types/studio";

type WorkspaceTab =
  | "products"
  | "projects"
  | "tasks"
  | "workflows"
  | "assets"
  | "brand-kits"
  | "recycle";

const TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: "products", label: "商品" },
  { id: "projects", label: "画布" },
  { id: "tasks", label: "任务" },
  { id: "workflows", label: "工作流" },
  { id: "assets", label: "素材" },
  { id: "brand-kits", label: "品牌套件" },
  { id: "recycle", label: "回收站" },
];

function WorkspaceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const assetUploadRef = useRef<HTMLInputElement>(null);
  const prodImgRef = useRef<HTMLInputElement>(null);
  const wfImportRef = useRef<HTMLInputElement>(null);

  const {
    teams,
    activeTeamId,
    switchTeam,
    addTeam,
    addTeamMember,
    products,
    projects,
    tasks,
    savedWorkflows,
    assets,
    brandKits,
    activeBrandKitId,
    setActiveBrandKitId,
    addProduct,
    updateProduct,
    deleteProduct,
    restoreProduct,
    permanentlyDeleteProduct,
    createProject,
    duplicateProject,
    deleteProject,
    restoreProject,
    permanentlyDeleteProject,
    createProjectFromTemplate,
    addAsset,
    deleteAsset,
    restoreAsset,
    permanentlyDeleteAsset,
    emptyRecycleBin,
    addBrandKit,
    updateBrandKit,
    deleteBrandKit,
    deleteWorkflow,
    importWorkflow,
  } = useStudioStore();

  const initialTab = (searchParams.get("tab") as WorkspaceTab) || "products";
  const [tab, setTab] = useState<WorkspaceTab>(
    TABS.some((t) => t.id === initialTab) ? initialTab : "products"
  );
  useEffect(() => {
    const q = searchParams.get("tab") as WorkspaceTab | null;
    if (q && TABS.some((t) => t.id === q)) setTab(q);
  }, [searchParams]);

  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"card" | "list">("card");
  const [assetFilter, setAssetFilter] = useState<"all" | "image" | "video" | "character">("all");
  const [taskStatusFilter, setTaskStatusFilter] = useState<"all" | "running" | "succeeded" | "failed">("all");
  const [brandScopeTab, setBrandScopeTab] = useState<"all" | "team" | "personal">("all");
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Team Modals
  const [teamSwitcherOpen, setTeamSwitcherOpen] = useState(false);
  const [teamManageOpen, setTeamManageOpen] = useState(false);
  const [newTeamName, setNewTeamName] = useState("");
  const [newMemberName, setNewMemberName] = useState("");

  // Product Modal (Create & Edit)
  const [showProdModal, setShowProdModal] = useState(false);
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [prodName, setProdName] = useState("");
  const [prodSpu, setProdSpu] = useState("");
  const [prodSku, setProdSku] = useState("");
  const [prodCat, setProdCat] = useState("3C数码");
  const [prodSell, setProdSell] = useState("");
  const [prodImg, setProdImg] = useState<string | undefined>(undefined);

  // Brand Kit Modal (Create & Edit)
  const [showBrandModal, setShowBrandModal] = useState(false);
  const [editingBrandId, setEditingBrandId] = useState<string | null>(null);
  const [bkName, setBkName] = useState("");
  const [bkScope, setBkScope] = useState<"team" | "personal">("team");
  const [bkPrimary, setBkPrimary] = useState("#12151c");
  const [bkSecondary, setBkSecondary] = useState("#e5a03b");
  const [bkFont, setBkFont] = useState("HarmonyOS Sans SC");
  const [bkModel, setBkModel] = useState("");
  const [bkForbidden, setBkForbidden] = useState("");
  const [bkTone, setBkTone] = useState("克制精密 · 商业摄影");

  const activeTeam = teams.find((t) => t.id === activeTeamId) || teams[0];

  const activeProducts = products.filter(
    (p) =>
      !p.deleted &&
      (!search.trim() ||
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.spu.toLowerCase().includes(search.toLowerCase()) ||
        p.sku.toLowerCase().includes(search.toLowerCase()))
  );
  const activeProjects = projects.filter((p) => !p.deleted);
  const activeAssets = assets.filter(
    (a) => !a.deleted && (assetFilter === "all" || a.type === assetFilter)
  );
  const filteredTasks = tasks.filter(
    (t) => taskStatusFilter === "all" || t.status === taskStatusFilter
  );
  const filteredBrandKits = brandKits.filter(
    (bk) =>
      (brandScopeTab === "all" || bk.scope === brandScopeTab) &&
      (!search.trim() || bk.name.toLowerCase().includes(search.toLowerCase()))
  );
  const deletedProjects = projects.filter((p) => p.deleted);
  const deletedProducts = products.filter((p) => p.deleted);
  const deletedAssets = assets.filter((a) => a.deleted);
  const totalDeleted = deletedProjects.length + deletedProducts.length + deletedAssets.length;

  const openCreateProduct = () => {
    setEditingProdId(null);
    setProdName("");
    setProdSpu("");
    setProdSku("");
    setProdCat("3C数码");
    setProdSell("");
    setProdImg(undefined);
    setShowProdModal(true);
  };

  const openEditProduct = (p: ProductItem) => {
    setEditingProdId(p.id);
    setProdName(p.name);
    setProdSpu(p.spu);
    setProdSku(p.sku);
    setProdCat(p.category);
    setProdSell(p.sellingPoints);
    setProdImg(p.imageUrl);
    setShowProdModal(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) return;
    if (editingProdId) {
      updateProduct(editingProdId, {
        name: prodName.trim(),
        spu: prodSpu.trim() || "SPU-01",
        sku: prodSku.trim() || "SKU-01",
        category: prodCat,
        sellingPoints: prodSell.trim(),
        imageUrl: prodImg,
      });
    } else {
      addProduct({
        name: prodName.trim(),
        spu: prodSpu.trim() || `SPU-${Date.now().toString().slice(-4)}`,
        sku: prodSku.trim() || "SKU-01",
        category: prodCat,
        sellingPoints: prodSell.trim(),
        imageUrl: prodImg,
      });
    }
    setShowProdModal(false);
  };

  const openCreateBrand = () => {
    setEditingBrandId(null);
    setBkName("");
    setBkScope("team");
    setBkPrimary("#12151c");
    setBkSecondary("#e5a03b");
    setBkFont("HarmonyOS Sans SC");
    setBkModel("");
    setBkForbidden("");
    setBkTone("克制精密 · 商业摄影");
    setShowBrandModal(true);
  };

  const openEditBrand = (bk: BrandKit) => {
    setEditingBrandId(bk.id);
    setBkName(bk.name);
    setBkScope(bk.scope);
    setBkPrimary(bk.primaryColor);
    setBkSecondary(bk.secondaryColor);
    setBkFont(bk.fontFamily);
    setBkModel(bk.fixedModelName || "");
    setBkForbidden(bk.forbiddenRules);
    setBkTone(bk.toneOfVoice);
    setShowBrandModal(true);
  };

  const handleSaveBrand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bkName.trim()) return;
    if (editingBrandId) {
      updateBrandKit(editingBrandId, {
        name: bkName.trim(),
        scope: bkScope,
        primaryColor: bkPrimary,
        secondaryColor: bkSecondary,
        fontFamily: bkFont,
        fixedModelName: bkModel.trim() || undefined,
        forbiddenRules: bkForbidden.trim() || "无特殊禁忌",
        toneOfVoice: bkTone,
      });
    } else {
      const created = addBrandKit({
        name: bkName.trim(),
        scope: bkScope,
        primaryColor: bkPrimary,
        secondaryColor: bkSecondary,
        accentColor: "#eef0f6",
        fontFamily: bkFont,
        logoText: bkName.slice(0, 6).toUpperCase(),
        fixedModelName: bkModel.trim() || undefined,
        forbiddenRules: bkForbidden.trim() || "无特殊禁忌",
        toneOfVoice: bkTone,
      });
      setActiveBrandKitId(created.id);
    }
    setShowBrandModal(false);
  };

  const handleAssetUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      addAsset({
        name: file.name,
        type: file.type.startsWith("video/") ? "video" : "image",
        url: String(reader.result),
        source: "本地上传",
      });
    };
    reader.readAsDataURL(file);
  };

  const handleImportWorkflow = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as WorkflowTemplate;
        if (parsed && Array.isArray(parsed.nodes)) {
          importWorkflow({
            ...parsed,
            name: parsed.name || file.name.replace(/\.json$/i, ""),
            description: parsed.description || "导入的工作流",
            mediaType: parsed.mediaType || "image",
            format: parsed.format || "电商套图",
            industry: parsed.industry || "精选",
            accentGradient:
              parsed.accentGradient || "linear-gradient(135deg, #172554 0%, #1d4ed8 55%, #06b6d4 100%)",
            tag: parsed.tag || "导入工作流",
            edges: Array.isArray(parsed.edges) ? parsed.edges : [],
          });
        }
      } catch {
        // Ignore invalid JSON
      }
    };
    reader.readAsText(file);
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-[1360px] space-y-6 px-6 py-8 lg:px-8">
        {/* Team Header Bar */}
        <div className="lf-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
          <div className="flex items-center gap-3.5">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] text-sm font-semibold text-[var(--accent)]"
            >
              {activeTeam?.name.slice(0, 1) || "L"}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-medium text-[var(--ink-1)]">{activeTeam?.name}</h1>
                <span className="rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-2 py-0.5 text-[11px] text-[var(--ink-2)]">
                  {activeTeam?.plan}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-[var(--ink-3)]">
                <span>负责人：{activeTeam?.ownerName}</span>
                <span>·</span>
                <span className="font-mono tabular-nums">
                  {activeTeam?.members.length || 1} 位协作席位
                </span>
              </div>
            </div>
          </div>

          <div className="relative flex items-center gap-2">
            <button
              onClick={() => setTeamSwitcherOpen(!teamSwitcherOpen)}
              className="h-8 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--panel-3)]"
            >
              切换团队
            </button>
            <button
              onClick={() => setTeamManageOpen(true)}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--panel-3)]"
            >
              <Users className="h-3.5 w-3.5 text-[var(--ink-3)]" />
              <span>团队管理</span>
            </button>

            {teamSwitcherOpen && (
              <div className="absolute right-0 top-10 z-30 w-60 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-1.5 shadow-[var(--shadow-lg)]">
                {teams.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      switchTeam(t.id);
                      setTeamSwitcherOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-2)]"
                  >
                    <span className="truncate">{t.name}</span>
                    {t.id === activeTeamId && <Check className="h-3.5 w-3.5 text-[var(--accent)]" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 4-Tile KPI Stat Row */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            {
              id: "products" as const,
              label: "商品档案",
              value: products.filter((p) => !p.deleted).length,
              sub: "SPU / SKU 卖点库",
              icon: Package,
              tone: "accent" as const,
            },
            {
              id: "projects" as const,
              label: "画布项目",
              value: activeProjects.length,
              sub: `${activeProjects.reduce((acc, p) => acc + p.nodes.length, 0)} 个工作流节点`,
              icon: Workflow,
              tone: "auto" as const,
            },
            {
              id: "assets" as const,
              label: "入库素材",
              value: assets.filter((a) => !a.deleted).length,
              sub: "成图 / 视频 / 专属模特",
              icon: ImageIcon,
              tone: "up" as const,
            },
            {
              id: "brand-kits" as const,
              label: "品牌套件",
              value: brandKits.length,
              sub: activeBrandKitId ? "当前已启用规范" : "未锁定默认规范",
              icon: Palette,
              tone: "accent" as const,
            },
          ].map((stat) => {
            const Icon = stat.icon;
            const isSelected = tab === stat.id;
            const chipClass =
              stat.tone === "auto"
                ? "bg-[var(--auto-soft)] text-[var(--auto)]"
                : stat.tone === "up"
                  ? "bg-[var(--up-soft)] text-[var(--up)]"
                  : "bg-[var(--accent-soft)] text-[var(--accent)]";
            return (
              <button
                key={stat.id}
                onClick={() => {
                  setTab(stat.id);
                  router.replace(`/workspace?tab=${stat.id}`, { scroll: false });
                }}
                className={`lf-surface-interactive flex flex-col justify-between rounded-xl p-4 text-left ${
                  isSelected ? "border-[var(--accent)]/45 bg-[var(--panel-2)]" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--ink-2)]">{stat.label}</span>
                  <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${chipClass}`}>
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <span className="font-mono text-2xl font-semibold tracking-tight text-[var(--ink-1)] tabular-nums">
                    {stat.value}
                  </span>
                  <span className="truncate text-[11px] text-[var(--ink-3)]">{stat.sub}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* 7-Tab Navigation */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border)]">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTab(t.id);
                router.replace(`/workspace?tab=${t.id}`, { scroll: false });
              }}
              className={`shrink-0 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors ${
                tab === t.id
                  ? "border-[var(--accent)] text-[var(--ink-1)]"
                  : "border-transparent text-[var(--ink-3)] hover:text-[var(--ink-1)]"
              }`}
            >
              {t.label}
              {t.id === "recycle" && totalDeleted > 0 ? ` (${totalDeleted})` : ""}
            </button>
          ))}
        </div>

        {/* TAB 1: 商品 */}
        {tab === "products" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]"
                  strokeWidth={1.5}
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索名称 / SPU / SKU"
                  className="h-9 w-64 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] pl-9 pr-3 text-xs text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--page)] p-0.5">
                  <button
                    onClick={() => setViewMode("card")}
                    className={`rounded-md p-1.5 ${
                      viewMode === "card" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)]"
                    }`}
                  >
                    <LayoutGrid className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                  <button
                    onClick={() => setViewMode("list")}
                    className={`rounded-md p-1.5 ${
                      viewMode === "list" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)]"
                    }`}
                  >
                    <List className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                </div>
                <button
                  onClick={openCreateProduct}
                  className="flex h-9 items-center gap-1.5 rounded-lg lf-btn-primary px-3.5 text-xs"
                >
                  <Plus className="h-4 w-4" strokeWidth={1.75} />
                  <span>新建商品</span>
                </button>
              </div>
            </div>

            {activeProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg)]/60 px-6 py-14 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Package className="h-5 w-5" strokeWidth={1.6} />
                </div>
                <div className="mt-3 text-sm font-medium text-[var(--ink-1)]">
                  {search.trim() ? "没有匹配的商品档案" : "还没有建立商品档案"}
                </div>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--ink-3)]">
                  {search.trim()
                    ? "请尝试清空搜索词，或检查 SPU / SKU 编码。"
                    : "录入商品图与核心卖点后，可在 18 款应用与画布节点中一键调用。"}
                </p>
                <button
                  onClick={search.trim() ? () => setSearch("") : openCreateProduct}
                  className="lf-btn-primary mt-4 flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs"
                >
                  <Plus className="h-4 w-4" strokeWidth={1.75} />
                  <span>{search.trim() ? "清空筛选" : "新建首个商品档案"}</span>
                </button>
              </div>
            ) : (
              <div
                className={
                  viewMode === "card"
                    ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                    : "space-y-2.5"
                }
              >
                {activeProducts.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-5"
                  >
                    <div>
                      {p.imageUrl && viewMode === "card" && (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="mb-3 h-36 w-full rounded-lg border border-[var(--border)] object-cover"
                        />
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-medium text-[var(--ink-1)]">{p.name}</h3>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => openEditProduct(p)}
                            title="编辑商品"
                            className="text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                          >
                            <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </button>
                          <button
                            onClick={() => deleteProduct(p.id)}
                            title="移入回收站"
                            className="text-[var(--ink-3)] hover:text-[var(--down)]"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-2 font-mono text-[11px] text-[var(--ink-3)]">
                        <span>{p.category}</span>
                        <span>·</span>
                        <span>{p.spu}</span>
                        <span>·</span>
                        <span>{p.sku}</span>
                      </div>
                      <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-2)]">
                        {p.sellingPoints || "未填写核心卖点"}
                      </p>
                    </div>
                    <div className="mt-4 flex justify-between border-t border-[var(--border)] pt-3 text-xs">
                      <Link href={"/apps/ecommerce-kit?product="+encodeURIComponent(p.id)} className="text-[var(--ink-3)] hover:text-[var(--ink-1)]">
                        生成电商套图
                      </Link>
                      <button
                        onClick={() => {
                          const proj = createProject(`${p.name} · 视觉方案`, [
                            {
                              id: `n-prod-${Date.now()}`,
                              type: "studioNode",
                              position: { x: 100, y: 120 },
                              data: {
                                label: `${p.name} 卖点`,
                                nodeType: "text",
                                content: `商品：${p.name}（${p.spu}/${p.sku}）\n核心卖点：${p.sellingPoints}`,
                                status: "done",
                              },
                            },
                            {
                              id: `n-prod-img-${Date.now() + 1}`,
                              type: "studioNode",
                              position: { x: 480, y: 120 },
                              data: {
                                label: "商品主图节点",
                                nodeType: "image",
                                prompt: `${p.name}，${p.sellingPoints}，商业棚拍主图`,
                                model: "fal-ai/flux-2-pro",
                                aspectRatio: "3:4",
                                status: "idle",
                              },
                            },
                          ]);
                          router.push(`/canvas/${proj.id}`);
                        }}
                        className="text-[var(--ink-1)] hover:text-[var(--accent)]"
                      >
                        用此商品新建画布
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: 画布 */}
        {tab === "projects" && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                onClick={() => {
                  const p = createProject();
                  router.push(`/canvas/${p.id}`);
                }}
                className="flex h-9 items-center gap-1.5 rounded-lg lf-btn-primary px-3.5 text-xs"
              >
                <Plus className="h-4 w-4" /> 新建画布
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {activeProjects.map((proj) => (
                <div
                  key={proj.id}
                  className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-5 transition-colors hover:border-[var(--border-strong)]"
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <Link
                        href={`/canvas/${proj.id}`}
                        className="flex items-center gap-2 text-sm font-medium text-[var(--ink-1)] hover:text-white"
                      >
                        <Workflow className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                        <span>{proj.name}</span>
                      </Link>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => duplicateProject(proj.id)}
                          title="复制画布"
                          className="text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => deleteProject(proj.id)}
                          title="移入回收站"
                          className="text-[var(--ink-3)] hover:text-[var(--down)]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 font-mono text-xs text-[var(--ink-3)] tabular-nums">
                      {proj.nodes.length} 节点 · {proj.edges.length} 连线
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs text-[var(--ink-3)]">
                    <span className="font-mono tabular-nums">
                      {new Date(proj.updatedAt).toLocaleDateString()}
                    </span>
                    <Link href={`/canvas/${proj.id}`} className="text-[var(--ink-1)] hover:underline">
                      打开画布
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: 任务 */}
        {tab === "tasks" && (
          <div className="space-y-4">
            <div className="flex gap-1.5">
              {(
                [
                  { id: "all", label: `全部 (${tasks.length})` },
                  { id: "running", label: "进行中" },
                  { id: "succeeded", label: "已完成" },
                  { id: "failed", label: "失败" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setTaskStatusFilter(f.id)}
                  className={`h-8 rounded-lg px-3 text-xs ${
                    taskStatusFilter === f.id
                      ? "bg-[var(--panel-3)] font-medium text-[var(--ink-1)]"
                      : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {filteredTasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg)]/60 px-6 py-14 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--auto-soft)] text-[var(--auto)]">
                  <Sparkles className="h-5 w-5" strokeWidth={1.6} />
                </div>
                <div className="mt-3 text-sm font-medium text-[var(--ink-1)]">暂无生成任务记录</div>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--ink-3)]">
                  从首页对话、单应用工作台或无限画布提交渲染后，进度与成片会自动归档在此。
                </p>
                <Link
                  href="/apps"
                  className="lf-btn-primary mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs"
                >
                  <span>打开应用市场</span>
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredTasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4"
                  >
                    <div className="flex items-center gap-3.5">
                      {t.outputUrl && t.outputMediaType !== "video" && (
                        <button onClick={() => setLightboxUrl(t.outputUrl!)}>
                          <img
                            src={t.outputUrl}
                            alt={t.appName}
                            className="h-14 w-14 rounded-lg border border-[var(--border)] object-cover"
                          />
                        </button>
                      )}
                      <div>
                        <div className="flex items-center gap-2 text-sm font-medium text-[var(--ink-1)]">
                          <span>{t.appName}</span>
                          <span
                            className={`font-mono text-xs ${
                              t.status === "succeeded"
                                ? "text-[var(--up)]"
                                : t.status === "failed"
                                  ? "text-[var(--down)]"
                                  : "text-[var(--accent)]"
                            }`}
                          >
                            {t.status}
                          </span>
                          <span className="font-mono text-xs text-[var(--ink-3)]">
                            {t.providerLabel || t.providerMode}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-1 text-xs text-[var(--ink-2)]">{t.prompt}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {t.outputUrl && (
                        <a
                          href={t.outputUrl}
                          download={`${t.appSlug}.png`}
                          className="flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                        >
                          <Download className="h-3.5 w-3.5" /> 下载
                        </a>
                      )}
                      <div className="text-right font-mono text-xs text-[var(--ink-3)] tabular-nums">
                        <div>-{t.creditsUsed}</div>
                        <div>{new Date(t.createdAt).toLocaleTimeString()}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: 工作流 */}
        {tab === "workflows" && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <input
                ref={wfImportRef}
                type="file"
                accept="application/json"
                onChange={handleImportWorkflow}
                className="hidden"
              />
              <button
                onClick={() => wfImportRef.current?.click()}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3.5 text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
              >
                <Upload className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                <span>导入工作流 JSON</span>
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {savedWorkflows.map((wf) => (
                <div
                  key={wf.id}
                  className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-medium text-[var(--ink-1)]">{wf.name}</h3>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            const blob = new Blob([JSON.stringify(wf, null, 2)], {
                              type: "application/json",
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement("a");
                            a.href = url;
                            a.download = `${wf.name}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                          title="导出工作流 JSON"
                          className="text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => deleteWorkflow(wf.id)}
                          title="删除工作流"
                          className="text-[var(--ink-3)] hover:text-[var(--down)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-3)]">{wf.description}</p>
                    <div className="mt-2 font-mono text-xs text-[var(--ink-2)] tabular-nums">
                      {wf.nodes.length} 节点 · {wf.edges.length} 连线
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      const p = createProjectFromTemplate(wf);
                      router.push(`/canvas/${p.id}`);
                    }}
                    className="mt-4 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-3)] text-xs font-medium text-[var(--ink-1)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--on-accent)]"
                  >
                    从此工作流创建画布
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: 素材 */}
        {tab === "assets" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-1.5">
                {(
                  [
                    { id: "all", label: "全部" },
                    { id: "image", label: "图片" },
                    { id: "video", label: "视频" },
                    { id: "character", label: "专属模特" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setAssetFilter(f.id)}
                    className={`h-8 rounded-lg px-3 text-xs ${
                      assetFilter === f.id
                        ? "bg-[var(--panel-3)] font-medium text-[var(--ink-1)]"
                        : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <input
                ref={assetUploadRef}
                type="file"
                accept="image/*,video/*"
                onChange={handleAssetUpload}
                className="hidden"
              />
              <div className="flex flex-wrap gap-2">
                <Link href="/inspiration" className="studio-secondary"><Puzzle size={15} className="text-[var(--accent)]"/>灵感采集与风格 Skill</Link>
                <button
                  onClick={() => assetUploadRef.current?.click()}
                  className="flex h-9 items-center gap-1.5 rounded-lg lf-btn-primary px-3.5 text-xs"
                >
                  <Upload className="h-4 w-4" strokeWidth={1.75} />
                  <span>上传本地素材</span>
                </button>
              </div>
            </div>

            {activeAssets.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg)]/60 px-6 py-14 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--up-soft)] text-[var(--up)]">
                  <ImageIcon className="h-5 w-5" strokeWidth={1.6} />
                </div>
                <div className="mt-3 text-sm font-medium text-[var(--ink-1)]">素材库暂为空</div>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--ink-3)]">
                  上传本地商品图、参考视频，或使用任意应用出图后，资产会自动入库并可供全局挑选。
                </p>
                <button
                  onClick={() => assetUploadRef.current?.click()}
                  className="lf-btn-primary mt-4 flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs"
                >
                  <Upload className="h-4 w-4" strokeWidth={1.75} />
                  <span>上传本地素材</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {activeAssets.map((a) => (
                  <div
                    key={a.id}
                    className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--panel-2)]"
                  >
                    {a.type === "video" ? (
                      <video src={a.url} controls className="h-44 w-full bg-black object-cover" />
                    ) : (
                      <button onClick={() => setLightboxUrl(a.url)} className="block w-full">
                        <img src={a.url} alt={a.name} className="h-44 w-full object-cover" />
                      </button>
                    )}
                    <div className="flex items-center justify-between gap-2 p-3">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-[var(--ink-1)]">{a.name}</div>
                        <div className="truncate text-[11px] text-[var(--ink-3)]">{a.source}</div>
                      </div>
                      <button
                        onClick={() => deleteAsset(a.id)}
                        className="text-[var(--ink-3)] hover:text-[var(--down)]"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 6: 品牌套件 */}
        {tab === "brand-kits" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: "all", label: `全部 ${brandKits.length}` },
                    {
                      id: "team",
                      label: `团队共享 ${brandKits.filter((b) => b.scope === "team").length}`,
                    },
                    {
                      id: "personal",
                      label: `我的 ${brandKits.filter((b) => b.scope === "personal").length}`,
                    },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setBrandScopeTab(st.id)}
                    className={`h-8 rounded-lg px-3 text-xs ${
                      brandScopeTab === st.id
                        ? "bg-[var(--panel-3)] font-medium text-[var(--ink-1)]"
                        : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
              <button
                onClick={openCreateBrand}
                className="flex h-9 items-center gap-1.5 rounded-lg lf-btn-primary px-3.5 text-xs"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                <span>新建品牌套件</span>
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {brandKits.length > 0 && (
                <div className="sm:col-span-2">
                  <BrandMemory />
                </div>
              )}
              {filteredBrandKits.map((bk) => {
                const isDefault = activeBrandKitId === bk.id;
                return (
                  <div
                    key={bk.id}
                    className={`rounded-xl border p-5 transition-colors ${
                      isDefault
                        ? "border-[var(--accent)] bg-[var(--panel-2)]"
                        : "border-[var(--border)] bg-[var(--panel-2)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-medium text-[var(--ink-1)]">{bk.name}</h3>
                          <span className="rounded bg-[var(--panel-3)] px-1.5 py-0.5 text-[10px] text-[var(--ink-3)]">
                            {bk.scope === "team" ? "团队共享" : "个人"}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setActiveBrandKitId(isDefault ? null : bk.id)}
                          className={`flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium ${
                            isDefault
                              ? "bg-[var(--accent)] text-[var(--on-accent)]"
                              : "bg-[var(--panel-3)] text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                          }`}
                        >
                          {isDefault && <Check className="h-3.5 w-3.5" strokeWidth={1.75} />}
                          <span>{isDefault ? "生效中" : "启用"}</span>
                        </button>
                        <button
                          onClick={() => openEditBrand(bk)}
                          title="编辑套件"
                          className="text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => deleteBrandKit(bk.id)}
                          className="text-[var(--ink-3)] hover:text-[var(--down)]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      {[bk.primaryColor, bk.secondaryColor, bk.accentColor].map((c, i) => (
                        <span
                          key={i}
                          className="flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono text-[11px] text-[var(--ink-2)]"
                        >
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />
                          {c}
                        </span>
                      ))}
                    </div>
                    <div className="mt-3 space-y-1 text-xs text-[var(--ink-2)]">
                      <div>
                        字体：{bk.fontFamily} · 调性：{bk.toneOfVoice}
                      </div>
                      {bk.fixedModelName && (
                        <div className="flex items-center gap-2">
                          {bk.fixedModelImage && (
                            <img src={bk.fixedModelImage} alt={bk.fixedModelName} loading="lazy" className="h-12 w-16 rounded-md object-cover object-right" />
                          )}
                          <span>固定模特 · {bk.fixedModelName}</span>
                        </div>
                      )}
                      <div className="text-[var(--ink-3)]">禁忌：{bk.forbiddenRules}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 7: 回收站 */}
        {tab === "recycle" && (
          <div className="space-y-3">
            {totalDeleted > 0 && (
              <div className="flex justify-end">
                <button
                  onClick={emptyRecycleBin}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--down)]/30 bg-[var(--down)]/10 px-3 text-xs text-[var(--down)] hover:bg-[var(--down)]/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>清空回收站 ({totalDeleted})</span>
                </button>
              </div>
            )}
            {totalDeleted === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg)]/50 px-6 py-14 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--panel-2)] text-[var(--ink-3)]">
                  <Inbox className="h-5 w-5" strokeWidth={1.5} />
                </div>
                <div className="mt-3 text-sm font-medium text-[var(--ink-1)]">回收站为空</div>
                <p className="mt-1 text-xs text-[var(--ink-3)]">
                  被删除的画布、商品档案与素材会暂存在这里，支持随时一键还原。
                </p>
              </div>
            ) : (
              <>
                {deletedProjects.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--panel-2)] px-4 py-3 text-xs"
                  >
                    <span className="text-[var(--ink-1)]">画布：{p.name}</span>
                    <div className="flex gap-3">
                      <button
                        onClick={() => restoreProject(p.id)}
                        className="flex items-center gap-1 text-[var(--ink-1)] hover:underline"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> 恢复
                      </button>
                      <button
                        onClick={() => permanentlyDeleteProject(p.id)}
                        className="text-[var(--down)] hover:underline"
                      >
                        彻底删除
                      </button>
                    </div>
                  </div>
                ))}
                {deletedProducts.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--panel-2)] px-4 py-3 text-xs"
                  >
                    <span className="text-[var(--ink-1)]">商品：{p.name}</span>
                    <div className="flex gap-3">
                      <button
                        onClick={() => restoreProduct(p.id)}
                        className="flex items-center gap-1 text-[var(--ink-1)] hover:underline"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> 恢复
                      </button>
                      <button
                        onClick={() => permanentlyDeleteProduct(p.id)}
                        className="text-[var(--down)] hover:underline"
                      >
                        彻底删除
                      </button>
                    </div>
                  </div>
                ))}
                {deletedAssets.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--panel-2)] px-4 py-3 text-xs"
                  >
                    <span className="text-[var(--ink-1)]">素材：{a.name}</span>
                    <div className="flex gap-3">
                      <button
                        onClick={() => restoreAsset(a.id)}
                        className="flex items-center gap-1 text-[var(--ink-1)] hover:underline"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> 恢复
                      </button>
                      <button
                        onClick={() => permanentlyDeleteAsset(a.id)}
                        className="text-[var(--down)] hover:underline"
                      >
                        彻底删除
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* Modal: Team Management */}
      {teamManageOpen && activeTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-[var(--ink-1)]">团队管理 · {activeTeam.name}</h2>
              <button onClick={() => setTeamManageOpen(false)} className="text-[var(--ink-3)]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs text-[var(--ink-3)]">团队成员 ({activeTeam.members.length})</div>
              {activeTeam.members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 py-2 text-xs"
                >
                  <span className="text-[var(--ink-1)]">{m.name}</span>
                  <span className="text-[11px] text-[var(--ink-3)]">{m.role}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                placeholder="添加成员姓名"
                className="h-9 flex-1 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none"
              />
              <button
                onClick={() => {
                  if (!newMemberName.trim()) return;
                  addTeamMember(activeTeam.id, newMemberName.trim(), "创作者");
                  setNewMemberName("");
                }}
                className="h-9 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--on-accent)]"
              >
                添加成员
              </button>
            </div>
            <div className="border-t border-[var(--border)] pt-3">
              <div className="mb-2 text-xs text-[var(--ink-3)]">新建团队空间</div>
              <div className="flex gap-2">
                <input
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="新团队名称"
                  className="h-9 flex-1 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none"
                />
                <button
                  onClick={() => {
                    if (!newTeamName.trim()) return;
                    addTeam(newTeamName.trim(), "专业团队版");
                    setNewTeamName("");
                  }}
                  className="h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)]"
                >
                  创建
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Product Create/Edit */}
      {showProdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] p-6"
          >
            <h2 className="text-sm font-medium text-[var(--ink-1)]">
              {editingProdId ? "编辑商品档案" : "新建商品档案"}
            </h2>
            <input
              ref={prodImgRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setProdImg(String(reader.result));
                reader.readAsDataURL(file);
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => prodImgRef.current?.click()}
              className="flex h-24 w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-white/[0.14] bg-[var(--panel-2)] text-xs text-[var(--ink-3)] hover:text-[var(--ink-1)]"
            >
              {prodImg ? (
                <img src={prodImg} alt="prod" className="h-full w-full object-cover" />
              ) : (
                <span className="flex items-center gap-1.5">
                  <Upload className="h-4 w-4" /> 上传商品主图（可选）
                </span>
              )}
            </button>
            <input
              required
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder="商品名称"
              className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                value={prodSpu}
                onChange={(e) => setProdSpu(e.target.value)}
                placeholder="SPU 编码"
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none"
              />
              <input
                value={prodSku}
                onChange={(e) => setProdSku(e.target.value)}
                placeholder="SKU 编码"
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none"
              />
            </div>
            <input
              value={prodCat}
              onChange={(e) => setProdCat(e.target.value)}
              placeholder="类目"
              className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none"
            />
            <textarea
              rows={3}
              value={prodSell}
              onChange={(e) => setProdSell(e.target.value)}
              placeholder="核心卖点"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] p-3 text-xs text-[var(--ink-1)] outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowProdModal(false)}
                className="h-9 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-4 text-xs text-[var(--ink-2)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-[var(--on-accent)]"
              >
                保存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Brand Kit Create/Edit */}
      {showBrandModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleSaveBrand}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] p-6"
          >
            <h2 className="text-sm font-medium text-[var(--ink-1)]">
              {editingBrandId ? "编辑品牌套件" : "新建品牌套件"}
            </h2>
            <input
              required
              value={bkName}
              onChange={(e) => setBkName(e.target.value)}
              placeholder="套件名称"
              className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
            />
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "team", label: "团队共享" },
                  { id: "personal", label: "仅我可见" },
                ] as const
              ).map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setBkScope(sc.id)}
                  className={`h-8 rounded-lg border text-xs ${
                    bkScope === sc.id
                      ? "border-[var(--accent)] bg-[var(--panel-3)] text-[var(--ink-1)]"
                      : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-3)]"
                  }`}
                >
                  {sc.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs text-[var(--ink-2)]">
              <label className="flex h-9 items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3">
                <span>主底色</span>
                <input
                  type="color"
                  value={bkPrimary}
                  onChange={(e) => setBkPrimary(e.target.value)}
                />
              </label>
              <label className="flex h-9 items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3">
                <span>强调色</span>
                <input
                  type="color"
                  value={bkSecondary}
                  onChange={(e) => setBkSecondary(e.target.value)}
                />
              </label>
            </div>
            <input
              value={bkFont}
              onChange={(e) => setBkFont(e.target.value)}
              placeholder="品牌字体"
              className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none"
            />
            <input
              value={bkModel}
              onChange={(e) => setBkModel(e.target.value)}
              placeholder="固定专属模特名称（可选）"
              className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none"
            />
            <input
              value={bkTone}
              onChange={(e) => setBkTone(e.target.value)}
              placeholder="美学风格"
              className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none"
            />
            <textarea
              rows={2}
              value={bkForbidden}
              onChange={(e) => setBkForbidden(e.target.value)}
              placeholder="禁忌项"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] p-3 text-xs text-[var(--ink-1)] outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBrandModal(false)}
                className="h-9 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-4 text-xs text-[var(--ink-2)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-[var(--on-accent)]"
              >
                保存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Lightbox Preview */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6"
        >
          <img
            src={lightboxUrl}
            alt="preview"
            className="max-h-[88vh] max-w-[90vw] rounded-xl border border-[var(--border-strong)] object-contain"
          />
        </div>
      )}
    </AppShell>
  );
}

export default function WorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[var(--bg)] text-xs text-[var(--ink-3)]">
          加载工作台...
        </div>
      }
    >
      <WorkspaceContent />
    </Suspense>
  );
}
