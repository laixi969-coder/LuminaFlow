import type { ImageProviderProtocol, VideoProviderProtocol } from "@/types/studio";

export interface ModelOption {
  id: string;
  label: string;
  provider: string;
  protocol?: ImageProviderProtocol | VideoProviderProtocol;
  note: string;
}

export const LATEST_LLM_MODELS: ModelOption[] = [
  { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro", provider: "Google", note: "长上下文与多模态编排" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", provider: "Google", note: "高速低成本调度" },
  { id: "gpt-5.4", label: "GPT-5.4", provider: "OpenAI", note: "旗舰推理与结构化输出" },
  { id: "gpt-5.4-mini", label: "GPT-5.4 Mini", provider: "OpenAI", note: "轻量快速响应" },
  { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6", provider: "Anthropic", note: "高精度指令遵循" },
  { id: "deepseek-chat", label: "DeepSeek V4 / Chat", provider: "DeepSeek", note: "高性价比中文文案与分镜" },
  { id: "deepseek-reasoner", label: "DeepSeek Reasoner", provider: "DeepSeek", note: "复杂工作流规划" },
  { id: "qwen3-max", label: "Qwen3 Max", provider: "通义千问", note: "中文电商与视觉策略" },
  { id: "kimi-k2.5", label: "Kimi K2.5", provider: "Moonshot", note: "长文本创意策划" },
  { id: "qwen3:14b", label: "Qwen3 14B (Ollama)", provider: "Ollama 本地", note: "完全离线零费用" },
];

export const LATEST_IMAGE_MODELS: ModelOption[] = [
  { id: "fal-ai/flux-2-pro", label: "FLUX.2 Pro", provider: "Fal.ai", protocol: "fal", note: "商业棚拍质感与精准排版" },
  { id: "fal-ai/flux-2", label: "FLUX.2 Dev", provider: "Fal.ai", protocol: "fal", note: "高性价比通用生图" },
  { id: "fal-ai/imagen4/preview", label: "Imagen 4", provider: "Fal.ai / Google", protocol: "fal", note: "真实光影与文字渲染" },
  { id: "doubao-seedream-5-0-260128", label: "即梦 Seedream 5.0", provider: "火山方舟", protocol: "jimeng", note: "中文理解与电商主图首选" },
  { id: "doubao-seedream-4-0-250828", label: "即梦 Seedream 4.0", provider: "火山方舟", protocol: "jimeng", note: "多图参考与局部一致" },
  { id: "kling-v2-1", label: "可灵图像 V2.1", provider: "Kling 官方", protocol: "kling", note: "电影影调与人像一致性" },
  { id: "gpt-image-1.5", label: "GPT Image 1.5", provider: "OpenAI", protocol: "openai-compat", note: "复杂构图与中英文字" },
  { id: "gpt-image-1", label: "GPT Image 1", provider: "OpenAI", protocol: "openai-compat", note: "标准 OpenAI 图像端点" },
  { id: "black-forest-labs/FLUX.1-schnell", label: "FLUX.1 Schnell", provider: "硅基流动", protocol: "openai-compat", note: "极速打样" },
  { id: "Qwen/Qwen-Image", label: "Qwen-Image", provider: "硅基流动", protocol: "openai-compat", note: "强中文海报文字" },
  { id: "comfyui-workflow", label: "本地 ComfyUI 工作流", provider: "ComfyUI", protocol: "comfyui", note: "127.0.0.1:8188 自定义节点图" },
];

export const LATEST_VIDEO_MODELS: ModelOption[] = [
  { id: "kling-v2-6", label: "可灵 Kling V2.6", provider: "Kling 官方", protocol: "kling", note: "旗舰物理运动与首尾帧" },
  { id: "kling-v2-5-turbo", label: "可灵 Kling V2.5 Turbo", provider: "Kling 官方", protocol: "kling", note: "高速商业短视频" },
  { id: "kling-v2-1-master", label: "可灵 Kling V2.1 Master", provider: "Kling 官方", protocol: "kling", note: "大师电影质感" },
  { id: "doubao-seedance-2-0-260128", label: "即梦 Seedance 2.0", provider: "火山方舟", protocol: "jimeng", note: "多模态参考与运镜控制" },
  { id: "doubao-seedance-1-5-pro-251215", label: "即梦 Seedance 1.5 Pro", provider: "火山方舟", protocol: "jimeng", note: "稳定商拍视频" },
  { id: "fal-ai/kling-video/v3/standard/image-to-video", label: "Kling V3 Standard (Fal)", provider: "Fal.ai", protocol: "fal", note: "Fal 队列托管可灵 V3" },
  { id: "fal-ai/kling-video/v3/pro/motion-control", label: "Kling V3 Pro 运镜 (Fal)", provider: "Fal.ai", protocol: "fal", note: "精细镜头运动控制" },
  { id: "fal-ai/kling-video/v2.6/pro/text-to-video", label: "Kling V2.6 Pro 文生视频 (Fal)", provider: "Fal.ai", protocol: "fal", note: "直出高清视频" },
  { id: "fal-ai/veo3", label: "Google Veo 3 (Fal)", provider: "Fal.ai", protocol: "fal", note: "原生音画同步电影片段" },
  { id: "fal-ai/wan/v2.2-a14b/text-to-video", label: "通义万相 Wan 2.2 (Fal)", provider: "Fal.ai", protocol: "fal", note: "开源高性价比视频" },
  { id: "comfyui-video-workflow", label: "本地 ComfyUI 视频工作流", provider: "ComfyUI", protocol: "comfyui", note: "本地 Wan/LTX/SVD 工作流" },
];

export const IMAGE_PROTOCOLS: Array<{ id: ImageProviderProtocol; label: string; desc: string; defaultModel: string }> = [
  { id: "fal", label: "Fal.ai", desc: "FLUX.2 Pro / Imagen 4 队列", defaultModel: "fal-ai/flux-2-pro" },
  { id: "jimeng", label: "即梦 (火山方舟)", desc: "Seedream 5.0 / 4.0", defaultModel: "doubao-seedream-5-0-260128" },
  { id: "kling", label: "可灵 Kling", desc: "官方 AK/SK JWT", defaultModel: "kling-v2-1" },
  { id: "comfyui", label: "ComfyUI 本地", desc: "127.0.0.1:8188", defaultModel: "comfyui-workflow" },
  { id: "openai-compat", label: "OpenAI / 硅基流动", desc: "/images/generations", defaultModel: "gpt-image-1.5" },
];

export const VIDEO_PROTOCOLS: Array<{ id: VideoProviderProtocol; label: string; desc: string; defaultModel: string }> = [
  { id: "kling", label: "可灵 Kling 官方", desc: "V2.6 / V2.5 Turbo · HS256 JWT", defaultModel: "kling-v2-6" },
  { id: "jimeng", label: "即梦 Seedance", desc: "火山方舟 v3 异步任务", defaultModel: "doubao-seedance-2-0-260128" },
  { id: "fal", label: "Fal.ai 队列", desc: "Kling V3 / Veo 3 / Wan 2.2", defaultModel: "fal-ai/kling-video/v2.6/pro/text-to-video" },
  { id: "comfyui", label: "ComfyUI 本地", desc: "本地视频工作流", defaultModel: "comfyui-video-workflow" },
  { id: "custom-http", label: "自定义中转", desc: "通用 HTTP POST", defaultModel: "custom-video" },
];

export function defaultBaseUrlForProtocol(
  protocol: ImageProviderProtocol | VideoProviderProtocol
): string {
  switch (protocol) {
    case "kling":
      return "https://api-singapore.klingai.com";
    case "jimeng":
      return "https://ark.cn-beijing.volces.com/api/v3";
    case "fal":
      return "https://queue.fal.run";
    case "comfyui":
      return "http://127.0.0.1:8188";
    case "openai-compat":
      return "https://api.openai.com/v1";
    case "custom-http":
      return "";
  }
}

export const DEFAULT_COMFYUI_WORKFLOW = JSON.stringify(
  {
    "3": {
      class_type: "KSampler",
      inputs: {
        seed: "{{SEED}}",
        steps: 20,
        cfg: 7.0,
        sampler_name: "euler",
        scheduler: "normal",
        denoise: 1.0,
        model: ["4", 0],
        positive: ["6", 0],
        negative: ["7", 0],
        latent_image: ["5", 0],
      },
    },
    "4": {
      class_type: "CheckpointLoaderSimple",
      inputs: { ckpt_name: "sd_xl_base_1.0.safetensors" },
    },
    "5": {
      class_type: "EmptyLatentImage",
      inputs: { width: "{{WIDTH}}", height: "{{HEIGHT}}", batch_size: 1 },
    },
    "6": {
      class_type: "CLIPTextEncode",
      inputs: { text: "{{PROMPT}}", clip: ["4", 1] },
    },
    "7": {
      class_type: "CLIPTextEncode",
      inputs: { text: "blurry, distorted, low quality, watermark", clip: ["4", 1] },
    },
    "8": {
      class_type: "VAEDecode",
      inputs: { samples: ["3", 0], vae: ["4", 2] },
    },
    "9": {
      class_type: "SaveImage",
      inputs: { filename_prefix: "LuminaFlow", images: ["8", 0] },
    },
  },
  null,
  2
);
