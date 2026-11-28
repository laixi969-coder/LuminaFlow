"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Workflow,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { useStudioStore } from "@/store/useStudioStore";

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

export default function WorkspacePage() {
  const router = useRouter();
  const {
    products,
    projects,
    tasks,
    savedWorkflows,
    assets,
    brandKits,
    activeBrandKitId,
    setActiveBrandKitId,
    addProduct,
    deleteProduct,
    restoreProduct,
    createProject,
    deleteProject,
    restoreProject,
    permanentlyDeleteProject,
    createProjectFromTemplate,
    deleteAsset,
    restoreAsset,
    addBrandKit,
    deleteBrandKit,
  } = useStudioStore();

  const [tab, setTab] = useState<WorkspaceTab>("products");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"card" | "list">("card");

  const [showNewProd, setShowNewProd] = useState(false);
  const [prodName, setProdName] = useState("");
  const [prodSpu, setProdSpu] = useState("");
  const [prodSku, setProdSku] = useState("");
  const [prodCat, setProdCat] = useState("3C数码");
  const [prodSell, setProdSell] = useState("");

  const [showNewBrand, setShowNewBrand] = useState(false);
  const [bkName, setBkName] = useState("");
  const [bkPrimary, setBkPrimary] = useState("#141415");
  const [bkSecondary, setBkSecondary] = useState("#3b82f6");
  const [bkFont, setBkFont] = useState("HarmonyOS Sans SC");
  const [bkModel, setBkModel] = useState("");
  const [bkForbidden, setBkForbidden] = useState("");
  const [bkTone, setBkTone] = useState("克制精密 · 商业摄影");

  const activeProducts = products.filter(
    (p) =>
      !p.deleted &&
      (!search.trim() ||
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.spu.toLowerCase().includes(search.toLowerCase()) ||
        p.sku.toLowerCase().includes(search.toLowerCase()))
  );
  const activeProjects = projects.filter((p) => !p.deleted);
  const activeAssets = assets.filter((a) => !a.deleted);
  const deletedProjects = projects.filter((p) => p.deleted);
  const deletedProducts = products.filter((p) => p.deleted);
  const deletedAssets = assets.filter((a) => a.deleted);

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim()) return;
    addProduct({
      name: prodName.trim(),
      spu: prodSpu.trim() || `SPU-${Date.now().toString().slice(-4)}`,
      sku: prodSku.trim() || "SKU-01",
      category: prodCat,
      sellingPoints: prodSell.trim(),
    });
    setProdName("");
    setProdSpu("");
    setProdSku("");
    setProdSell("");
    setShowNewProd(false);
  };

  const handleCreateBrand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bkName.trim()) return;
    const created = addBrandKit({
      name: bkName.trim(),
      scope: "team",
      primaryColor: bkPrimary,
      secondaryColor: bkSecondary,
      accentColor: "#ededed",
      fontFamily: bkFont,
      logoText: bkName.slice(0, 6).toUpperCase(),
      fixedModelName: bkModel.trim() || undefined,
      forbiddenRules: bkForbidden.trim() || "无特殊禁忌",
      toneOfVoice: bkTone,
    });
    setActiveBrandKitId(created.id);
    setBkName("");
    setBkModel("");
    setBkForbidden("");
    setShowNewBrand(false);
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-[1360px] space-y-6 px-6 py-8 lg:px-8">
        {/* Compact Workspace Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-medium leading-[1.2] tracking-[-0.015em] text-[#ededed]">
              工作台
            </h1>
            <p className="mt-1 text-sm text-[#a1a1a6]">
              商品档案、画布项目、品牌套件与异步任务的本地资产中心
            </p>
          </div>

          <div className="flex items-center gap-6 font-mono text-xs text-[#85858b] tabular-nums">
            <div>
              <span className="text-[#ededed]">{activeProducts.length}</span> 商品
            </div>
            <div>
              <span className="text-[#ededed]">{activeProjects.length}</span> 画布
            </div>
            <div>
              <span className="text-[#ededed]">{activeAssets.length}</span> 素材
            </div>
            <div>
              <span className="text-[#ededed]">{brandKits.length}</span> 品牌套件
            </div>
          </div>
        </div>

        {/* 7-Tab Navigation */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.08]">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`shrink-0 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors duration-150 ${
                tab === t.id
                  ? "border-[#ededed] text-[#ededed]"
                  : "border-transparent text-[#85858b] hover:text-[#ededed]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: 商品 */}
        {tab === "products" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#85858b]"
                  strokeWidth={1.5}
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索名称 / SPU / SKU"
                  className="h-9 w-64 rounded-lg border border-white/[0.08] bg-[#19191b] pl-9 pr-3 text-xs text-[#ededed] placeholder-[#85858b] outline-none focus:border-[#3b82f6]"
                />
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#0f0f10] p-0.5">
                  <button
                    onClick={() => setViewMode("card")}
                    className={`rounded-md p-1.5 ${
                      viewMode === "card" ? "bg-[#232325] text-[#ededed]" : "text-[#85858b]"
                    }`}
                  >
                    <LayoutGrid className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                  <button
                    onClick={() => setViewMode("list")}
                    className={`rounded-md p-1.5 ${
                      viewMode === "list" ? "bg-[#232325] text-[#ededed]" : "text-[#85858b]"
                    }`}
                  >
                    <List className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                </div>
                <button
                  onClick={() => setShowNewProd(true)}
                  className="flex h-9 items-center gap-1.5 rounded-lg bg-[#ededed] px-3.5 text-xs font-medium text-[#111112] hover:bg-white"
                >
                  <Plus className="h-4 w-4" strokeWidth={1.75} />
                  <span>新建商品</span>
                </button>
              </div>
            </div>

            {activeProducts.length === 0 ? (
              <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-white/[0.08] text-xs text-[#85858b]">
                暂无商品档案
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
                    className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#19191b] p-5"
                  >
                    <div>
                      <div className="flex items-start justify-between">
                        <h3 className="text-sm font-medium text-[#ededed]">{p.name}</h3>
                        <button
                          onClick={() => deleteProduct(p.id)}
                          className="text-[#85858b] hover:text-[#e5484d]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-2 font-mono text-[11px] text-[#85858b]">
                        <span>{p.category}</span>
                        <span>·</span>
                        <span>{p.spu}</span>
                        <span>·</span>
                        <span>{p.sku}</span>
                      </div>
                      <p className="mt-2.5 text-xs leading-relaxed text-[#a1a1a6]">
                        {p.sellingPoints || "未填写核心卖点"}
                      </p>
                    </div>
                    <div className="mt-4 flex justify-end border-t border-white/[0.06] pt-3">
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
                                aspectRatio: "3:4",
                                status: "idle",
                              },
                            },
                          ]);
                          router.push(`/canvas/${proj.id}`);
                        }}
                        className="text-xs text-[#ededed] hover:text-[#3b82f6]"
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeProjects.map((proj) => (
              <div
                key={proj.id}
                className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#19191b] p-5 transition-colors duration-150 hover:border-white/[0.16]"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <Link
                      href={`/canvas/${proj.id}`}
                      className="flex items-center gap-2 text-sm font-medium text-[#ededed] hover:text-white"
                    >
                      <Workflow className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
                      <span>{proj.name}</span>
                    </Link>
                    <button
                      onClick={() => deleteProject(proj.id)}
                      className="text-[#85858b] hover:text-[#e5484d]"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  </div>
                  <div className="mt-2 font-mono text-xs text-[#85858b] tabular-nums">
                    {proj.nodes.length} 节点 · {proj.edges.length} 连线
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs text-[#85858b]">
                  <span className="font-mono tabular-nums">
                    {new Date(proj.updatedAt).toLocaleDateString()}
                  </span>
                  <Link href={`/canvas/${proj.id}`} className="text-[#ededed] hover:underline">
                    打开画布
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 3: 任务 */}
        {tab === "tasks" && (
          <div className="space-y-3">
            {tasks.length === 0 ? (
              <div className="py-16 text-center text-xs text-[#85858b]">暂无生成任务</div>
            ) : (
              tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#19191b] p-4"
                >
                  <div className="flex items-center gap-3.5">
                    {t.outputUrl && t.outputMediaType !== "video" && (
                      <img
                        src={t.outputUrl}
                        alt={t.appName}
                        className="h-14 w-14 rounded-lg border border-white/[0.08] object-cover"
                      />
                    )}
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium text-[#ededed]">
                        <span>{t.appName}</span>
                        <span className="font-mono text-xs text-[#4cc38a]">{t.status}</span>
                        <span className="font-mono text-xs text-[#85858b]">
                          {t.providerLabel || t.providerMode}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs text-[#a1a1a6]">{t.prompt}</p>
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs text-[#85858b] tabular-nums">
                    <div>-{t.creditsUsed}</div>
                    <div>{new Date(t.createdAt).toLocaleTimeString()}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 4: 工作流 */}
        {tab === "workflows" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {savedWorkflows.map((wf) => (
              <div
                key={wf.id}
                className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#19191b] p-5"
              >
                <div>
                  <h3 className="text-sm font-medium text-[#ededed]">{wf.name}</h3>
                  <p className="mt-1 text-xs text-[#85858b]">{wf.description}</p>
                  <div className="mt-2 font-mono text-xs text-[#a1a1a6] tabular-nums">
                    {wf.nodes.length} 节点
                  </div>
                </div>
                <button
                  onClick={() => {
                    const p = createProjectFromTemplate(wf);
                    router.push(`/canvas/${p.id}`);
                  }}
                  className="mt-4 h-9 w-full rounded-lg border border-white/[0.08] bg-[#232325] text-xs font-medium text-[#ededed] transition-colors duration-150 hover:bg-[#ededed] hover:text-[#111112]"
                >
                  从此工作流创建画布
                </button>
              </div>
            ))}
          </div>
        )}

        {/* TAB 5: 素材 */}
        {tab === "assets" && (
          <div>
            {activeAssets.length === 0 ? (
              <div className="py-16 text-center text-xs text-[#85858b]">暂无入库素材</div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {activeAssets.map((a) => (
                  <div
                    key={a.id}
                    className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#19191b]"
                  >
                    {a.type === "video" ? (
                      <video src={a.url} controls className="h-44 w-full bg-black object-cover" />
                    ) : (
                      <img src={a.url} alt={a.name} className="h-44 w-full object-cover" />
                    )}
                    <div className="flex items-center justify-between p-3">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-[#ededed]">{a.name}</div>
                        <div className="truncate text-[11px] text-[#85858b]">{a.source}</div>
                      </div>
                      <button
                        onClick={() => deleteAsset(a.id)}
                        className="text-[#85858b] hover:text-[#e5484d]"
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
            <div className="flex items-center justify-between">
              <p className="text-xs text-[#85858b]">
                定义品牌色板、字体、固定模特与禁忌项，启用后自动注入所有生成指令
              </p>
              <button
                onClick={() => setShowNewBrand(true)}
                className="flex h-9 items-center gap-1.5 rounded-lg bg-[#ededed] px-3.5 text-xs font-medium text-[#111112] hover:bg-white"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                <span>新建品牌套件</span>
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {brandKits.map((bk) => {
                const isDefault = activeBrandKitId === bk.id;
                return (
                  <div
                    key={bk.id}
                    className={`rounded-xl border p-5 transition-colors duration-150 ${
                      isDefault
                        ? "border-[#3b82f6] bg-[#19191b]"
                        : "border-white/[0.08] bg-[#19191b]"
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <h3 className="text-sm font-medium text-[#ededed]">{bk.name}</h3>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setActiveBrandKitId(isDefault ? null : bk.id)}
                          className={`flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium ${
                            isDefault
                              ? "bg-[#ededed] text-[#111112]"
                              : "bg-[#232325] text-[#a1a1a6] hover:text-[#ededed]"
                          }`}
                        >
                          {isDefault && <Check className="h-3.5 w-3.5" strokeWidth={1.75} />}
                          <span>{isDefault ? "生效中" : "启用"}</span>
                        </button>
                        <button
                          onClick={() => deleteBrandKit(bk.id)}
                          className="text-[#85858b] hover:text-[#e5484d]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      {[bk.primaryColor, bk.secondaryColor, bk.accentColor].map((c, i) => (
                        <span
                          key={i}
                          className="flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#141415] px-2 py-1 font-mono text-[11px] text-[#a1a1a6]"
                        >
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />
                          {c}
                        </span>
                      ))}
                    </div>
                    <div className="mt-3 space-y-1 text-xs text-[#a1a1a6]">
                      <div>
                        字体：{bk.fontFamily} · 调性：{bk.toneOfVoice}
                      </div>
                      {bk.fixedModelName && <div>固定模特：{bk.fixedModelName}</div>}
                      <div className="text-[#85858b]">禁忌：{bk.forbiddenRules}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 7: 回收站 */}
        {tab === "recycle" && (
          <div className="space-y-2.5">
            {deletedProjects.length + deletedProducts.length + deletedAssets.length === 0 ? (
              <div className="py-16 text-center text-xs text-[#85858b]">回收站为空</div>
            ) : (
              <>
                {deletedProjects.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#19191b] px-4 py-3 text-xs"
                  >
                    <span className="text-[#ededed]">画布：{p.name}</span>
                    <div className="flex gap-3">
                      <button
                        onClick={() => restoreProject(p.id)}
                        className="flex items-center gap-1 text-[#ededed] hover:underline"
                      >
                        <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} /> 恢复
                      </button>
                      <button
                        onClick={() => permanentlyDeleteProject(p.id)}
                        className="text-[#e5484d] hover:underline"
                      >
                        彻底删除
                      </button>
                    </div>
                  </div>
                ))}
                {deletedProducts.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#19191b] px-4 py-3 text-xs"
                  >
                    <span className="text-[#ededed]">商品：{p.name}</span>
                    <button
                      onClick={() => restoreProduct(p.id)}
                      className="flex items-center gap-1 text-[#ededed] hover:underline"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} /> 恢复
                    </button>
                  </div>
                ))}
                {deletedAssets.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#19191b] px-4 py-3 text-xs"
                  >
                    <span className="text-[#ededed]">素材：{a.name}</span>
                    <button
                      onClick={() => restoreAsset(a.id)}
                      className="flex items-center gap-1 text-[#ededed] hover:underline"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} /> 恢复
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* Modal: New Product */}
      {showNewProd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleCreateProduct}
            className="w-full max-w-md space-y-4 rounded-2xl border border-white/[0.1] bg-[#141415] p-6"
          >
            <h2 className="text-sm font-medium text-[#ededed]">新建商品档案</h2>
            <input
              required
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder="商品名称"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs text-[#ededed] outline-none focus:border-[#3b82f6]"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                value={prodSpu}
                onChange={(e) => setProdSpu(e.target.value)}
                placeholder="SPU 编码"
                className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 font-mono text-xs text-[#ededed] outline-none"
              />
              <input
                value={prodSku}
                onChange={(e) => setProdSku(e.target.value)}
                placeholder="SKU 编码"
                className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 font-mono text-xs text-[#ededed] outline-none"
              />
            </div>
            <input
              value={prodCat}
              onChange={(e) => setProdCat(e.target.value)}
              placeholder="类目"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs text-[#ededed] outline-none"
            />
            <textarea
              rows={3}
              value={prodSell}
              onChange={(e) => setProdSell(e.target.value)}
              placeholder="核心卖点"
              className="w-full rounded-lg border border-white/[0.08] bg-[#19191b] p-3 text-xs text-[#ededed] outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewProd(false)}
                className="h-9 rounded-lg border border-white/[0.08] bg-[#19191b] px-4 text-xs text-[#a1a1a6]"
              >
                取消
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#111112]"
              >
                保存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: New Brand Kit */}
      {showNewBrand && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleCreateBrand}
            className="w-full max-w-md space-y-4 rounded-2xl border border-white/[0.1] bg-[#141415] p-6"
          >
            <h2 className="text-sm font-medium text-[#ededed]">新建品牌套件</h2>
            <input
              required
              value={bkName}
              onChange={(e) => setBkName(e.target.value)}
              placeholder="套件名称"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs text-[#ededed] outline-none focus:border-[#3b82f6]"
            />
            <div className="grid grid-cols-2 gap-3 text-xs text-[#a1a1a6]">
              <label className="flex h-9 items-center justify-between rounded-lg border border-white/[0.08] bg-[#19191b] px-3">
                <span>主底色</span>
                <input
                  type="color"
                  value={bkPrimary}
                  onChange={(e) => setBkPrimary(e.target.value)}
                />
              </label>
              <label className="flex h-9 items-center justify-between rounded-lg border border-white/[0.08] bg-[#19191b] px-3">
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
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs text-[#ededed] outline-none"
            />
            <input
              value={bkModel}
              onChange={(e) => setBkModel(e.target.value)}
              placeholder="固定专属模特名称（可选）"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs text-[#ededed] outline-none"
            />
            <input
              value={bkTone}
              onChange={(e) => setBkTone(e.target.value)}
              placeholder="美学风格"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs text-[#ededed] outline-none"
            />
            <textarea
              rows={2}
              value={bkForbidden}
              onChange={(e) => setBkForbidden(e.target.value)}
              placeholder="禁忌项"
              className="w-full rounded-lg border border-white/[0.08] bg-[#19191b] p-3 text-xs text-[#ededed] outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewBrand(false)}
                className="h-9 rounded-lg border border-white/[0.08] bg-[#19191b] px-4 text-xs text-[#a1a1a6]"
              >
                取消
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#111112]"
              >
                保存并启用
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
