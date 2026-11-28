import type { Edge, Node } from "@xyflow/react";

export type CreationMode = "agent" | "image" | "video";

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
  | "发现";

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
}

export interface StudioNodeData extends Record<string, unknown> {
  label: string;
  nodeType: CanvasNodeType;
  prompt?: string;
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
  voiceTone?: string;
  editMode?: string;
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

export interface CanvasProject {
  id: string;
  name: string;
  description?: string;
  updatedAt: string;
  nodes: StudioNode[];
  edges: StudioEdge[];
  messages: AgentMessage[];
  brandKitId?: string | null;
  deleted?: boolean;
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
  fixedModelName?: string;
  fixedModelImage?: string;
  forbiddenRules: string;
  toneOfVoice: string;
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
  nodes: StudioNode[];
  edges: StudioEdge[];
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

export interface AIAppDefinition {
  slug: string;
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
  specialStage?: "lighting" | "director" | "character" | "region" | "timeline";
}
