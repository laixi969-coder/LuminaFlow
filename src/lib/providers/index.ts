import type {
  ApiProviderConfig,
  ImageProviderProtocol,
  VideoProviderProtocol,
} from "@/types/studio";
import { isMediaProtocolConfigured, ProviderPolicyError } from "./mediaAdapters";
import { defaultBaseUrlForProtocol, IMAGE_PROTOCOLS, VIDEO_PROTOCOLS } from "@/data/models";
import { visualIdeaSvg } from "@/data/visualIdeaArt";
export { defaultBaseUrlForProtocol };

export interface ResolvedProviders {
  llm: { baseUrl: string; apiKey: string; model: string; isLive: boolean };
  image: {
    protocol: ImageProviderProtocol;
    baseUrl: string;
    apiKey: string;
    secretKey: string;
    model: string;
    isLive: boolean;
  };
  video: {
    protocol: VideoProviderProtocol;
    baseUrl: string;
    apiKey: string;
    secretKey: string;
    model: string;
    qualityMode: "std" | "pro";
    isLive: boolean;
  };
  comfy: {
    baseUrl: string;
    workflowJson: string;
  };
}

export function resolveProviders(clientConfig?: Partial<ApiProviderConfig>): ResolvedProviders {
  // Prevent credential exfiltration: only honor client-supplied baseUrl when the client
  // supplies its own API key (never pair a client-supplied baseUrl with a server env API key).
  const clientLlmKey = (clientConfig?.llmApiKey || "").trim();
  const llmApiKey = clientLlmKey || (process.env.LLM_API_KEY || "").trim();
  const llmBaseUrl = (
    (clientLlmKey ? clientConfig?.llmBaseUrl : undefined) ||
    process.env.LLM_BASE_URL ||
    "https://generativelanguage.googleapis.com/v1beta/openai"
  )
    .trim()
    .replace(/\/+$/, "");
  const llmModel = (
    (clientLlmKey && clientConfig?.llmModel) ||
    process.env.LLM_MODEL ||
    clientConfig?.llmModel ||
    "gemini-2.5-flash"
  ).trim();

  const clientImageKey = (clientConfig?.imageApiKey || "").trim();
  const envImageKey = (process.env.IMAGE_API_KEY || "").trim();
  const envImageProtocol = process.env.IMAGE_PROTOCOL || "fal";
  const useClientImage = Boolean(clientImageKey) || !envImageKey || clientConfig?.imageProtocol === "comfyui";
  const selectedImage = (useClientImage && clientConfig?.imageProtocol) || envImageProtocol;
  const imagePreset = IMAGE_PROTOCOLS.find((preset) => preset.id === selectedImage);
  if (!imagePreset) throw new ProviderPolicyError("不支持的图像通道协议");
  const imageProtocol = imagePreset.id;
  const imageApiKey = imageProtocol === "comfyui" ? "" : clientImageKey || envImageKey;
  const imageSecretKey = (
    clientImageKey
      ? clientConfig?.imageSecretKey || ""
      : process.env.IMAGE_SECRET_KEY || ""
  ).trim();
  const imageBaseUrl = (
    (clientImageKey && clientConfig?.imageBaseUrl?.trim()) ||
    (imageProtocol === envImageProtocol && process.env.IMAGE_API_BASE_URL) ||
    defaultBaseUrlForProtocol(imageProtocol)
  )
    .trim()
    .replace(/\/+$/, "");
  const clientImageModel =
    !clientConfig?.imageProtocol || clientConfig.imageProtocol === imageProtocol ? clientConfig?.imageModel?.trim() : undefined;
  const imageModel =
    (useClientImage && clientImageModel) ||
    (imageProtocol === envImageProtocol && process.env.IMAGE_MODEL?.trim()) ||
    clientImageModel ||
    imagePreset.defaultModel;

  const clientVideoKey = (clientConfig?.videoApiKey || "").trim();
  const envVideoKey = (process.env.VIDEO_API_KEY || "").trim();
  const envVideoProtocol = process.env.VIDEO_PROTOCOL || "kling";
  const useClientVideo = Boolean(clientVideoKey) || !envVideoKey || clientConfig?.videoProtocol === "comfyui";
  const selectedVideo = (useClientVideo && clientConfig?.videoProtocol) || envVideoProtocol;
  const videoPreset = VIDEO_PROTOCOLS.find((preset) => preset.id === selectedVideo);
  if (!videoPreset) throw new ProviderPolicyError("不支持的视频通道协议");
  const videoProtocol = videoPreset.id;
  const videoApiKey = videoProtocol === "comfyui" ? "" : clientVideoKey || envVideoKey;
  const videoSecretKey = (
    clientVideoKey
      ? clientConfig?.videoSecretKey || ""
      : process.env.VIDEO_SECRET_KEY || ""
  ).trim();
  const videoBaseUrl = (
    (clientVideoKey && clientConfig?.videoBaseUrl?.trim()) ||
    (videoProtocol === envVideoProtocol && process.env.VIDEO_API_BASE_URL) ||
    defaultBaseUrlForProtocol(videoProtocol)
  )
    .trim()
    .replace(/\/+$/, "");
  const clientVideoModel =
    !clientConfig?.videoProtocol || clientConfig.videoProtocol === videoProtocol ? clientConfig?.videoModel?.trim() : undefined;
  const videoModel =
    (useClientVideo && clientVideoModel) ||
    (videoProtocol === envVideoProtocol && process.env.VIDEO_MODEL?.trim()) ||
    clientVideoModel ||
    videoPreset.defaultModel;

  const comfyBaseUrl = (
    clientConfig?.comfyBaseUrl ||
    process.env.COMFYUI_BASE_URL ||
    "http://127.0.0.1:8188"
  )
    .trim()
    .replace(/\/+$/, "");
  const comfyWorkflowJson = (clientConfig?.comfyWorkflowJson || "").trim();

  return {
    llm: { baseUrl: llmBaseUrl, apiKey: llmApiKey, model: llmModel, isLive: Boolean(llmApiKey) },
    image: {
      protocol: imageProtocol,
      baseUrl: imageBaseUrl,
      apiKey: imageApiKey,
      secretKey: imageSecretKey,
      model: imageModel,
      isLive: isMediaProtocolConfigured({
        protocol: imageProtocol,
        apiKey: imageApiKey,
        baseUrl: imageBaseUrl,
        comfyBaseUrl,
      }),
    },
    video: {
      protocol: videoProtocol,
      baseUrl: videoBaseUrl,
      apiKey: videoApiKey,
      secretKey: videoSecretKey,
      model: videoModel,
      qualityMode: clientConfig?.videoQualityMode || "std",
      isLive: isMediaProtocolConfigured({
        protocol: videoProtocol,
        apiKey: videoApiKey,
        baseUrl: videoBaseUrl,
        comfyBaseUrl,
      }),
    },
    comfy: {
      baseUrl: comfyBaseUrl,
      workflowJson: comfyWorkflowJson,
    },
  };
}

export function buildDemoVisualDataUrl(params: {
  title: string;
  subtitle: string;
  aspectRatio?: string;
  accentHex?: string;
  badge?: string;
  ideaCode?: string;
}): string {
  const ratio = ["3:4","4:3","1:1","9:16","16:9"].includes(params.aspectRatio || "") ? params.aspectRatio : "3:4";
  const [w, h] =
    ratio === "16:9"
      ? [960, 540]
      : ratio === "9:16"
        ? [540, 960]
        : ratio === "4:3" ? [960,720]
        : ratio === "1:1"
          ? [768, 768]
          : [720, 960];

  const accent = /^#[\da-f]{6}$/i.test(params.accentHex || "") ? params.accentHex : "#e5a03b";
  const safeTitle = escapeXml(params.title.slice(0, 32));
  const safeSub = escapeXml(params.subtitle.slice(0, 74));
  const badge = escapeXml(params.badge || "DEMO VIEWFINDER");
  const study = params.ideaCode && visualIdeaSvg(params.ideaCode, w * 0.68, h * 0.48);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="100%" height="100%" fill="#0a0b0e"/>
  <g opacity="0.14" stroke="#eef0f6" stroke-width="1">
    <line x1="0" y1="${Math.round(h * 0.333)}" x2="${w}" y2="${Math.round(h * 0.333)}"/>
    <line x1="0" y1="${Math.round(h * 0.666)}" x2="${w}" y2="${Math.round(h * 0.666)}"/>
    <line x1="${Math.round(w * 0.333)}" y1="0" x2="${Math.round(w * 0.333)}" y2="${h}"/>
    <line x1="${Math.round(w * 0.666)}" y1="0" x2="${Math.round(w * 0.666)}" y2="${h}"/>
  </g>
  <g stroke="#eef0f6" stroke-opacity="0.45" stroke-width="1.5" fill="none">
    <path d="M 32 56 L 32 32 L 56 32"/>
    <path d="M ${w - 56} 32 L ${w - 32} 32 L ${w - 32} 56"/>
    <path d="M 32 ${h - 56} L 32 ${h - 32} L 56 ${h - 32}"/>
    <path d="M ${w - 56} ${h - 32} L ${w - 32} ${h - 32} L ${w - 32} ${h - 56}"/>
  </g>
  <rect x="${Math.round(w * 0.16)}" y="${Math.round(h * 0.2)}" width="${Math.round(w * 0.68)}" height="${Math.round(h * 0.48)}" rx="16" fill="#12151c" stroke="rgba(220,232,255,0.14)" stroke-width="1"/>
  <circle cx="${Math.round(w * 0.5)}" cy="${Math.round(h * 0.44)}" r="${Math.round(Math.min(w, h) * 0.13)}" fill="none" stroke="${accent}" stroke-width="1.5" stroke-opacity="0.9"/>
  <circle cx="${Math.round(w * 0.5)}" cy="${Math.round(h * 0.44)}" r="${Math.round(Math.min(w, h) * 0.045)}" fill="#eef0f6" fill-opacity="0.92"/>
  ${study ? `<g transform="translate(${w * 0.16} ${h * 0.2})">${study}</g>` : ""}
  <text x="48" y="60" fill="#b4bac8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" letter-spacing="0.8">${badge}</text>
  <text x="${w - 110}" y="60" fill="#8c93a6" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12">${ratio}</text>
  <text x="48" y="${h - 80}" fill="#eef0f6" font-family="system-ui, sans-serif" font-size="22" font-weight="500">${safeTitle}</text>
  <text x="48" y="${h - 48}" fill="#8c93a6" font-family="system-ui, sans-serif" font-size="13">${safeSub}</text>
</svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
