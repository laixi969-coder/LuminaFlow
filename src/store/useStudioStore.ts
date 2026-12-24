"use client";
import {verifyPlan} from "@/lib/director/plan";

import {commissionPlan} from "@/lib/production";
import { patchTasks, retainTasks } from "./generationTasks";
import { journey, activity } from "@/lib/operations/activity";
import { create } from "zustand";
import { validMemory, type BrandMemory } from "@/lib/director/memory";
import { createJSONStorage, persist } from "zustand/middleware";
import type {
  AgentMessage,
  ApiProviderConfig,
  AppLocale,
  AssetItem,
  BrandKit,
  CanvasNodeType,
  CanvasProject,
  CanvasSnapshot,
  ChatSession,
  CreditTransaction,
  DesignCommission,
  EnterpriseInquiry,
  GenerationTask,
  NotificationItem,
  ProductItem,
  SkillDefinition,
  StudioEdge,
  StudioNode,
  TeamWorkspace,
  WorkflowTemplate,
} from "@/types/studio";
import { studioStorage, studioStorageKey } from "./studioStorage";
import { validateCanvasGraph } from "@/lib/canvasGraph";
import { copyGraph, importHandoff, mergeFeedback, projectCopy } from "@/lib/handoff";
import { instantiateWorkflow, savedMethod, type NewBrief, type TeamWorkflow } from "@/lib/teamWorkflow";
import { OFFICIAL_SKILLS } from "@/data/skills";
import { skillExample, skillGraph, type WorkflowBrief, type CustomSkillInput } from "@/lib/skills/workflow";
import { studioImageUrl } from "@/data/studioImages";
import { prepareRemake } from "@/lib/remake/recipe";
import { TEMPLATES } from "@/data/templates";
import { DEFAULT_COMFYUI_WORKFLOW } from "@/data/models";

function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// Removing a plan dependency converts the canvas to a manual draft. Undo may restore
// the original graph, but never resumes a model call on its own.
function withGraph(p:CanvasProject,nodes:StudioNode[],edges:StudioEdge[]):CanvasProject {
  const next={...p,nodes,edges,updatedAt:new Date().toISOString()};
  const plan=p.director??p.detachedPlan;
  if(!plan)return next;
  if(nodes.length===p.nodes.length&&edges.length===p.edges.length&&
     nodes.every((n,i)=>n.id===p.nodes[i].id)&&edges.every((e,i)=>e.source===p.edges[i].source&&e.target===p.edges[i].target))return next;
  try {
    verifyPlan({...next,director:plan});
    return {...next,director:plan,detachedPlan:undefined};
  }catch{
    return {...next,director:undefined,detachedPlan:plan};
  }
}

function canvasSnapshot(p: CanvasProject, label: string): CanvasSnapshot {
  return {
    id: uid("snap"),
    label,
    director: p.director, detachedPlan:p.detachedPlan,
    createdAt: new Date().toISOString(),
    nodes: p.nodes.map((n) => ({ ...n, data: { ...n.data } })),
    edges: p.edges.map((e) => ({ ...e })),
  };
}

function changesOrigin(current: string, next?: string) {
  if (next === undefined || current === next) return false;
  try {
    return new URL(current).origin !== new URL(next).origin;
  } catch {
    // An empty or partially edited URL cannot retain a previous destination's key.
    return true;
  }
}

const DEFAULT_TEAM: TeamWorkspace = {
  id: "team-personal",
  name: "Lumina 视觉创作团队",
  plan: "专业团队版",
  ownerName: "本地创作者",
  members: [
    { id: "mem-1", name: "本地创作者（你）", role: "所有者" },
    { id: "mem-2", name: "视觉策划 Agent", role: "管理员" },
    { id: "mem-3", name: "分镜导演 Agent", role: "创作者" },
  ],
  createdAt: new Date().toISOString(),
};

const DEFAULT_PROJECT: CanvasProject = {
  id: "proj-starter",
  name: "My First Project",
  description: "默认 AI 视觉创作画布",
  teamId: "team-personal",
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
  chatSessions: [],
  historySnapshots: [],
};

const DEMO_PRODUCTS: ProductItem[] = [
  {
    id: "prod-demo-1",
    name: "Lumina Air Pro 无线降噪耳机",
    imageUrl: studioImageUrl("cyber-audio"),
    spu: "SPU-2026-001",
    sku: "SKU-GRY-01",
    category: "3C数码",
    sellingPoints: "48dB 深度降噪、液态阳极铝机身、42小时续航、空间音频",
    createdAt: new Date().toISOString(),
  },
  {
    id: "prod-demo-2",
    name: "晨露清透氨基酸洁面乳",
    imageUrl: studioImageUrl("green-cleanser"),
    spu: "SPU-2026-002",
    sku: "SKU-GRN-120ML",
    category: "美妆个护",
    sellingPoints: "三重氨基酸表活、绵密微米泡沫、敏肌安心洗净不紧绷",
    createdAt: new Date().toISOString(),
  },
];

const DEFAULT_BRAND_KIT: BrandKit = {
  id: "bk-default",
  name: "Lumina 极简科技示范套件",
  scope: "team",
  primaryColor: "#12151c",
  secondaryColor: "#e5a03b",
  accentColor: "#2fd3c5",
  fontFamily: "HarmonyOS Sans SC",
  logoText: "LUMINA",
  fixedModelName: "数字模特 · 林汐（清冷高级）",
  fixedModelImage: studioImageUrl("character-portrait"),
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

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "notif-welcome",
    title: "欢迎使用 LuminaFlow 视觉创作平台",
    body: "当前默认开启本地 Demo 预览模式，可在顶部「API 配置」接入可灵、即梦、Fal.ai 或本地 ComfyUI 切换真实渲染。",
    category: "system",
    read: false,
    createdAt: new Date().toISOString(),
    linkHref: "/learn",
  },
];

const INITIAL_CREDIT_HISTORY: CreditTransaction[] = [
  {
    id: "tx-init",
    title: "初始本地模拟算力配额",
    delta: 1000,
    balanceAfter: 1000,
    createdAt: new Date().toISOString(),
  },
];

export interface StudioState {
  sidebarCollapsed: boolean;
  locale: AppLocale;
  credits: number;
  creditHistory: CreditTransaction[];
  manualConfirm: boolean;
  activeBrandKitId: string | null;
  selectedSkillId: string | null;

  // Global Modals & Drawers
  apiModalOpen: boolean;
  tasksDrawerOpen: boolean;
  skillModalOpen: boolean;
  dashboardModalOpen: boolean;
  notificationsOpen: boolean;
  accountModalOpen: boolean;
  commandPaletteOpen: boolean;
  toasts: Array<{ id: string; message: string; tone?: "info" | "success" | "warn" | "error" }>;

  // Teams & Notifications & Inquiries
  teams: TeamWorkspace[];
  activeTeamId: string;
  notifications: NotificationItem[];
  inquiries: EnterpriseInquiry[];

  // Core Entities
  projects: CanvasProject[];
  customSkills: SkillDefinition[];
  favoriteSkillIds: string[];
  designPreference: string;
  commissions: DesignCommission[];
  setDesignPreference: (value: string) => void;
  toggleFavoriteSkill: (id: string) => void;
  updateCustomSkill: (id: string, skill: CustomSkillInput) => void;
  launchSkill: (skill: SkillDefinition, brief: WorkflowBrief, projectId?: string) => string;
  addCommission: (entry: Omit<DesignCommission,"id"|"runs"|"paused">) => void;
  pauseCommission: (id: string) => void;
  runCommission: (id: string, scheduled?: boolean) => string | null;
  skillUsageOverrides: Record<string, number>;
  products: ProductItem[];
  brandKits: BrandKit[];
  directorMemories: BrandMemory[];
  assets: AssetItem[];
  tasks: GenerationTask[];
  savedWorkflows: TeamWorkflow[];
  apiConfig: ApiProviderConfig;

  setSidebarCollapsed: (v: boolean) => void;
  setLocale: (locale: AppLocale) => void;
  setManualConfirm: (v: boolean) => void;
  setActiveBrandKitId: (id: string | null) => void;
  setSelectedSkillId: (id: string | null) => void;
  setApiModalOpen: (v: boolean) => void;
  setTasksDrawerOpen: (v: boolean) => void;
  setSkillModalOpen: (v: boolean) => void;
  setDashboardModalOpen: (v: boolean) => void;
  setNotificationsOpen: (v: boolean) => void;
  setAccountModalOpen: (v: boolean) => void;
  setCommandPaletteOpen: (v: boolean) => void;
  pushToast: (message: string, tone?: "info" | "success" | "warn" | "error") => void;
  dismissToast: (id: string) => void;
  updateApiConfig: (patch: Partial<ApiProviderConfig>) => void;
  deductCredits: (amount: number, reason?: string) => void;
  topUpDemoCredits: (amount: number) => void;

  // Teams
  switchTeam: (teamId: string) => void;
  addTeam: (name: string, plan?: TeamWorkspace["plan"]) => TeamWorkspace;
  addTeamMember: (teamId: string, name: string, role: "管理员" | "创作者") => void;

  // Notifications & Inquiries
  addNotification: (n: Omit<NotificationItem, "id" | "read" | "createdAt">) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  addInquiry: (inq: Omit<EnterpriseInquiry, "id" | "createdAt">) => void;

  // Projects & Canvas
  createProject: (name?: string, initialNodes?: StudioNode[], initialEdges?: StudioEdge[], director?: CanvasProject["director"], brandKitId?: string | null) => CanvasProject;
  createProjectFromTemplate: (template: TeamWorkflow, input?: NewBrief) => CanvasProject;
  applyFeedback: (projectId: string, raw: unknown) => number;
  duplicateProject: (projectId: string) => CanvasProject | null;
  importProjectJson: (raw: unknown) => CanvasProject;
  renameProject: (id: string, name: string) => void;
  deleteProject: (id: string) => void;
  restoreProject: (id: string) => void;
  permanentlyDeleteProject: (id: string) => void;
  setProjectGraph: (projectId: string, nodes: StudioNode[], edges: StudioEdge[]) => void;
  saveCanvasSnapshot: (projectId: string, label: string) => void;
  restoreCanvasSnapshot: (projectId: string, snapshotId: string) => void;
  addNodeToProject: (
    projectId: string,
    nodeType: CanvasNodeType,
    position?: { x: number; y: number },
    partialData?: Partial<StudioNode["data"]>
  ) => StudioNode;
  duplicateNodeInProject: (projectId: string, nodeId: string) => StudioNode | null;
  updateNodeData: (projectId: string, nodeId: string, patch: Partial<StudioNode["data"]>) => void;
  removeNodeFromProject: (projectId: string, nodeId: string) => void;

  // Canvas Multi-Session Chat
  appendMessage: (projectId: string, msg: AgentMessage) => void;
  markMessageConfirmed: (projectId: string, msgId: string) => void;
  clearMessages: (projectId: string) => void;
  createChatSession: (projectId: string, title?: string) => ChatSession | null;
  switchChatSession: (projectId: string, sessionId: string) => void;
  deleteChatSession: (projectId: string, sessionId: string) => void;

  // Skills
  getAllSkills: () => SkillDefinition[];
  addCustomSkill: (skill: Omit<SkillDefinition, "id" | "source" | "usageCount">) => SkillDefinition;
  deleteCustomSkill: (id: string) => void;
  incrementSkillUsage: (id: string) => void;

  // Workspace entities
  addProduct: (product: Omit<ProductItem, "id" | "createdAt">) => ProductItem;
  updateProduct: (id: string, patch: Partial<ProductItem>) => void;
  deleteProduct: (id: string) => void;
  restoreProduct: (id: string) => void;
  permanentlyDeleteProduct: (id: string) => void;
  addBrandKit: (kit: Omit<BrandKit, "id" | "updatedAt">) => BrandKit;
  updateBrandKit: (id: string, patch: Partial<BrandKit>) => void;
  deleteBrandKit: (id: string) => void;
  addAsset: (asset: Omit<AssetItem, "id" | "createdAt">) => AssetItem;
  deleteAsset: (id: string) => void;
  restoreAsset: (id: string) => void;
  permanentlyDeleteAsset: (id: string) => void;
  emptyRecycleBin: () => void;
  addTask: (task: GenerationTask) => void;
  updateTask: (id: string, patch: Partial<GenerationTask>) => void;
  saveProjectAsWorkflow: (projectId: string, name: string, description: string) => void;
  deleteWorkflow: (id: string) => void;
  importWorkflow: (wf: WorkflowTemplate) => void;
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
        voiceSpeed: "1.0x",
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
            id: uid("shot"),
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
        editMode: "局部替换填充",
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

export function selectWorkspaceData(state: StudioState) {
  return {
    locale: state.locale,
    credits: state.credits,
    creditHistory: state.creditHistory,
    manualConfirm: state.manualConfirm,
    activeBrandKitId: state.activeBrandKitId,
    teams: state.teams,
    activeTeamId: state.activeTeamId,
    notifications: state.notifications,
    inquiries: state.inquiries,
    projects: state.projects,
    customSkills: state.customSkills,
    favoriteSkillIds: state.favoriteSkillIds,
    designPreference: state.designPreference,
    commissions: state.commissions,
    skillUsageOverrides: state.skillUsageOverrides,
    products: state.products,
    brandKits: state.brandKits,
    directorMemories: state.directorMemories,
    assets: state.assets,
    tasks: state.tasks,
    savedWorkflows: state.savedWorkflows,
    apiConfig: state.apiConfig,
  };
}

export const useStudioStore = create<StudioState>()(
  persist(
    (set, get) => ({
      sidebarCollapsed: false,
      locale: "zh-CN",
      credits: 1000,
      creditHistory: INITIAL_CREDIT_HISTORY,
      manualConfirm: true,
      activeBrandKitId: null,
      selectedSkillId: null,

      apiModalOpen: false,
      tasksDrawerOpen: false,
      skillModalOpen: false,
      dashboardModalOpen: false,
      notificationsOpen: false,
      accountModalOpen: false,
      commandPaletteOpen: false,
      toasts: [],

      teams: [DEFAULT_TEAM],
      activeTeamId: DEFAULT_TEAM.id,
      notifications: INITIAL_NOTIFICATIONS,
      inquiries: [],

      projects: [DEFAULT_PROJECT],
      customSkills: [],
      favoriteSkillIds: [],
      designPreference: "",
      commissions: [],
      skillUsageOverrides: {},
      products: DEMO_PRODUCTS,
      brandKits: [DEFAULT_BRAND_KIT],
      directorMemories: [],
      assets: [],
      tasks: [],
      savedWorkflows: TEMPLATES.slice(0, 3),
      apiConfig: DEFAULT_API_CONFIG,

      setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),
      setLocale: (locale) => set({ locale }),
      setManualConfirm: (v) => set({ manualConfirm: v }),
      setActiveBrandKitId: (id) => set({ activeBrandKitId: id }),
      setSelectedSkillId: (id) => set({ selectedSkillId: id }),
      setApiModalOpen: (v) => set({ apiModalOpen: v }),
      setTasksDrawerOpen: (v) => set({ tasksDrawerOpen: v }),
      setSkillModalOpen: (v) => set({ skillModalOpen: v }),
      setDashboardModalOpen: (v) => set({ dashboardModalOpen: v }),
      setNotificationsOpen: (v) => set({ notificationsOpen: v }),
      setAccountModalOpen: (v) => set({ accountModalOpen: v }),
      setCommandPaletteOpen: (v) => set({ commandPaletteOpen: v }),
      pushToast: (message, tone = "info") => {
        const id = uid("toast");
        set((s) => ({ toasts: [...s.toasts, { id, message, tone }].slice(-4) }));
        if (typeof window !== "undefined") {
          window.setTimeout(() => {
            set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
          }, 3600);
        }
      },
      dismissToast: (id) =>
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
      updateApiConfig: (patch) =>
        set(({ apiConfig }) => {
          const next = { ...apiConfig, ...patch };
          if (changesOrigin(apiConfig.llmBaseUrl, patch.llmBaseUrl)) {
            next.llmApiKey = patch.llmApiKey ?? "";
          }
          for (const channel of ["image", "video"] as const) {
            const base = `${channel}BaseUrl` as const;
            const protocol = `${channel}Protocol` as const;
            if (changesOrigin(apiConfig[base], patch[base]) || next[protocol] !== apiConfig[protocol]) {
              const key = `${channel}ApiKey` as const;
              const secret = `${channel}SecretKey` as const;
              next[key] = patch[key] ?? "";
              next[secret] = patch[secret] ?? "";
            }
          }
          return { apiConfig: next };
        }),

      deductCredits: (amount, reason) =>
        set((s) => {
          const next = Math.max(0, s.credits - amount);
          const tx: CreditTransaction = {
            id: uid("tx"),
            title: reason || "生成任务算力消耗",
            delta: -amount,
            balanceAfter: next,
            createdAt: new Date().toISOString(),
          };
          return {
            credits: next,
            creditHistory: [tx, ...s.creditHistory].slice(0, 100),
          };
        }),

      topUpDemoCredits: (amount) =>
        set((s) => {
          const next = s.credits + amount;
          const tx: CreditTransaction = {
            id: uid("tx"),
            title: "本地模拟算力额度补充",
            delta: amount,
            balanceAfter: next,
            createdAt: new Date().toISOString(),
          };
          return {
            credits: next,
            creditHistory: [tx, ...s.creditHistory].slice(0, 100),
          };
        }),

      switchTeam: (teamId) => set({ activeTeamId: teamId }),
      addTeam: (name, plan = "专业团队版") => {
        const team: TeamWorkspace = {
          id: uid("team"),
          name,
          plan,
          ownerName: "本地创作者",
          members: [{ id: uid("mem"), name: "本地创作者（你）", role: "所有者" }],
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ teams: [team, ...s.teams], activeTeamId: team.id }));
        return team;
      },
      addTeamMember: (teamId, name, role) =>
        set((s) => ({
          teams: s.teams.map((t) =>
            t.id === teamId
              ? { ...t, members: [...t.members, { id: uid("mem"), name, role }] }
              : t
          ),
        })),

      addNotification: (n) =>
        set((s) => ({
          notifications: [
            {
              ...n,
              id: uid("notif"),
              read: false,
              createdAt: new Date().toISOString(),
            },
            ...s.notifications,
          ].slice(0, 60),
        })),
      markAllNotificationsRead: () =>
        set((s) => ({
          notifications: s.notifications.map((n) => ({ ...n, read: true })),
        })),
      clearNotifications: () => set({ notifications: [] }),
      addInquiry: (inq) =>
        set((s) => ({
          inquiries: [
            { ...inq, id: uid("inq"), createdAt: new Date().toISOString() },
            ...s.inquiries,
          ],
        })),

      createProject: (name, initialNodes = [], initialEdges = [], director, brandKitId = get().activeBrandKitId) => {
        const proj: CanvasProject = {
          id: uid("proj"),
          name: name || `未命名画布 ${get().projects.length + 1}`,
          teamId: get().activeTeamId,
          updatedAt: new Date().toISOString(),
          director,
          nodes: initialNodes,
          edges: initialEdges,
          messages: [],
          chatSessions: [],
          historySnapshots: [],
          brandKitId,
        };
        set((s) => ({ projects: [proj, ...s.projects] }));
        activity("project", "canvas", proj.id, proj.teamId);
        if (director) journey(proj, "start");
        return proj;
      },

      createProjectFromTemplate: (template, input) => {
        const catalog = TEMPLATES.find(item => item === template);
        const source = catalog ? prepareRemake(catalog) : template;
        const { nodes, edges, director } = input || template.recipe
          ? instantiateWorkflow(template, input ?? { request: template.recipe!.brief })
          : copyGraph(source);
        const brand = input ? input.brand?.id ?? null : template.brandKitId ?? get().activeBrandKitId;
        const name = input?.product?.name ?? director?.title ?? template.name;
        const project = get().createProject(`${name}（同款）`, nodes, edges, director, brand);
        activity("template", template.id, project.id, project.teamId);
        return project;
      },

      duplicateProject: (projectId) => {
        const src = get().projects.find(p => p.id === projectId);
        if (!src) return null;
        const project = projectCopy(src, get().activeTeamId);
        project.name += " (副本)";
        set(s => ({ projects: [project, ...s.projects] }));
        activity("project", "duplicate", project.id, project.teamId);
        return project;
      },

      applyFeedback: (projectId, raw) => {
        const project = get().projects.find(p => p.id === projectId && !p.deleted);
        if (!project || (project.teamId ?? "team-personal") !== get().activeTeamId)
          throw Error("请在当前团队打开原项目");
        const result = mergeFeedback(project, raw);
        if (result.added) get().setProjectGraph(projectId, result.nodes, result.edges);
        return result.added;
      },

      importProjectJson: (raw) => {
        if (!raw || typeof raw !== "object") throw Error("无效项目文件");
        if ("format" in raw) {
          const { project, brand } = importHandoff(raw, get().activeTeamId);
          set(s => ({ projects: [project, ...s.projects], brandKits: brand ? [brand, ...s.brandKits] : s.brandKits }));
          activity("project", "handoff", project.id, project.teamId);
          return project;
        }
        if (!("nodes" in raw)) throw Error("缺少画布节点");
        const { name, nodes = [], edges = [] } = raw as Partial<CanvasProject>;
        if (name !== undefined && typeof name !== "string") throw new Error("画布名称格式无效");
        validateCanvasGraph(nodes, edges);
        return get().createProject(name || "导入画布项目", nodes, edges);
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
              ? withGraph(p,nodes,edges)
              : p
          ),
        })),

      saveCanvasSnapshot: (projectId, label) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== projectId) return p;
            const snap = canvasSnapshot(p, label);
            return {
              ...p,
              historySnapshots: [snap, ...(p.historySnapshots || [])].slice(0, 20),
            };
          }),
        })),

      restoreCanvasSnapshot: (projectId, snapshotId) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== projectId) return p;
            const snap = (p.historySnapshots || []).find((x) => x.id === snapshotId);
            if (!snap || (p.director && p.nodes.some(n => n.data.status === "running"))) return p;
            let director = p.director??p.detachedPlan;
            let historySnapshots = p.historySnapshots;
            if (snap.director && director) {
              // Plain undo only knows about nodes and edges. Keep the full
              // outgoing version when switching between different plans.
              if ((snap.director.edition ?? 1) !== (director.edition ?? 1) || snap.director.revisions?.at(-1)?.id !== director.revisions?.at(-1)?.id) {
                historySnapshots = [canvasSnapshot(p, "切换计划前"), ...(historySnapshots ?? [])].slice(0, 20);
              }
              const retries = { ...director.retries };
              for (const [id, count] of Object.entries(snap.director.retries)) {
                retries[id] = Math.max(retries[id] ?? 0, count);
              }
              director = {
                ...snap.director,
                edition: (director.edition ?? 1) + 1,
                spent: Math.max(director.spent, snap.director.spent),
                budget: director.budget,
                strategy: director.strategy,
                retries,
              };
            }
            return {
              ...p,
              historySnapshots,
              director:snap.detachedPlan?undefined:director, detachedPlan:snap.detachedPlan,
              nodes: snap.nodes.map((n) => ({ ...n, data: { ...n.data } })),
              edges: snap.edges.map((e) => ({ ...e })),
              updatedAt: new Date().toISOString(),
            };
          }),
        })),

      addNodeToProject: (projectId, nodeType, position, partialData) => {
        const proj = get().projects.find((p) => p.id === projectId);
        const count = proj?.nodes.length ?? 0;
        const newNode: StudioNode = {
          id: uid(`node-${nodeType}`),
          type: "studioNode",
          position: position || {
            x: 120 + (count % 3) * 340,
            y: 100 + Math.floor(count / 3) * 260,
          },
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

      duplicateNodeInProject: (projectId, nodeId) => {
        const proj = get().projects.find((p) => p.id === projectId);
        const src = proj?.nodes.find((n) => n.id === nodeId);
        if (!src) return null;
        const copy: StudioNode = {
          ...src,
          id: uid(`node-${src.data.nodeType}`),
          position: { x: src.position.x + 48, y: src.position.y + 48 },
          data: { ...src.data, generationTaskId: undefined, status: src.data.status === "running" ? "idle" : src.data.status, label: `${src.data.label} (副本)` },
        };
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId
              ? { ...p, nodes: [...p.nodes, copy], updatedAt: new Date().toISOString() }
              : p
          ),
        }));
        return copy;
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
              ? withGraph(p,p.nodes.filter(n=>n.id!==nodeId),p.edges.filter(e=>e.source!==nodeId&&e.target!==nodeId))
              : p
          ),
        })),

      appendMessage: (projectId, msg) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== projectId) return p;
            const nextMsgs = [...p.messages, msg];
            const activeSid = p.activeChatSessionId;
            const sessions = p.chatSessions || [];
            let nextSessions = sessions;
            let nextActiveSid = activeSid;
            if (activeSid && sessions.some((cs) => cs.id === activeSid)) {
              nextSessions = sessions.map((cs) =>
                cs.id === activeSid
                  ? {
                      ...cs,
                      title:
                        cs.title === "新对话" && msg.role === "user"
                          ? msg.content.slice(0, 18)
                          : cs.title,
                      messages: nextMsgs,
                      updatedAt: new Date().toISOString(),
                    }
                  : cs
              );
            } else {
              const newSession: ChatSession = {
                id: uid("sess"),
                title: msg.role === "user" ? msg.content.slice(0, 18) : "画布对话",
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                messages: nextMsgs,
              };
              nextSessions = [newSession, ...sessions].slice(0, 20);
              nextActiveSid = newSession.id;
            }
            return {
              ...p,
              messages: nextMsgs,
              chatSessions: nextSessions,
              activeChatSessionId: nextActiveSid,
              updatedAt: new Date().toISOString(),
            };
          }),
        })),

      markMessageConfirmed: (projectId, msgId) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== projectId) return p;
            const updateList = (list: AgentMessage[]) =>
              list.map((m) =>
                m.id === msgId && m.pendingConfirmation
                  ? { ...m, pendingConfirmation: { ...m.pendingConfirmation, confirmed: true } }
                  : m
              );
            return {
              ...p,
              messages: updateList(p.messages),
              chatSessions: (p.chatSessions || []).map((cs) => ({
                ...cs,
                messages: updateList(cs.messages),
              })),
            };
          }),
        })),

      clearMessages: (projectId) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId ? { ...p, messages: [], activeChatSessionId: undefined } : p
          ),
        })),

      createChatSession: (projectId, title = "新对话") => {
        const sess: ChatSession = {
          id: uid("sess"),
          title,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          messages: [],
        };
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  messages: [],
                  activeChatSessionId: sess.id,
                  chatSessions: [sess, ...(p.chatSessions || [])].slice(0, 20),
                }
              : p
          ),
        }));
        return sess;
      },

      switchChatSession: (projectId, sessionId) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== projectId) return p;
            const target = (p.chatSessions || []).find((cs) => cs.id === sessionId);
            if (!target) return p;
            return {
              ...p,
              activeChatSessionId: target.id,
              messages: target.messages,
            };
          }),
        })),

      deleteChatSession: (projectId, sessionId) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== projectId) return p;
            const remaining = (p.chatSessions || []).filter((cs) => cs.id !== sessionId);
            const wasActive = p.activeChatSessionId === sessionId;
            return {
              ...p,
              chatSessions: remaining,
              activeChatSessionId: wasActive ? remaining[0]?.id : p.activeChatSessionId,
              messages: wasActive ? remaining[0]?.messages || [] : p.messages,
            };
          }),
        })),

      getAllSkills: () => {
        const { customSkills, skillUsageOverrides } = get();
        const combined = [...customSkills, ...OFFICIAL_SKILLS];
        return combined.map((sk) => ({
          ...sk,
          usageCount: sk.usageCount + (skillUsageOverrides[sk.id] || 0),
        }));
      },

      setDesignPreference: (value) => set({ designPreference: value.trim().slice(0,2000) }),
      toggleFavoriteSkill: (id) => set(s => ({
        favoriteSkillIds: s.favoriteSkillIds.includes(id) ? s.favoriteSkillIds.filter(v=>v!==id) : [...s.favoriteSkillIds,id],
      })),
      updateCustomSkill: (id, skill) => set(s=>({
        customSkills: s.customSkills.map(old=>old.id===id ? {...old,...skill,id,source:"custom"} : old),
      })),
      launchSkill: (skill, brief, projectId) => {
        const state = get();
        const existing = projectId ? state.projects.find(p=>p.id===projectId && !p.deleted) : undefined;
        if (projectId && !existing) throw new Error("目标画布已移除");
        const startX = existing?.nodes.length ? Math.max(...existing.nodes.map(n=>n.position.x))+400 : 60;
        const graph = skillGraph(skill, {
          ...brief,
          reference: brief.reference === undefined ? skillExample(skill, state.assets) : brief.reference,
          preference: brief.preference ?? state.designPreference,
        }, startX);
        if (existing) state.saveCanvasSnapshot(existing.id,"应用技能前");
        const project = existing ?? state.createProject(brief.subject.trim().slice(0,42),graph.nodes,graph.edges);
        if (existing) state.setProjectGraph(existing.id,[...existing.nodes,...graph.nodes],[...existing.edges,...graph.edges]);
        else set(s=>({projects:s.projects.map(p=>p.id===project.id ? {...p,brandKitId:brief.brand?.id ?? null} : p)}));
        state.appendMessage(project.id,{id:uid("brief"),role:"user",content:[brief.subject,brief.details].filter(Boolean).join("\n"),skillId:skill.id,createdAt:new Date().toISOString()});
        state.appendMessage(project.id,{id:uid("plan"),role:"assistant",content:"已为「"+skill.name+"」建立制作简报与交付节点。可逐项修改，在媒体节点点击运行以生成样张。",appliedActions:graph.nodes.map(n=>n.data.label),createdAt:new Date().toISOString()});
        state.incrementSkillUsage(skill.id);
        return project.id;
      },
      addCommission: (entry) => set(s=>({commissions:[{...entry,id:uid("brief"),paused:false,runs:[]},...s.commissions]})),
      pauseCommission: (id) => set(s=>({commissions:s.commissions.map(c=>c.id===id ? {...c,paused:!c.paused} : c)})),
      runCommission: (id, scheduled=false) => {
        const s=get();
        const job=s.commissions.find(c=>c.id===id);
        const skill=job && s.getAllSkills().find(sk=>sk.id===job.skillId);
        if (!job || !skill || (scheduled && (job.paused || Date.parse(job.dueAt)>Date.now()))) return null;
        const plan = commissionPlan(job, skill, s.assets, s.brandKits, s.projects);
        if (plan.reason) {
          set((state) => ({
            commissions: state.commissions.map((c) =>
              c.id === id ? { ...c, paused: true, pauseReason: plan.reason } : c,
            ),
          }));
          s.pushToast(job.name + " 已暂停 · " + plan.reason, "warn");
          return null;
        }
        const projectId = s.launchSkill(
          skill,
          { subject: job.subject, details: plan.details, brand: plan.brand, references: plan.references },
          job.targetProjectId,
        );
        const at=new Date().toISOString();
        const next=new Date(job.dueAt);
        if (job.cadence!=="once") {
          const days=job.cadence==="weekly"?7:1;
          do { next.setDate(next.getDate()+days); } while (next.getTime()<=Date.now());
        }
        set((state) => ({
          commissions: state.commissions.map((c) =>
            c.id === id
              ? {
                  ...c,
                  paused: job.cadence === "once" || c.paused,
                  dueAt: next.toISOString(),
                  pauseReason: undefined,
                  runs: [{ at, projectId, attachments: job.attachments }, ...c.runs],
                }
              : c,
          ),
        }));
        return projectId;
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
          favoriteSkillIds: s.favoriteSkillIds.filter(v=>v!==id),
          selectedSkillId: s.selectedSkillId===id ? null : s.selectedSkillId,
          commissions: s.commissions.map(c=>c.skillId===id ? {...c,paused:true} : c),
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

      updateProduct: (id, patch) =>
        set((s) => ({
          products: s.products.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),

      deleteProduct: (id) =>
        set((s) => ({
          products: s.products.map((p) => (p.id === id ? { ...p, deleted: true } : p)),
        })),

      restoreProduct: (id) =>
        set((s) => ({
          products: s.products.map((p) => (p.id === id ? { ...p, deleted: false } : p)),
        })),

      permanentlyDeleteProduct: (id) =>
        set((s) => ({
          products: s.products.filter((p) => p.id !== id),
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

      updateBrandKit: (id, patch) =>
        set((s) => ({
          brandKits: s.brandKits.map((b) =>
            b.id === id ? { ...b, ...patch, updatedAt: new Date().toISOString() } : b
          ),
        })),

      deleteBrandKit: (id) =>
        set((s) => ({
          brandKits: s.brandKits.filter((b) => b.id !== id),
          directorMemories: s.directorMemories.filter((m) => m.brandKitId !== id),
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

      permanentlyDeleteAsset: (id) =>
        set((s) => ({
          assets: s.assets.filter((a) => a.id !== id),
        })),

      emptyRecycleBin: () =>
        set((s) => ({
          projects: s.projects.filter((p) => !p.deleted),
          products: s.products.filter((p) => !p.deleted),
          assets: s.assets.filter((a) => !a.deleted),
        })),

      addTask: (task) =>
        set((s) => {
          const notif: NotificationItem | null =
            task.status === "succeeded"
              ? {
                  id: uid("notif"),
                  title: `${task.appName} 已完成`,
                  body: task.prompt.slice(0, 80),
                  category: "task",
                  read: false,
                  createdAt: new Date().toISOString(),
                  linkHref: `/apps/${task.appSlug}`,
                }
              : null;
          return {
            tasks: retainTasks([task, ...s.tasks]),
            notifications: notif ? [notif, ...s.notifications].slice(0, 60) : s.notifications,
          };
        }),

      updateTask: (id, patch) =>
        set((s) => ({
          tasks: patchTasks(s.tasks, id, patch),
        })),

      saveProjectAsWorkflow: (projectId, name, description) => {
        const proj = get().projects.find((p) => p.id === projectId);
        if (!proj) return;
        const wf: TeamWorkflow = {
          id: uid("wf"),
          name,
          description,
          mediaType: proj.nodes.some((n) => n.data.nodeType === "video") ? "video" : "image",
          format: "电商套图",
          industry: "精选",
          accentGradient: "linear-gradient(135deg, #172554 0%, #1d4ed8 55%, #06b6d4 100%)",
          tag: "团队工作流",
          ...savedMethod(proj),
        };
        set((s) => ({ savedWorkflows: [wf, ...s.savedWorkflows] }));
      },

      deleteWorkflow: (id) =>
        set((s) => ({
          savedWorkflows: s.savedWorkflows.filter((w) => w.id !== id),
        })),

      importWorkflow: (wf) => {
        const edges = wf.edges ?? [];
        validateCanvasGraph(wf.nodes, edges);
        set((s) => ({
          savedWorkflows: [{ ...wf, edges, id: uid("wf") }, ...s.savedWorkflows],
        }));
      },
    }),
    {
      name: studioStorageKey,
      storage:createJSONStorage(()=>{if(typeof window==="undefined")throw new Error("Browser storage only");return studioStorage;}),
      version: 4,
      migrate: (persistedState) => {
        const persisted = (persistedState || {}) as Partial<StudioState>;
        const rawApi = (persisted.apiConfig || {}) as Record<string, unknown>;
        const cleanApi = Object.fromEntries(
          Object.entries(rawApi).filter(([, v]) => v !== undefined)
        ) as Partial<ApiProviderConfig>;
        const migratedProjects = Array.isArray(persisted.projects)
          ? persisted.projects.map((proj) => ({
              ...proj,
              chatSessions: Array.isArray(proj.chatSessions) ? proj.chatSessions : [],
              historySnapshots: Array.isArray(proj.historySnapshots) ? proj.historySnapshots : [],
              nodes: Array.isArray(proj.nodes)
                ? proj.nodes.map((node) => {
                    if (node?.data?.model === "Lumina-Pro-v2") {
                      return {
                        ...node,
                        data: {
                          ...node.data,
                          model:
                            node.data.nodeType === "video"
                              ? "kling-v2-6"
                              : "fal-ai/flux-2-pro",
                        },
                      };
                    }
                    return node;
                  })
                : [],
            }))
          : persisted.projects;
        return {
          ...persisted,
          ...(migratedProjects ? { projects: migratedProjects } : {}),
          ...(Array.isArray(persisted.products) && {
            products: persisted.products.map((product) => {
              const sample = DEMO_PRODUCTS.find((p) => p.id === product.id && p.name === product.name);
              return sample && !product.deleted && !product.imageUrl
                ? { ...product, imageUrl: sample.imageUrl }
                : product;
            }),
          }),
          ...(Array.isArray(persisted.brandKits) && {
            brandKits: persisted.brandKits.map((kit) =>
              kit.id === DEFAULT_BRAND_KIT.id && kit.fixedModelName === DEFAULT_BRAND_KIT.fixedModelName && !kit.fixedModelImage
                ? { ...kit, fixedModelImage: DEFAULT_BRAND_KIT.fixedModelImage }
                : kit,
            ),
          }),
          teams: Array.isArray(persisted.teams) && persisted.teams.length > 0 ? persisted.teams : [DEFAULT_TEAM],
          activeTeamId: persisted.activeTeamId || DEFAULT_TEAM.id,
          notifications: Array.isArray(persisted.notifications) ? persisted.notifications : INITIAL_NOTIFICATIONS,
          creditHistory: Array.isArray(persisted.creditHistory) ? persisted.creditHistory : INITIAL_CREDIT_HISTORY,
          inquiries: Array.isArray(persisted.inquiries) ? persisted.inquiries : [],
          locale: persisted.locale || "zh-CN",
          apiConfig: {
            ...DEFAULT_API_CONFIG,
            ...cleanApi,
          },
        } as StudioState;
      },
      merge: (persistedState, currentState) => {
        const persisted = (persistedState || {}) as Partial<StudioState>;
        const rawApi = (persisted.apiConfig || {}) as Record<string, unknown>;
        const cleanApi = Object.fromEntries(
          Object.entries(rawApi).filter(([, v]) => v !== undefined)
        ) as Partial<ApiProviderConfig>;
        return {
          ...currentState,
          ...persisted,
          directorMemories: Array.isArray(persisted.directorMemories) ? persisted.directorMemories.filter(validMemory) : currentState.directorMemories,
          tasks: Array.isArray(persisted.tasks) ? retainTasks(persisted.tasks) : currentState.tasks,
          teams: Array.isArray(persisted.teams) && persisted.teams.length > 0 ? persisted.teams : currentState.teams,
          activeTeamId: persisted.activeTeamId || currentState.activeTeamId,
          notifications: Array.isArray(persisted.notifications) ? persisted.notifications : currentState.notifications,
          creditHistory: Array.isArray(persisted.creditHistory) ? persisted.creditHistory : currentState.creditHistory,
          inquiries: Array.isArray(persisted.inquiries) ? persisted.inquiries : currentState.inquiries,
          apiConfig: {
            ...DEFAULT_API_CONFIG,
            ...cleanApi,
          },
        };
      },
      partialize: selectWorkspaceData,
    }
  )
);
