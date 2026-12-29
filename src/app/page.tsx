"use client";

import { ConceptProofs } from "@/components/ConceptProofs";
import {compareIdeas,onlyText} from "@/lib/director/brief";
import type {CopyFacts} from "@/lib/director/commerce";
import {cost as plannedCost, type DirectorPlan} from "@/lib/director/plan";
import { ProductionExamples } from "@/components/ProductionExamples";
import { ProjectList } from "@/components/ProjectList";
import { productionName, projectTitle } from "@/lib/director/delivery";
import { visualLayout } from "@/data/designReviewSkills";
import { graphicBrief, wantsLayoutReview } from "@/data/visualLayout";
import { applyVisualIdea, matchVisualIdea } from "@/data/visualCraft";
import { brandHints, memoryInputs, undoMemory, type BrandMemory } from "@/lib/director/memory";
import { startDirector } from "@/store/directorSessions";
import { chosenDirection, makePlan, planSummary, pricePlan, isPriceRevision } from "@/lib/director/plan";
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
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Package,
  Paperclip,
  Puzzle,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Upload,
  Video,
  Workflow,
  X,
} from "lucide-react";
import { TaskStarts, starterText } from "@/components/skills/TaskStarts";
import { ReferenceRoles } from "@/components/skills/ReferenceRoles";
import { VisualIdeaPicker } from "@/components/skills/VisualIdeaPicker";
import { productReference, referenceInstructions, referenceLimit, type InputImage } from "@/lib/skills/references";
import {
  applySkillQuery,
  designConstraints,
  getWorkflow,
  ideaSkills,
  searchSkills,
  skillExample,
  skillInstructions,
  slashQuery,
} from "@/lib/skills/workflow";
import { studioImageUrl } from "@/data/studioImages";
import { AppShell } from "@/components/shell/AppShell";
import { MediaPickerModal } from "@/components/modals/MediaPickerModal";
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
  const [planMode,setPlanMode] = useState<"preview"|"live"|"auto">("preview");
  const [more,setMore]=useState(false);
  const livePlan=planMode!=="preview";
  const [autoBudget,setAutoBudget] = useState(0);
  const [choice,choose]=useState<DirectorPlan["choice"]>();
  const [facts,setFacts]=useState<CopyFacts>({audience:"",verified:"",pending:"",forbidden:""});
  const [memoryId,setMemoryId] = useState("");
  const [omittedHints, setOmittedHints] = useState<string[]>([]);
  const [forgotten, setForgotten] = useState<BrandMemory>();
  React.useEffect(() => {
    setOmittedHints([]);
    setForgotten(undefined);
    setMemoryId("");
  }, [activeTeamId, activeBrandKitId]);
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
  const comparing=compareIdeas(prompt)&&!onlyText(prompt)&&!isReviewOnly(prompt);
  React.useEffect(()=>{choose(undefined);setFacts({audience:"",verified:"",pending:"",forbidden:""})},[activeTeamId,activeBrandKitId,productInfo?.id]);
  const reprice=directing&&isPriceRevision(prompt);
  const routed=useMemo(()=>directing&&prompt.trim()?routeSkills(prompt):[],[directing,prompt]);
  const spec=useMemo(()=>{
    if(!directing||reprice||isReviewOnly(prompt))return {};
    try{return {summary:planSummary(prompt,routed,livePlan,planMode==="auto"?autoBudget:undefined)}}catch(e){return {error:e instanceof Error?e.message:"请核对制作要求"}}
  },[prompt,routed,directing,reprice,livePlan,planMode,autoBudget]);
  const scopedProjects=projects.filter(p=>(p.teamId??"team-personal")===activeTeamId&&(!activeBrandKit||p.brandKitId===activeBrandKit.id));
  const memories=scopedProjects.filter(p=>!p.deleted && (reprice
    ? p.director?.steps.some(s=>s.action==="layout"&&p.nodes.some(n=>n.id===s.id&&n.data.status==="done"))
    : chosenDirection(p)));
  const memory=memories.find(p=>p.id===memoryId);
  const hints = useMemo(
    () => reprice || !directing ? [] :
      brandHints(directorMemories, projects, activeTeamId, activeBrandKit?.id, prompt, memory?.id),
    [reprice, directing, directorMemories, projects, activeTeamId, activeBrandKit, prompt, memory],
  );
  const applied = hints.filter((hint) => !omittedHints.includes(hint.id));
  const changes=useMemo(()=>{
    if(!reprice)return;
    try{return {director:pricePlan(prompt.trim(),scopedProjects,memory?.id??"",productInfo?.sku).director}}
    catch(e){return {error:(e as Error).message}}
  },[reprice,prompt,projects,memory,productInfo,activeTeamId,activeBrandKit]);
  const activeProducts = products.filter((p) => !p.deleted);
  const activeAssets = assets.filter((a) => !a.deleted);
  const recentWork=projects.filter(p=>!p.deleted&&p.id!=="proj-starter"&&(p.teamId??"team-personal")===activeTeamId);
  const recentCanvases = projects.filter((p) => !p.deleted && (p.teamId ?? "team-personal") === activeTeamId).slice(0, 4);

  const handlePromptChange = (val: string) => {
    setPrompt(val);
    setSlashMenuOpen(slashQuery(val) !== null);
    setMentionMenuOpen(val.endsWith("@"));
  };

  const handlePickSkill = (sk: SkillDefinition) => {
    setSelectedSkill(sk);
    setSlashMenuOpen(false);
    const suggested = starterText(sk);
    const current = slashMenuOpen ? applySkillQuery(prompt, sk, suggested) : prompt.trim();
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
        if(reprice){
          const {nodes,edges,director,brandKitId}=pricePlan(prompt.trim(),scopedProjects,memory?.id??"",productInfo?.sku);
          const p=createProject(productionName(director),nodes,edges,director,brandKitId);
          void startDirector(p.id);
          router.push("/canvas/"+p.id);
          return;
        }
        if(prompt.trim().length>2000)throw Error("请将项目需求控制在 2000 字以内");
        if(spec.error)throw Error(spec.error);
        if(livePlan && routed.length)makePlan({request:prompt.trim(),references:images,selection:routed,mode:"live",strategy:"auto",brand:activeBrandKit});
        let selection=routed, shotCount:number|undefined, guides:string[]|undefined;
        if(livePlan){
          const notice = planMode==="live" ? "本次只调用对话模型制定计划，产生的文字费用由供应商结算。确认计划后才开始制作。" :
            onlyText(prompt)?"仅调用规划和文字模型，可能产生费用。":autoBudget===0 ? "媒体上限为 0。仍会调用规划和文字模型，可能产生费用。遇到媒体生成将暂停。" :
            "媒体上限 "+autoBudget+" 积分。将直接开始制作，可能自动返修。文字和视觉评审另计，积分不等同于账单。";
          if(!window.confirm([spec.summary,notice,"确认调用已配置的模型？"].filter(Boolean).join("\n")))return;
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
        const currentHints = brandHints(latest.directorMemories, latest.projects, activeTeamId, activeBrandKit?.id, prompt, memory?.id);
        if(latest.activeTeamId!==activeTeamId||latest.activeBrandKitId!==activeBrandKitId||
          (memory && latest.projects.find((p) => p.id === memory.id) !== memory) ||
          JSON.stringify(currentHints) !== JSON.stringify(hints))
          throw Error("团队、品牌或记忆已变更，请重新提交需求");
        const {nodes,edges,director}=makePlan({
          request:prompt.trim(),references:images,selection,shotCount,guides,budget:planMode==="auto"?autoBudget:undefined,brand:activeBrandKit,preference:designPreference,
          productKey:productInfo?.sku,productName:productInfo?.name,
          choice:comparing?choice:undefined,facts:Object.values(facts).some(v=>v.trim())?facts:undefined,
          product:productInfo&&[productInfo.name,productInfo.sku,productInfo.sellingPoints].join(" · "),
          ...memoryInputs(applied, memory),
          mode:livePlan?"live":"preview",strategy:planMode==="live"?"confirm":"auto",
        });
        if(livePlan&&planMode==="auto"){
          const expected=makePlan({request:prompt.trim(),references:images,selection:routed,budget:autoBudget,mode:"live",strategy:"auto"});
          const summary=(d:DirectorPlan)=>JSON.stringify([plannedCost(d.steps),d.cut,d.manifest?.map(({id,...spec})=>spec)]);
          if(summary(expected.director)!==summary(director)&&!window.confirm(["规划调整了交付范围，请核对后开始",...(director.manifest??[]).map(s=>[s.name,s.ratio,s.width&&s.width+"×"+s.height,s.formats?.join("+"),s.seconds&&s.seconds+"秒"].filter(Boolean).join(" ")),"预计 "+plannedCost(director.steps)+" 媒体积分，上限 "+autoBudget].join("\n")))return;
        }
        const p=createProject(productionName(director),nodes,edges,director);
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
        isVid ? intent : applyVisualIdea(intent, matchVisualIdea(intent, designConstraints(activeBrandKit, designPreference))),
        referenceInstructions(images),
        !isVid && activeBrandKit?.forbiddenRules && "禁忌 " + activeBrandKit.forbiddenRules,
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
                今天想交付什么作品？
              </h1>
              <p className="mt-2 text-sm text-[var(--ink-2)] sm:text-base">
                上传商品图或描述需求。用 <span className="lf-kbd">/</span> 选技能，
                <span className="lf-kbd">@</span> 引用素材
              </p>
            </div>

            <div
              role="group"
              aria-label="创作方式"
              className="grid grid-cols-3 rounded-xl bg-[var(--bg)] p-1 max-sm:w-full"
            >
              <button
                aria-pressed={directing}
                onClick={() => {
                  setSelectedSkill(null);
                  setCreationMode("agent");
                  setHeroTab("director");
                }}
                className={`min-h-10 whitespace-nowrap rounded-lg px-2 text-sm font-medium ${directing ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"}`}
              >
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
                onClick={() => {
                  setCreationMode("agent");
                  setHeroTab("canvas");
                }}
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
                  <span className="truncate" title={projectTitle(p)}>
                    {projectTitle(p)}
                  </span>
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
                onFocus={() => {
                  setRefMenuOpen(false);
                  setModeMenuOpen(false);
                  setBrandMenuOpen(false);
                }}
                rows={3}
                value={prompt}
                onChange={(e) => handlePromptChange(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    handleSubmit();
                  }
                }}
                placeholder={
                  directing
                    ? "例如，给春山乌龙做新品上市推广，需要小红书图文、电商主图和 15 秒抖音广告…"
                    : "描述你的想法，或添加一张商品图开始创作…"
                }
                className="block min-h-24 w-full resize-y bg-transparent px-1 text-base leading-relaxed sm:text-lg text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none"
              />

              {/* Slash Autocomplete */}
              {slashMenuOpen && (
                <div className="lf-enter absolute left-0 top-full z-30 w-80 max-w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-1.5 shadow-[var(--shadow-lg)]">
                  <div className="px-2.5 py-1.5 text-meta font-medium text-[var(--ink-3)]">
                    选择技能 (/ 快捷唤起)
                  </div>
                  <div className="max-h-56 space-y-0.5 overflow-y-auto">
                    {searchSkills(allSkills, slashQuery(prompt) || "")
                      .slice(0, 18)
                      .map((sk) => (
                        <button
                          key={sk.id}
                          onClick={() => handlePickSkill(sk)}
                          className="flex w-full flex-col rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--panel-2)]"
                        >
                          <span className="text-xs font-medium text-[var(--ink-1)]">
                            <span className="text-[var(--accent)]">/</span> {sk.name}
                          </span>
                          <span className="line-clamp-1 text-meta text-[var(--ink-3)]">{sk.description}</span>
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
                        onClick={() => handleMentionPick(p.name, p.imageUrl, p.id)}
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
            {(directing
              ? !reprice && graphicBrief.test(prompt) && !onlyText(prompt) && !isReviewOnly(prompt)
              : planning ? (selectedSkill ? ideaSkills.has(selectedSkill.id) : graphicBrief.test(prompt)) : creationMode === "image"
            ) && (
              <VisualIdeaPicker
                brief={prompt} value={prompt} onChange={handlePromptChange}
                constraints={designConstraints(activeBrandKit, designPreference)} maxLength={directing ? 2000 : undefined}
              />
            )}
            {directing && (
              <div className="space-y-3 px-1">
                <div className="flex flex-wrap gap-2">
                  {directorExamples
                    .filter(([name]) => more || ["电商套图", "商业海报", "多镜头广告"].includes(name))
                    .map(([name, example]) => (
                      <button
                        key={name}
                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--ink-2)] hover:border-[var(--accent)]"
                        onClick={() => {
                          handlePromptChange(example);
                          composer.current?.focus();
                        }}
                      >
                        {name === "电商套图"
                          ? "做一套商品图"
                          : name === "商业海报"
                            ? "设计一张海报"
                            : name === "多镜头广告"
                              ? "拍一条短片"
                              : name}
                      </button>
                    ))}
                  <button
                    type="button"
                    aria-expanded={more}
                    onClick={() => setMore(!more)}
                    className="px-2 text-xs text-[var(--ink-2)] hover:text-white"
                  >
                    {more ? "收起示例" : "更多示例"}
                  </button>
                </div>
                {changes && (
                  <p className="text-xs" aria-live="polite">
                    {changes.error ? (
                      <span role="alert" className="text-[var(--down)]">{changes.error}</span>
                    ) : changes.director && (
                      <span className="text-[var(--accent)]">
                        {[
                          changes.director.title,
                          "¥" + changes.director.price,
                          ...(changes.director.manifest ?? []).map(s => s.name + " " + (s.ratio ?? "")),
                          "仅更新以上海报，沿用底图",
                        ].join(" · ")}
                      </span>
                    )}
                  </p>
                )}
                {!reprice&&<details className="text-xs leading-relaxed text-[var(--ink-2)]">
                  <summary className="cursor-pointer">受众、商品证据与禁用说法{Object.values(facts).some(Boolean)?" · 已填写":""}</summary>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">{(["audience","verified","pending","forbidden"] as const).map((k,i)=><label key={k}>
                    {["受众、渠道与购买顾虑","已核实的卖点，每行按「卖点｜来源」填写","待核实，逐条填写关键词","禁止使用的词句，每行一条"][i]}
                    <textarea rows={2} className="studio-field" maxLength={500} value={facts[k]} placeholder={["通勤时担心包里漏水","一键锁扣｜产品说明书第 2 页","倒放 24 小时不漏","全网第一"][i]} onChange={e=>setFacts({...facts,[k]:e.target.value})}/>
                  </label>)}</div>
                </details>}
                {!reprice&&activeBrandKit&&<p className="text-xs text-[var(--ink-2)]">沿用 {activeBrandKit.name} · {activeBrandKit.updatedAt?.slice(0,10)} · {[activeBrandKit.fontFamily,activeBrandKit.logoImage?"标志原件":activeBrandKit.logoText||"无标志",activeBrandKit.fixedModelImage&&(images.some(i=>i.role==="角色")?"改用本次角色":"固定模特")].filter(Boolean).join(" · ")}。请确认本次渠道授权、商品与价格。</p>}
                {!reprice&&memory&&<p className="text-xs">沿用 V{memory.director?.edition??1} 视觉方向 · 本次商品、优惠与素材需重新指定。</p>}
                {!reprice&&comparing&&<ConceptProofs request={prompt} brand={activeBrandKit} url={productReference(images)} choice={choice} onChoose={choose}/>}
                {!reprice && (!!hints.length || forgotten) && (
                  <details className="text-xs leading-relaxed text-[var(--ink-2)]">
                    <summary className="cursor-pointer">
                      品牌记忆与渠道复盘 · 本次沿用 {applied.length} 条
                      {applied.length > 0 && " · " + [...new Set(applied.map((h) => h.channel || "通用"))].join("、")}
                    </summary>
                    {hints.map(({ id, channel, text, projectId, edition, saved }) => (
                      <div key={id} className="mt-2 flex items-start gap-3">
                        <label className="flex min-w-0 flex-1 items-start gap-2">
                          <input
                            type="checkbox" className="mt-1" disabled={submitting}
                            checked={!omittedHints.includes(id)}
                            onChange={(e) => setOmittedHints(e.target.checked ? omittedHints.filter((key) => key !== id) : [...omittedHints, id])}
                          />
                          <span className="break-words">
                            {channel || "通用"} · {saved ? "品牌约定" : "已验收项目的复盘建议"} · {scopedProjects.find((p) => p.id === projectId)?.name || "原项目"} V{edition}
                            <br />{text || "原记忆仅含金额，本次已移除"}
                          </span>
                        </label>
                        {saved && (
                          <button disabled={submitting} type="button" className="shrink-0 hover:text-[var(--accent)]"
                            onClick={() => {
                              useStudioStore.setState((s) => ({ directorMemories: s.directorMemories.filter((m) => m !== saved) }));
                              setForgotten(saved);
                            }}>
                            忘记此条
                          </button>
                        )}
                      </div>
                    ))}
                    {forgotten && forgotten.teamId === activeTeamId && forgotten.brandKitId === activeBrandKit?.id && (
                      <button type="button" disabled={submitting} className="mt-2 text-[var(--accent)]"
                        onClick={() => {
                          useStudioStore.setState((s) => ({ directorMemories: undoMemory(s.directorMemories, forgotten) }));
                          setForgotten(undefined);
                        }}>
                        撤销忘记「{forgotten.channel || "通用"}」
                      </button>
                    )}
                  </details>
                )}
                <p className="text-xs leading-relaxed text-[var(--ink-2)]" aria-live="polite">
                  {spec.error ? (
                    <span role="alert" className="text-[var(--down)]">
                      {spec.error}。
                    </span>
                  ) : spec.summary ? (
                    <span className="text-[var(--accent)]">{spec.summary}。 </span>
                  ) : null}
                  {!reprice && !spec.summary && !spec.error && routed.length > 0
                      ? "本地推荐 · " + routed.map((id) => directorSkills.get(id)?.name).join(" / ") + "。 "
                      : ""}
                  {reprice
                    ? "仅本地排样，不调用模型。"
                    : planMode === "auto"
                      ? autoBudget === 0
                        ? onlyText(prompt)?"仅调用规划与文字模型，费用由供应商结算。":"媒体上限为 0，媒体提交前暂停。规划与文字模型仍可能计费。"
                        : "按媒体上限自动制作。文字与视觉评审另计，实际费用由供应商结算。"
                      : livePlan
                        ? "创建计划会调用一次对话模型，进入画布后再确认制作。"
                        : "免费预演 · 不调用模型，视频仅展示静帧。"}
                </p>
              </div>
            )}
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

                {directing ? (
                  <>
                    <select
                      aria-label="规划方式"
                      disabled={submitting}
                      value={planMode}
                      onChange={(e) => setPlanMode(e.target.value as typeof planMode)}
                      className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2 text-xs"
                    >
                      <option value="preview">本地预演</option>
                      <option value="live">AI 规划与制作</option>
                      <option value="auto">AI 全自动</option>
                    </select>
                    {planMode === "auto" && (
                      <label className="text-xs">
                        媒体积分上限{" "}
                        <input
                          type="number"
                          min={0}
                          disabled={submitting}
                          className="min-h-10 w-20 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2"
                          value={autoBudget}
                          onChange={(e) => {
                            const b = Number(e.target.value);
                            if (Number.isSafeInteger(b) && b >= 0) setAutoBudget(b);
                          }}
                        />
                      </label>
                    )}
                    {memories.length > 0 && (
                      <select
                        aria-label="沿用创意方向"
                        disabled={submitting}
                        className="min-h-10 max-w-40 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2 text-xs"
                        value={memory?.id ?? ""}
                        onChange={(e) => setMemoryId(e.target.value)}
                      >
                        <option value="">新创意方向</option>
                        {memories.map((p) => (
                          <option key={p.id} value={p.id}>
                            沿用 · {projectTitle(p)}
                          </option>
                        ))}
                      </select>
                    )}
                  </>
                ) : (
                  <>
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
                  </>
                )}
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
                    disabled={!prompt.trim() || images.length > limit || !!spec.error || !!changes?.error}
                    onClick={handleSubmit}
                    className="lf-btn-primary flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-5 text-sm max-sm:w-full"
                  >
                    {directing
                      ? reprice
                        ? "另存改价稿"
                        : planMode === "auto"
                          ? autoBudget === 0
                            ? onlyText(prompt)?"生成文字稿 · 可能计费":"仅做文字规划 · 可能计费"
                            : "开始自动制作"
                          : livePlan
                            ? "AI 规划"
                            : "开始预演"
                      : planning
                        ? "进入画布编排"
                        : "立即生成"}
                    <ArrowRight size={17} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Quick Direct Result */}
          {quickResult && (
            <div className="lf-surface lf-enter rounded-2xl p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-2)]">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[var(--auto)]" />
                  <span role="status">{quickResult.note}</span>
                  {quickResult.taskId && (
                    <button className="studio-secondary" onClick={() => setTasksDrawerOpen(true)}>
                      查看生成任务
                    </button>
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

        {directing && recentWork.length > 0 && (
          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">继续上次的作品</h2>
              <Link className="text-xs text-[var(--ink-2)] hover:text-white" href="/workspace?tab=projects">
                全部项目 →
              </Link>
            </div>
            <ProjectList items={recentWork} compact />
          </section>
        )}
        {directing ? (
          <section>
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold">试做一份样稿</h2>
              <span className="text-xs text-[var(--ink-3)]">使用内置素材 · 点击创建本地项目</span>
            </div>
            <ProductionExamples />
          </section>
        ) : (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-xs text-[var(--ink-2)] sm:gap-x-5 sm:pt-5">
              <h2 className="mr-auto text-lg font-semibold text-[var(--ink-1)] sm:text-xl">从任务开始</h2>
              <Link
                className="flex min-h-9 items-center gap-1.5 hover:text-[var(--accent)]"
                href="/inspiration"
              >
                <Puzzle size={16} />
                灵感采集
              </Link>
              <Link className="flex min-h-9 items-center gap-1 hover:text-[var(--accent)]" href="/skills">
                全部技能 <span className="tabular-nums">({allSkills.length})</span>
                <ArrowRight size={16} />
              </Link>
            </div>
            <TaskStarts active={selectedSkill?.id} skills={allSkills} onSelect={handlePickSkill} />
          </section>
        )}
        <div className="flex flex-wrap items-center gap-5 border-t border-[var(--border)] pt-5 text-sm text-[var(--ink-2)]">
          <Link href="/about">了解 LuminaFlow ↗</Link>
          <Link href="/inspiration">灵感采集</Link>
          <Link href="/skills">全部技能</Link>
          <Link href="/apps">应用市场</Link>
          <Link href="/templates">模板库</Link>
        </div>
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
    </AppShell>
  );
}
