import type { Edge, Node } from "@xyflow/react";
import type { StudioImageKey } from "@/data/studioImages";
import type { Artwork } from "@/lib/artwork/layout";
import type { StyleProfile } from "@/lib/skills/styleProfile";

export type CreationMode = "agent" | "image" | "video";

export type AppLocale = "zh-CN" | "zh-TW";

export type ImageProviderProtocol =
  | "openai-compat"
  | "fal"
  | "jimeng"
  | "kling"
  | "comfyui";

export type VideoProviderProtocol =
  | "kling"
  | "jimeng"
  | "fal"
  | "comfyui"
  | "custom-http";

export type SkillCategory =
  | "热门推荐"
  | "影视短片"
  | "电商"
  | "商业广告"
  | "通用创作"
  | "平面设计"
  | "社媒营销"
  | "娱乐"
  | "动漫游戏"
  | "大师风格复刻"
  | "专业运镜"
  | "品牌设计"
  | "网站与界面"
  | "节日营销"
  | "影像编辑"
  | "发现";

export interface SkillDeliverable {
  name: string;
  nodeType: "text" | "image" | "video" | "script";
  instruction: string;
  aspectRatio?: string;
  usePreviousImage?: boolean;
}

export interface SkillWorkflow {
  inputLabel: string;
  inputHint: string;
  steps: string[];
  deliverables: SkillDeliverable[];
  checks: string[];
}

export interface SkillDefinition {
  id: string;
  name: string;
  category: SkillCategory;
  source: "official" | "custom";
  hot?: boolean;
  usageCount: number;
  description: string;
  positiveTrigger: string;
  negativeTrigger?: string;
  costGuardrail?: string;
  systemPrompt: string;
  recommendedNodeTypes: CanvasNodeType[];
  workflow?: SkillWorkflow;
  /** Return a single written deliverable, optionally grounded in a selected reference image. */
  responseMode?: "visual-text";
  styleProfile?: StyleProfile;
  /** Original reference set in this browser's asset library, in selection order. */
  exampleAssetIds?: string[];
}

export type CanvasNodeType =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "script"
  | "video-compose"
  | "image-editor"
  | "director"
  | "upload";

export interface ScriptShot {
  id: string;
  shot: string;
  duration: string;
  visual: string;
  camera: string;
  voiceover: string;
}

export interface LightSourceConfig {
  id: string;
  label: string;
  x: number;
  y: number;
  intensity: number;
  kelvin: number;
  color: string;
  lightType?: "softbox" | "spot" | "rim";
}

export interface StudioNodeData extends Record<string, unknown> {
  label: string;
  nodeType: CanvasNodeType;
  prompt?: string;
  remake?: boolean;
  textSkillId?: string;
  remakeShot?: number;
  remakeStyleImage?: string;
  remakeNarration?: boolean;
  generationTaskId?: string;
  inputStamp?: string;
  directorRepair?: string;
  remakeTask?: string;
  remakeSignature?: string;
  content?: string;
  model?: string;
  aspectRatio?: string;
  quality?: string;
  duration?: string;
  cameraMove?: string;
  focalLength?: string;
  shotAngle?: string;
  status?: "idle" | "running" | "done" | "error";
  outputUrl?: string;
  outputMediaType?: "image" | "video";
  outputNote?: string;
  shots?: ScriptShot[];
  lights?: LightSourceConfig[];
  timeline?: import("@/lib/remake/timeline").Timeline;
  voiceTone?: string;
  voiceSpeed?: string;
  editMode?: string;
  referenceRole?: import("@/lib/skills/references").ReferenceRole;
  approved?: boolean;
  revisionNoteIds?: string[];
  reviewPriority?: "blocking" | "suggestion";
  reviewEdition?: number;
  reviewState?: "open" | "resolved";
  referenceLink?: string;
  artwork?: { sourceId: string; sourceStamp: string; layout: Artwork };
}

export type StudioNode = Node<StudioNodeData, "studioNode">;
export type StudioEdge = Edge;

export interface AgentMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  skillId?: string;
  referencedNodeIds?: string[];
  createdAt: string;
  pendingConfirmation?: {
    actionLabel: string;
    estimatedCredits: number;
    targetNodeIds: string[];
    confirmed?: boolean;
  };
  appliedActions?: string[];
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: AgentMessage[];
}

export interface CanvasSnapshot {
  detachedPlan?: CanvasProject["director"];
  director?: CanvasProject["director"];
  id: string;
  label: string;
  createdAt: string;
  nodes: StudioNode[];
  edges: StudioEdge[];
}

export interface CanvasProject {
  detachedPlan?: import("@/lib/director/plan").DirectorPlan;
  director?: import("@/lib/director/plan").DirectorPlan;
  id: string;
  name: string;
  description?: string;
  teamId?: string;
  updatedAt: string;
  nodes: StudioNode[];
  edges: StudioEdge[];
  messages: AgentMessage[];
  chatSessions?: ChatSession[];
  activeChatSessionId?: string;
  historySnapshots?: CanvasSnapshot[];
  brandKitId?: string | null;
  deleted?: boolean;
}

export interface TeamWorkspace {
  id: string;
  name: string;
  plan: "免费版" | "专业团队版" | "企业定制版";
  ownerName: string;
  members: Array<{ id: string; name: string; role: "所有者" | "管理员" | "创作者" }>;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: "task" | "system" | "team";
  read: boolean;
  createdAt: string;
  linkHref?: string;
}

export interface CreditTransaction {
  id: string;
  title: string;
  delta: number;
  balanceAfter: number;
  createdAt: string;
}

export interface EnterpriseInquiry {
  id: string;
  name: string;
  contact: string;
  company?: string;
  email?: string;
  needs?: string;
  createdAt: string;
}

export interface ProductItem {
  id: string;
  name: string;
  spu: string;
  sku: string;
  category: string;
  sellingPoints: string;
  imageUrl?: string;
  createdAt: string;
  deleted?: boolean;
}

export interface BrandKit {
  id: string;
  name: string;
  scope: "team" | "personal";
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  fontFamily: string;
  logoText: string;
  logoImage?: string;
  fixedModelName?: string;
  fixedModelImage?: string;
  forbiddenRules: string;
  toneOfVoice: string;
  rules?: Array<{ id: string; text: string; source: string; at: string }>;
  updatedAt: string;
}

export interface AssetItem {
  id: string;
  name: string;
  type: "image" | "video" | "audio" | "character";
  url: string;
  source: string;
  productId?: string;
  createdAt: string;
  deleted?: boolean;
}

export interface ExternalPollRef {
  protocol: ImageProviderProtocol | VideoProviderProtocol;
  taskId: string;
  statusUrl?: string;
  responseUrl?: string;
  baseUrl?: string;
  kind: "image" | "video";
  videoMode?: "text2video" | "image2video";
  inlineOutput?: boolean;
}

export interface GenerationTask {
  id: string;
  appSlug: string;
  appName: string;
  prompt: string;
  status: "queued" | "running" | "succeeded" | "failed";
  creditsUsed: number;
  providerMode: "demo" | "live";
  providerLabel?: string;
  outputUrl?: string;
  outputMediaType?: "image" | "video";
  outputText?: string;
  outputs?: string[];
  kit?: {
    signature: string;
    slot: string;
    trial: boolean;
    accepted: boolean;
    productId?: string;
    decision?: "review" | "accepted" | "rejected";
    reason?: string;
  };
  origin?: { projectId: string; nodeId: string; teamId?: string };
  remake?: boolean;
  externalPoll?: ExternalPollRef;
  error?: string;
  createdAt: string;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  mediaType: "image" | "video";
  format: "电商套图" | "创意海报" | "产品主图视频" | "爆款视频";
  industry: string;
  accentGradient: string;
  tag: string;
  defaultHeadline?: string;
  defaultSellingPoint?: string;
  nodes: StudioNode[];
  edges: StudioEdge[];
}

export interface DesignCommission {
  id: string;
  name: string;
  skillId: string;
  subject: string;
  details: string;
  brandKitId: string | null;
  cadence: "once" | "daily" | "weekly";
  dueAt: string;
  paused: boolean;
  targetProjectId?: string;
  creditLimit?: number;
  attachments?: string[];
  previousNotes?: string;
  pauseReason?: string;
  runs: { at: string; projectId: string; attachments?: string[] }[];
}

export interface TutorialStep {
  title: string;
  detail: string;
  promptExample?: string;
}

export interface TutorialItem {
  cover: StudioImageKey;
  id: string;
  title: string;
  subtitle: string;
  category: "实战案例" | "提示词工程" | "电商视觉" | "短视频导演";
  level: "入门" | "进阶" | "专家";
  readMinutes: number;
  featured?: boolean;
  accentGradient: string;
  tags: string[];
  summary: string;
  steps: TutorialStep[];
  relatedAppSlug?: string;
  workflowTemplateId?: string;
}

export interface ApiProviderConfig {
  // 1. LLM
  llmBaseUrl: string;
  llmApiKey: string;
  llmModel: string;

  // 2. Image
  imageProtocol: ImageProviderProtocol;
  imageBaseUrl: string;
  imageApiKey: string;
  imageSecretKey?: string; // For Kling AK/SK
  imageModel: string;

  // 3. Video
  videoProtocol: VideoProviderProtocol;
  videoBaseUrl: string;
  videoApiKey: string;
  videoSecretKey?: string; // For Kling AK/SK
  videoModel: string;
  videoQualityMode?: "std" | "pro";

  // 4. ComfyUI Local
  comfyBaseUrl: string;
  comfyWorkflowJson: string;
}

export type AppWorkbenchType =
  | "character"
  | "director"
  | "lighting"
  | "image-generate"
  | "video-generate"
  | "camera"
  | "video-edit"
  | "region"
  | "ecommerce-kit"
  | "upscale"
  | "face-swap"
  | "subject-swap"
  | "poster-remake"
  | "video-expand"
  | "color-grade"
  | "lipsync"
  | "video-upscale"
  | "video-remake";

export interface AIAppDefinition {
  cover: StudioImageKey;
  slug: AppWorkbenchType;
  name: string;
  category: "影片制作" | "影像处理";
  featured?: boolean;
  badge?: "NEW" | "HOT";
  tagline: string;
  guideSteps: [string, string, string];
  estimatedCredits: number;
  iconName: string;
  supportsBatch?: boolean;
  supportsVideoInput?: boolean;
  specialStage?: "lighting" | "director" | "character" | "region" | "timeline" | "color-grade" | "video-expand";
}
