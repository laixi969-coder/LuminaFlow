"use client";

import { affectedPlan, mediaInputStamp, type AffectedStep } from "@/lib/affectedNodes";
import { operationHeaders } from "@/lib/operations/activity";
import { refreshTask, submissionNotice } from "@/lib/api/taskProgress";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from "@xyflow/react";
import {
  ArrowLeft,
  Bell,
  BookmarkPlus,
  Bot,
  Check,
  ClipboardCheck,
  ChevronDown,
  Copy,
  Download,
  Edit3,
  Flame,
  FolderOpen,
  Grid,
  History,
  Image as ImageIcon,
  Keyboard,
  LayoutGrid,
  Map as MapIcon,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  PanelBottom,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Redo2,
  Send,
  Settings2,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Trash2,
  Undo2,
  Upload,
  UserCheck,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";
import { NODE_META, StudioNodeCard } from "./StudioNodeCard";
import {
  inputImages,
  referenceLimit,
  requireSupportedImages,
  referenceInstructions,
} from "@/lib/skills/references";
import { ResultView } from "./ResultView";
import { productionState,projectTitle } from "@/lib/director/delivery";
import { Works, type EditAction } from "./Works";
import { ArtworkEditor } from "./ArtworkEditor";
import { DirectorPanel } from "./DirectorPanel";
import { ProjectFiles } from "./ProjectFiles";
import { CanvasReview } from "./CanvasReview";
import { MediaPickerModal } from "@/components/modals/MediaPickerModal";
import { prepareRemake } from "@/lib/remake/recipe";
import { runRemake } from "@/lib/remake/run";
import { TEMPLATES } from "@/data/templates";
import { reviewImages } from "@/lib/skills/referenceStyle";
import { wantsLayoutReview } from "@/data/visualLayout";
import { isDesignReview, visualLayout } from "@/data/designReviewSkills";
import { nextDesignSkills, searchSkills, skillExample, slashQuery } from "@/lib/skills/workflow";
import type {
  CanvasNodeType,
  SkillDefinition,
  StudioEdge,
  StudioNode,
} from "@/types/studio";

const ALL_NODE_TYPES: CanvasNodeType[] = [
  "text",
  "image",
  "video",
  "audio",
  "script",
  "video-compose",
  "image-editor",
  "director",
  "upload",
];

interface CanvasEditorProps {
  projectId: string;
}

export function CanvasEditor({ projectId }: CanvasEditorProps) {
  const router = useRouter();
  const { zoomTo, fitView } = useReactFlow();
  const importJsonRef = useRef<HTMLInputElement>(null);

  const {
    projects,
    teams,
    activeTeamId,
    credits,
    notifications,
    manualConfirm,
    setManualConfirm,
    activeBrandKitId,
    brandKits,
    assets,
    savedWorkflows,
    apiConfig,
    getAllSkills,
    incrementSkillUsage,
    createProject,
    duplicateProject,
    importProjectJson,
    renameProject,
    setProjectGraph,
    saveCanvasSnapshot,
    restoreCanvasSnapshot,
    addNodeToProject,
    duplicateNodeInProject,
    updateNodeData,
    removeNodeFromProject,
    appendMessage,
    markMessageConfirmed,
    createChatSession,
    switchChatSession,
    deleteChatSession,
    addAsset,
    addTask,
    tasks,
    setTasksDrawerOpen,
    updateTask,
    deductCredits,
    saveProjectAsWorkflow,
    setApiModalOpen,
    setSkillModalOpen,
    setDashboardModalOpen,
    setNotificationsOpen,
  } = useStudioStore();

  const project = projects.find((p) => p.id === projectId);
  const activeProjects = projects.filter((p) => !p.deleted && (p.teamId ?? "team-personal") === activeTeamId);
  const activeTeam = teams.find((t) => t.id === activeTeamId) || teams[0];
  const unreadNotifs = notifications.filter((n) => !n.read).length;

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project?.name || "");
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [collabOpen, setCollabOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [leftRailCollapsed, setLeftRailCollapsed] = useState(false);
  const [leftPopover, setLeftPopover] = useState<
    null | "add" | "assets" | "templates" | "workflows" | "characters" | "history"
  >(null);
  const [assetDockOpen, setAssetDockOpen] = useState(false);
  const [showMinimap, setShowMinimap] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [works, setWorks] = useState(false);
  const [gallery, setGallery] = useState(false);
  const resultReady = useMemo(() => !!(project && productionState(project)?.ready), [project]);
  useEffect(() => {
    setGallery(false);
    setWorks(window.location.hash === "#works" || (resultReady && window.location.hash !== "#flow"));
  }, [projectId, resultReady]);
  const [action, setAction] = useState<EditAction>("edit");
  const [reviewTarget, setReviewTarget] = useState("");
  const [artNodeId, setArtNodeId] = useState<string | null>(null);
  const [affected, setAffected] = useState<AffectedStep[] | null>(null);
  const [updating, setUpdating] = useState(false);
  const [showFiles, setShowFiles] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [initialOutput, setInitialOutput] = useState("");
  useEffect(() => {
    if (!project || !resultReady || window.location.hash !== "#review") return;
    const note = project.nodes.find((n) => n.data.reviewState === "open");
    const target = note && project.edges.find((e) => e.target === note.id)?.source;
    if (target) {
      setInitialOutput(target);
      setReviewTarget(target);
      setShowReview(true);
    }
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }, [project, resultReady]);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [pickingNodeId, setPickingNodeId] = useState<string | null>(null);

  // Undo / Redo Stacks (In-memory per canvas session)
  const undoStackRef = useRef<Array<{ nodes: StudioNode[]; edges: StudioEdge[] }>>([]);
  const redoStackRef = useRef<Array<{ nodes: StudioNode[]; edges: StudioEdge[] }>>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // A prior plan has different node IDs. Switch versions through snapshots.
  const revisionId = project?.director?.revisions?.at(-1)?.id;
  useEffect(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    setCanUndo(false);
    setCanRedo(false);
  }, [projectId, revisionId, project?.director?.edition]);

  const pushUndoState = useCallback(() => {
    const curr = useStudioStore.getState().projects.find((p) => p.id === projectId);
    if (!curr) return;
    undoStackRef.current.push({
      nodes: curr.nodes.map((n) => ({ ...n, data: { ...n.data } })),
      edges: curr.edges.map((e) => ({ ...e })),
    });
    if (undoStackRef.current.length > 30) undoStackRef.current.shift();
    redoStackRef.current = [];
    setCanUndo(true);
    setCanRedo(false);
  }, [projectId]);

  const handleUndo = useCallback(() => {
    const prev = undoStackRef.current.pop();
    const curr = useStudioStore.getState().projects.find((p) => p.id === projectId);
    if (!prev || !curr) return;
    redoStackRef.current.push({
      nodes: curr.nodes.map((n) => ({ ...n, data: { ...n.data } })),
      edges: curr.edges.map((e) => ({ ...e })),
    });
    setProjectGraph(projectId, prev.nodes, prev.edges);
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(true);
  }, [projectId, setProjectGraph]);

  const handleRedo = useCallback(() => {
    const next = redoStackRef.current.pop();
    const curr = useStudioStore.getState().projects.find((p) => p.id === projectId);
    if (!next || !curr) return;
    undoStackRef.current.push({
      nodes: curr.nodes.map((n) => ({ ...n, data: { ...n.data } })),
      edges: curr.edges.map((e) => ({ ...e })),
    });
    setProjectGraph(projectId, next.nodes, next.edges);
    setCanUndo(true);
    setCanRedo(redoStackRef.current.length > 0);
  }, [projectId, setProjectGraph]);

  // AI Assistant State
  const [aiOpen, setAiOpen] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 64rem)").matches,
  );
  const [aiTab, setAiTab] = useState<"chat" | "sessions" | "skills" | "director">("chat");
  const hasPlan=!!project?.director;
  useEffect(()=>{if(hasPlan){setAiTab("director");setAiOpen(true)}},[hasPlan,projectId]);
  const openPlan=()=>{setAiTab("director");setAiOpen(true)};
  const openWorks=()=>{setGallery(false);setWorks(true)};
  const closeWorks=()=>{setWorks(false);if(!window.matchMedia("(min-width:64rem)").matches)setAiOpen(false)};
  const [drawerWidth, setDrawerWidth] = useState(372);
  const [chatInput, setChatInput] = useState("");
  const [mentionOpen, setMentionOpen] = useState(false);
  const [slashChatOpen, setSlashChatOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiRunElapsed, setAiRunElapsed] = useState(0);
  const aiAbortRef = useRef<AbortController | null>(null);
  const draggingRef = useRef(false);
  const mountedRef = useRef(true);
  const pollTimersRef = useRef<Set<ReturnType<typeof setInterval>>>(new Set());

  useEffect(() => {
    mountedRef.current = true;
    const timers = pollTimersRef.current;
    return () => {
      mountedRef.current = false;
      timers.forEach((t) => clearInterval(t));
      timers.clear();
    };
  }, []);

  const selectedSkillId = useStudioStore((s) => s.selectedSkillId);
  const setSelectedSkillId = useStudioStore((s) => s.setSelectedSkillId);
  const allSkills = getAllSkills();
  const activeSkill = allSkills.find((s) => s.id === selectedSkillId) || null;
  const setActiveSkill = (sk: SkillDefinition | null) => setSelectedSkillId(sk?.id || null);
  const activeBrandKit = brandKits.find((b) => b.id === (project?.brandKitId === undefined ? activeBrandKitId : project.brandKitId)) || null;

  const flashNotice = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 2200);
  };

  const startAsyncPoll = useCallback((nodeId: string, taskId: string) => {
    let tries = 0;
    let inFlight = false;
    const stop = () => {
      clearInterval(timer);
      pollTimersRef.current.delete(timer);
    };
    const timer = setInterval(async () => {
      if (inFlight) return;
      const state = useStudioStore.getState();
      const node = state.projects.find(p => p.id === projectId && !p.deleted)?.nodes.find(n => n.id === nodeId);
      if (!mountedRef.current || node?.data.generationTaskId !== taskId ||
          !state.tasks.some(t => t.id === taskId && t.status === "running")) return stop();
      if (++tries > 45) {
        stop();
        const note = "自动查询已暂停，请在「生成任务」继续查询";
        updateNodeData(projectId, nodeId, { status: "error", outputNote: note });
        updateTask(taskId, { outputText: note });
        return;
      }
      inFlight = true;
      try {
        if ((await refreshTask(taskId))?.status !== "running") stop();
      } finally {
        inFlight = false;
      }
    }, 4000);
    pollTimersRef.current.add(timer);
  }, [projectId, updateNodeData, updateTask]);

  const runSingleNode = useCallback(
    async (nodeId: string) => {
      const currentProj = useStudioStore.getState().projects.find((p) => p.id === projectId);
      if (!currentProj || currentProj.deleted) return;
      if(currentProj.director?.steps.some(s=>s.id===nodeId)){openPlan();return}
      const targetNode = currentProj.nodes.find((n) => n.id === nodeId);
      if (targetNode?.data.approved) {
        useStudioStore.getState().pushToast("已锁定定稿，如需重做请在作品中解除锁定", "info");
        return;
      }
      if (targetNode?.data.remake) {
        if (["image","video","video-compose"].includes(targetNode.data.nodeType)) await runRemake(projectId,nodeId);
        return;
      }
      if (!targetNode || !mountedRef.current) return;
      const state = useStudioStore.getState();
      if (state.tasks.some(t => t.id === targetNode.data.generationTaskId && t.status === "running" && t.externalPoll)) {
        state.setTasksDrawerOpen(true);
        return;
      }
      if (targetNode.data.status === "running") return;

      const upstreamIds = currentProj.edges
        .filter((e) => e.target === nodeId)
        .map((e) => e.source);
      const upstreamNodes = currentProj.nodes.filter((n) => upstreamIds.includes(n.id));
      if(upstreamNodes.some(n=>(n.data.nodeType==="image" || n.data.nodeType==="image-editor" || n.data.nodeType==="video") && (!n.data.outputUrl || n.data.status==="running" || n.data.status==="error"))){
        updateNodeData(projectId,nodeId,{status:"error",outputNote:"请先完成上游媒体节点，再运行此节点。"});return;
      }
      const images = inputImages(upstreamNodes);
      const upstreamText = upstreamNodes
        .map(
          (n) => n.data.content || n.data.prompt || `${n.data.label} (${n.data.focalLength || ""})`
        )
        .filter(Boolean)
        .join(" | ");
      const upstreamImage = upstreamNodes.find(
        (n) => n.data.outputUrl && n.data.outputMediaType !== "video"
      )?.data.outputUrl;

      const taskId = crypto.randomUUID();
      const generatesMedia = !["text", "script", "audio"].includes(targetNode.data.nodeType);
      updateNodeData(projectId, nodeId, {
        status: "running", outputNote: "提交中", generationTaskId: generatesMedia ? taskId : undefined,
      });

      try {
        const nt = targetNode.data.nodeType;
        if (nt === "text" || nt === "script" || nt === "audio") {
          const textSkill = targetNode.data.textSkillId
            ? useStudioStore.getState().getAllSkills().find(s => s.id === targetNode.data.textSkillId)
            : undefined;
          if (targetNode.data.textSkillId && textSkill?.responseMode !== "visual-text") {
            throw new Error("原文字技能已变更或删除，请在技能工作台重新选择。");
          }
          if (textSkill) requireSupportedImages(images, 4);
          const refs = textSkill ? await reviewImages(images, isDesignReview(textSkill)) : undefined;
          const requestText = targetNode.data.content || targetNode.data.label;
          const duplicateBrief = isDesignReview(textSkill) && upstreamNodes.length === 1 &&
            upstreamText.startsWith(requestText + "\n制作步骤\n");
          const res = await fetch("/api/agent", {
            method: "POST",
            headers: operationHeaders(currentProj.teamId || activeTeamId, projectId),
            body: JSON.stringify({
              skill: textSkill,
              referenceImages: refs?.referenceImages,
              prompt: [
                requestText,
                refs?.evidence,
                upstreamText && !duplicateBrief && `（上游参考：${upstreamText}）`,
              ].filter(Boolean).join("\n"),
              brandKit: activeBrandKit,
              manualConfirm: false,
              apiConfig,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "文字节点运行失败");
          if (textSkill && data.providerMode === "demo") {
            updateNodeData(projectId, nodeId, {
              status: "idle",
              outputNote: "当前为本地预览。配置对话模型后可生成文字成稿，看图时请选择支持图片的模型。",
            });
            return;
          }
          const script = nt === "script"
            ? data.plannedNodes?.find((node: {nodeType: CanvasNodeType}) => node.nodeType === "script")
            : undefined;
          updateNodeData(projectId, nodeId, {
            ...(script?.shots?.length && { shots: script.shots }),
            content: textSkill ? data.plannedNodes[1].content : script?.content || data.reply || targetNode.data.content,
            status: "done",
            outputNote: undefined,
          });
          return;
        }

        requireSupportedImages(
          images,
          ["video", "video-compose"].includes(nt)
            ? 1
            : referenceLimit(apiConfig.imageProtocol, targetNode.data.model || apiConfig.imageModel),
        );
        const combinedPrompt = [
          images.some((i) => i.role) && referenceInstructions(images),
          targetNode.data.prompt || targetNode.data.label,
          upstreamText,
        ]
          .filter(Boolean)
          .join(" · ");

        const appSlug =
          nt === "video" || nt === "video-compose" ? "video-generate" : "image-generate";
        const appName = NODE_META[nt]?.label || "AI 节点";

        let referenceImageUrl=upstreamImage;
        if(nt!=="video" && nt!=="video-compose" && referenceImageUrl && apiConfig.imageProtocol==="openai-compat" && !/^data:image\/(png|jpeg|webp);base64,/.test(referenceImageUrl)){
          const {loadImage,newCanvas}=await import("@/lib/artwork/layout");
          const img=await loadImage(referenceImageUrl), scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
          const canvas=newCanvas(img.naturalWidth*scale,img.naturalHeight*scale);
          canvas.getContext("2d")!.drawImage(img,0,0,canvas.width,canvas.height);
          referenceImageUrl=canvas.toDataURL("image/webp",.9);
        }
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: operationHeaders(currentProj.teamId || activeTeamId, projectId),
          body: JSON.stringify({
            appSlug,
            appName,
            prompt: combinedPrompt,
            model: targetNode.data.model,
            aspectRatio: targetNode.data.aspectRatio || (nt === "video" ? "16:9" : "3:4"),
            quality: targetNode.data.quality || "2K",
            duration: targetNode.data.duration || "5s",
            referenceImageUrl,
            additionalImages: images.slice(1).map((im) => im.url),
            requireReference: Boolean(referenceImageUrl),
            accentHex: activeBrandKit?.secondaryColor || "#e5a03b",
            apiConfig,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "生成失败");

        submissionNotice(data, appSlug === "video-generate");
        const inputStamp = mediaInputStamp(targetNode, upstreamNodes, apiConfig, activeBrandKit?.secondaryColor || "#e5a03b");
        const cost = nt === "video" ? 28 : 11;
        deductCredits(cost, `画布节点：${targetNode.data.label}`);

        addTask({
          id: taskId,
          origin: { projectId, nodeId, teamId: currentProj.teamId ?? activeTeamId },
          appSlug,
          appName: `画布 · ${targetNode.data.label}`,
          prompt: combinedPrompt,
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

        const latest = useStudioStore.getState().projects.find(p => p.id === projectId && !p.deleted);
        if (latest?.nodes.find(n => n.id === nodeId)?.data.generationTaskId !== taskId) return;
        if (data.status === "running" && data.externalPoll) {
          updateNodeData(projectId, nodeId, {
            status: "running", inputStamp,
            outputNote: data.note,
          });
          if (mountedRef.current) startAsyncPoll(nodeId, taskId);
          return;
        }

        updateNodeData(projectId, nodeId, {
          status: "done", inputStamp,
          outputUrl: data.outputUrl,
          outputMediaType: data.outputMediaType,
          outputNote: data.note,
        });
        if (data.outputUrl) {
          addAsset({
            name: targetNode.data.label,
            type: data.outputMediaType === "video" ? "video" : "image",
            url: data.outputUrl,
            source: `画布：${currentProj.name}`,
          });
        }
      } catch (err) {
        const node = useStudioStore.getState().projects.find(p => p.id === projectId && !p.deleted)?.nodes.find(n => n.id === nodeId);
        if (!node || (generatesMedia && node.data.generationTaskId !== taskId)) return;
        updateNodeData(projectId, nodeId, {
          status: "error",
          outputNote: err instanceof Error ? err.message : "运行失败",
        });
      }
    },
    [
      activeBrandKit,
      activeTeamId,
      addAsset,
      addTask,
      apiConfig,
      deductCredits,
      projectId,
      startAsyncPoll,
      updateNodeData,
    ]
  );

  const runSequence=async(ids:string[])=>{
    for(const id of ids){
      if(!mountedRef.current)return;
      await runSingleNode(id);
      const status=()=>useStudioStore.getState().projects.find(p=>p.id===projectId && !p.deleted)?.nodes.find(n=>n.id===id)?.data.status;
      while(mountedRef.current && status()==="running")await new Promise(resolve=>setTimeout(resolve,350));
      if(!mountedRef.current || status()!=="done")return;
    }
  };

  const reviewAffected = async (confirm: boolean) => {
    if (!project || updating) return;
    try {
      const steps = affectedPlan(project, apiConfig, activeBrandKit?.secondaryColor || "#e5a03b", tasks);
      if (!steps.length) {
        setAffected(null);
        flashNotice("图片和视频均已是最新结果");
        return;
      }
      if (!confirm || JSON.stringify(steps) !== JSON.stringify(affected)) {
        setAffected(steps);
        return;
      }
      setUpdating(true);
      await runSequence(steps.map(s => s.id));
      const latest = useStudioStore.getState().projects.find(p => p.id === projectId);
      const stopped = steps.find(s => latest?.nodes.find(n => n.id === s.id)?.data.status !== "done");
      flashNotice(stopped ? `已停在「${stopped.label}」，请检查节点` : "受影响节点已更新");
      setAffected(null);
    } catch (err) {
      setAffected(null);
      useStudioStore.getState().pushToast(err instanceof Error ? err.message : "无法判断输入", "error");
    } finally {
      setUpdating(false);
    }
  };

  const enrichedNodes = useMemo(() => {
    if (!project) return [];
    const pending = new Set(tasks.filter(t => t.status === "running" && t.externalPoll).map(t => t.id));
    return project.nodes.map((n) => {
      return {
        ...n,
        data: {
          ...n.data,
          nextSkills: nextDesignSkills(n).map(next => ({
            name: next.name,
            href: "/skills?" + new URLSearchParams({ project: projectId, skill: next.id, input: n.id }),
          })),
          onUpdate: (patch: Partial<StudioNode["data"]>) => updateNodeData(projectId, n.id, patch),
          onDelete: () => {
            pushUndoState();
            removeNodeFromProject(projectId, n.id);
          },
          onDuplicate: () => {
            pushUndoState();
            duplicateNodeInProject(projectId, n.id);
          },
          onQuery: n.data.generationTaskId && pending.has(n.data.generationTaskId)
            ? () => setTasksDrawerOpen(true) : undefined,
          onRun: () => runSingleNode(n.id),
          onPreview: (url: string) => setLightboxUrl(url),
          onPickMedia: () => setPickingNodeId(n.id),
          onArtEdit: () => {setAction("edit");setArtNodeId(n.id)},
        },
      };
    });
  }, [
    duplicateNodeInProject,
    tasks,
    setTasksDrawerOpen,
    project,
    projectId,
    pushUndoState,
    removeNodeFromProject,
    runSingleNode,
    updateNodeData,
  ]);

  const nodeTypes = useMemo(() => ({ studioNode: StudioNodeCard }), []);

  // React Flow can deliver a selection or size change after an async receipt.
  // Apply those deltas to the latest graph, never to the previous rendered data.
  const currentGraph = useCallback(() =>
    useStudioStore.getState().projects.find(p => p.id === projectId && !p.deleted), [projectId]);

  const onNodesChange = useCallback(
    (changes: NodeChange<StudioNode>[]) => {
      const graph = currentGraph();
      if (graph) setProjectGraph(projectId, applyNodeChanges(changes, graph.nodes), graph.edges);
    },
    [currentGraph, projectId, setProjectGraph]
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange<StudioEdge>[]) => {
      const graph = currentGraph();
      if (graph) setProjectGraph(projectId, graph.nodes, applyEdgeChanges(changes, graph.edges));
    },
    [currentGraph, projectId, setProjectGraph]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      const graph = currentGraph();
      if (!graph) return;
      pushUndoState();
      const edges = addEdge({ ...connection, animated: true }, graph.edges);
      setProjectGraph(projectId, graph.nodes, edges);
    },
    [currentGraph, projectId, pushUndoState, setProjectGraph]
  );

  const handleAutoLayout = useCallback(() => {
    const currProj = useStudioStore.getState().projects.find((p) => p.id === projectId);
    if (!currProj || currProj.nodes.length === 0) return;
    pushUndoState();
    const inDegree = new Map<string, number>();
    currProj.nodes.forEach((n) => inDegree.set(n.id, 0));
    currProj.edges.forEach((e) => {
      if (e.source !== e.target && inDegree.has(e.source) && inDegree.has(e.target)) {
        inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1);
      }
    });

    const layers = new Map<string, number>();
    const queue = currProj.nodes.filter((n) => (inDegree.get(n.id) || 0) === 0).map((n) => n.id);
    queue.forEach((id) => layers.set(id, 0));

    let visitedCount = 0;
    const maxSteps = currProj.nodes.length * (currProj.edges.length + 2);
    while (queue.length > 0 && visitedCount < maxSteps) {
      visitedCount += 1;
      const curr = queue.shift()!;
      const currLayer = layers.get(curr) || 0;
      currProj.edges
        .filter((e) => e.source === curr && e.target !== curr)
        .forEach((e) => {
          const deg = (inDegree.get(e.target) || 1) - 1;
          inDegree.set(e.target, deg);
          const nextLayer = Math.max(layers.get(e.target) || 0, currLayer + 1);
          layers.set(e.target, nextLayer);
          if (deg === 0) queue.push(e.target);
        });
    }

    currProj.nodes.forEach((n, idx) => {
      if (!layers.has(n.id)) layers.set(n.id, idx % 3);
    });

    const colCounts = new Map<number, number>();
    const arranged = currProj.nodes.map((n) => {
      const col = layers.get(n.id) ?? 0;
      const row = colCounts.get(col) || 0;
      colCounts.set(col, row + 1);
      return {
        ...n,
        position: { x: 80 + col * 360, y: 90 + row * 320 },
      };
    });

    setProjectGraph(projectId, arranged, currProj.edges);
    setTimeout(() => fitView({ padding: 0.2, duration: 280 }), 40);
  }, [fitView, projectId, pushUndoState, setProjectGraph]);

  // Global Keyboard Shortcuts (Undo / Redo / Auto Layout)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (works||artNodeId||showFiles||showReview)return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.shiftKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        handleAutoLayout();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleAutoLayout, handleRedo, handleUndo,works,artNodeId,showFiles,showReview]);

  const handleSaveAsWorkflow = () => {
    if (!project) return;
    saveProjectAsWorkflow(
      project.id,
      `${projectTitle(project)} · 工作流`,
      `包含 ${project.nodes.length} 个节点的团队可复用工作流`
    );
    flashNotice("已存入工作台工作流");
  };

  const handleExportProjectJson = () => {
    if (!project) return;
    const payload = {
      name: projectTitle(project),
      exportedAt: new Date().toISOString(),
      nodes: project.nodes,
      edges: project.edges,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectTitle(project)}.luminaflow.json`;
    a.click();
    URL.revokeObjectURL(url);
    flashNotice("已导出画布 JSON");
  };

  const handleImportProjectJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const created = importProjectJson(parsed);
        setProjectMenuOpen(false);
        router.push(`/canvas/${created.id}`);
      } catch {
        flashNotice("导入 JSON 格式错误");
      }
    };
    reader.readAsText(file);
  };

  const handleStopAgent = () => {
    if (aiAbortRef.current) {
      aiAbortRef.current.abort();
      aiAbortRef.current = null;
    }
    setAiLoading(false);
    appendMessage(projectId, {
      id: `stop-${Date.now()}`,
      role: "assistant",
      content: `已由你在第 ${aiRunElapsed.toFixed(1)}s 手动停止本次编排。画布已有节点未受影响，可随时继续或重新发起。`,
      createdAt: new Date().toISOString(),
    });
  };

  const handleSendAgent = async (presetPrompt?: string) => {
    const text = (presetPrompt ?? chatInput).trim();
    if (!text || !project || aiLoading) return;

    const requestedReferences = project.nodes.filter(n =>
      n.data.outputUrl && n.data.outputMediaType !== "video" &&
      (n.selected || text.includes("@[" + n.data.label + "]"))
    );
    const requestSkill = activeSkill ?? (wantsLayoutReview(text, requestedReferences.length > 0) ? visualLayout : null);
    const savedExample = requestedReferences.length ? null : skillExample(requestSkill, assets);
    const controller = new AbortController();
    aiAbortRef.current = controller;
    const startedAt = Date.now();
    setAiRunElapsed(0);
    setAiLoading(true);
    setChatInput("");
    setMentionOpen(false);
    setSlashChatOpen(false);
    if (requestSkill) incrementSkillUsage(requestSkill.id);

    const tick = setInterval(() => {
      setAiRunElapsed((Date.now() - startedAt) / 1000);
    }, 200);

    appendMessage(projectId, {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
      skillId: requestSkill?.id,
      createdAt: new Date().toISOString(),
    });

    try {
      const selectedImages = savedExample ? [savedExample] : inputImages(requestedReferences);
      const inspect = requestSkill?.responseMode === "visual-text";
      if (inspect) requireSupportedImages(selectedImages, 4);
      const refs = inspect ? await reviewImages(selectedImages, isDesignReview(requestSkill)) : undefined;
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: operationHeaders(project?.teamId || activeTeamId, projectId),
        signal: controller.signal,
        body: JSON.stringify({
          prompt: [
            text,
            selectedImages.some((im) => "role" in im && im.role) && referenceInstructions(selectedImages),
            refs?.evidence,
          ].filter(Boolean).join("\n"),
          skill: requestSkill,
          referenceImages: refs?.referenceImages,
          referenceName: requestedReferences[0]?.data.label ?? savedExample?.name,
          preference: useStudioStore.getState().designPreference,
          brandKit: activeBrandKit,
          manualConfirm,
          existingNodes: project.nodes.map((n) => ({
            id: n.id,
            label: n.data.label,
            nodeType: n.data.nodeType,
            content: n.data.content || n.data.prompt,
          })),
          apiConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Agent 调度失败");

      const currentProj = useStudioStore.getState().projects.find((p) => p.id === projectId);
      const baseNodes = currentProj?.nodes || [];
      const baseEdges = currentProj?.edges || [];
      const createdIds: string[] = [];
      let prevId = !requestSkill?.styleProfile && baseNodes.length ? baseNodes[baseNodes.length - 1].id : null;
      const newEdges = [...baseEdges];

      const planned = Array.isArray(data.plannedNodes) ? data.plannedNodes : [];
      if (planned.length > 0) pushUndoState();
      const visualReferences = baseNodes.filter(n => requestedReferences.some(ref => ref.id === n.id));
      let firstColumn = baseNodes.length;
      if (savedExample && (inspect||planned.some((p: {nodeType: CanvasNodeType}) => p.nodeType === "image" || p.nodeType === "video"))) {
        const existing = baseNodes.find(n => n.data.outputUrl === savedExample.url && n.data.outputMediaType !== "video");
        const exampleNode = existing ?? addNodeToProject(
          projectId, "upload", {x: 120 + firstColumn * 350, y: 120},
          {label: savedExample.name, outputMediaType: "image", outputUrl: savedExample.url, status: "done"}
        );
        visualReferences.push(exampleNode);
        if (!existing) firstColumn++;
      }

      planned.forEach(
        (
          p: {
            nodeType: CanvasNodeType;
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
          const added = addNodeToProject(
            projectId,
            p.nodeType || "text",
            {
              x: 120 + (firstColumn + idx) * 350,
              y: 120 + ((firstColumn + idx) % 2) * 48,
            },
            {
              label: p.label,
              ...(requestSkill?.responseMode === "visual-text" && p.label === requestSkill.workflow?.deliverables[0].name && { textSkillId: requestSkill.id }),
              content: p.content,
              prompt: p.prompt,
              aspectRatio: p.aspectRatio,
              ...(p.nodeType === "script" && { shots: p.shots ?? [] }),
              status: inspect&&data.providerMode==="demo"&&p.label===requestSkill?.workflow?.deliverables[0].name?"idle":p.nodeType === "text" || p.nodeType === "script" ? "done" : "idle",
            }
          );
          createdIds.push(added.id);
          const parent = p.fromIndex !== undefined ? createdIds[p.fromIndex] : p.connectToPrev === false ? null : prevId;
          if (parent) newEdges.push({id:"e-"+parent+"-"+added.id,source:parent,target:added.id,animated:true});
          if (requestSkill?.responseMode === "visual-text" && p.label === requestSkill.workflow?.deliverables[0].name) {
            for (const ref of visualReferences)
              if (ref.id !== parent)
                newEdges.push({
                  id: "e-" + ref.id + "-" + added.id,
                  source: ref.id,
                  target: added.id,
                  animated: true,
                });
          }
          const parentIsImage = p.fromIndex !== undefined && planned[p.fromIndex]?.nodeType === "image";
          if ((p.nodeType === "image" && !parentIsImage) || (p.nodeType === "video" && !p.fromIndex)) {
            for (const ref of visualReferences) {
              if (ref.id !== parent) newEdges.push({id:"e-"+ref.id+"-"+added.id,source:ref.id,target:added.id,animated:true});
            }
          }
          prevId = added.id;
        }
      );

      if (newEdges.length !== baseEdges.length) {
        const latestNodes =
          useStudioStore.getState().projects.find((p) => p.id === projectId)?.nodes || [];
        setProjectGraph(projectId, latestNodes, newEdges);
      }

      if (data.shouldAutoLayout) {
        handleAutoLayout();
      }

      const mediaNodeIds = (
        useStudioStore.getState().projects.find((p) => p.id === projectId)?.nodes || []
      )
        .filter(
          (n) =>
            createdIds.includes(n.id) &&
            (n.data.nodeType === "image" || n.data.nodeType === "video")
        )
        .map((n) => n.id);

      appendMessage(projectId, {
        id: `a-${Date.now() + 1}`,
        role: "assistant",
        content: data.reply,
        createdAt: new Date().toISOString(),
        appliedActions: planned.map((p: { label: string }) => p.label),
        pendingConfirmation:
          data.needsConfirmation && mediaNodeIds.length > 0
            ? {
                actionLabel: `确认执行 ${mediaNodeIds.length} 个生成节点`,
                estimatedCredits: data.estimatedCredits || 11,
                targetNodeIds: mediaNodeIds,
              }
            : undefined,
      });

      if (!manualConfirm && mediaNodeIds.length > 0) {
        await runSequence(mediaNodeIds);
      }
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      appendMessage(projectId, {
        id: `e-${Date.now()}`,
        role: "assistant",
        content: `执行出错：${err instanceof Error ? err.message : "请检查 API 配置"}`,
        createdAt: new Date().toISOString(),
      });
    } finally {
      clearInterval(tick);
      aiAbortRef.current = null;
      setAiLoading(false);
    }
  };

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    const onMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      const nextW = Math.min(Math.max(window.innerWidth - ev.clientX, 352), 600, window.innerWidth - 640);
      setDrawerWidth(nextW);
    };
    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  if (!project) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-[var(--page)] text-[var(--ink-1)]">
        <p className="text-sm text-[var(--ink-3)]">未找到该画布项目</p>
        <Link
          href="/"
          className="mt-3 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--on-accent)]"
        >
          返回主页
        </Link>
      </div>
    );
  }

  const canvasGeneratedAssets = project.nodes.filter((n) => n.data.outputUrl);
  const chatSessions = project.chatSessions || [];
  const snapshots = project.historySnapshots || [];

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-[var(--page)] text-[var(--ink-1)]">
      <div className="contents" inert={works||showReview||showFiles||!!artNodeId} aria-hidden={works||showReview||showFiles||!!artNodeId}>
      {/* Canvas Viewport */}
      <div className="lf-canvas relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="relative flex-1">
          <ReactFlow
            deleteKeyCode={works||showFiles||showReview||artNodeId?null:"Backspace"}
            nodes={enrichedNodes}
            edges={project.edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            snapToGrid={snapToGrid}
            snapGrid={[16, 16]}
            minZoom={0.2}
            maxZoom={1.8}
            onMoveEnd={(_, vp) => setZoomPercent(Math.round(vp.zoom * 100))}
            onDoubleClick={(e) => {
              if ((e.target as HTMLElement).classList.contains("react-flow__pane")) {
                setLeftPopover("add");
              }
            }}
            fitView
            fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#26262a" />
            {showMinimap && <MiniMap nodeColor="#e5a03b" maskColor="rgba(0,0,0,0.65)" />}
          </ReactFlow>

          {/* Top Floating Bar */}
          <div className="lf-canvas-top pointer-events-none absolute inset-x-3 top-3 z-30 flex items-center justify-between gap-2">
            {/* Top Left: Project Switcher Menu + Editable Title */}
            <div className="lf-project-bar pointer-events-auto relative flex min-h-12 min-w-0 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2">
              <button
                onClick={() => setProjectMenuOpen(!projectMenuOpen)}
                title="打开项目菜单"
                aria-expanded={projectMenuOpen}
                className="flex h-7 items-center gap-1 rounded-lg px-1.5 text-[var(--ink-3)] transition-colors hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
              >
                <Menu className="h-4 w-4" strokeWidth={1.5} />
                <ChevronDown className="h-3 w-3" />
              </button>
              <div className="h-4 w-px bg-white/[0.08]" />
              {editingTitle ? (
                <input
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={() => {
                    if (titleDraft.trim()) renameProject(project.id, titleDraft.trim());
                    setEditingTitle(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      if (titleDraft.trim()) renameProject(project.id, titleDraft.trim());
                      setEditingTitle(false);
                    }
                  }}
                  aria-label="项目名称"
                  className="h-8 w-44 min-w-0 rounded border border-[var(--accent)] bg-[var(--panel-2)] px-2 text-xs text-[var(--ink-1)] outline-none"
                />
              ) : (
                <button
                  onDoubleClick={() => {
                    setTitleDraft(projectTitle(project));
                    setEditingTitle(true);
                  }}
                  title={projectTitle(project) + " · 双击可编辑项目名称"}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === "F2") {
                      setTitleDraft(projectTitle(project));
                      setEditingTitle(true);
                    }
                  }}
                  className="min-w-0 max-w-48 flex-1 truncate text-left text-sm font-medium text-[var(--ink-1)] hover:text-white"
                >
                  {projectTitle(project)}
                </button>
              )}
              <button className="studio-secondary shrink-0 whitespace-nowrap" onClick={openWorks}>
                <LayoutGrid size={14} />
                {resultReady ? "成品 · "+project.director!.steps.filter(s=>s.deliver).length : "作品 · "+canvasGeneratedAssets.length}
              </button>
              <span
                suppressHydrationWarning
                className="lf-save-time whitespace-nowrap text-meta text-[var(--ink-3)] tabular-nums"
              >
                {project.updatedAt.slice(11, 16)} 已本地保存
              </span>

              {projectMenuOpen && (
                <div className="absolute left-0 top-full z-40 mt-1 max-h-[75dvh] w-64 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-1.5 shadow-2xl">
                  <Link
                    href="/"
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                    <span>返回主页</span>
                  </Link>
                  <button
                    onClick={() => {
                      setProjectMenuOpen(false);
                      setTitleDraft(projectTitle(project));
                      setEditingTitle(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--panel-3)]"
                  >
                    <Edit3 size={15} />
                    重命名画布
                  </button>
                  <button
                    onClick={() => {
                      const p = createProject();
                      setProjectMenuOpen(false);
                      router.push(`/canvas/${p.id}`);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                  >
                    <Plus className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                    <span>新建空白画布</span>
                  </button>
                  <button
                    onClick={() => {
                      const cp = duplicateProject(project.id);
                      setProjectMenuOpen(false);
                      if (cp) router.push(`/canvas/${cp.id}`);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                  >
                    <Copy className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                    <span>创建画布副本</span>
                  </button>
                  <button
                    onClick={() => {
                      setProjectMenuOpen(false);
                      handleExportProjectJson();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                    <span>导出画布 JSON</span>
                  </button>
                  <input
                    ref={importJsonRef}
                    type="file"
                    accept="application/json"
                    onChange={handleImportProjectJson}
                    className="hidden"
                  />
                  <button
                    onClick={() => importJsonRef.current?.click()}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                    <span>导入画布 JSON</span>
                  </button>
                  <div className="my-1.5 border-t border-[var(--border)]" />
                  <div className="px-2.5 py-1 text-meta text-[var(--ink-3)]">切换最近画布</div>
                  <div className="max-h-40 space-y-0.5 overflow-y-auto">
                    {activeProjects.slice(0, 6).map((p) => (
                      <Link
                        key={p.id}
                        href={`/canvas/${p.id}`}
                        onClick={() => setProjectMenuOpen(false)}
                        className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                          p.id === project.id
                            ? "bg-[var(--panel-3)] text-[var(--ink-1)]"
                            : "text-[var(--ink-2)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
                        }`}
                      >
                        <span className="truncate">{projectTitle(p)}</span>
                        {p.id === project.id && <Check className="h-3 w-3 text-[var(--accent)]" />}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Top Right: Collaborators + Share + Save Workflow + Notif + Credits + AI */}
            <div className="lf-canvas-actions pointer-events-auto relative flex min-h-12 shrink-0 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-1.5">
              {savedNotice && (
                <span role="status" className="absolute right-0 top-full mt-2 flex w-max max-w-full items-center gap-1 rounded-lg bg-[var(--bg)] px-3 py-2 text-xs text-[var(--up)]">
                  <Check className="h-3.5 w-3.5" strokeWidth={1.5} /> {savedNotice}
                </span>
              )}
              <button
                onClick={() => {
                  setCollabOpen(!collabOpen);
                  setShareOpen(false);
                }}
                title="画布协作成员"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-2)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
              >
                <Users className="h-4 w-4" strokeWidth={1.5} />
              </button>
              <button
                onClick={() => {
                  setShareOpen(!shareOpen);
                  setCollabOpen(false);
                }}
                title="分享与导出项目"
                className="flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-[var(--ink-2)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
              >
                <Share2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="hidden md:inline">分享</span>
              </button>
              <button className="studio-secondary" title="画布检查与修改意见" onClick={() => setShowReview(true)}><ClipboardCheck size={14}/><span className="hidden xl:inline">画布检查</span></button>
              <button className="studio-secondary" title="项目交付文件" onClick={()=>setShowFiles(true)}><Download size={14}/><span className="hidden md:inline">交付文件</span></button>
              <button
                title="存为工作流"
                onClick={handleSaveAsWorkflow}
                className="flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs text-[var(--ink-2)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-[var(--ink-3)]" strokeWidth={1.5} />
                <span className="hidden lg:inline">存为工作流</span>
              </button>
              <button
                onClick={() => setNotificationsOpen(true)}
                title="通知"
                className="relative flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-2)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
              >
                <Bell className="h-4 w-4" strokeWidth={1.5} />
                {unreadNotifs > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                )}
              </button>
              <button
                title="API 配置"
                onClick={() => setApiModalOpen(true)}
                className="flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-[var(--ink-2)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
              >
                <Settings2 className="h-3.5 w-3.5 text-[var(--ink-3)]" strokeWidth={1.5} />
                <span className="lf-api-name">API</span>
              </button>
              <button
                onClick={() => setDashboardModalOpen(true)}
                aria-label={`算力明细，余额 ${credits}`}
                title="算力明细"
                className="flex h-7 items-center gap-1 rounded-lg px-2 font-mono text-xs text-[var(--ink-2)] tabular-nums hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
              >
                <Flame className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span className="lf-canvas-credits max-w-14 truncate">{credits}</span>
              </button>
              {!aiOpen && (
                <button
                  title="打开 AI 助手"
                  onClick={() => setAiOpen(true)}
                  className="flex h-7 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-2.5 text-xs font-medium text-[var(--on-accent)] hover:bg-white"
                >
                  <Bot className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span className="lf-chat-name">AI 助手</span>
                </button>
              )}

              {/* Collaborators Popover */}
              {collabOpen && activeTeam && (
                <div className="absolute right-0 top-12 z-40 w-60 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-3 shadow-2xl">
                  <div className="mb-2 text-xs font-medium text-[var(--ink-1)]">
                    团队画布协作成员 ({activeTeam.members.length})
                  </div>
                  <div className="space-y-1.5">
                    {activeTeam.members.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded-lg bg-[var(--panel-2)] px-2.5 py-1.5 text-xs"
                      >
                        <span className="flex items-center gap-1.5 text-[var(--ink-1)]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[var(--up)]" />
                          {m.name}
                        </span>
                        <span className="text-meta text-[var(--ink-3)]">{m.role}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Share Popover */}
              {shareOpen && (
                <div className="absolute right-4 top-12 z-40 w-64 space-y-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-3.5 shadow-2xl text-xs">
                  <div className="font-medium text-[var(--ink-1)]">分享与归档画布</div>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(window.location.href);
                      flashNotice("已复制本地画布链接");
                      setShareOpen(false);
                    }}
                    className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--panel-3)] text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                  >
                    <Copy className="h-3.5 w-3.5" /> 复制画布链接
                  </button>
                  <button
                    onClick={() => {
                      handleExportProjectJson();
                      setShareOpen(false);
                    }}
                    className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] font-medium text-[var(--on-accent)] hover:bg-white"
                  >
                    <Download className="h-3.5 w-3.5" /> 导出可分享 JSON
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Left Tool Rail */}
          <div className="lf-canvas-rail absolute left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg)]/95 p-1.5 backdrop-blur">
            <button
              onClick={() => {
                setLeftRailCollapsed(!leftRailCollapsed);
                if (!leftRailCollapsed) setLeftPopover(null);
              }}
              title={leftRailCollapsed ? "展开侧栏" : "收起侧栏"}
              className="flex h-8 w-9 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
            >
              {leftRailCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            {!leftRailCollapsed && (
              <>
                {[
                  { id: "add", label: "建立节点", icon: Plus, primary: true },
                  { id: "assets", label: "团队素材", icon: FolderOpen },
                  { id: "templates", label: "模板库", icon: LayoutGrid },
                  { id: "workflows", label: "工作流", icon: Workflow },
                  { id: "characters", label: "AI 角色库", icon: UserCheck },
                  { id: "history", label: "历史记录与快照", icon: History },
                ].map((tool) => {
                  const Icon = tool.icon;
                  const active = leftPopover === tool.id;
                  return (
                    <button
                      key={tool.id}
                      onClick={() => setLeftPopover(active ? null : (tool.id as typeof leftPopover))}
                      title={tool.label}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                        tool.primary
                          ? "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
                          : active
                            ? "bg-[var(--panel-3)] text-[var(--ink-1)]"
                            : "text-[var(--ink-3)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
                      }`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  );
                })}
                <div className="my-0.5 h-px bg-white/[0.08]" />
                <button
                  onClick={() => setAssetDockOpen(!assetDockOpen)}
                  title="开启或收起画布资产面板"
                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                    assetDockOpen
                      ? "bg-[var(--panel-3)] text-[var(--accent)]"
                      : "text-[var(--ink-3)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
                  }`}
                >
                  <PanelBottom className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </>
            )}
          </div>

          {/* Left Popover */}
          {leftPopover && (
            <div className="absolute left-16 top-1/2 z-30 max-h-[65%] w-72 max-w-[calc(100%-4.5rem)] -translate-y-1/2 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="text-xs font-medium text-[var(--ink-1)]">
                  {leftPopover === "add"
                    ? "建立节点"
                    : leftPopover === "assets"
                      ? "团队素材"
                      : leftPopover === "templates"
                        ? "插入模板节点"
                        : leftPopover === "workflows"
                          ? "团队工作流"
                          : leftPopover === "characters"
                            ? "AI 角色库"
                            : "历史记录与快照"}
                </span>
                <button
                  onClick={() => setLeftPopover(null)}
                  className="text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>

              {leftPopover === "add" && (
                <div className="space-y-0.5">
                  {ALL_NODE_TYPES.map((nt) => {
                    const meta = NODE_META[nt];
                    const Icon = meta.icon;
                    return (
                      <button
                        key={nt}
                        onClick={() => {
                          pushUndoState();
                          addNodeToProject(projectId, nt);
                          setLeftPopover(null);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--panel-3)]"
                      >
                        <Icon className="h-4 w-4 shrink-0 text-[var(--ink-3)]" strokeWidth={1.5} />
                        <div>
                          <div className="text-xs font-medium text-[var(--ink-1)]">{meta.label}</div>
                          <div className="text-meta text-[var(--ink-3)]">{meta.desc}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {leftPopover === "assets" && (
                <div className="space-y-2">
                  {assets.filter((a) => !a.deleted).length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--ink-3)]">暂无已保存素材</p>
                  ) : (
                    assets
                      .filter((a) => !a.deleted)
                      .map((asset) => (
                        <button
                          key={asset.id}
                          onClick={() => {
                            pushUndoState();
                            addNodeToProject(projectId, "upload", undefined, {
                              label: asset.name,
                              outputUrl: asset.url,
                              outputMediaType: asset.type === "video" ? "video" : "image",
                              status: "done",
                            });
                            setLeftPopover(null);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] p-2 text-left hover:border-[var(--border-strong)]"
                        >
                          <img
                            src={asset.url}
                            alt={asset.name}
                            className="h-10 w-10 rounded object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs text-[var(--ink-1)]">{asset.name}</div>
                            <div className="text-meta text-[var(--ink-3)]">点击插入节点</div>
                          </div>
                        </button>
                      ))
                  )}
                </div>
              )}

              {(leftPopover === "templates" || leftPopover === "workflows") && (
                <div className="space-y-2">
                  {(leftPopover === "templates" ? TEMPLATES.map(t => prepareRemake(t)) : savedWorkflows).map((wf) => (
                    <button
                      key={wf.id}
                      onClick={() => {
                        pushUndoState();
                        const offset = project.nodes.length * 40;
                        const clonedNodes = wf.nodes.map((n) => ({
                          ...n,
                          id: `${n.id}-${Date.now().toString(36)}`,
                          position: { x: n.position.x + offset, y: n.position.y + offset },
                          data: { ...n.data },
                        }));
                        const map = new Map<string, string>();
                        wf.nodes.forEach((n, i) => map.set(n.id, clonedNodes[i].id));
                        const clonedEdges = wf.edges.map((e) => ({
                          ...e,
                          id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                          source: map.get(e.source) || e.source,
                          target: map.get(e.target) || e.target,
                        }));
                        setProjectGraph(
                          projectId,
                          [...project.nodes, ...clonedNodes],
                          [...project.edges, ...clonedEdges]
                        );
                        setLeftPopover(null);
                      }}
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] p-3 text-left transition-colors hover:border-[var(--border-strong)]"
                    >
                      <div className="text-xs font-medium text-[var(--ink-1)]">{wf.name}</div>
                      <div className="mt-1 line-clamp-2 text-meta text-[var(--ink-3)]">
                        {wf.description}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {leftPopover === "characters" && (
                <div className="space-y-2">
                  {brandKits.map((bk) => (
                    <div
                      key={bk.id}
                      className="rounded-lg border border-[var(--border)] bg-[var(--panel-2)] p-3 text-xs"
                    >
                      <div className="font-medium text-[var(--ink-1)]">
                        {bk.fixedModelName || "未绑定专属模特"}
                      </div>
                      <div className="mt-1 text-meta text-[var(--ink-3)]">{bk.name}</div>
                      <div className="mt-2 flex items-center justify-between">
                        <Link
                          href="/apps/character"
                          className="text-xs text-[var(--accent)] hover:underline"
                        >
                          前往专属模特工具
                        </Link>
                        {bk.fixedModelImage && (
                          <button
                            onClick={() => {
                              pushUndoState();
                              addNodeToProject(projectId, "upload", undefined, {
                                label: bk.fixedModelName || bk.name,
                                outputUrl: bk.fixedModelImage,
                                outputMediaType: "image",
                                status: "done",
                              });
                              setLeftPopover(null);
                            }}
                            className="text-xs text-[var(--ink-1)] hover:underline"
                          >
                            插入画布
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {leftPopover === "history" && (
                <div className="space-y-3 text-xs">
                  <div className="flex gap-2">
                    <button
                      disabled={!canUndo}
                      onClick={handleUndo}
                      className="flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-1)] disabled:opacity-40"
                    >
                      <Undo2 className="h-3.5 w-3.5" /> 撤销
                    </button>
                    <button
                      disabled={!canRedo}
                      onClick={handleRedo}
                      className="flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-1)] disabled:opacity-40"
                    >
                      <Redo2 className="h-3.5 w-3.5" /> 重做
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      saveCanvasSnapshot(
                        projectId,
                        `手动快照 · ${project.nodes.length} 节点`
                      );
                      flashNotice("已保存画布版本快照");
                    }}
                    className="h-8 w-full rounded-lg bg-[var(--accent)] text-xs font-medium text-[var(--on-accent)] hover:bg-white"
                  >
                    + 保存当前版本快照
                  </button>
                  <div className="space-y-1.5">
                    {snapshots.length === 0 ? (
                      <div className="py-4 text-center text-meta text-[var(--ink-3)]">
                        暂无已保存版本快照
                      </div>
                    ) : (
                      snapshots.map((snap) => (
                        <div
                          key={snap.id}
                          className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 py-2"
                        >
                          <div>
                            <div className="text-[var(--ink-1)]">{snap.label}</div>
                            <div className="font-mono text-meta text-[var(--ink-3)] tabular-nums">
                              {new Date(snap.createdAt).toLocaleTimeString()}
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              if (project.director && project.nodes.some(n => n.data.status === "running")) {
                                flashNotice("请等待任务结束后再恢复快照");
                                return;
                              }
                              pushUndoState();
                              restoreCanvasSnapshot(projectId, snap.id);
                              flashNotice("已回滚至所选快照");
                            }}
                            className="text-xs text-[var(--accent)] hover:underline"
                          >
                            恢复
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Empty Canvas Quick Starters */}
          {project.nodes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <div className="pointer-events-auto rounded-2xl border border-[var(--border)] bg-[var(--bg)]/95 p-6 text-center shadow-2xl backdrop-blur">
                <div className="text-sm font-medium text-[var(--ink-1)]">画布自由生成，或查看模板</div>
                <p className="mt-1 text-xs text-[var(--ink-3)]">
                  双击画布空白处新建节点，或从以下 5 种常用组合快速起步
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {[
                    { label: "文字生视频", types: ["text", "video"] as CanvasNodeType[] },
                    { label: "图片换背景", types: ["upload", "image-editor"] as CanvasNodeType[] },
                    { label: "首帧生成视频", types: ["image", "video"] as CanvasNodeType[] },
                    {
                      label: "图文生视频",
                      types: ["upload", "text", "video"] as CanvasNodeType[],
                    },
                  ].map((starter) => (
                    <button
                      key={starter.label}
                      onClick={() => {
                        pushUndoState();
                        const created: StudioNode[] = [];
                        const edges: StudioEdge[] = [];
                        starter.types.forEach((t, idx) => {
                          const node = addNodeToProject(projectId, t, {
                            x: 100 + idx * 360,
                            y: 160,
                          });
                          created.push(node);
                          if (idx > 0) {
                            edges.push({
                              id: `e-start-${idx}-${Date.now()}`,
                              source: created[idx - 1].id,
                              target: node.id,
                              animated: true,
                            });
                          }
                        });
                        setProjectGraph(projectId, created, edges);
                      }}
                      className="h-8 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-2)] transition-colors hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
                    >
                      {starter.label}
                    </button>
                  ))}
                  <button
                    onClick={() => setLeftPopover("templates")}
                    className="h-8 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--on-accent)] hover:bg-white"
                  >
                    模板库
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Viewport Bar */}
          <div className="lf-canvas-tools absolute bottom-3 left-1/2 z-20 flex min-h-12 w-max max-w-[96%] -translate-x-1/2 items-center gap-1 overflow-x-auto whitespace-nowrap rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2">
            <button
              onClick={() => setShowShortcuts(!showShortcuts)}
              title="查看快捷键"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
            >
              <Keyboard className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              disabled={!canUndo}
              onClick={handleUndo}
              title="撤销 (Cmd/Ctrl+Z)"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)] disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              disabled={!canRedo}
              onClick={handleRedo}
              title="重做 (Cmd/Ctrl+Shift+Z)"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)] disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
            <div className="h-4 w-px bg-white/[0.08]" />
            <button
              onClick={() => setShowMinimap(!showMinimap)}
              title="小地图"
              className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                showMinimap ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:bg-[var(--panel-3)]"
              }`}
            >
              <MapIcon className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              title="整理版面"
              onClick={handleAutoLayout}
              className="flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs text-[var(--ink-2)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
            >
              <LayoutGrid className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
              <span className="hidden sm:inline">整理版面</span>
            </button>
            <button
              onClick={() => setSnapToGrid(!snapToGrid)}
              title="网格吸附"
              className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                snapToGrid ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:bg-[var(--panel-3)]"
              }`}
            >
              <Grid className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <div className="h-4 w-px bg-white/[0.08]" />
            <div className="lf-zoom flex items-center gap-1.5 px-1">
              <input
                type="range"
                aria-label="画布缩放"
                min={20}
                max={180}
                value={zoomPercent}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setZoomPercent(v);
                  zoomTo(v / 100, { duration: 150 });
                }}
                className="w-20 accent-[var(--accent)]"
              />
              <button
                className="min-h-9 w-12 rounded-md text-center text-xs tabular-nums text-[var(--ink-2)] hover:bg-[var(--panel-3)]"
                title="恢复到 100% 查看原始字号"
                onClick={() => zoomTo(1, { duration: 150 })}
              >
                {zoomPercent}%
              </button>
            </div>
            <div className="h-4 w-px bg-white/[0.08]" />
            <button
              onClick={async () => {
                if(hasPlan){openPlan();return}
                if (project.nodes.length && project.nodes.every(n=>n.data.remake)) {
                  await runRemake(projectId);
                  return;
                }
                const queued = new Set(
                  project.nodes
                    .filter(
                      (n) =>
                        !n.data.approved &&
                        n.data.nodeType !== "upload" &&
                        !(n.data.nodeType === "text" && n.data.status === "done"),
                    )
                    .map((n) => n.id),
                );
                const order:string[]=[];
                while(queued.size){
                  const ready=[...queued].filter(id=>!project.edges.some(e=>e.target===id && queued.has(e.source)));
                  if(!ready.length){flashNotice("连线形成循环，请先调整依赖关系");return;}
                  ready.forEach(id=>{order.push(id);queued.delete(id);});
                }
                await runSequence(order);
              }}
              className="lf-run flex h-7 items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 text-xs font-medium text-[var(--on-accent)] hover:bg-white"
            >
              <Play className="h-3 w-3" strokeWidth={1.75} />
              <span>{hasPlan?"制作计划":"全流运行"}</span>
            </button>
            {!project.nodes.some(n => n.data.remake) && (
              <button className="lf-run studio-secondary shrink-0" aria-label="运行受影响节点" title="运行受影响节点" onClick={() => hasPlan?openPlan():reviewAffected(false)}>
                <span className="lf-run-long">运行受影响节点</span>
                <span className="lf-run-short">运行变更</span>
              </button>
            )}
          </div>

          {affected && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
              <section role="dialog" aria-label="运行受影响节点" aria-modal="true" className="max-h-[80vh] w-full max-w-md overflow-auto rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5">
                <h2 className="font-medium">运行受影响节点</h2>
                <p className="mt-2 text-xs text-[var(--ink-2)]">
                  将依次生成 {affected.length} 项，预计 {affected.reduce((sum, s) => sum + s.credits, 0)} 积分。已配置的模型可能产生实际费用。
                </p>
                <ol className="my-4 space-y-2 text-sm">
                  {affected.map((step, i) => (
                    <li className="flex justify-between gap-3" key={step.id}>
                      <span className="break-all">{i+1}. {step.label}</span>
                      <span className="shrink-0 text-xs text-[var(--ink-2)]">{step.reason} · {step.credits} 积分</span>
                    </li>
                  ))}
                </ol>
                <div className="flex justify-end gap-2">
                  <button disabled={updating} className="studio-secondary" onClick={() => setAffected(null)}>取消</button>
                  <button disabled={updating} className="lf-btn-primary rounded-lg px-3 py-2 text-xs" onClick={() => reviewAffected(true)}>
                    {updating ? "正在按顺序生成…" : "确认运行"}
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* Shortcuts Popover */}
          {showShortcuts && (
            <div className="lf-shortcuts absolute bottom-16 left-1/2 z-30 w-72 -translate-x-1/2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-4 text-xs shadow-2xl">
              <div className="mb-2.5 flex items-center justify-between font-medium text-[var(--ink-1)]">
                <span>画布快捷键</span>
                <button onClick={() => setShowShortcuts(false)}>
                  <X className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                </button>
              </div>
              <div className="space-y-2 text-[var(--ink-2)]">
                <div className="flex items-center justify-between">
                  <span>新建节点</span>
                  <span className="lf-kbd">双击空白</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>撤销 / 重做</span>
                  <span className="lf-kbd">⌘Z / ⌘⇧Z</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>自动整理版面</span>
                  <span className="lf-kbd">⇧L</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>删除选中节点</span>
                  <span className="lf-kbd">Delete</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Collapsible Canvas Asset Dock */}
        {assetDockOpen && (
          <div className="flex h-36 shrink-0 flex-col border-t border-[var(--border)] bg-[var(--bg)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[var(--ink-1)]">
                <ImageIcon className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                当前画布产出资产 ({canvasGeneratedAssets.length})
              </span>
              <button
                onClick={() => setAssetDockOpen(false)}
                className="text-[var(--ink-3)] hover:text-[var(--ink-1)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 items-center gap-3 overflow-x-auto px-4 py-2.5">
              {canvasGeneratedAssets.length === 0 ? (
                <div className="text-xs text-[var(--ink-3)]">
                  运行画布中的图片 / 视频节点或上传素材后，所有成片将集中陈列在此资产轨中
                </div>
              ) : (
                canvasGeneratedAssets.map((node) => (
                  <button
                    key={node.id}
                    onClick={() => node.data.outputUrl && setLightboxUrl(node.data.outputUrl)}
                    className="group relative h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--panel-2)]"
                  >
                    {node.data.outputMediaType === "video" ? (
                      <video src={node.data.outputUrl} className="h-full w-full object-cover" />
                    ) : (
                      <img
                        src={node.data.outputUrl}
                        alt={node.data.label}
                        className="h-full w-full object-cover"
                      />
                    )}
                    <div className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1.5 py-0.5 text-meta text-white">
                      {node.data.label}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right Resizable AI Assistant */}
      {aiOpen && (
        <>
          <div
            onMouseDown={startResize}
            title="拖拽调整面板宽度"
            className="hidden w-1 shrink-0 cursor-col-resize lg:block bg-white/[0.06] transition-colors hover:bg-[var(--accent)]"
          />
          <button
            aria-label="关闭画布助手遮罩"
            className="absolute inset-0 z-30 bg-black/60 lg:hidden"
            onClick={() => setAiOpen(false)}
          />
          <aside
            aria-label="画布助手"
            style={{ width: drawerWidth }}
            className="lf-agent-panel absolute inset-y-0 right-0 z-30 flex max-w-full shrink-0 flex-col bg-[var(--bg)] lg:static lg:z-auto"
          >
            <div className="flex min-h-14 shrink-0 items-center justify-between border-b border-[var(--border)] px-2">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setAiTab("chat")}
                  className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
                    aiTab === "chat"
                      ? "bg-[var(--panel-3)] text-[var(--ink-1)]"
                      : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                  }`}
                >
                  画布助手
                </button>
                <button
                  onClick={() => setAiTab("sessions")}
                  className={`flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors ${
                    aiTab === "sessions"
                      ? "bg-[var(--panel-3)] text-[var(--ink-1)]"
                      : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                  <span>历史会话</span>
                </button>
                <button
                  onClick={() => setAiTab("skills")}
                  className={`flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors ${
                    aiTab === "skills"
                      ? "bg-[var(--panel-3)] text-[var(--ink-1)]"
                      : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                  <span>技能</span>
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => {
                    createChatSession(projectId, "新对话");
                    setAiTab("chat");
                  }}
                  title="新建对话"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
                >
                  <MessageSquarePlus className="h-4 w-4" strokeWidth={1.5} />
                </button>
                <button
                  onClick={() => setAiOpen(false)}
                  title="关闭"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            </div>

            {hasPlan&&aiTab!=="director"&&<button type="button" className="mx-3 mt-2 shrink-0 rounded-md border border-[var(--border-strong)] py-2 text-xs text-[var(--accent)]" onClick={openPlan}>返回制作计划</button>}
            {aiTab === "director" && project.director ? <DirectorPanel project={project} onDeliver={()=>setShowFiles(true)} onReview={openWorks}/> : aiTab === "sessions" ? (
              <div className="flex-1 space-y-2 overflow-y-auto p-3.5">
                <button
                  onClick={() => {
                    createChatSession(projectId, "新对话");
                    setAiTab("chat");
                  }}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] text-xs font-medium text-[var(--on-accent)] hover:bg-white"
                >
                  <Plus className="h-3.5 w-3.5" /> 开启新对话
                </button>
                {chatSessions.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[var(--ink-3)]">暂无历史会话</div>
                ) : (
                  chatSessions.map((cs) => (
                    <div
                      key={cs.id}
                      className={`flex items-center justify-between rounded-lg border p-3 text-xs ${
                        project.activeChatSessionId === cs.id
                          ? "border-[var(--accent)] bg-[var(--panel-3)]"
                          : "border-[var(--border)] bg-[var(--panel-2)]"
                      }`}
                    >
                      <button
                        onClick={() => {
                          switchChatSession(projectId, cs.id);
                          setAiTab("chat");
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate font-medium text-[var(--ink-1)]">{cs.title}</div>
                        <div className="mt-0.5 font-mono text-meta text-[var(--ink-3)] tabular-nums">
                          {cs.messages.length} 条消息 ·{" "}
                          {new Date(cs.updatedAt).toLocaleTimeString()}
                        </div>
                      </button>
                      <button
                        onClick={() => deleteChatSession(projectId, cs.id)}
                        className="ml-2 text-[var(--ink-3)] hover:text-[var(--down)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : aiTab === "skills" ? (
              <div className="flex flex-1 flex-col overflow-hidden">
                <div className="flex items-center justify-between border-b border-[var(--border)] px-3.5 py-2.5">
                  <span className="text-xs text-[var(--ink-3)]">选择要挂载的技能</span>
                  <button
                    onClick={() => setSkillModalOpen(true)}
                    className="flex h-7 items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 text-xs font-medium text-[var(--on-accent)]"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>管理 / 新建</span>
                  </button>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-3.5">
                  <a className="studio-secondary mb-2" href={"/skills?project="+encodeURIComponent(projectId)}>在此画布使用工作流</a>
                  {project.messages.length>0 && <a className="studio-secondary mb-2 ml-1" href={"/skills?from="+encodeURIComponent(projectId)}>将对话存为技能</a>}
                  {allSkills.map((sk) => (
                    <button
                      key={sk.id}
                      onClick={() => {
                        setActiveSkill(sk);
                        setAiTab("chat");
                      }}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        activeSkill?.id === sk.id
                          ? "border-[var(--accent)] bg-[var(--panel-3)]"
                          : "border-[var(--border)] bg-[var(--panel-2)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[var(--ink-1)]">{sk.name}</span>
                        <span className="font-mono text-meta text-[var(--ink-3)] tabular-nums">
                          {sk.usageCount} 次
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--ink-3)]">{sk.description}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {project.messages.length === 0 ? (
                    <div className="space-y-4 py-4">
                      <div>
                        <h3 className="text-lg font-semibold text-[var(--ink-1)]">今天一起创作点什么？</h3>
                        <p className="mt-2 text-base text-[var(--ink-2)]">
                          我可以在这块画布上建节点、写文案、连线并发起生成。输入{" "}
                          <span className="lf-kbd">@</span> 引用画布上的节点，输入{" "}
                          <span className="lf-kbd">/</span> 调用技能。
                        </p>
                      </div>
                      <div className="space-y-2">
                        {[
                          "写一段产品短片文案，放进文字节点",
                          "新建一个视频节点，用上面的文案生成",
                          "把画布上的节点按流程理顺并连线",
                        ].map((s) => (
                          <button
                            key={s}
                            onClick={() => handleSendAgent(s)}
                            className="w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] p-3 text-left text-xs text-[var(--ink-2)] transition-colors hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    project.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-xl p-3 text-base leading-relaxed ${
                          msg.role === "user"
                            ? "ml-6 border border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-1)]"
                            : "mr-2 border border-[var(--border)] bg-[var(--bg)] text-[var(--ink-2)]"
                        }`}
                      >
                        {msg.role === "assistant" && (
                          <div className="mb-1.5 flex items-center justify-between text-meta text-[var(--ink-3)]">
                            <span className="flex items-center gap-1.5">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  msg.pendingConfirmation && !msg.pendingConfirmation.confirmed
                                    ? "bg-[var(--needs)]"
                                    : "bg-[var(--auto)]"
                                }`}
                              />
                              <span>
                                {msg.pendingConfirmation && !msg.pendingConfirmation.confirmed
                                  ? "等待你的确认"
                                  : "Agent 已自动完成"}
                              </span>
                            </span>
                            <span suppressHydrationWarning className="font-mono tabular-nums">
                              {msg.createdAt.slice(11, 19)}
                            </span>
                          </div>
                        )}
                        <div className="whitespace-pre-wrap">{msg.content}</div>
                        {msg.appliedActions && msg.appliedActions.length > 0 && (
                          <div className="mt-2.5 space-y-1 border-l border-[var(--border-strong)] pl-2.5">
                            {msg.appliedActions.map((act, i) => (
                              <div
                                key={i}
                                className="flex items-center gap-1.5 font-mono text-meta text-[var(--ink-1)]"
                              >
                                <span className="h-1.5 w-1.5 rounded-full bg-[var(--auto)]" />
                                <span>已创建节点 · {act}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {msg.pendingConfirmation && (
                          <div className="mt-3 space-y-2 rounded-xl border border-[var(--needs)]/40 bg-[var(--needs-soft)] p-3">
                            <div className="flex items-center justify-between text-meta">
                              <span className="font-semibold text-[var(--needs)]">
                                待批准 · 消耗算力操作
                              </span>
                              <span className="font-mono text-sm font-semibold text-[var(--needs)] tabular-nums">
                                预估 {msg.pendingConfirmation.estimatedCredits} 额度
                              </span>
                            </div>
                            <div className="space-y-1 text-meta text-[var(--ink-2)]">
                              <div>
                                <span className="text-[var(--ink-3)]">要做什么：</span>
                                触发 {msg.pendingConfirmation.targetNodeIds.length} 个媒体生成节点
                              </div>
                              <div>
                                <span className="text-[var(--ink-3)]">影响什么：</span>
                                调用当前配置的图像/视频通道，超时不自动执行
                              </div>
                              <div>
                                <span className="text-[var(--ink-3)]">凭什么：</span>
                                已按你的指令在画布建立并连接上游节点
                              </div>
                            </div>
                            {msg.pendingConfirmation.confirmed ? (
                              <div className="flex items-center gap-1.5 pt-1 text-xs font-medium text-[var(--up)]">
                                <Check className="h-3.5 w-3.5" /> 已批准并触发执行
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 pt-1">
                                <button
                                  onClick={async () => {
                                    markMessageConfirmed(projectId, msg.id);
                                    await runSequence(msg.pendingConfirmation!.targetNodeIds);
                                  }}
                                  className="lf-btn-primary h-8 flex-1 rounded-lg text-xs"
                                >
                                  批准并执行
                                </button>
                                <button
                                  onClick={() => {
                                    setChatInput("请调整刚刚创建的节点提示词：");
                                  }}
                                  className="h-8 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-xs text-[var(--ink-1)] hover:bg-[var(--panel-2)]"
                                >
                                  改一下
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                        {msg.role === "assistant" && (
                          <div className="mt-2 border-t border-[var(--border)] pt-1.5 font-mono text-meta text-[var(--ink-3)] tabular-nums">
                            {msg.appliedActions?.length || 0} 步编排 ·{" "}
                            {apiConfig.llmApiKey ? apiConfig.llmModel : "Local Demo"}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                  {aiLoading && (
                    <div className="flex items-center justify-between rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 py-2.5 text-xs">
                      <span className="flex items-center gap-2 text-[var(--ink-1)]">
                        <span className="lf-live-dot h-2 w-2 rounded-full bg-[var(--accent)]" />
                        <span>Agent 正在规划节点与连线...</span>
                      </span>
                      <span className="font-mono text-meta text-[var(--accent)] tabular-nums">
                        {aiRunElapsed.toFixed(1)}s
                      </span>
                    </div>
                  )}
                </div>

                <div className="relative border-t border-[var(--border)] bg-[var(--rail)] p-3">
                  {mentionOpen && project.nodes.length > 0 && (
                    <div className="absolute bottom-28 left-3 right-3 z-30 max-h-40 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-1.5 shadow-[var(--shadow-lg)]">
                      <div className="px-2 py-1 text-meta text-[var(--ink-3)]">引用画布节点</div>
                      {project.nodes.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            setChatInput((prev) => `${prev.replace(/@$/, "")}@[${n.data.label}] `);
                            setMentionOpen(false);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-[var(--ink-1)] hover:bg-[var(--panel-2)]"
                        >
                          <span>{n.data.label}</span>
                          <span className="text-meta text-[var(--ink-3)]">
                            {NODE_META[n.data.nodeType]?.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {slashChatOpen && (
                    <div className="absolute bottom-28 left-3 right-3 z-30 max-h-44 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-1.5 shadow-[var(--shadow-lg)]">
                      <div className="px-2 py-1 text-meta text-[var(--ink-3)]">调用专业技能</div>
                      {searchSkills(allSkills, slashQuery(chatInput) || "").slice(0, 18).map((sk) => (
                        <button
                          key={sk.id}
                          onClick={() => {
                            setActiveSkill(sk);
                            setChatInput((prev) => prev.replace(/\/[^/\s]*$/, ""));
                            setSlashChatOpen(false);
                          }}
                          className="flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[var(--panel-2)]"
                        >
                          <span className="font-medium text-[var(--ink-1)]">
                            <span className="text-[var(--accent)]">/</span> {sk.name}
                          </span>
                          <span className="line-clamp-1 text-meta text-[var(--ink-3)]">
                            {sk.description}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {activeSkill && (
                    <div className="mb-2 flex items-center justify-between rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2.5 py-1 text-xs text-[var(--ink-1)]">
                      <span>/ {activeSkill.name}</span>
                      <button onClick={() => setActiveSkill(null)} className="text-[var(--ink-3)]">
                        <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  )}

                  <textarea
                    rows={3}
                    value={chatInput}
                    onChange={(e) => {
                      const v = e.target.value;
                      setChatInput(v);
                      setMentionOpen(v.endsWith("@"));
                      setSlashChatOpen(slashQuery(v) !== null);
                    }}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        handleSendAgent();
                      }
                    }}
                    aria-label="画布助手指令"
                    placeholder="告诉我您想在画布上做什么…（输入 @ 引用节点，/ 调用技能）"
                    className="w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--page)] p-3 text-base text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none focus:border-[var(--accent)]"
                  />

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <button
                      aria-pressed={manualConfirm}
                      onClick={() => setManualConfirm(!manualConfirm)}
                      className={`flex items-center gap-1.5 whitespace-nowrap text-xs ${
                        manualConfirm ? "text-[var(--auto)]" : "text-[var(--ink-3)]"
                      }`}
                    >
                      <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
                      <span>手动确认</span>
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!aiLoading}
                        onClick={handleStopAgent}
                        title="停止本次 Agent 编排"
                        className={`flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                          aiLoading
                            ? "border-[var(--down)]/45 bg-[var(--down-soft)] text-[var(--down)] hover:bg-[var(--down)]/20"
                            : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-3)] opacity-40 cursor-not-allowed"
                        }`}
                      >
                        <Square className="h-3 w-3 fill-current" />
                        <span>停止</span>
                      </button>
                      <button
                        disabled={!chatInput.trim() || aiLoading}
                        onClick={() => handleSendAgent()}
                        className="lf-btn-primary flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs"
                      >
                        <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>{aiLoading ? "编排中" : "发送"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </aside>
        </>
      )}

      </div>
      <div className="contents" inert={showReview||showFiles||!!artNodeId} aria-hidden={showReview||showFiles||!!artNodeId}>
      {works && resultReady && !gallery && (
        <ResultView key={project.id+"-"+project.director?.edition+initialOutput} initialOutput={initialOutput} covered={showReview||showFiles||!!artNodeId} project={project} close={closeWorks}
          gallery={()=>setGallery(true)} exportFiles={()=>setShowFiles(true)}
          edit={id=>{setAction("edit");setArtNodeId(id)}}
          review={id=>{setReviewTarget(id);setShowReview(true)}} />
      )}
      {works && (!resultReady||gallery) && (
        <Works
          project={project}
          close={closeWorks}
          reviewResults={resultReady ? openWorks : undefined}
          edit={(id, mode) => {
            setArtNodeId(id);
            setAction(mode);
          }}
          review={(id) => {
            setReviewTarget(id);
            setShowReview(true);
          }}
          exportFiles={() => setShowFiles(true)}
          preview={setLightboxUrl}
          locate={(id) => {
            setWorks(false);
            void fitView({ nodes: [{ id }], padding: 0.2, maxZoom: 1.1, duration: 260 });
          }}
          clone={(n) => {
            pushUndoState();
            const next = addNodeToProject(
              projectId,
              "image",
              { x: n.position.x + 390, y: Math.max(...project.nodes.map((o) => o.position.y + 470)) },
              {
                label: n.data.label + " · 同款",
                prompt: "沿用参考图的构图、光影与色调，保留商品外观，制作新的画面。",
                aspectRatio: n.data.aspectRatio,
                status: "idle",
              },
            );
            const graph = currentGraph();
            if (graph)
              setProjectGraph(projectId, graph.nodes, [
                ...graph.edges,
                { id: crypto.randomUUID(), source: n.id, target: next.id },
              ]);
            setWorks(false);
            void fitView({ nodes: [{ id: next.id }], padding: 0.2, maxZoom: 1, duration: 260 });
          }}
        />
      )}
      </div>
      {showReview && <CanvasReview initialTarget={reviewTarget} project={project} onClose={() => {setShowReview(false);setReviewTarget("")}} onGraphChange={pushUndoState}
        onLocate={(id) => {
          setShowReview(false);
          setWorks(false);
          setReviewTarget("");
          void fitView({nodes:[{id}], padding:0.2, maxZoom:1.1, duration:260});
        }}
        onDraft={(instruction) => {
          setChatInput(previous => [previous.trim(), instruction].filter(Boolean).join("\n"));
          setAiOpen(true);
          setAiTab("chat");
          setShowReview(false);
          setWorks(false);
          setReviewTarget("");
        }}
      />}
      {showFiles && <ProjectFiles project={project} onClose={()=>setShowFiles(false)}/>}
      {artNodeId && project.nodes.filter(n => n.id === artNodeId && n.data.outputUrl).map(n => (
        <ArtworkEditor initialAction={action} key={n.id} project={project} node={n} onClose={() => setArtNodeId(null)}
          showVersions={ids => {
            setWorks(false);
            setArtNodeId(null);
            void fitView({ nodes: ids.map(id => ({ id })), padding: 0.5, maxZoom: 1, duration: 250 });
          }}
        />
      ))}
      {/* Lightbox */}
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

      {/* Media Picker for Upload Nodes */}
      <MediaPickerModal
        open={pickingNodeId !== null}
        initialTab="products"
        onClose={() => setPickingNodeId(null)}
        onSelect={(picked) => {
          if (!pickingNodeId) return;
          updateNodeData(projectId, pickingNodeId, {
            label: picked.name,
            outputUrl: picked.url,
            outputMediaType: "image",
            status: "done",
          });
          setPickingNodeId(null);
        }}
      />
    </div>
  );
}
