"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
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
  BookmarkPlus,
  Bot,
  Check,
  FolderOpen,
  Grid,
  History,
  Keyboard,
  LayoutGrid,
  Map as MapIcon,
  MessageSquarePlus,
  Play,
  Plus,
  Send,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Workflow,
  X,
} from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";
import { NODE_META, StudioNodeCard } from "./StudioNodeCard";
import { TEMPLATES } from "@/data/templates";
import type {
  CanvasNodeType,
  ExternalPollRef,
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
  const { zoomTo, fitView } = useReactFlow();
  const {
    projects,
    credits,
    manualConfirm,
    setManualConfirm,
    activeBrandKitId,
    brandKits,
    assets,
    savedWorkflows,
    apiConfig,
    getAllSkills,
    incrementSkillUsage,
    renameProject,
    setProjectGraph,
    addNodeToProject,
    updateNodeData,
    removeNodeFromProject,
    appendMessage,
    markMessageConfirmed,
    clearMessages,
    addAsset,
    addTask,
    updateTask,
    deductCredits,
    saveProjectAsWorkflow,
    setApiModalOpen,
    setSkillModalOpen,
  } = useStudioStore();

  const project = projects.find((p) => p.id === projectId);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project?.name || "");
  const [leftPopover, setLeftPopover] = useState<
    null | "add" | "assets" | "templates" | "workflows" | "characters" | "history"
  >(null);
  const [showMinimap, setShowMinimap] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [aiOpen, setAiOpen] = useState(true);
  const [aiTab, setAiTab] = useState<"chat" | "skills">("chat");
  const [drawerWidth, setDrawerWidth] = useState(368);
  const [chatInput, setChatInput] = useState("");
  const [mentionOpen, setMentionOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const draggingRef = useRef(false);
  const pollTimersRef = useRef<Set<ReturnType<typeof setInterval>>>(new Set());

  useEffect(() => {
    const timers = pollTimersRef.current;
    return () => {
      timers.forEach((t) => clearInterval(t));
      timers.clear();
    };
  }, []);

  const selectedSkillId = useStudioStore((s) => s.selectedSkillId);
  const setSelectedSkillId = useStudioStore((s) => s.setSelectedSkillId);
  const allSkills = getAllSkills();
  const activeSkill = allSkills.find((s) => s.id === selectedSkillId) || null;
  const setActiveSkill = (sk: SkillDefinition | null) => setSelectedSkillId(sk?.id || null);
  const activeBrandKit = brandKits.find((b) => b.id === activeBrandKitId) || null;

  const startAsyncPoll = useCallback(
    (nodeId: string, taskId: string, externalPoll: ExternalPollRef, label: string) => {
      let tries = 0;
      const timer = setInterval(async () => {
        tries += 1;
        if (tries > 45) {
          clearInterval(timer);
          pollTimersRef.current.delete(timer);
          return;
        }
        try {
          const res = await fetch("/api/generate/poll", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              externalPoll,
              apiConfig: useStudioStore.getState().apiConfig,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            clearInterval(timer);
            pollTimersRef.current.delete(timer);
            updateNodeData(projectId, nodeId, { status: "error", outputNote: data.error });
            updateTask(taskId, { status: "failed", error: data.error });
            return;
          }
          if (data.status === "succeeded") {
            clearInterval(timer);
            pollTimersRef.current.delete(timer);
            updateNodeData(projectId, nodeId, {
              status: "done",
              outputUrl: data.outputUrl,
              outputMediaType: data.outputMediaType,
              outputNote: data.note,
            });
            updateTask(taskId, {
              status: "succeeded",
              outputUrl: data.outputUrl,
              outputMediaType: data.outputMediaType,
              outputText: data.note,
            });
            if (data.outputUrl) {
              addAsset({
                name: label,
                type: data.outputMediaType === "video" ? "video" : "image",
                url: data.outputUrl,
                source: data.providerLabel || "Live API",
              });
            }
          } else {
            updateNodeData(projectId, nodeId, { outputNote: data.note });
          }
        } catch {
          // Keep polling on transient error
        }
      }, 4000);
      pollTimersRef.current.add(timer);
    },
    [addAsset, projectId, updateNodeData, updateTask]
  );

  const runSingleNode = useCallback(
    async (nodeId: string) => {
      const currentProj = useStudioStore.getState().projects.find((p) => p.id === projectId);
      if (!currentProj) return;
      const targetNode = currentProj.nodes.find((n) => n.id === nodeId);
      if (!targetNode) return;

      const upstreamIds = currentProj.edges
        .filter((e) => e.target === nodeId)
        .map((e) => e.source);
      const upstreamNodes = currentProj.nodes.filter((n) => upstreamIds.includes(n.id));
      const upstreamText = upstreamNodes
        .map((n) => n.data.content || n.data.prompt || `${n.data.label} (${n.data.focalLength || ""})`)
        .filter(Boolean)
        .join(" | ");
      const upstreamImage = upstreamNodes.find(
        (n) => n.data.outputUrl && n.data.outputMediaType !== "video"
      )?.data.outputUrl;

      updateNodeData(projectId, nodeId, { status: "running", outputNote: "提交中" });

      try {
        const nt = targetNode.data.nodeType;
        if (nt === "text" || nt === "script" || nt === "audio") {
          const res = await fetch("/api/agent", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              prompt: `${targetNode.data.content || targetNode.data.label}${
                upstreamText ? `（上游参考：${upstreamText}）` : ""
              }`,
              brandKit: activeBrandKit,
              manualConfirm: false,
              apiConfig,
            }),
          });
          const data = await res.json();
          updateNodeData(projectId, nodeId, {
            content: data.reply || targetNode.data.content,
            status: "done",
            outputNote: undefined,
          });
          return;
        }

        const combinedPrompt = [targetNode.data.prompt || targetNode.data.label, upstreamText]
          .filter(Boolean)
          .join(" · ");

        const appSlug =
          nt === "video" || nt === "video-compose" ? "video-generate" : "image-generate";
        const appName = NODE_META[nt]?.label || "AI 节点";

        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            appSlug,
            appName,
            prompt: combinedPrompt,
            model: targetNode.data.model,
            aspectRatio: targetNode.data.aspectRatio || (nt === "video" ? "16:9" : "3:4"),
            quality: targetNode.data.quality || "2K",
            duration: targetNode.data.duration || "5s",
            referenceImageUrl: upstreamImage,
            accentHex: activeBrandKit?.secondaryColor || "#3b82f6",
            apiConfig,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "生成失败");

        const cost = nt === "video" ? 28 : 11;
        const taskId = `task-${Date.now()}`;
        deductCredits(cost);

        addTask({
          id: taskId,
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

        if (data.status === "running" && data.externalPoll) {
          updateNodeData(projectId, nodeId, {
            status: "running",
            outputNote: data.note,
          });
          startAsyncPoll(nodeId, taskId, data.externalPoll, targetNode.data.label);
          return;
        }

        updateNodeData(projectId, nodeId, {
          status: "done",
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
        updateNodeData(projectId, nodeId, {
          status: "error",
          outputNote: err instanceof Error ? err.message : "运行失败",
        });
      }
    },
    [
      activeBrandKit,
      addAsset,
      addTask,
      apiConfig,
      deductCredits,
      projectId,
      startAsyncPoll,
      updateNodeData,
    ]
  );

  const enrichedNodes = useMemo(() => {
    if (!project) return [];
    return project.nodes.map((n) => ({
      ...n,
      data: {
        ...n.data,
        onUpdate: (patch: Partial<StudioNode["data"]>) => updateNodeData(projectId, n.id, patch),
        onDelete: () => removeNodeFromProject(projectId, n.id),
        onRun: () => runSingleNode(n.id),
      },
    }));
  }, [project, projectId, removeNodeFromProject, runSingleNode, updateNodeData]);

  const nodeTypes = useMemo(() => ({ studioNode: StudioNodeCard }), []);

  const onNodesChange = useCallback(
    (changes: NodeChange<StudioNode>[]) => {
      if (!project) return;
      const next = applyNodeChanges(changes, project.nodes);
      setProjectGraph(projectId, next, project.edges);
    },
    [project, projectId, setProjectGraph]
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange<StudioEdge>[]) => {
      if (!project) return;
      const next = applyEdgeChanges(changes, project.edges);
      setProjectGraph(projectId, project.nodes, next);
    },
    [project, projectId, setProjectGraph]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!project) return;
      const nextEdges = addEdge({ ...connection, animated: true }, project.edges);
      setProjectGraph(projectId, project.nodes, nextEdges);
    },
    [project, projectId, setProjectGraph]
  );

  const handleAutoLayout = () => {
    if (!project || project.nodes.length === 0) return;
    // Cycle-safe Kahn topological sort with strict step cap to prevent freezes on cyclic graphs
    const inDegree = new Map<string, number>();
    project.nodes.forEach((n) => inDegree.set(n.id, 0));
    project.edges.forEach((e) => {
      if (e.source !== e.target && inDegree.has(e.target)) {
        inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1);
      }
    });

    const layers = new Map<string, number>();
    const queue = project.nodes.filter((n) => (inDegree.get(n.id) || 0) === 0).map((n) => n.id);
    queue.forEach((id) => layers.set(id, 0));

    let visitedCount = 0;
    const maxSteps = project.nodes.length * (project.edges.length + 2);
    while (queue.length > 0 && visitedCount < maxSteps) {
      visitedCount += 1;
      const curr = queue.shift()!;
      const currLayer = layers.get(curr) || 0;
      project.edges
        .filter((e) => e.source === curr && e.target !== curr)
        .forEach((e) => {
          const deg = (inDegree.get(e.target) || 1) - 1;
          inDegree.set(e.target, deg);
          const nextLayer = Math.max(layers.get(e.target) || 0, currLayer + 1);
          layers.set(e.target, nextLayer);
          if (deg === 0) {
            queue.push(e.target);
          }
        });
    }

    // Assign remaining nodes participating in cycles cleanly without infinite loop
    project.nodes.forEach((n, idx) => {
      if (!layers.has(n.id)) {
        layers.set(n.id, idx % 3);
      }
    });

    const colCounts = new Map<number, number>();
    const arranged = project.nodes.map((n) => {
      const col = layers.get(n.id) ?? 0;
      const row = colCounts.get(col) || 0;
      colCounts.set(col, row + 1);
      return {
        ...n,
        position: { x: 80 + col * 360, y: 90 + row * 320 },
      };
    });

    setProjectGraph(projectId, arranged, project.edges);
    setTimeout(() => fitView({ padding: 0.2, duration: 280 }), 40);
  };

  const handleSaveAsWorkflow = () => {
    if (!project) return;
    saveProjectAsWorkflow(
      project.id,
      `${project.name} · 工作流`,
      `包含 ${project.nodes.length} 个节点的团队可复用工作流`
    );
    setSavedNotice("已存入工作台");
    setTimeout(() => setSavedNotice(null), 2000);
  };

  const handleSendAgent = async (presetPrompt?: string) => {
    const text = (presetPrompt ?? chatInput).trim();
    if (!text || !project || aiLoading) return;

    setAiLoading(true);
    setChatInput("");
    setMentionOpen(false);
    if (activeSkill) incrementSkillUsage(activeSkill.id);

    appendMessage(projectId, {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
      skillId: activeSkill?.id,
      createdAt: new Date().toISOString(),
    });

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: text,
          skill: activeSkill,
          brandKit: activeBrandKit,
          manualConfirm,
          existingNodes: project.nodes.map((n) => ({
            id: n.id,
            label: n.data.label,
            nodeType: n.data.nodeType,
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
      let prevId = baseNodes.length > 0 ? baseNodes[baseNodes.length - 1].id : null;
      const newEdges = [...baseEdges];

      const planned = Array.isArray(data.plannedNodes) ? data.plannedNodes : [];
      planned.forEach(
        (
          p: {
            nodeType: CanvasNodeType;
            label: string;
            content?: string;
            prompt?: string;
            connectToPrev?: boolean;
          },
          idx: number
        ) => {
          const added = addNodeToProject(
            projectId,
            p.nodeType || "text",
            {
              x: 120 + (baseNodes.length + idx) * 350,
              y: 120 + ((baseNodes.length + idx) % 2) * 48,
            },
            {
              label: p.label,
              content: p.content,
              prompt: p.prompt,
              status: p.nodeType === "text" || p.nodeType === "script" ? "done" : "idle",
            }
          );
          createdIds.push(added.id);
          if (prevId && p.connectToPrev !== false) {
            newEdges.push({
              id: `e-${prevId}-${added.id}-${Date.now()}`,
              source: prevId,
              target: added.id,
              animated: true,
            });
          }
          prevId = added.id;
        }
      );

      if (newEdges.length !== baseEdges.length) {
        const latestNodes =
          useStudioStore.getState().projects.find((p) => p.id === projectId)?.nodes || [];
        setProjectGraph(projectId, latestNodes, newEdges);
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
        for (const nid of mediaNodeIds) {
          await runSingleNode(nid);
        }
      }
    } catch (err) {
      appendMessage(projectId, {
        id: `e-${Date.now()}`,
        role: "assistant",
        content: `执行出错：${err instanceof Error ? err.message : "请检查 API 配置"}`,
        createdAt: new Date().toISOString(),
      });
    } finally {
      setAiLoading(false);
    }
  };

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    const onMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      const nextW = Math.min(Math.max(window.innerWidth - ev.clientX, 320), 600);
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
      <div className="flex h-screen flex-col items-center justify-center bg-[#0f0f10] text-[#ededed]">
        <p className="text-sm text-[#85858b]">未找到该画布项目</p>
        <Link
          href="/"
          className="mt-3 rounded-lg bg-[#ededed] px-4 py-2 text-xs font-medium text-[#111112]"
        >
          返回主页
        </Link>
      </div>
    );
  }

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-[#0f0f10] text-[#ededed]">
      {/* Canvas Viewport */}
      <div className="relative flex-1">
        <ReactFlow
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
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#26262a" />
          {showMinimap && <MiniMap nodeColor="#3b82f6" maskColor="rgba(0,0,0,0.65)" />}
        </ReactFlow>

        {/* Top Floating Bar */}
        <div className="pointer-events-none absolute left-4 right-4 top-4 z-20 flex items-center justify-between gap-3">
          <div className="pointer-events-auto flex h-10 items-center gap-2 rounded-xl border border-white/[0.08] bg-[#141415]/95 px-2.5 backdrop-blur">
            <Link
              href="/"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#85858b] transition-colors duration-150 hover:bg-[#232325] hover:text-[#ededed]"
              title="返回主页"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            </Link>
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
                className="h-7 w-44 rounded border border-[#3b82f6] bg-[#19191b] px-2 text-xs text-[#ededed] outline-none"
              />
            ) : (
              <button
                onDoubleClick={() => {
                  setTitleDraft(project.name);
                  setEditingTitle(true);
                }}
                title="双击编辑名称"
                className="max-w-[200px] truncate text-xs font-medium text-[#ededed] hover:text-white"
              >
                {project.name}
              </button>
            )}
            <span className="font-mono text-[11px] text-[#85858b]">本地持久化</span>
          </div>

          <div className="pointer-events-auto flex h-10 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#141415]/95 px-2 backdrop-blur">
            {savedNotice && (
              <span className="flex items-center gap-1 px-2 text-xs text-[#4cc38a]">
                <Check className="h-3.5 w-3.5" strokeWidth={1.5} /> {savedNotice}
              </span>
            )}
            <button
              onClick={handleSaveAsWorkflow}
              className="flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs text-[#a1a1a6] transition-colors duration-150 hover:bg-[#232325] hover:text-[#ededed]"
            >
              <BookmarkPlus className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
              <span>存为工作流</span>
            </button>
            <button
              onClick={() => setApiModalOpen(true)}
              className="flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs text-[#a1a1a6] transition-colors duration-150 hover:bg-[#232325] hover:text-[#ededed]"
            >
              <Settings2 className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
              <span>API</span>
            </button>
            <span className="px-2 font-mono text-xs text-[#85858b] tabular-nums">{credits}</span>
            {!aiOpen && (
              <button
                onClick={() => setAiOpen(true)}
                className="flex h-7 items-center gap-1.5 rounded-lg bg-[#ededed] px-3 text-xs font-medium text-[#111112] hover:bg-white"
              >
                <Bot className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>AI 助手</span>
              </button>
            )}
          </div>
        </div>

        {/* Left Tool Rail */}
        <div className="absolute left-4 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1 rounded-xl border border-white/[0.08] bg-[#141415]/95 p-1.5 backdrop-blur">
          {[
            { id: "add", label: "新建节点", icon: Plus, primary: true },
            { id: "assets", label: "素材库", icon: FolderOpen },
            { id: "templates", label: "模板库", icon: LayoutGrid },
            { id: "workflows", label: "工作流", icon: Workflow },
            { id: "characters", label: "角色库", icon: UserCheck },
            { id: "history", label: "状态", icon: History },
          ].map((tool) => {
            const Icon = tool.icon;
            const active = leftPopover === tool.id;
            return (
              <button
                key={tool.id}
                onClick={() => setLeftPopover(active ? null : (tool.id as typeof leftPopover))}
                title={tool.label}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors duration-150 ${
                  tool.primary
                    ? "bg-[#ededed] text-[#111112] hover:bg-white"
                    : active
                      ? "bg-[#232325] text-[#ededed]"
                      : "text-[#85858b] hover:bg-[#19191b] hover:text-[#ededed]"
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.5} />
              </button>
            );
          })}
        </div>

        {/* Left Popover */}
        {leftPopover && (
          <div className="absolute left-16 top-1/2 z-30 max-h-[70vh] w-72 -translate-y-1/2 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#141415] p-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-medium text-[#ededed]">
                {leftPopover === "add"
                  ? "新建节点"
                  : leftPopover === "assets"
                    ? "素材库"
                    : leftPopover === "templates"
                      ? "插入模板节点"
                      : leftPopover === "workflows"
                        ? "团队工作流"
                        : leftPopover === "characters"
                          ? "专属模特"
                          : "画布状态"}
              </span>
              <button
                onClick={() => setLeftPopover(null)}
                className="text-[#85858b] hover:text-[#ededed]"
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
                        addNodeToProject(projectId, nt);
                        setLeftPopover(null);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-150 hover:bg-[#232325]"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-[#85858b]" strokeWidth={1.5} />
                      <div>
                        <div className="text-xs font-medium text-[#ededed]">{meta.label}</div>
                        <div className="text-[11px] text-[#85858b]">{meta.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {leftPopover === "assets" && (
              <div className="space-y-2">
                {assets.filter((a) => !a.deleted).length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#85858b]">暂无已保存素材</p>
                ) : (
                  assets
                    .filter((a) => !a.deleted)
                    .map((asset) => (
                      <button
                        key={asset.id}
                        onClick={() => {
                          addNodeToProject(projectId, "upload", undefined, {
                            label: asset.name,
                            outputUrl: asset.url,
                            outputMediaType: asset.type === "video" ? "video" : "image",
                            status: "done",
                          });
                          setLeftPopover(null);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg border border-white/[0.08] bg-[#19191b] p-2 text-left hover:border-white/[0.18]"
                      >
                        <img
                          src={asset.url}
                          alt={asset.name}
                          className="h-10 w-10 rounded object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs text-[#ededed]">{asset.name}</div>
                          <div className="text-[11px] text-[#85858b]">插入节点</div>
                        </div>
                      </button>
                    ))
                )}
              </div>
            )}

            {(leftPopover === "templates" || leftPopover === "workflows") && (
              <div className="space-y-2">
                {(leftPopover === "templates" ? TEMPLATES : savedWorkflows).map((wf) => (
                  <button
                    key={wf.id}
                    onClick={() => {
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
                    className="w-full rounded-lg border border-white/[0.08] bg-[#19191b] p-3 text-left transition-colors duration-150 hover:border-white/[0.18]"
                  >
                    <div className="text-xs font-medium text-[#ededed]">{wf.name}</div>
                    <div className="mt-1 text-[11px] text-[#85858b]">{wf.description}</div>
                  </button>
                ))}
              </div>
            )}

            {leftPopover === "characters" && (
              <div className="space-y-2">
                {brandKits.map((bk) => (
                  <div
                    key={bk.id}
                    className="rounded-lg border border-white/[0.08] bg-[#19191b] p-3 text-xs"
                  >
                    <div className="font-medium text-[#ededed]">
                      {bk.fixedModelName || "未绑定专属模特"}
                    </div>
                    <div className="mt-1 text-[11px] text-[#85858b]">{bk.name}</div>
                    <Link
                      href="/apps/character"
                      className="mt-2 inline-block text-[11px] text-[#3b82f6] hover:underline"
                    >
                      前往专属模特工具
                    </Link>
                  </div>
                ))}
              </div>
            )}

            {leftPopover === "history" && (
              <div className="space-y-1.5 font-mono text-xs text-[#85858b] tabular-nums">
                <div>节点：{project.nodes.length}</div>
                <div>连线：{project.edges.length}</div>
                <div>更新：{new Date(project.updatedAt).toLocaleTimeString()}</div>
              </div>
            )}
          </div>
        )}

        {/* Empty Canvas Starters */}
        {project.nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div className="pointer-events-auto rounded-xl border border-white/[0.08] bg-[#141415] p-5 text-center">
              <div className="text-sm font-medium text-[#ededed]">空白画布</div>
              <p className="mt-1 text-xs text-[#85858b]">双击画布新建节点，或从预设组合开始</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {[
                  { label: "文字生视频", types: ["text", "video"] as CanvasNodeType[] },
                  { label: "图片换背景", types: ["upload", "image-editor"] as CanvasNodeType[] },
                  { label: "首帧生视频", types: ["image", "video"] as CanvasNodeType[] },
                  { label: "分镜成片流", types: ["script", "image", "video"] as CanvasNodeType[] },
                ].map((starter) => (
                  <button
                    key={starter.label}
                    onClick={() => {
                      const created: StudioNode[] = [];
                      const edges: StudioEdge[] = [];
                      starter.types.forEach((t, idx) => {
                        const node = addNodeToProject(projectId, t, { x: 100 + idx * 360, y: 160 });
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
                    className="h-8 rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs text-[#a1a1a6] transition-colors duration-150 hover:bg-[#232325] hover:text-[#ededed]"
                  >
                    {starter.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Bottom Viewport Bar */}
        <div className="absolute bottom-4 left-1/2 z-20 flex h-10 -translate-x-1/2 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#141415]/95 px-2.5 backdrop-blur">
          <button
            onClick={() => setShowShortcuts(!showShortcuts)}
            title="快捷键"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#85858b] hover:bg-[#232325] hover:text-[#ededed]"
          >
            <Keyboard className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <button
            onClick={() => setShowMinimap(!showMinimap)}
            title="小地图"
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors duration-150 ${
              showMinimap ? "bg-[#232325] text-[#ededed]" : "text-[#85858b] hover:bg-[#232325]"
            }`}
          >
            <MapIcon className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <button
            onClick={handleAutoLayout}
            className="flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]"
          >
            <LayoutGrid className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
            <span>整理版面</span>
          </button>
          <button
            onClick={() => setSnapToGrid(!snapToGrid)}
            title="网格吸附"
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors duration-150 ${
              snapToGrid ? "bg-[#232325] text-[#ededed]" : "text-[#85858b] hover:bg-[#232325]"
            }`}
          >
            <Grid className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <div className="h-4 w-px bg-white/[0.08]" />
          <div className="flex items-center gap-2 px-1">
            <input
              type="range"
              min={20}
              max={180}
              value={zoomPercent}
              onChange={(e) => {
                const v = Number(e.target.value);
                setZoomPercent(v);
                zoomTo(v / 100, { duration: 150 });
              }}
              className="w-24 accent-[#ededed]"
            />
            <span className="w-9 text-right font-mono text-[11px] text-[#85858b] tabular-nums">
              {zoomPercent}%
            </span>
          </div>
          <div className="h-4 w-px bg-white/[0.08]" />
          <button
            onClick={async () => {
              for (const n of project.nodes) {
                if (n.data.nodeType !== "upload") {
                  await runSingleNode(n.id);
                }
              }
            }}
            className="flex h-7 items-center gap-1 rounded-lg bg-[#ededed] px-2.5 text-xs font-medium text-[#111112] hover:bg-white"
          >
            <Play className="h-3 w-3" strokeWidth={1.75} />
            <span>全流运行</span>
          </button>
        </div>

        {/* Shortcuts */}
        {showShortcuts && (
          <div className="absolute bottom-16 left-1/2 z-30 w-72 -translate-x-1/2 rounded-xl border border-white/[0.1] bg-[#141415] p-4 text-xs">
            <div className="mb-2.5 flex items-center justify-between font-medium text-[#ededed]">
              <span>画布操作</span>
              <button onClick={() => setShowShortcuts(false)}>
                <X className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
              </button>
            </div>
            <div className="space-y-2 text-[#a1a1a6]">
              <div className="flex items-center justify-between">
                <span>新建节点</span>
                <span className="lf-kbd">双击空白</span>
              </div>
              <div className="flex items-center justify-between">
                <span>连接上下游</span>
                <span className="lf-kbd">拖拽端口</span>
              </div>
              <div className="flex items-center justify-between">
                <span>删除选中</span>
                <span className="lf-kbd">Delete</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Right Resizable AI Assistant */}
      {aiOpen && (
        <>
          <div
            onMouseDown={startResize}
            title="拖拽调整宽度"
            className="w-1 shrink-0 cursor-col-resize bg-white/[0.06] transition-colors duration-150 hover:bg-[#3b82f6]"
          />
          <aside
            style={{ width: drawerWidth }}
            className="flex shrink-0 flex-col bg-[#141415]"
          >
            <div className="flex h-12 items-center justify-between border-b border-white/[0.08] px-3.5">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setAiTab("chat")}
                  className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors duration-150 ${
                    aiTab === "chat"
                      ? "bg-[#232325] text-[#ededed]"
                      : "text-[#85858b] hover:text-[#ededed]"
                  }`}
                >
                  画布助手
                </button>
                <button
                  onClick={() => setAiTab("skills")}
                  className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors duration-150 ${
                    aiTab === "skills"
                      ? "bg-[#232325] text-[#ededed]"
                      : "text-[#85858b] hover:text-[#ededed]"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#85858b]" strokeWidth={1.5} />
                  <span>技能</span>
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => clearMessages(projectId)}
                  title="清空对话"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[#85858b] hover:bg-[#232325] hover:text-[#ededed]"
                >
                  <MessageSquarePlus className="h-4 w-4" strokeWidth={1.5} />
                </button>
                <button
                  onClick={() => setAiOpen(false)}
                  title="关闭"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[#85858b] hover:bg-[#232325] hover:text-[#ededed]"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            </div>

            {aiTab === "skills" ? (
              <div className="flex flex-1 flex-col overflow-hidden">
                <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-2.5">
                  <span className="text-xs text-[#85858b]">选择要挂载的技能</span>
                  <button
                    onClick={() => setSkillModalOpen(true)}
                    className="flex h-7 items-center gap-1 rounded-md bg-[#ededed] px-2.5 text-xs font-medium text-[#111112]"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>管理 / 新建</span>
                  </button>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-3.5">
                  {allSkills.map((sk) => (
                    <button
                      key={sk.id}
                      onClick={() => {
                        setActiveSkill(sk);
                        setAiTab("chat");
                      }}
                      className={`w-full rounded-lg border p-3 text-left transition-colors duration-150 ${
                        activeSkill?.id === sk.id
                          ? "border-[#3b82f6] bg-[#232325]"
                          : "border-white/[0.08] bg-[#19191b] hover:border-white/[0.16]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#ededed]">{sk.name}</span>
                        <span className="font-mono text-[11px] text-[#85858b] tabular-nums">
                          {sk.usageCount} 次
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#85858b]">{sk.description}</p>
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
                        <h3 className="text-sm font-medium text-[#ededed]">画布编排指令</h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#85858b]">
                          直接指令助手新建节点、写入分镜文案、建立上下游连线并触发渲染。输入{" "}
                          <span className="lf-kbd">@</span> 引用当前画布中的节点。
                        </p>
                      </div>
                      <div className="space-y-2">
                        {[
                          "拆解 15 秒无线耳机带货分镜，并串联首帧与视频节点",
                          "为冷萃咖啡设计 3:4 电商主图与卖点对比节点",
                          "新建 3D 导演台节点并连线至图像节点",
                        ].map((s) => (
                          <button
                            key={s}
                            onClick={() => handleSendAgent(s)}
                            className="w-full rounded-lg border border-white/[0.08] bg-[#19191b] p-3 text-left text-xs text-[#a1a1a6] transition-colors duration-150 hover:bg-[#232325] hover:text-[#ededed]"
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
                        className={`rounded-xl p-3 text-xs leading-relaxed ${
                          msg.role === "user"
                            ? "ml-6 bg-[#232325] text-[#ededed]"
                            : "mr-3 border border-white/[0.08] bg-[#19191b] text-[#a1a1a6]"
                        }`}
                      >
                        <div className="whitespace-pre-wrap">{msg.content}</div>
                        {msg.appliedActions && msg.appliedActions.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {msg.appliedActions.map((act, i) => (
                              <span
                                key={i}
                                className="rounded border border-white/[0.08] bg-[#141415] px-2 py-0.5 font-mono text-[11px] text-[#ededed]"
                              >
                                + {act}
                              </span>
                            ))}
                          </div>
                        )}
                        {msg.pendingConfirmation && (
                          <div className="mt-3 rounded-lg border border-white/[0.1] bg-[#141415] p-3">
                            <div className="flex items-center justify-between text-[11px] text-[#a1a1a6]">
                              <span>算力执行确认</span>
                              <span className="font-mono tabular-nums">
                                预估 {msg.pendingConfirmation.estimatedCredits} 额度
                              </span>
                            </div>
                            {msg.pendingConfirmation.confirmed ? (
                              <div className="mt-2 text-xs text-[#4cc38a]">已触发执行</div>
                            ) : (
                              <button
                                onClick={async () => {
                                  markMessageConfirmed(projectId, msg.id);
                                  for (const nid of msg.pendingConfirmation!.targetNodeIds) {
                                    await runSingleNode(nid);
                                  }
                                }}
                                className="mt-2 h-8 w-full rounded-lg bg-[#ededed] text-xs font-medium text-[#111112] hover:bg-white"
                              >
                                {msg.pendingConfirmation.actionLabel}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="relative border-t border-white/[0.08] bg-[#0f0f10] p-3">
                  {mentionOpen && project.nodes.length > 0 && (
                    <div className="absolute bottom-28 left-3 right-3 z-30 max-h-40 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#19191b] p-1.5">
                      <div className="px-2 py-1 text-[11px] text-[#85858b]">引用画布节点</div>
                      {project.nodes.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            setChatInput((prev) => `${prev.replace(/@$/, "")}@[${n.data.label}] `);
                            setMentionOpen(false);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-[#ededed] hover:bg-[#232325]"
                        >
                          <span>{n.data.label}</span>
                          <span className="text-[11px] text-[#85858b]">
                            {NODE_META[n.data.nodeType]?.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {activeSkill && (
                    <div className="mb-2 flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#19191b] px-2.5 py-1 text-xs text-[#ededed]">
                      <span>/ {activeSkill.name}</span>
                      <button onClick={() => setActiveSkill(null)} className="text-[#85858b]">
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
                    }}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        handleSendAgent();
                      }
                    }}
                    placeholder="输入画布指令，输入 @ 引用节点"
                    className="w-full resize-none rounded-lg border border-white/[0.08] bg-[#19191b] p-2.5 text-xs text-[#ededed] placeholder-[#85858b] outline-none focus:border-[#3b82f6]"
                  />

                  <div className="mt-2 flex items-center justify-between">
                    <button
                      onClick={() => setManualConfirm(!manualConfirm)}
                      className={`flex items-center gap-1.5 text-xs ${
                        manualConfirm ? "text-[#4cc38a]" : "text-[#85858b]"
                      }`}
                    >
                      <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
                      <span>手动确认</span>
                    </button>
                    <button
                      disabled={!chatInput.trim() || aiLoading}
                      onClick={() => handleSendAgent()}
                      className="flex h-8 items-center gap-1.5 rounded-lg bg-[#ededed] px-3 text-xs font-medium text-[#111112] hover:bg-white disabled:opacity-40"
                    >
                      <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>{aiLoading ? "处理中" : "发送"}</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </aside>
        </>
      )}
    </div>
  );
}
