"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Image as ImageIcon,
  Layers,
  Paperclip,
  Search,
  ShieldCheck,
  Video,
  Workflow,
  X,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { AI_APPS } from "@/data/apps";
import { TEMPLATES } from "@/data/templates";
import { useStudioStore } from "@/store/useStudioStore";
import type { CreationMode, SkillDefinition, StudioEdge, StudioNode } from "@/types/studio";

export default function HomePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    manualConfirm,
    setManualConfirm,
    activeBrandKitId,
    setActiveBrandKitId,
    selectedSkillId,
    setSelectedSkillId,
    brandKits,
    getAllSkills,
    incrementSkillUsage,
    createProject,
    createProjectFromTemplate,
    addNodeToProject,
    setProjectGraph,
    appendMessage,
    addTask,
    deductCredits,
    apiConfig,
    setSkillModalOpen,
  } = useStudioStore();

  const [heroTab, setHeroTab] = useState<"generate" | "canvas">("generate");
  const [creationMode, setCreationMode] = useState<CreationMode>("agent");
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [brandMenuOpen, setBrandMenuOpen] = useState(false);
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [refImage, setRefImage] = useState<{ name: string; url: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [quickResult, setQuickResult] = useState<{
    url?: string;
    mediaType?: "image" | "video";
    note?: string;
  } | null>(null);

  const [tplFilter, setTplFilter] = useState<string>("精选");
  const [tplQuery, setTplQuery] = useState("");

  const allSkills = getAllSkills();
  const selectedSkill = allSkills.find((s) => s.id === selectedSkillId) || null;
  const setSelectedSkill = (sk: SkillDefinition | null) => setSelectedSkillId(sk?.id || null);
  const topSkills = allSkills.slice(0, 4);
  const activeBrandKit = brandKits.find((b) => b.id === activeBrandKitId) || null;
  const featuredApps = AI_APPS.filter((a) => a.featured);

  const filteredTemplates = useMemo(() => {
    return TEMPLATES.filter((t) => {
      const matchTab = tplFilter === "精选" || t.format === tplFilter;
      const matchQ =
        !tplQuery.trim() ||
        t.name.toLowerCase().includes(tplQuery.toLowerCase()) ||
        t.industry.toLowerCase().includes(tplQuery.toLowerCase());
      return matchTab && matchQ;
    });
  }, [tplFilter, tplQuery]);

  const handlePromptChange = (val: string) => {
    setPrompt(val);
    if (val.endsWith("/")) {
      setSlashMenuOpen(true);
    } else if (!val.includes("/")) {
      setSlashMenuOpen(false);
    }
  };

  const handlePickSkill = (sk: SkillDefinition) => {
    setSelectedSkill(sk);
    setSlashMenuOpen(false);
    if (prompt.endsWith("/")) {
      setPrompt(prompt.slice(0, -1));
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRefImage({ name: file.name, url: String(reader.result) });
    };
    reader.readAsDataURL(file);
  };

  const handleUseDemoProduct = () => {
    setPrompt(
      "为这款磨砂深空灰无线降噪耳机规划一套 3:4 电商主图与 5 秒质感短视频开场，强调阳极氧化金属光泽与静谧空间感"
    );
    setSelectedSkill(allSkills[0] || null);
  };

  const handleSubmit = async () => {
    if (!prompt.trim() || submitting) return;
    setSubmitting(true);
    setQuickResult(null);

    try {
      if (selectedSkill) {
        incrementSkillUsage(selectedSkill.id);
      }

      if (heroTab === "canvas" || creationMode === "agent") {
        const res = await fetch("/api/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            skill: selectedSkill,
            brandKit: activeBrandKit,
            manualConfirm,
            apiConfig,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Agent 调度失败");

        const proj = createProject(prompt.slice(0, 18));
        const createdNodes: StudioNode[] = [];
        const createdEdges: StudioEdge[] = [];
        let prevId: string | null = null;

        if (refImage) {
          const uploadNode = addNodeToProject(proj.id, "upload", { x: 60, y: 120 }, {
            label: refImage.name,
            outputUrl: refImage.url,
            status: "done",
          });
          createdNodes.push(uploadNode);
          prevId = uploadNode.id;
        }

        const planned = Array.isArray(data.plannedNodes) ? data.plannedNodes : [];
        planned.forEach(
          (
            p: {
              nodeType: "text" | "image" | "video" | "script" | "audio" | "director";
              label: string;
              content?: string;
              prompt?: string;
              connectToPrev?: boolean;
            },
            idx: number
          ) => {
            const xOffset = refImage ? 420 : 80;
            const node = addNodeToProject(
              proj.id,
              p.nodeType || "text",
              { x: xOffset + idx * 360, y: 110 + (idx % 2) * 36 },
              {
                label: p.label,
                content: p.content,
                prompt: p.prompt,
                status: p.nodeType === "text" || p.nodeType === "script" ? "done" : "idle",
              }
            );
            createdNodes.push(node);
            if (prevId && p.connectToPrev !== false) {
              createdEdges.push({
                id: `edge-${prevId}-${node.id}`,
                source: prevId,
                target: node.id,
                animated: true,
              });
            }
            prevId = node.id;
          }
        );

        setProjectGraph(proj.id, createdNodes, createdEdges);
        appendMessage(proj.id, {
          id: `m-u-${Date.now()}`,
          role: "user",
          content: prompt,
          skillId: selectedSkill?.id,
          createdAt: new Date().toISOString(),
        });
        appendMessage(proj.id, {
          id: `m-a-${Date.now() + 1}`,
          role: "assistant",
          content: data.reply,
          createdAt: new Date().toISOString(),
          pendingConfirmation: data.needsConfirmation
            ? {
                actionLabel: "确认执行画布媒体生成节点",
                estimatedCredits: data.estimatedCredits || 11,
                targetNodeIds: createdNodes
                  .filter((n) => n.data.nodeType === "image" || n.data.nodeType === "video")
                  .map((n) => n.id),
              }
            : undefined,
        });

        router.push(`/canvas/${proj.id}`);
        return;
      }

      const isVid = creationMode === "video";
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appSlug: isVid ? "video-generate" : "image-generate",
          appName: isVid ? "AI 生成视频" : "AI 生成图片",
          prompt: selectedSkill ? `[${selectedSkill.name}] ${prompt}` : prompt,
          aspectRatio: isVid ? "16:9" : "3:4",
          referenceImageUrl: refImage?.url,
          accentHex: activeBrandKit?.secondaryColor || "#3b82f6",
          apiConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "生成失败");

      const cost = isVid ? 28 : 11;
      deductCredits(cost);
      addTask({
        id: `task-${Date.now()}`,
        appSlug: isVid ? "video-generate" : "image-generate",
        appName: isVid ? "AI 生成视频" : "AI 生成图片",
        prompt,
        status: data.status === "running" ? "running" : "succeeded",
        creditsUsed: cost,
        providerMode: data.providerMode,
        providerLabel: data.providerLabel,
        outputUrl: data.outputUrl,
        outputMediaType: data.outputMediaType,
        outputText: data.note,
        externalPoll: data.externalPoll,
        createdAt: new Date().toISOString(),
      });
      setQuickResult({
        url: data.outputUrl,
        mediaType: data.outputMediaType,
        note: data.note,
      });
    } catch (err) {
      setQuickResult({
        note: err instanceof Error ? err.message : "执行失败，请检查 API 配置",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const modeLabels: Record<CreationMode, { label: string; desc: string }> = {
    agent: { label: "Agent 编排", desc: "自动规划画布节点与上下游连线" },
    image: { label: "直接出图", desc: "按提示词与参考图调用图像通道" },
    video: { label: "直接出片", desc: "调用可灵 / 即梦 / Fal 生成视频" },
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-[1360px] space-y-12 px-6 py-8 lg:px-8">
        {/* Studio Command Center */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-[28px] font-medium leading-[1.2] tracking-[-0.015em] text-[#ededed]">
                商业视觉与多镜头节点画布
              </h1>
              <p className="mt-1.5 text-sm text-[#a1a1a6]">
                面向电商视觉与商业短片团队的本地创作台，输入 <span className="lf-kbd">/</span>{" "}
                调用技能规范，支持直连可灵、即梦、Fal.ai 与本地 ComfyUI
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#0f0f10] p-1">
              <button
                onClick={() => setHeroTab("generate")}
                className={`h-8 rounded-md px-4 text-xs font-medium transition-colors duration-150 ${
                  heroTab === "generate"
                    ? "bg-[#232325] text-[#ededed]"
                    : "text-[#85858b] hover:text-[#ededed]"
                }`}
              >
                快速创作
              </button>
              <button
                onClick={() => setHeroTab("canvas")}
                className={`h-8 rounded-md px-4 text-xs font-medium transition-colors duration-150 ${
                  heroTab === "canvas"
                    ? "bg-[#232325] text-[#ededed]"
                    : "text-[#85858b] hover:text-[#ededed]"
                }`}
              >
                节点画布
              </button>
            </div>
          </div>

          {/* Composer Panel */}
          <div className="relative rounded-2xl border border-white/[0.1] bg-[#19191b] p-4 transition-colors duration-150 focus-within:border-white/[0.2]">
            {(selectedSkill || refImage) && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {selectedSkill && (
                  <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#3b82f6]/35 bg-[#232325] px-2.5 text-xs text-[#ededed]">
                    <span className="font-mono text-[#3b82f6]">/</span>
                    <span>{selectedSkill.name}</span>
                    <button
                      onClick={() => setSelectedSkill(null)}
                      className="ml-1 text-[#85858b] hover:text-[#ededed]"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  </span>
                )}
                {refImage && (
                  <span className="inline-flex h-7 items-center gap-2 rounded-md border border-white/[0.08] bg-[#232325] px-2 text-xs text-[#ededed]">
                    <img
                      src={refImage.url}
                      alt={refImage.name}
                      className="h-4 w-4 rounded-sm object-cover"
                    />
                    <span className="max-w-[160px] truncate">{refImage.name}</span>
                    <button
                      onClick={() => setRefImage(null)}
                      className="text-[#85858b] hover:text-[#ededed]"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  </span>
                )}
              </div>
            )}

            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => handlePromptChange(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  handleSubmit();
                }
              }}
              placeholder="描述主体、构图、布光或分镜需求，输入 / 唤起专业技能"
              className="w-full resize-none bg-transparent text-[14px] leading-relaxed text-[#ededed] placeholder-[#85858b] outline-none"
            />

            {/* Slash Autocomplete */}
            {slashMenuOpen && (
              <div className="absolute left-4 top-28 z-30 w-80 rounded-xl border border-white/[0.1] bg-[#19191b] p-1.5 shadow-xl">
                <div className="px-2.5 py-1.5 text-xs text-[#85858b]">选择技能</div>
                <div className="max-h-56 space-y-0.5 overflow-y-auto">
                  {allSkills.slice(0, 10).map((sk) => (
                    <button
                      key={sk.id}
                      onClick={() => handlePickSkill(sk)}
                      className="flex w-full flex-col rounded-lg px-2.5 py-2 text-left transition-colors duration-150 hover:bg-[#232325]"
                    >
                      <span className="text-xs font-medium text-[#ededed]">/ {sk.name}</span>
                      <span className="line-clamp-1 text-xs text-[#85858b]">{sk.description}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Action Toolbar */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#232325] px-2.5 text-xs text-[#a1a1a6] transition-colors duration-150 hover:text-[#ededed]"
                >
                  <Paperclip className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
                  <span>参考图</span>
                </button>

                <button
                  onClick={handleUseDemoProduct}
                  className="h-8 rounded-lg border border-white/[0.08] px-2.5 text-xs text-[#85858b] transition-colors duration-150 hover:bg-[#232325] hover:text-[#ededed]"
                >
                  填入示例商品
                </button>

                {/* Creation Mode */}
                <div className="relative">
                  <button
                    onClick={() => {
                      setModeMenuOpen(!modeMenuOpen);
                      setBrandMenuOpen(false);
                    }}
                    className="flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#232325] px-2.5 text-xs font-medium text-[#ededed] transition-colors duration-150 hover:border-white/[0.16]"
                  >
                    {creationMode === "agent" ? (
                      <Workflow className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
                    ) : creationMode === "image" ? (
                      <ImageIcon className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
                    ) : (
                      <Video className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
                    )}
                    <span>{modeLabels[creationMode].label}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-[#85858b]" strokeWidth={1.5} />
                  </button>
                  {modeMenuOpen && (
                    <div className="absolute left-0 top-10 z-30 w-64 rounded-xl border border-white/[0.1] bg-[#19191b] p-1.5 shadow-xl">
                      {(["agent", "image", "video"] as CreationMode[]).map((m) => (
                        <button
                          key={m}
                          onClick={() => {
                            setCreationMode(m);
                            setModeMenuOpen(false);
                          }}
                          className="flex w-full items-start justify-between rounded-lg px-3 py-2 text-left transition-colors duration-150 hover:bg-[#232325]"
                        >
                          <div>
                            <div className="text-xs font-medium text-[#ededed]">
                              {modeLabels[m].label}
                            </div>
                            <div className="mt-0.5 text-xs text-[#85858b]">{modeLabels[m].desc}</div>
                          </div>
                          {creationMode === m && (
                            <Check className="h-4 w-4 text-[#3b82f6]" strokeWidth={1.5} />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Manual Confirm */}
                <button
                  onClick={() => setManualConfirm(!manualConfirm)}
                  title="结构操作直接执行，消耗算力的生成先确认"
                  className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors duration-150 ${
                    manualConfirm
                      ? "border-[#4cc38a]/30 bg-[#4cc38a]/10 text-[#4cc38a]"
                      : "border-white/[0.08] bg-[#232325] text-[#85858b]"
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
                  <span>手动确认</span>
                </button>

                {/* Brand Kit */}
                <div className="relative">
                  <button
                    onClick={() => {
                      setBrandMenuOpen(!brandMenuOpen);
                      setModeMenuOpen(false);
                    }}
                    className="flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#232325] px-2.5 text-xs text-[#a1a1a6] transition-colors duration-150 hover:text-[#ededed]"
                  >
                    <Layers className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
                    <span className="max-w-[140px] truncate">
                      {activeBrandKit ? activeBrandKit.name : "品牌套件"}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-[#85858b]" strokeWidth={1.5} />
                  </button>
                  {brandMenuOpen && (
                    <div className="absolute left-0 top-10 z-30 w-64 rounded-xl border border-white/[0.1] bg-[#19191b] p-1.5 shadow-xl">
                      <button
                        onClick={() => {
                          setActiveBrandKitId(null);
                          setBrandMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs text-[#a1a1a6] hover:bg-[#232325]"
                      >
                        <span>不启用品牌套件</span>
                        {!activeBrandKitId && (
                          <Check className="h-4 w-4 text-[#3b82f6]" strokeWidth={1.5} />
                        )}
                      </button>
                      {brandKits.map((bk) => (
                        <button
                          key={bk.id}
                          onClick={() => {
                            setActiveBrandKitId(bk.id);
                            setBrandMenuOpen(false);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-[#ededed] hover:bg-[#232325]"
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ background: bk.secondaryColor }}
                            />
                            <span className="truncate">{bk.name}</span>
                          </span>
                          {activeBrandKitId === bk.id && (
                            <Check className="h-4 w-4 text-[#3b82f6]" strokeWidth={1.5} />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="hidden items-center gap-1 text-xs text-[#85858b] sm:inline-flex">
                  <span className="lf-kbd">⌘</span>
                  <span className="lf-kbd">↵</span>
                </span>
                <button
                  disabled={!prompt.trim() || submitting}
                  onClick={handleSubmit}
                  className="flex h-9 items-center gap-2 rounded-lg bg-[#ededed] px-4 text-xs font-medium text-[#111112] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition-colors duration-150 hover:bg-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>
                    {submitting
                      ? "处理中"
                      : heroTab === "canvas" || creationMode === "agent"
                        ? "进入画布编排"
                        : "执行生成"}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          </div>

          {/* Quick Skills Bar */}
          <div className="flex flex-wrap items-center gap-2">
            {topSkills.map((sk) => (
              <button
                key={sk.id}
                onClick={() => handlePickSkill(sk)}
                title={sk.description}
                className={`flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs transition-colors duration-150 ${
                  selectedSkill?.id === sk.id
                    ? "border-[#3b82f6] bg-[#232325] text-[#ededed]"
                    : "border-white/[0.08] bg-[#19191b] text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]"
                }`}
              >
                <span className="font-mono text-[#85858b]">/</span>
                <span>{sk.name}</span>
              </button>
            ))}
            <button
              onClick={() => setSkillModalOpen(true)}
              className="flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs text-[#85858b] transition-colors duration-150 hover:text-[#ededed]"
            >
              <span>全部技能</span>
              <span className="font-mono tabular-nums">({allSkills.length})</span>
            </button>
          </div>

          {/* Quick Direct Result */}
          {quickResult && (
            <div className="rounded-xl border border-white/[0.1] bg-[#19191b] p-4">
              <div className="mb-3 flex items-center justify-between text-xs text-[#a1a1a6]">
                <span>{quickResult.note}</span>
                <button
                  onClick={() => setQuickResult(null)}
                  className="text-[#85858b] hover:text-[#ededed]"
                >
                  关闭
                </button>
              </div>
              {quickResult.url &&
                (quickResult.mediaType === "video" ? (
                  <video
                    src={quickResult.url}
                    controls
                    className="mx-auto max-h-96 rounded-lg border border-white/[0.08] bg-black"
                  />
                ) : (
                  <img
                    src={quickResult.url}
                    alt="生成结果"
                    className="mx-auto max-h-96 rounded-lg border border-white/[0.08]"
                  />
                ))}
            </div>
          )}
        </section>

        {/* Core Vertical Studio Apps */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium text-[#ededed]">核心视觉应用</h2>
            <Link
              href="/apps"
              className="flex items-center gap-1 text-xs text-[#85858b] transition-colors duration-150 hover:text-[#ededed]"
            >
              <span>全部应用</span>
              <span className="font-mono tabular-nums">({AI_APPS.length})</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {featuredApps.map((app) => (
              <Link
                key={app.slug}
                href={`/apps/${app.slug}`}
                className="group flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#19191b] p-5 transition-colors duration-150 hover:border-white/[0.16] hover:bg-[#1e1e21]"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-[#ededed]">{app.name}</span>
                    <span className="font-mono text-[11px] text-[#85858b] tabular-nums">
                      {app.estimatedCredits} 额度
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#a1a1a6]">
                    {app.tagline}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs text-[#85858b]">
                  <span>{app.category}</span>
                  <span className="transition-colors duration-150 group-hover:text-[#ededed]">
                    打开工作台
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Workflow Templates */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium text-[#ededed]">工作流模板</h2>
            <Link
              href="/templates"
              className="flex items-center gap-1 text-xs text-[#85858b] transition-colors duration-150 hover:text-[#ededed]"
            >
              <span>全部模板</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {["精选", "电商套图", "产品主图视频", "爆款视频", "创意海报"].map((tab) => (
                <button
                  key={tab}
                  onClick={() => setTplFilter(tab)}
                  className={`h-8 rounded-lg px-3 text-xs transition-colors duration-150 ${
                    tplFilter === tab
                      ? "bg-[#232325] font-medium text-[#ededed]"
                      : "text-[#85858b] hover:bg-[#19191b] hover:text-[#ededed]"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#85858b]"
                strokeWidth={1.5}
              />
              <input
                value={tplQuery}
                onChange={(e) => setTplQuery(e.target.value)}
                placeholder="搜索模板"
                className="h-8 w-48 rounded-lg border border-white/[0.08] bg-[#19191b] pl-9 pr-3 text-xs text-[#ededed] placeholder-[#85858b] outline-none focus:border-[#3b82f6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {filteredTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className="group overflow-hidden rounded-xl border border-white/[0.08] bg-[#19191b] transition-colors duration-150 hover:border-white/[0.16]"
              >
                <div
                  className="relative flex h-40 flex-col justify-between p-4"
                  style={{ background: tpl.accentGradient }}
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-black/55 px-2 py-0.5 text-[11px] text-[#ededed]">
                      {tpl.tag}
                    </span>
                    <span className="font-mono text-[11px] text-white/80 tabular-nums">
                      {tpl.nodes.length} 节点
                    </span>
                  </div>
                  <div className="flex items-end justify-between">
                    <span className="text-xs text-white/85">{tpl.industry}</span>
                    <button
                      onClick={() => {
                        const proj = createProjectFromTemplate(tpl);
                        router.push(`/canvas/${proj.id}`);
                      }}
                      className="h-8 rounded-lg bg-[#ededed] px-3 text-xs font-medium text-[#111112] transition-colors duration-150 hover:bg-white"
                    >
                      载入画布
                    </button>
                  </div>
                </div>
                <div className="p-4">
                  <div className="truncate text-sm font-medium text-[#ededed]">{tpl.name}</div>
                  <p className="mt-1 line-clamp-2 text-xs text-[#85858b]">{tpl.description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
