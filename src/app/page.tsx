"use client";

import { visualLayout } from "@/data/designReviewSkills";
import { wantsLayoutReview } from "@/data/visualLayout";
import { memoryFor } from "@/lib/director/memory";
import { startDirector } from "@/store/directorSessions";
import { chosenDirection, makePlan, planSummary, pricePlan, revisedPrice } from "@/lib/director/plan";
import { directorExamples, routeSkills, isReviewOnly, skills as directorSkills } from "@/lib/director/routing";
import { submissionNotice } from "@/lib/api/taskProgress";
import { operationHeaders } from "@/lib/operations/activity";
import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clapperboard,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Package,
  Paperclip,
  Puzzle,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Upload,
  UserCheck,
  Video,
  Workflow,
  X,
} from "lucide-react";
import { TaskStarts, starterText } from "@/components/skills/TaskStarts";
import { ReferenceRoles } from "@/components/skills/ReferenceRoles";
import { referenceInstructions, referenceLimit, type InputImage } from "@/lib/skills/references";
import {
  getWorkflow,
  searchSkills,
  skillExample,
  skillInstructions,
  slashQuery,
} from "@/lib/skills/workflow";
import { StudioImage } from "@/components/StudioImage";
import { studioImageUrl } from "@/data/studioImages";
import { AppShell } from "@/components/shell/AppShell";
import { MediaPickerModal } from "@/components/modals/MediaPickerModal";
import { TemplateRemakeModal } from "@/components/modals/TemplateRemakeModal";
import { AI_APPS } from "@/data/apps";
import { TEMPLATES, type CatalogTemplate } from "@/data/templates";
import { useStudioStore } from "@/store/useStudioStore";
import type {
  CreationMode,
  SkillDefinition,
  StudioEdge,
  StudioNode,
} from "@/types/studio";

export default function HomePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const {
    manualConfirm,
    designPreference,
    setManualConfirm,
    activeBrandKitId,
    activeTeamId,
    directorMemories,
    setActiveBrandKitId,
    selectedSkillId,
    setSelectedSkillId,
    brandKits,
    products,
    assets,
    projects,
    getAllSkills,
    incrementSkillUsage,
    createProject,
    addNodeToProject,
    setProjectGraph,
    appendMessage,
    addTask,
    tasks,
    setTasksDrawerOpen,
    deductCredits,
    apiConfig,
    setSkillModalOpen,
    pushToast,
  } = useStudioStore();

  const [heroTab, setHeroTab] = useState<"generate" | "canvas" | "director">(selectedSkillId ? "generate" : "director");
  const directing = heroTab === "director";
  const [planMode,setPlanMode] = useState("preview");
  const livePlan=planMode!=="preview";
  const [autoBudget,setAutoBudget] = useState(0);
  const [memoryId,setMemoryId] = useState("");
  const [skipBrandMemory,setSkipBrandMemory] = useState(false);
  React.useEffect(()=>{ setSkipBrandMemory(false); setMemoryId(""); },[activeTeamId,activeBrandKitId]);
  const [creationMode, setCreationMode] = useState<CreationMode>("agent");
  const [refMenuOpen, setRefMenuOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [brandMenuOpen, setBrandMenuOpen] = useState(false);
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);
  const [mentionMenuOpen, setMentionMenuOpen] = useState(false);
  const [mediaPickerTab, setMediaPickerTab] = useState<null | "products" | "assets">(null);

  const [prompt, setPrompt] = useState("");
  const composerPanel = useRef<HTMLDivElement>(null);
  const closeMenus = React.useCallback(() => {
    setRefMenuOpen(false);
    setBrandMenuOpen(false);
    setModeMenuOpen(false);
    setSlashMenuOpen(false);
    setMentionMenuOpen(false);
  }, []);
  const menusOpen = refMenuOpen || modeMenuOpen || brandMenuOpen || slashMenuOpen || mentionMenuOpen;
  React.useEffect(() => {
    if (!menusOpen) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !composerPanel.current?.contains(event.target)) closeMenus();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [menusOpen, closeMenus]);
  const [chosenRef, setRefImage] = useState<InputImage | null>();
  const [submitting, setSubmitting] = useState(false);
  const [quick, setQuickResult] = useState<{
    url?: string;
    mediaType?: "image" | "video";
    note?: string;
    durationMs?: number;
    taskId?: string;
  } | null>(null);

  const currentTask = quick?.taskId ? tasks.find(t => t.id === quick.taskId) : undefined;
  const quickResult = currentTask ? {
    ...quick, url: currentTask.outputUrl, mediaType: currentTask.outputMediaType,
    note: currentTask.error || currentTask.outputText || quick?.note,
  } : quick;
  const [tplFilter, setTplFilter] = useState<string>("精选");
  const [tplQuery, setTplQuery] = useState("");
  const [remakeTemplate, setRemakeTemplate] = useState<CatalogTemplate | null>(null);

  const allSkills = getAllSkills();
  const selectedSkill = allSkills.find((s) => s.id === selectedSkillId) || null;
  const refImage = chosenRef === undefined ? skillExample(selectedSkill, assets) : chosenRef;
  const setSelectedSkill = (sk: SkillDefinition | null) => {
    if (sk?.id !== selectedSkillId && chosenRef === null) setRefImage(undefined);
    setSelectedSkillId(sk?.id || null);
  };
  const [roleImages, setRoleImages] = useState<InputImage[]>([]);
  const [mainRole, setMainRole] = useState<InputImage["role"]>();
  const composer = useRef<HTMLTextAreaElement>(null);
  const lastSuggestion = useRef("");
  const planning = heroTab === "canvas" || creationMode === "agent";
  const planningSkill = selectedSkill ?? ((directing || planning) && wantsLayoutReview(prompt, !!refImage) ? visualLayout : null);
  const role = mainRole ?? (planningSkill?.id === visualLayout.id ? "待审稿" : undefined);
  const images = refImage ? [{ ...refImage, role }, ...roleImages] : [];
  const limit =
    directing ? 4 : planning && planningSkill?.responseMode === "visual-text"
      ? 4
      : !planning && creationMode === "video"
        ? 1
        : referenceLimit(apiConfig.imageProtocol, apiConfig.imageModel);
  const productInfo = products.find((p) => !p.deleted && p.id === chosenRef?.productId);
  const lastSkill = useRef<string | null>(null);
  React.useEffect(() => {
    if (!selectedSkill) {
      lastSkill.current = null;
      return;
    }
    if (lastSkill.current === selectedSkill.id) return;
    lastSkill.current = selectedSkill.id;
    const suggested = starterText(selectedSkill);
    const previous = lastSuggestion.current;
    setPrompt((value) => (!value.trim() || value.trim() === previous ? suggested : value));
    lastSuggestion.current = suggested.trim();
    setCreationMode("agent");
    setHeroTab(t=>t==="director"?"generate":t);
  }, [selectedSkill]);
  const activeBrandKit = brandKits.find((b) => b.id === activeBrandKitId) || null;
  const newPrice=directing&&revisedPrice(prompt);
  const routed=useMemo(()=>directing&&prompt.trim()?routeSkills(prompt):[],[directing,prompt]);
  const spec=useMemo(()=>{
    if(!directing||newPrice||isReviewOnly(prompt))return {};
    try{return {summary:planSummary(prompt,routed,livePlan,planMode==="auto"?autoBudget:undefined)}}catch(e){return {error:e instanceof Error?e.message:"请核对制作要求"}}
  },[prompt,routed,directing,newPrice,livePlan,planMode,autoBudget]);
  const brandMemory=memoryFor(directorMemories,activeTeamId,activeBrandKit?.id);
  const scopedProjects=projects.filter(p=>(p.teamId??"team-personal")===activeTeamId&&(!activeBrandKit||p.brandKitId===activeBrandKit.id));
  const memories=scopedProjects.filter(p=>!p.deleted && (newPrice
    ? p.director?.steps.some(s=>s.action==="layout"&&p.nodes.some(n=>n.id===s.id&&n.data.status==="done"))
    : chosenDirection(p)));
  const memory=memories.find(p=>p.id===memoryId);
  const featuredApps = AI_APPS.filter((a) => a.featured);
  const spotlightApps = featuredApps.slice(0, 2);
  const gridApps = featuredApps.slice(2);
  const activeProducts = products.filter((p) => !p.deleted);
  const activeAssets = assets.filter((a) => !a.deleted);
  const recentCanvases = projects.filter((p) => !p.deleted).slice(0, 4);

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
    setSlashMenuOpen(slashQuery(val) !== null);
    setMentionMenuOpen(val.endsWith("@"));
  };

  const handlePickSkill = (sk: SkillDefinition) => {
    setSelectedSkill(sk);
    setSlashMenuOpen(false);
    const current =
      !slashMenuOpen || slashQuery(prompt) === null ? prompt.trim() : prompt.replace(/\/[^/\s]*$/, "").trim();
    const suggested = starterText(sk);
    setPrompt(!current || current === lastSuggestion.current ? suggested : current);
    lastSuggestion.current = suggested.trim();
    setCreationMode("agent");
    composer.current?.focus();
  };

  const handleMentionPick = (label: string, imageUrl?: string, productId?: string) => {
    setPrompt((prev) => `${prev.replace(/@$/, "")}@[${label}] `);
    if (imageUrl && !refImage) {
      setRefImage({ name: label, url: imageUrl, productId });
    }
    setMentionMenuOpen(false);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRefImage({ name: file.name, url: String(reader.result) });
      pushToast(`已添加参考图「${file.name}」`, "success");
    };
    reader.readAsDataURL(file);
  };

  const handleUseDemoProduct = () => {
    setRoleImages([]);
    setMainRole(undefined);
    setRefImage({ name: "Lumina Air Pro 示例商品", url: studioImageUrl("cyber-audio") });
    setPrompt(
      "为这款磨砂深空灰无线降噪耳机规划一套 3:4 电商主图与 5 秒质感短视频开场，强调阳极氧化金属光泽与静谧空间感"
    );
    setSelectedSkill(allSkills[0] || null);
    pushToast("已载入示例商品与推荐技能", "info");
  };

  const handleStop = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setSubmitting(false);
    setQuickResult({ note: "已由你手动停止本次任务" });
    pushToast("已停止当前生成任务", "warn");
  };

  const handleSubmit = async () => {
    if (!prompt.trim() || submitting) return;
    if (images.length > limit) {
      pushToast("请先减少参考图或切换支持多图的模型", "error");
      return;
    }
    const intent = [
      prompt,
      productInfo && [productInfo.name, productInfo.sku, productInfo.sellingPoints].join(" · "),
    ]
      .filter(Boolean)
      .join("\n");
    const controller = new AbortController();
    abortRef.current = controller;
    const startedAt = Date.now();
    setSubmitting(true);
    setQuickResult(null);

    try {
      if(directing){
        if(newPrice){
          const {nodes,edges,director}=pricePlan(prompt.trim(),scopedProjects,memory?.id??"");
          const p=createProject(director.title+" · 改价 ¥"+director.price,nodes,edges,director);
          void startDirector(p.id);
          router.push("/canvas/"+p.id);
          return;
        }
        if(prompt.trim().length>2000)throw Error("请将项目需求控制在 2000 字以内");
        if(spec.error)throw Error(spec.error);
        let selection=routed, shotCount:number|undefined, guides:string[]|undefined;
        if(livePlan){
          const res=await fetch("/api/agent",{
            method:"POST",headers:operationHeaders(useStudioStore.getState().activeTeamId),signal:controller.signal,
            body:JSON.stringify({director:"plan",prompt,apiConfig})
          });
          const result=await res.json();
          if(!res.ok)throw Error(result.error||"无法规划");
          selection=result.selection;
          shotCount=result.shotCount;
          guides=result.guides;
        }
        if(!selection.length)throw Error("请说明需要的成品，例如海报、商品套图、图文或广告短片");
        if(controller.signal.aborted)return;
        const latest=useStudioStore.getState()
        if(latest.activeTeamId!==activeTeamId||latest.activeBrandKitId!==activeBrandKitId||
          memoryFor(latest.directorMemories,activeTeamId,activeBrandKit?.id)!==brandMemory)
          throw Error("团队、品牌或记忆已变更，请重新提交需求");
        const {nodes,edges,director}=makePlan({
          request:prompt.trim(),references:images,selection,shotCount,guides,budget:planMode==="auto"?autoBudget:undefined,brand:activeBrandKit,preference:designPreference,
          product:productInfo&&[productInfo.name,productInfo.sku,productInfo.sellingPoints].join(" · "),
          brandMemory:skipBrandMemory||memory?undefined:brandMemory?.text,
          memory:memory&&chosenDirection(memory),mode:livePlan?"live":"preview",strategy:planMode==="live"?"confirm":"auto",
        });
        const p=createProject(prompt.trim().slice(0,24),nodes,edges,director);
        if(planMode==="auto"||planMode==="preview")void startDirector(p.id);
        for(const id of new Set(director.steps.map(s=>s.skill)))incrementSkillUsage(id);
        router.push("/canvas/"+p.id);
        return;
      }
      if (
        planning &&
        planningSkill &&
        (images.length > 1 ||
          planningSkill.responseMode === "visual-text" ||
          planningSkill.id === "reference-director")
      ) {
        const id = useStudioStore
          .getState()
          .launchSkill(planningSkill, {
            subject: prompt.trim().slice(0, 38),
            details: intent,
            brand: activeBrandKit,
            reference: refImage,
            references: images,
          });
        router.push("/canvas/" + id);
        return;
      }
      if (selectedSkill) {
        incrementSkillUsage(selectedSkill.id);
      }

      if (heroTab === "canvas" || creationMode === "agent") {
        const res = await fetch("/api/agent", {
          method: "POST",
          headers: operationHeaders(useStudioStore.getState().activeTeamId),
          signal: controller.signal,
          body: JSON.stringify({
            prompt: images.length ? [intent, referenceInstructions(images)].join("\n") : intent,
            skill: selectedSkill,
            preference: designPreference,
            referenceName: refImage?.name,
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
          const uploadNode = addNodeToProject(
            proj.id,
            "upload",
            { x: 60, y: 120 },
            {
              label: refImage.name,
              outputUrl: refImage.url,
              referenceRole: mainRole,
              status: "done",
            },
          );
          createdNodes.push(uploadNode);
          prevId = uploadNode.id;
        }

        for (const [i, im] of roleImages.entries())
          if (refImage)
            createdNodes.push(
              addNodeToProject(
                proj.id,
                "upload",
                { x: 60, y: 580 + 460 * i },
                { label: im.name, outputUrl: im.url, referenceRole: im.role, status: "done" },
              ),
            );
        const planned = Array.isArray(data.plannedNodes) ? data.plannedNodes : [];
        planned.forEach(
          (
            p: {
              nodeType: "text" | "image" | "video" | "script" | "audio" | "director";
              label: string;
              content?: string;
              prompt?: string;
              shots?: StudioNode["data"]["shots"];
              connectToPrev?: boolean;
              fromIndex?: number;
              aspectRatio?: string;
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
                aspectRatio: p.aspectRatio,
                ...(p.shots ? { shots: p.shots } : {}),
                status: p.nodeType === "text" || p.nodeType === "script" ? "done" : "idle",
              }
            );
            createdNodes.push(node);
            const parent =
              p.fromIndex !== undefined
                ? createdNodes[images.length + p.fromIndex]?.id
                : p.connectToPrev === false
                  ? null
                  : prevId;
            const parents = new Set([parent]);
            if (
              refImage &&
              (idx === 0 ||
                (p.nodeType === "image" &&
                  (p.fromIndex === 0 ||
                    (p.fromIndex === undefined &&
                      !createdNodes.some((n) => n.id === parent && n.data.nodeType === "image")))) ||
                (p.nodeType === "video" && p.fromIndex === 0))
            )
              for (const upload of createdNodes.slice(0, images.length)) parents.add(upload.id);
            for (const source of parents) if (source) createdEdges.push({id:"edge-"+source+"-"+node.id, source, target:node.id, animated:true});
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
          appliedActions: planned.map((p: { label: string }) => p.label),
          pendingConfirmation: data.needsConfirmation
            ? {
                actionLabel: "批准并执行媒体生成节点",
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
      const skillAspect = selectedSkill?.workflow?.deliverables.find(
        (output) => output.nodeType === (isVid ? "video" : "image")
      )?.aspectRatio;
      const generationPrompt = [
        intent,
        referenceInstructions(images),
        activeBrandKit?.rules?.map((r) => r.text).join("、"),
        selectedSkill && skillInstructions(selectedSkill),
        designPreference,
      ]
        .filter(Boolean)
        .join("\n");
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: operationHeaders(useStudioStore.getState().activeTeamId),
        signal: controller.signal,
        body: JSON.stringify({
          appSlug: isVid ? "video-generate" : "image-generate",
          appName: isVid ? "AI 生成视频" : "AI 生成图片",
          prompt: generationPrompt,
          aspectRatio: skillAspect || (isVid ? "16:9" : "3:4"),
          referenceImageUrl: refImage?.url,
          additionalImages: images.slice(1).map((im) => im.url),
          requireReference: !!refImage,
          accentHex: activeBrandKit?.secondaryColor || "#e5a03b",
          apiConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "生成失败");

      const notice = submissionNotice(data, isVid);
      const taskId = crypto.randomUUID();
      const cost = isVid ? 28 : 11;
      deductCredits(cost, isVid ? "主页快速出片" : "主页快速出图");
      addTask({
        id: taskId,
        appSlug: isVid ? "video-generate" : "image-generate",
        appName: isVid ? "AI 生成视频" : "AI 生成图片",
        prompt: generationPrompt,
        status: data.status === "running" ? "running" : "succeeded",
        creditsUsed: cost,
        providerMode: data.providerMode,
        providerLabel: data.providerLabel,
        outputUrl: data.outputUrl,
        outputMediaType: data.outputMediaType,
        outputText: data.status === "running" ? notice : data.note,
        externalPoll: data.externalPoll,
        createdAt: new Date().toISOString(),
      });
      setQuickResult({
        url: data.outputUrl,
        mediaType: data.outputMediaType,
        note: notice,
        taskId: data.status === "running" ? taskId : undefined,
        durationMs: Date.now() - startedAt,
      });
      pushToast(notice, data.status === "running" ? "info" : "success");
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      setQuickResult({
        note: err instanceof Error ? err.message : "执行失败，请检查 API 配置",
      });
      pushToast(directing && err instanceof Error ? err.message : "执行出错，请检查 API 配置或重试", "error");
    } finally {
      abortRef.current = null;
      setSubmitting(false);
    }
  };

  const modeLabels: Record<CreationMode, { label: string; desc: string }> = {
    agent: { label: "Agent 模式", desc: "描述需求，Agent 自动规划画布步骤并生成" },
    image: { label: "图片生成", desc: "直接依提示词与参考图调用图像通道" },
    video: { label: "视频生成", desc: "直接调用可灵 / 即梦 / Fal 生成视频片段" },
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-[1380px] space-y-10 px-4 py-5 sm:px-6 sm:py-8 lg:px-8 xl:space-y-12 xl:px-10">
        {/* Studio Command Center */}
        <section className="lf-enter space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-[2rem]">
                今天想做什么设计？
              </h1>
              <p className="mt-2 text-sm text-[var(--ink-2)] sm:text-base">
                输入 <span className="lf-kbd">/</span> 调用技能，<span className="lf-kbd">@</span> 引用商品或素材
              </p>
            </div>

            <div role="group" aria-label="创作方式" className="grid grid-cols-3 rounded-xl bg-[var(--bg)] p-1 max-sm:w-full">
              <button aria-pressed={directing} onClick={()=>{setSelectedSkill(null);setCreationMode("agent");setHeroTab("director")}}
                className={`min-h-10 whitespace-nowrap rounded-lg px-2 text-sm font-medium ${directing?"bg-[var(--panel-3)] text-[var(--ink-1)]":"text-[var(--ink-3)] hover:text-[var(--ink-1)]"}`}>
                一句话创作
              </button>
              <button
                aria-pressed={heroTab === "generate"}
                onClick={() => setHeroTab("generate")}
                className={`min-h-10 whitespace-nowrap rounded-lg px-4 text-sm font-medium transition-colors ${
                  heroTab === "generate"
                    ? "bg-[var(--panel-3)] text-[var(--ink-1)]"
                    : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                }`}
              >
                快速创作
              </button>
              <button
                aria-pressed={heroTab === "canvas"}
                onClick={() => { setCreationMode("agent"); setHeroTab("canvas"); }}
                className={`min-h-10 whitespace-nowrap rounded-lg px-4 text-sm font-medium transition-colors ${
                  heroTab === "canvas"
                    ? "bg-[var(--panel-3)] text-[var(--ink-1)]"
                    : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                }`}
              >
                节点画布
              </button>
            </div>
          </div>

          {heroTab === "canvas" && recentCanvases.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--rail)] px-4 py-3">
              <span className="text-xs text-[var(--ink-3)]">最近画布</span>
              {recentCanvases.map((p) => (
                <Link
                  key={p.id}
                  href={`/canvas/${p.id}`}
                  className="flex min-h-9 max-w-full items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--ink-1)] transition-colors hover:border-[var(--accent)]/50"
                >
                  <Workflow className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span className="truncate" title={p.name}>{p.name}</span>
                </Link>
              ))}
              <button
                onClick={() => {
                  const p = createProject();
                  router.push(`/canvas/${p.id}`);
                }}
                className="lf-btn-primary ml-auto h-9 whitespace-nowrap rounded-lg px-3 text-xs"
              >
                + 新建空白画布
              </button>
            </div>
          )}

          {/* Composer Centerpiece */}
          <div
            ref={composerPanel}
            className="lf-composer-shell relative rounded-2xl px-3 pb-3 pt-4 sm:px-5 sm:pb-4 sm:pt-5"
          >
            {selectedSkill && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2.5 text-xs text-[var(--ink-1)]">
                  <span className="font-mono font-semibold text-[var(--accent)]">/</span>
                  <span>{selectedSkill.name}</span>
                  <button
                    onClick={() => setSelectedSkill(null)}
                    aria-label="移除技能"
                    className="ml-1 text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                </span>
                <span className="text-xs text-[var(--ink-2)]">
                  {getWorkflow(selectedSkill)
                    .deliverables.map((d) => d.name)
                    .join(" · ")}
                </span>
              </div>
            )}
            {(refImage || selectedSkill?.id === "reference-director") && (
              <div className="mb-4 max-w-xl">
                <ReferenceRoles
                  review={planningSkill?.responseMode === "visual-text"}
                  images={images}
                  onChange={(items) => {
                    setRefImage(items[0] ?? null);
                    setMainRole(items[0]?.role);
                    setRoleImages(items.slice(1));
                  }}
                  limit={limit}
                />
              </div>
            )}
            {productInfo && selectedSkill?.id === "shop-gallery" && (
              <Link
                className="mb-3 inline-block text-xs text-[var(--accent)]"
                href={"/apps/ecommerce-kit?product=" + encodeURIComponent(productInfo.id)}
              >
                用 {productInfo.name} 先试拍 1 张 →
              </Link>
            )}
            <div className="relative">
              <textarea
                ref={composer}
                aria-label="创作需求"
                onFocus={() => { setRefMenuOpen(false); setModeMenuOpen(false); setBrandMenuOpen(false); }}
                rows={3}
                value={prompt}
                onChange={(e) => handlePromptChange(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    handleSubmit();
                  }
                }}
                placeholder={directing?"例如，给春山乌龙做新品上市推广，需要小红书图文、电商主图和 15 秒抖音广告…":"描述你的想法，或添加一张商品图开始创作…"}
                className="block min-h-24 w-full resize-y bg-transparent px-1 text-base leading-relaxed sm:text-lg text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none"
              />

              {/* Slash Autocomplete */}
              {slashMenuOpen && (
                <div className="lf-enter absolute left-0 top-full z-30 w-80 max-w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-1.5 shadow-[var(--shadow-lg)]">
                  <div className="px-2.5 py-1.5 text-meta font-medium text-[var(--ink-3)]">
                    选择技能 (/ 快捷唤起)
                  </div>
                  <div className="max-h-56 space-y-0.5 overflow-y-auto">
                    {searchSkills(allSkills, slashQuery(prompt) || "").slice(0, 18).map((sk) => (
                      <button
                        key={sk.id}
                        onClick={() => handlePickSkill(sk)}
                        className="flex w-full flex-col rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--panel-2)]"
                      >
                        <span className="text-xs font-medium text-[var(--ink-1)]">
                          <span className="text-[var(--accent)]">/</span> {sk.name}
                        </span>
                        <span className="line-clamp-1 text-meta text-[var(--ink-3)]">
                          {sk.description}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* @ Mention Autocomplete */}
              {mentionMenuOpen && (
                <div className="lf-enter absolute left-0 top-full z-30 w-80 max-w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-1.5 shadow-[var(--shadow-lg)]">
                  <div className="px-2.5 py-1.5 text-meta font-medium text-[var(--ink-3)]">
                    添加参考主体 (@ 商品 / 素材 / 模特)
                  </div>
                  <div className="max-h-56 space-y-0.5 overflow-y-auto">
                    {activeProducts.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => handleMentionPick(p.name, p.imageUrl,p.id)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-2)]"
                      >
                        <span className="truncate">@{p.name}</span>
                        <span className="text-meta text-[var(--ink-3)]">商品</span>
                      </button>
                    ))}
                    {activeAssets.slice(0, 6).map((a) => (
                      <button
                        key={a.id}
                        onClick={() => handleMentionPick(a.name, a.url)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-2)]"
                      >
                        <span className="truncate">@{a.name}</span>
                        <span className="text-meta text-[var(--ink-3)]">素材</span>
                      </button>
                    ))}
                    {brandKits.map((bk) => (
                      <button
                        key={bk.id}
                        onClick={() => {
                          setActiveBrandKitId(bk.id);
                          handleMentionPick(bk.fixedModelName || bk.name, bk.fixedModelImage);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-2)]"
                      >
                        <span className="truncate">@{bk.fixedModelName || bk.name}</span>
                        <span className="text-meta text-[var(--ink-3)]">品牌/模特</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

            </div>
            {directing&&<div className="space-y-3 px-1">
              <div className="flex flex-wrap gap-2">
                {directorExamples.map(([name,example])=><button key={name} className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--ink-2)] hover:border-[var(--accent)]" onClick={()=>{handlePromptChange(example);composer.current?.focus()}}>{name}</button>)}
              </div>
              {!newPrice&&brandMemory&& !memory && <div className="flex items-start gap-3 text-xs leading-relaxed text-[var(--ink-2)]">
                <label className="flex min-w-0 flex-1 items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={!skipBrandMemory} disabled={submitting} onChange={e=>setSkipBrandMemory(!e.target.checked)}/>
                  <span className="break-words">沿用品牌记忆 · {brandMemory.text}</span>
                </label>
                <button disabled={submitting} type="button" className="shrink-0 hover:text-[var(--accent)]" onClick={()=>{
                  useStudioStore.setState(s=>({directorMemories:s.directorMemories.filter(m=>m!==brandMemory)}))
                  setSkipBrandMemory(false)
                }}>忘记此条</button>
              </div>}
              <p className="text-xs leading-relaxed text-[var(--ink-2)]" aria-live="polite">
                {spec.error?<span role="alert" className="text-[var(--down)]">{spec.error}。</span>:spec.summary?<span className="text-[var(--accent)]">{spec.summary}。 </span>:null}
                {newPrice?"沿用原海报，另存价签 ¥"+newPrice+"。":!spec.summary&&!spec.error&&routed.length>0?"本地推荐 · "+routed.map(id=>directorSkills.get(id)?.name).join(" / ")+"。 ":""}
                {newPrice?"仅本地排样，不调用模型。":planMode==="auto"?"立即调用已配置的模型，视频会抽帧送审，按媒体积分上限执行。文字调用另计，实际费用由供应商结算。":livePlan?"创建计划会调用一次对话模型，进入画布后再确认制作。":"预演不调用模型，视频以静帧示意。"}
              </p>
            </div>}
            {/* Action Toolbar */}
            <div className="lf-composer-tools mt-3 flex flex-wrap items-end gap-3 border-t border-[var(--border)] pt-3">
              <div className="grid w-full grid-cols-2 items-center gap-2 sm:flex sm:w-auto sm:flex-wrap">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelect}
                  className="hidden"
                />

                {/* 3-Source Add Reference Menu */}
                <div className="sm:relative">
                  <button
                    aria-expanded={refMenuOpen}
                    onClick={() => {
                      setRefMenuOpen(!refMenuOpen);
                      setModeMenuOpen(false);
                      setBrandMenuOpen(false);
                    }}
                    className="flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 text-xs text-[var(--ink-2)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-1)]"
                  >
                    <Paperclip className="size-4 text-[var(--ink-3)]" strokeWidth={1.6} />
                    <span>新增参考</span>
                    <ChevronDown className="size-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                  </button>
                  {refMenuOpen && (
                    <div className="lf-enter absolute left-3 top-full z-30 mt-1 w-48 sm:left-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-1.5 shadow-[var(--shadow-lg)]">
                      <button
                        onClick={() => {
                          setRefMenuOpen(false);
                          fileInputRef.current?.click();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-2)]"
                      >
                        <Upload className="size-4 text-[var(--ink-3)]" />
                        <span>上传图片</span>
                      </button>
                      <button
                        onClick={() => {
                          setRefMenuOpen(false);
                          setMediaPickerTab("products");
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-2)]"
                      >
                        <Package className="size-4 text-[var(--ink-3)]" />
                        <span>从商品选择</span>
                      </button>
                      <button
                        onClick={() => {
                          setRefMenuOpen(false);
                          setMediaPickerTab("assets");
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-2)]"
                      >
                        <FolderOpen className="size-4 text-[var(--ink-3)]" />
                        <span>从素材选择</span>
                      </button>
                    </div>
                  )}
                </div>

                {directing?<><select aria-label="规划方式" disabled={submitting} value={planMode} onChange={e=>setPlanMode(e.target.value)} className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2 text-xs">
                  <option value="preview">本地预演</option><option value="live">AI 规划与制作</option><option value="auto">AI 全自动</option>
                </select>
                {planMode==="auto"&&<label className="text-xs">媒体积分上限 <input type="number" min={0} disabled={submitting} className="min-h-10 w-20 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2" value={autoBudget} onChange={e=>{const b=Number(e.target.value);if(Number.isSafeInteger(b)&&b>=0)setAutoBudget(b)}}/></label>}
                {memories.length>0&&<select aria-label="沿用创意方向" className="min-h-10 max-w-40 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2 text-xs" value={memory?.id??""} onChange={e=>setMemoryId(e.target.value)}>
                  <option value="">新创意方向</option>
                  {memories.map(p=><option key={p.id} value={p.id}>沿用 · {p.name}</option>)}
                </select>}</>:<>
                <button
                  onClick={handleUseDemoProduct}
                  className="min-h-10 whitespace-nowrap rounded-lg px-2.5 text-xs text-[var(--ink-2)] transition-colors hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
                >
                  使用示例商品
                </button>

                {/* Creation Mode */}
                <div className="sm:relative">
                  <button
                    aria-expanded={modeMenuOpen}
                    onClick={() => {
                      setModeMenuOpen(!modeMenuOpen);
                      setBrandMenuOpen(false);
                      setRefMenuOpen(false);
                    }}
                    className="flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 text-xs font-medium text-[var(--ink-1)] transition-colors hover:border-[var(--border-strong)]"
                  >
                    {creationMode === "agent" ? (
                      <Workflow className="size-4 text-[var(--accent)]" strokeWidth={1.6} />
                    ) : creationMode === "image" ? (
                      <ImageIcon className="size-4 text-[var(--accent)]" strokeWidth={1.6} />
                    ) : (
                      <Video className="size-4 text-[var(--accent)]" strokeWidth={1.6} />
                    )}
                    <span>{modeLabels[creationMode].label}</span>
                    <ChevronDown className="size-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                  </button>
                  {modeMenuOpen && (
                    <div className="lf-enter absolute left-3 top-full z-30 mt-1 w-64 sm:left-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-1.5 shadow-[var(--shadow-lg)]">
                      {(["agent", "image", "video"] as CreationMode[]).map((m) => (
                        <button
                          key={m}
                          onClick={() => {
                            if (
                              m !== "agent" &&
                              selectedSkill &&
                              !getWorkflow(selectedSkill).deliverables.some((o) => o.nodeType === m)
                            ) {
                              setSelectedSkill(null);
                              if (prompt.trim() === lastSuggestion.current) setPrompt("");
                            }
                            setCreationMode(m);
                            if (m !== "agent") setHeroTab("generate");
                            setModeMenuOpen(false);
                          }}
                          className="flex w-full items-start justify-between rounded-lg px-3 py-2 text-left transition-colors hover:bg-[var(--panel-2)]"
                        >
                          <div>
                            <div className="text-xs font-medium text-[var(--ink-1)]">
                              {modeLabels[m].label}
                            </div>
                            <div className="mt-0.5 text-meta text-[var(--ink-3)]">
                              {modeLabels[m].desc}
                            </div>
                          </div>
                          {creationMode === m && (
                            <Check className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  onClick={() => setSkillModalOpen(true)}
                  className="flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 text-xs text-[var(--ink-2)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-1)]"
                >
                  <SlidersHorizontal className="size-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                  <span>技能</span>
                </button>

                {/* Manual Confirm */}
                <button
                  aria-pressed={manualConfirm}
                  onClick={() => setManualConfirm(!manualConfirm)}
                  title="结构操作直接执行，消耗算力的生成先询问确认"
                  className={`flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs transition-colors ${
                    manualConfirm
                      ? "border-[var(--auto)]/35 bg-[var(--auto-soft)] text-[var(--auto)]"
                      : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-3)]"
                  }`}
                >
                  <ShieldCheck className="size-4" strokeWidth={1.6} />
                  <span>手动确认</span>
                </button>

                </>}
                {/* Brand Kit */}
                <div className="sm:relative">
                  <button
                    aria-expanded={brandMenuOpen}
                    onClick={() => {
                      setBrandMenuOpen(!brandMenuOpen);
                      setModeMenuOpen(false);
                      setRefMenuOpen(false);
                    }}
                    className="flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 text-xs text-[var(--ink-2)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-1)]"
                  >
                    <Layers className="size-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                    <span className="max-w-28 truncate">
                      {activeBrandKit ? `品牌：${activeBrandKit.name}` : "品牌套件"}
                    </span>
                    <ChevronDown className="size-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                  </button>
                  {brandMenuOpen && (
                    <div className="lf-enter absolute right-3 top-full z-30 mt-1 w-64 sm:right-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-1.5 shadow-[var(--shadow-lg)]">
                      <button
                        onClick={() => {
                          setActiveBrandKitId(null);
                          setBrandMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs text-[var(--ink-2)] hover:bg-[var(--panel-2)]"
                      >
                        <span>不启用品牌套件</span>
                        {!activeBrandKitId && (
                          <Check className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
                        )}
                      </button>
                      {brandKits.map((bk) => (
                        <button
                          key={bk.id}
                          onClick={() => {
                            setActiveBrandKitId(bk.id);
                            setBrandMenuOpen(false);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-2)]"
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ background: bk.secondaryColor }}
                            />
                            <span className="truncate">{bk.name}</span>
                          </span>
                          {activeBrandKitId === bk.id && (
                            <Check className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="ml-auto flex items-center justify-end gap-3 max-sm:w-full">
                {submitting ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[var(--down)]/45 bg-[var(--down-soft)] px-4 text-sm font-medium text-[var(--down)] max-sm:w-full"
                  >
                    <Square className="size-3 fill-current" />
                    停止当前执行
                  </button>
                ) : (
                  <button
                    disabled={!prompt.trim() || images.length > limit || !!spec.error}
                    onClick={handleSubmit}
                    className="lf-btn-primary flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-5 text-sm max-sm:w-full"
                  >
                    {directing ? newPrice?"另存改价稿":planMode==="auto"?"开始自动制作":livePlan?"AI 规划":"开始预演" : planning ? "进入画布编排" : "立即生成"}
                    <ArrowRight size={17} />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-xs text-[var(--ink-2)] sm:gap-x-5 sm:pt-5">
            <h2 className="mr-auto text-lg font-semibold text-[var(--ink-1)] sm:text-xl">从任务开始</h2>
            <Link className="flex min-h-9 items-center gap-1.5 hover:text-[var(--accent)]" href="/inspiration">
              <Puzzle size={16} />
              灵感采集
            </Link>
            <Link className="flex min-h-9 items-center gap-1 hover:text-[var(--accent)]" href="/skills">
              全部技能 <span className="tabular-nums">({allSkills.length})</span><ArrowRight size={16} />
            </Link>
          </div>
          <TaskStarts active={selectedSkill?.id} skills={allSkills} onSelect={handlePickSkill} />
          {/* Quick Direct Result */}
          {quickResult && (
            <div className="lf-surface lf-enter rounded-2xl p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-2)]">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[var(--auto)]" />
                  <span role="status">{quickResult.note}</span>
                  {quickResult.taskId && (
                    <button className="studio-secondary" onClick={() => setTasksDrawerOpen(true)}>查看生成任务</button>
                  )}
                  {quickResult.durationMs && (
                    <span className="font-mono text-meta text-[var(--ink-3)] tabular-nums">
                      · {(quickResult.durationMs / 1000).toFixed(2)}s
                    </span>
                  )}
                </span>
                <button
                  onClick={() => setQuickResult(null)}
                  className="text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                >
                  关闭
                </button>
              </div>
              {quickResult.url &&
                (quickResult.mediaType === "video" ? (
                  <video
                    src={quickResult.url}
                    controls
                    className="mx-auto max-h-96 rounded-xl border border-[var(--border)] bg-black"
                  />
                ) : (
                  <img
                    src={quickResult.url}
                    alt="生成结果"
                    className="mx-auto max-h-96 rounded-xl border border-[var(--border)]"
                  />
                ))}
            </div>
          )}
        </section>

        {/* Core Vertical Studio Apps — Asymmetric Bento Layout (product-ui.md §1) */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">
              热门 AI 应用
            </h2>
            <Link
              href="/apps"
              className="flex items-center gap-1 whitespace-nowrap text-xs text-[var(--ink-3)] transition-colors hover:text-[var(--ink-1)]"
            >
              <span>全部应用</span>
              <span className="font-mono tabular-nums">({AI_APPS.length})</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Link>
          </div>

          {/* Row 1: Two Spotlight Hero Bento Tiles */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {spotlightApps.map((app, idx) => {
              const Icon = idx === 0 ? UserCheck : Clapperboard;
              return (
                <Link
                  key={app.slug}
                  href={`/apps/${app.slug}`}
                  className="lf-surface-interactive group relative flex flex-col justify-between overflow-hidden rounded-2xl p-6"
                >
                  <div className="relative -mx-6 -mt-6 mb-5 aspect-[3/1] overflow-hidden bg-[var(--page)]">
                    <StudioImage
                      image={app.cover}
                      className="h-full w-full object-cover object-[center_40%]"
                      sizes="(min-width: 1024px) 46vw, 100vw"
                      eager
                    />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--panel-2)] ${
                            idx === 0 ? "text-[var(--accent)]" : "text-[var(--auto)]"
                          }`}
                        >
                          <Icon className="h-4 w-4" strokeWidth={1.7} />
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-lg font-semibold text-[var(--ink-1)]">
                              {app.name}
                            </span>
                            {app.badge && (
                              <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-meta font-semibold text-[var(--accent)]">
                                {app.badge}
                              </span>
                            )}
                          </div>
                          <div className="text-meta text-[var(--ink-3)]">{app.category}</div>
                        </div>
                      </div>
                      <span className="rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-2 py-1 font-mono text-meta text-[var(--ink-2)] tabular-nums">
                        {app.estimatedCredits} 额度
                      </span>
                    </div>
                    <p className="mt-3 text-base leading-relaxed text-[var(--ink-2)]">{app.tagline}</p>
                    <div className="mt-4 space-y-1.5">
                      {app.guideSteps.map((st, sIdx) => (
                        <span
                          key={sIdx}
                          className="flex items-baseline gap-2 text-xs text-[var(--ink-2)]"
                        >
                          <span className="mr-1 font-mono text-[var(--ink-3)]">0{sIdx + 1}</span>
                          {st}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3.5 text-xs">
                    <span className="text-[var(--ink-3)]">支持商品 / 素材直选与画布联动</span>
                    <span className="flex items-center gap-1 font-medium text-[var(--accent)] transition-transform group-hover:translate-x-0.5">
                      进入工作台 <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Row 2: 6 Precision Utility Tiles */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {gridApps.map((app) => (
              <Link
                key={app.slug}
                href={`/apps/${app.slug}`}
                className="lf-surface-interactive group flex flex-col rounded-2xl p-5"
              >
                <div className="flex items-start gap-3">
                  <StudioImage image={app.cover} sizes="76px" className="h-16 w-[76px] shrink-0 rounded-lg object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[var(--ink-1)]">{app.name}</span>
                      <span className="shrink-0 font-mono text-meta text-[var(--ink-3)] tabular-nums">
                        {app.estimatedCredits} 额度
                      </span>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">
                      {app.tagline}
                    </p>
                  </div>
                </div>
                <div className="mt-auto flex items-center justify-between pt-2 text-xs text-[var(--ink-3)]">
                  <span className="mt-3">{app.category}</span>
                  <span className="mt-3 flex items-center gap-1 transition-colors group-hover:text-[var(--accent)]">
                    打开工作台 <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Hot Workflow Templates */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">爆款模板</h2>
            <Link
              href="/templates"
              className="flex items-center gap-1 whitespace-nowrap text-xs text-[var(--ink-3)] transition-colors hover:text-[var(--ink-1)]"
            >
              <span>全部模板 ({TEMPLATES.length})</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {["精选", "电商套图", "产品主图视频", "爆款视频", "创意海报"].map((tab) => (
                <button
                  key={tab}
                  onClick={() => setTplFilter(tab)}
                  className={`min-h-9 whitespace-nowrap rounded-lg px-3 text-xs transition-colors ${
                    tplFilter === tab
                      ? "bg-[var(--panel-2)] font-medium text-[var(--ink-1)] shadow-[inset_0_1px_0_rgba(238,240,246,0.06)]"
                      : "text-[var(--ink-3)] hover:bg-[var(--bg)] hover:text-[var(--ink-1)]"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]"
                strokeWidth={1.5}
              />
              <input
                value={tplQuery}
                onChange={(e) => setTplQuery(e.target.value)}
                placeholder="搜索模板或行业"
                aria-label="搜索模板或行业"
                className="h-10 w-56 rounded-lg border border-[var(--border)] bg-[var(--bg)] pl-9 pr-3 text-xs text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="lf-catalog">
            {filteredTemplates.slice(0, 12).map((tpl) => (
              <div
                key={tpl.id}
                onClick={() => setRemakeTemplate(tpl)}
                className="lf-surface-interactive group flex cursor-pointer flex-col overflow-hidden rounded-2xl"
              >
                <div
                  className="lf-image-cover flex aspect-[16/10] flex-col justify-between p-4"
                  style={{ background: tpl.accentGradient }}
                >
                  <StudioImage image={tpl.cover} className="lf-cover-photo" />
                  <div className="flex items-center justify-between">
                    <span className="rounded-md bg-black/55 px-2 py-0.5 text-meta text-white backdrop-blur-xs">
                      {tpl.tag}
                    </span>
                    <span className="rounded-md bg-black/70 px-2 py-0.5 font-mono text-meta text-white/90 tabular-nums">
                      {tpl.nodes.length} 节点
                    </span>
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <span className="text-xs font-medium text-white/90">{tpl.industry}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setRemakeTemplate(tpl);
                      }}
                      className="lf-btn-primary min-h-9 whitespace-nowrap rounded-lg px-3 text-xs"
                    >
                      做同款
                    </button>
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="text-base font-medium text-[var(--ink-1)]">{tpl.name}</div>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--ink-3)]">
                    {tpl.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <MediaPickerModal
        key={mediaPickerTab}
        open={mediaPickerTab !== null}
        initialTab={mediaPickerTab || "products"}
        imagesOnly
        onClose={() => setMediaPickerTab(null)}
        onSelect={(picked) => {
          setRefImage(
            picked.url ? { name: picked.name, url: picked.url, productId: picked.productId } : null,
          );
          if (picked.description && !prompt.trim()) {
            setPrompt(picked.description);
          }
        }}
      />

      <TemplateRemakeModal key={remakeTemplate?.id} template={remakeTemplate} onClose={() => setRemakeTemplate(null)} />
    </AppShell>
  );
}
