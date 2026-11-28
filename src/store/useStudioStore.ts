"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  AgentMessage,
  ApiProviderConfig,
  AssetItem,
  BrandKit,
  CanvasNodeType,
  CanvasProject,
  GenerationTask,
  ProductItem,
  SkillDefinition,
  StudioEdge,
  StudioNode,
  WorkflowTemplate,
} from "@/types/studio";
import { OFFICIAL_SKILLS } from "@/data/skills";
import { TEMPLATES } from "@/data/templates";
import { DEFAULT_COMFYUI_WORKFLOW } from "@/data/models";

function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

const DEFAULT_PROJECT: CanvasProject = {
  id: "proj-starter",
  name: "My First Project",
  description: "默认 AI 视觉创作画布",
  updatedAt: new Date().toISOString(),
  brandKitId: null,
  nodes: [
    {
      id: "node-text-welcome",
      type: "studioNode",
      position: { x: 80, y: 120 },
      data: {
        label: "创意脚本与卖点文案",
        nodeType: "text",
        content:
          "核心主题：极简磨砂质感无线降噪耳机。主视觉强调液态金属光泽与静谧深蓝声学空间，适合 3C 旗舰主图与 5 秒动态开箱。",
        status: "done",
      },
    },
    {
      id: "node-image-welcome",
      type: "studioNode",
      position: { x: 460, y: 100 },
      data: {
        label: "AI 旗舰主图节点",
        nodeType: "image",
        prompt:
          "磨砂深空灰无线降噪耳机悬浮于极简深蓝声学波纹空间，精准银白边缘轮廓光，85mm 商业工业摄影，超清质感",
        model: "fal-ai/flux-2-pro",
        aspectRatio: "3:4",
        quality: "2K",
        status: "idle",
      },
    },
  ],
  edges: [
    {
      id: "edge-welcome-1",
      source: "node-text-welcome",
      target: "node-image-welcome",
      animated: true,
    },
  ],
  messages: [],
};

const DEFAULT_BRAND_KIT: BrandKit = {
  id: "bk-default",
  name: "Lumina 极简科技示范套件",
  scope: "team",
  primaryColor: "#161616",
  secondaryColor: "#2b7fff",
  accentColor: "#0dcbf7",
  fontFamily: "HarmonyOS Sans SC",
  logoText: "LUMINA",
  fixedModelName: "数字模特 · 林汐（清冷高级）",
  forbiddenRules: "禁止杂乱霓虹紫渐变、禁止廉价促销大红贴纸、禁止文字遮挡产品主体",
  toneOfVoice: "克制、精密、现代工业美学",
  updatedAt: new Date().toISOString(),
};

const DEFAULT_API_CONFIG: ApiProviderConfig = {
  llmBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
  llmApiKey: "",
  llmModel: "gemini-2.5-flash",
  imageProtocol: "fal",
  imageBaseUrl: "https://queue.fal.run",
  imageApiKey: "",
  imageSecretKey: "",
  imageModel: "fal-ai/flux-2-pro",
  videoProtocol: "kling",
  videoBaseUrl: "https://api-singapore.klingai.com",
  videoApiKey: "",
  videoSecretKey: "",
  videoModel: "kling-v2-6",
  videoQualityMode: "std",
  comfyBaseUrl: "http://127.0.0.1:8188",
  comfyWorkflowJson: DEFAULT_COMFYUI_WORKFLOW,
};

export interface StudioState {
  sidebarCollapsed: boolean;
  credits: number;
  manualConfirm: boolean;
  activeBrandKitId: string | null;
  selectedSkillId: string | null;
  apiModalOpen: boolean;
  tasksDrawerOpen: boolean;
  skillModalOpen: boolean;

  projects: CanvasProject[];
  customSkills: SkillDefinition[];
  skillUsageOverrides: Record<string, number>;
  products: ProductItem[];
  brandKits: BrandKit[];
  assets: AssetItem[];
  tasks: GenerationTask[];
  savedWorkflows: WorkflowTemplate[];
  apiConfig: ApiProviderConfig;

  setSidebarCollapsed: (v: boolean) => void;
  setManualConfirm: (v: boolean) => void;
  setActiveBrandKitId: (id: string | null) => void;
  setSelectedSkillId: (id: string | null) => void;
  setApiModalOpen: (v: boolean) => void;
  setTasksDrawerOpen: (v: boolean) => void;
  setSkillModalOpen: (v: boolean) => void;
  updateApiConfig: (patch: Partial<ApiProviderConfig>) => void;
  deductCredits: (amount: number) => void;

  // Projects & Canvas
  createProject: (name?: string, initialNodes?: StudioNode[], initialEdges?: StudioEdge[]) => CanvasProject;
  createProjectFromTemplate: (template: WorkflowTemplate) => CanvasProject;
  renameProject: (id: string, name: string) => void;
  deleteProject: (id: string) => void;
  restoreProject: (id: string) => void;
  permanentlyDeleteProject: (id: string) => void;
  setProjectGraph: (projectId: string, nodes: StudioNode[], edges: StudioEdge[]) => void;
  addNodeToProject: (projectId: string, nodeType: CanvasNodeType, position?: { x: number; y: number }, partialData?: Partial<StudioNode["data"]>) => StudioNode;
  updateNodeData: (projectId: string, nodeId: string, patch: Partial<StudioNode["data"]>) => void;
  removeNodeFromProject: (projectId: string, nodeId: string) => void;
  appendMessage: (projectId: string, msg: AgentMessage) => void;
  markMessageConfirmed: (projectId: string, msgId: string) => void;
  clearMessages: (projectId: string) => void;

  // Skills
  getAllSkills: () => SkillDefinition[];
  addCustomSkill: (skill: Omit<SkillDefinition, "id" | "source" | "usageCount">) => SkillDefinition;
  deleteCustomSkill: (id: string) => void;
  incrementSkillUsage: (id: string) => void;

  // Workspace entities
  addProduct: (product: Omit<ProductItem, "id" | "createdAt">) => ProductItem;
  deleteProduct: (id: string) => void;
  restoreProduct: (id: string) => void;
  addBrandKit: (kit: Omit<BrandKit, "id" | "updatedAt">) => BrandKit;
  deleteBrandKit: (id: string) => void;
  addAsset: (asset: Omit<AssetItem, "id" | "createdAt">) => AssetItem;
  deleteAsset: (id: string) => void;
  restoreAsset: (id: string) => void;
  addTask: (task: GenerationTask) => void;
  updateTask: (id: string, patch: Partial<GenerationTask>) => void;
  saveProjectAsWorkflow: (projectId: string, name: string, description: string) => void;
}

export function createDefaultNodeData(nodeType: CanvasNodeType): StudioNode["data"] {
  switch (nodeType) {
    case "text":
      return {
        label: "文字节点",
        nodeType: "text",
        content: "输入剧本、广告卖点或视觉策略...",
        status: "idle",
      };
    case "image":
      return {
        label: "AI 图像节点",
        nodeType: "image",
        prompt: "描述画面主体、光线、构图与材质...",
        model: "fal-ai/flux-2-pro",
        aspectRatio: "3:4",
        quality: "2K",
        status: "idle",
      };
    case "video":
      return {
        label: "AI 视频节点",
        nodeType: "video",
        prompt: "描述镜头运动与主体动态...",
        model: "kling-v2-6",
        duration: "5s",
        cameraMove: "Dolly In 缓推",
        status: "idle",
      };
    case "audio":
      return {
        label: "音频 / 配音节点",
        nodeType: "audio",
        voiceTone: "专业广告解说 · 中性清晰",
        content: "输入口播台词或配乐氛围描述...",
        status: "idle",
      };
    case "script":
      return {
        label: "结构化分镜脚本",
        nodeType: "script",
        shots: [
          {
            id: uid("shot"),
            shot: "镜头 1 · 黄金钩子",
            duration: "0-3s",
            visual: "产品核心细节微距特写，光线划过材质表面",
            camera: "微距缓推",
            voiceover: "开场一句话痛点钩子",
          },
          {
            id: "shot-2",
            shot: "镜头 2 · 场景展示",
            duration: "3-8s",
            visual: "自然环境使用演示，突出核心卖点",
            camera: "平滑跟拍",
            voiceover: "核心差异化卖点阐述",
          },
        ],
        status: "idle",
      };
    case "video-compose":
      return {
        label: "影片合成节点",
        nodeType: "video-compose",
        content: "串联上游视频与配音节点，自动对齐字幕与 BGM 导出成片",
        aspectRatio: "9:16",
        status: "idle",
      };
    case "image-editor":
      return {
        label: "图片编辑台",
        nodeType: "image-editor",
        editMode: "局部替换填充 / 抠图换背景",
        prompt: "描述局部修改指令或图层合成规则...",
        status: "idle",
      };
    case "director":
      return {
        label: "3D 导演台节点",
        nodeType: "director",
        focalLength: "50mm",
        shotAngle: "平视微仰 10°",
        cameraMove: "30° 弧线环绕",
        status: "idle",
      };
    case "upload":
      return {
        label: "素材上传节点",
        nodeType: "upload",
        content: "点击上传本地商品图或参考素材",
        status: "idle",
      };
  }
}

export const useStudioStore = create<StudioState>()(
  persist(
    (set, get) => ({
      sidebarCollapsed: false,
      credits: 1000,
      manualConfirm: true,
      activeBrandKitId: null,
      selectedSkillId: null,
      apiModalOpen: false,
      tasksDrawerOpen: false,
      skillModalOpen: false,

      projects: [DEFAULT_PROJECT],
      customSkills: [],
      skillUsageOverrides: {},
      products: [
        {
          id: "prod-demo-1",
          name: "Lumina Air Pro 无线降噪耳机",
          spu: "SPU-2026-001",
          sku: "SKU-GRY-01",
          category: "3C数码",
          sellingPoints: "48dB 深度降噪、液态阳极铝机身、42小时续航、空间音频",
          createdAt: new Date().toISOString(),
        },
      ],
      brandKits: [DEFAULT_BRAND_KIT],
      assets: [],
      tasks: [],
      savedWorkflows: TEMPLATES.slice(0, 2),
      apiConfig: DEFAULT_API_CONFIG,

      setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),
      setManualConfirm: (v) => set({ manualConfirm: v }),
      setActiveBrandKitId: (id) => set({ activeBrandKitId: id }),
      setSelectedSkillId: (id) => set({ selectedSkillId: id }),
      setApiModalOpen: (v) => set({ apiModalOpen: v }),
      setTasksDrawerOpen: (v) => set({ tasksDrawerOpen: v }),
      setSkillModalOpen: (v) => set({ skillModalOpen: v }),
      updateApiConfig: (patch) =>
        set((s) => ({ apiConfig: { ...s.apiConfig, ...patch } })),
      deductCredits: (amount) =>
        set((s) => ({ credits: Math.max(0, s.credits - amount) })),

      createProject: (name, initialNodes = [], initialEdges = []) => {
        const proj: CanvasProject = {
          id: uid("proj"),
          name: name || `未命名画布 ${get().projects.length + 1}`,
          updatedAt: new Date().toISOString(),
          nodes: initialNodes,
          edges: initialEdges,
          messages: [],
          brandKitId: get().activeBrandKitId,
        };
        set((s) => ({ projects: [proj, ...s.projects] }));
        return proj;
      },

      createProjectFromTemplate: (template) => {
        const clonedNodes = template.nodes.map((n) => ({
          ...n,
          id: `${n.id}-${Date.now().toString(36)}`,
          data: { ...n.data },
        }));
        const idMap = new Map<string, string>();
        template.nodes.forEach((n, idx) => idMap.set(n.id, clonedNodes[idx].id));
        const clonedEdges = template.edges.map((e) => ({
          ...e,
          id: uid("edge"),
          source: idMap.get(e.source) || e.source,
          target: idMap.get(e.target) || e.target,
        }));
        return get().createProject(`${template.name}（同款）`, clonedNodes, clonedEdges);
      },

      renameProject: (id, name) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === id ? { ...p, name, updatedAt: new Date().toISOString() } : p
          ),
        })),

      deleteProject: (id) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === id ? { ...p, deleted: true, updatedAt: new Date().toISOString() } : p
          ),
        })),

      restoreProject: (id) =>
        set((s) => ({
          projects: s.projects.map((p) => (p.id === id ? { ...p, deleted: false } : p)),
        })),

      permanentlyDeleteProject: (id) =>
        set((s) => ({
          projects: s.projects.filter((p) => p.id !== id),
        })),

      setProjectGraph: (projectId, nodes, edges) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId
              ? { ...p, nodes, edges, updatedAt: new Date().toISOString() }
              : p
          ),
        })),

      addNodeToProject: (projectId, nodeType, position, partialData) => {
        const proj = get().projects.find((p) => p.id === projectId);
        const count = proj?.nodes.length ?? 0;
        const newNode: StudioNode = {
          id: uid(`node-${nodeType}`),
          type: "studioNode",
          position: position || { x: 120 + (count % 3) * 340, y: 100 + Math.floor(count / 3) * 260 },
          data: {
            ...createDefaultNodeData(nodeType),
            ...partialData,
          },
        };
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId
              ? { ...p, nodes: [...p.nodes, newNode], updatedAt: new Date().toISOString() }
              : p
          ),
        }));
        return newNode;
      },

      updateNodeData: (projectId, nodeId, patch) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  updatedAt: new Date().toISOString(),
                  nodes: p.nodes.map((n) =>
                    n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n
                  ),
                }
              : p
          ),
        })),

      removeNodeFromProject: (projectId, nodeId) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  nodes: p.nodes.filter((n) => n.id !== nodeId),
                  edges: p.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
                  updatedAt: new Date().toISOString(),
                }
              : p
          ),
        })),

      appendMessage: (projectId, msg) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId
              ? { ...p, messages: [...p.messages, msg], updatedAt: new Date().toISOString() }
              : p
          ),
        })),

      markMessageConfirmed: (projectId, msgId) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  messages: p.messages.map((m) =>
                    m.id === msgId && m.pendingConfirmation
                      ? { ...m, pendingConfirmation: { ...m.pendingConfirmation, confirmed: true } }
                      : m
                  ),
                }
              : p
          ),
        })),

      clearMessages: (projectId) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId ? { ...p, messages: [] } : p
          ),
        })),

      getAllSkills: () => {
        const { customSkills, skillUsageOverrides } = get();
        const combined = [...customSkills, ...OFFICIAL_SKILLS];
        return combined.map((sk) => ({
          ...sk,
          usageCount: sk.usageCount + (skillUsageOverrides[sk.id] || 0),
        }));
      },

      addCustomSkill: (skill) => {
        const created: SkillDefinition = {
          ...skill,
          id: uid("skill"),
          source: "custom",
          usageCount: 0,
        };
        set((s) => ({ customSkills: [created, ...s.customSkills] }));
        return created;
      },

      deleteCustomSkill: (id) =>
        set((s) => ({
          customSkills: s.customSkills.filter((sk) => sk.id !== id),
        })),

      incrementSkillUsage: (id) =>
        set((s) => ({
          skillUsageOverrides: {
            ...s.skillUsageOverrides,
            [id]: (s.skillUsageOverrides[id] || 0) + 1,
          },
        })),

      addProduct: (product) => {
        const item: ProductItem = {
          ...product,
          id: uid("prod"),
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ products: [item, ...s.products] }));
        return item;
      },

      deleteProduct: (id) =>
        set((s) => ({
          products: s.products.map((p) => (p.id === id ? { ...p, deleted: true } : p)),
        })),

      restoreProduct: (id) =>
        set((s) => ({
          products: s.products.map((p) => (p.id === id ? { ...p, deleted: false } : p)),
        })),

      addBrandKit: (kit) => {
        const item: BrandKit = {
          ...kit,
          id: uid("bk"),
          updatedAt: new Date().toISOString(),
        };
        set((s) => ({ brandKits: [item, ...s.brandKits] }));
        return item;
      },

      deleteBrandKit: (id) =>
        set((s) => ({
          brandKits: s.brandKits.filter((b) => b.id !== id),
          activeBrandKitId: s.activeBrandKitId === id ? null : s.activeBrandKitId,
        })),

      addAsset: (asset) => {
        const item: AssetItem = {
          ...asset,
          id: uid("asset"),
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ assets: [item, ...s.assets] }));
        return item;
      },

      deleteAsset: (id) =>
        set((s) => ({
          assets: s.assets.map((a) => (a.id === id ? { ...a, deleted: true } : a)),
        })),

      restoreAsset: (id) =>
        set((s) => ({
          assets: s.assets.map((a) => (a.id === id ? { ...a, deleted: false } : a)),
        })),

      addTask: (task) =>
        set((s) => ({ tasks: [task, ...s.tasks].slice(0, 100) })),

      updateTask: (id, patch) =>
        set((s) => ({
          tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        })),

      saveProjectAsWorkflow: (projectId, name, description) => {
        const proj = get().projects.find((p) => p.id === projectId);
        if (!proj) return;
        const wf: WorkflowTemplate = {
          id: uid("wf"),
          name,
          description,
          mediaType: proj.nodes.some((n) => n.data.nodeType === "video") ? "video" : "image",
          format: "电商套图",
          industry: "精选",
          accentGradient: "linear-gradient(135deg, #172554 0%, #1d4ed8 55%, #06b6d4 100%)",
          tag: "团队工作流",
          nodes: proj.nodes,
          edges: proj.edges,
        };
        set((s) => ({ savedWorkflows: [wf, ...s.savedWorkflows] }));
      },
    }),
    {
      name: "luminaflow-studio-v1",
      version: 2,
      merge: (persistedState, currentState) => {
        const persisted = (persistedState || {}) as Partial<StudioState>;
        return {
          ...currentState,
          ...persisted,
          apiConfig: {
            ...DEFAULT_API_CONFIG,
            ...(persisted.apiConfig || {}),
          },
        };
      },
      partialize: (state) => ({
        credits: state.credits,
        manualConfirm: state.manualConfirm,
        activeBrandKitId: state.activeBrandKitId,
        projects: state.projects,
        customSkills: state.customSkills,
        skillUsageOverrides: state.skillUsageOverrides,
        products: state.products,
        brandKits: state.brandKits,
        assets: state.assets,
        tasks: state.tasks,
        savedWorkflows: state.savedWorkflows,
        apiConfig: state.apiConfig,
      }),
    }
  )
);
