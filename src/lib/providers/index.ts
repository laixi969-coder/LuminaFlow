import type {
  ApiProviderConfig,
  ImageProviderProtocol,
  VideoProviderProtocol,
} from "@/types/studio";
import { isMediaProtocolConfigured } from "./mediaAdapters";
import { defaultBaseUrlForProtocol } from "@/data/models";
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
  const llmApiKey = (clientConfig?.llmApiKey || process.env.LLM_API_KEY || "").trim();
  const llmBaseUrl = (
    clientConfig?.llmBaseUrl ||
    process.env.LLM_BASE_URL ||
    "https://generativelanguage.googleapis.com/v1beta/openai"
  )
    .trim()
    .replace(/\/+$/, "");
  const llmModel = (
    clientConfig?.llmModel ||
    process.env.LLM_MODEL ||
    "gemini-2.5-flash"
  ).trim();

  const imageProtocol: ImageProviderProtocol =
    clientConfig?.imageProtocol ||
    (process.env.IMAGE_PROTOCOL as ImageProviderProtocol) ||
    "fal";
  const imageApiKey = (clientConfig?.imageApiKey || process.env.IMAGE_API_KEY || "").trim();
  const imageSecretKey = (
    clientConfig?.imageSecretKey ||
    process.env.IMAGE_SECRET_KEY ||
    ""
  ).trim();
  const imageBaseUrl = (
    clientConfig?.imageBaseUrl ||
    process.env.IMAGE_API_BASE_URL ||
    defaultBaseUrlForProtocol(imageProtocol)
  )
    .trim()
    .replace(/\/+$/, "");
  const imageModel = (
    clientConfig?.imageModel ||
    process.env.IMAGE_MODEL ||
    "fal-ai/flux-2-pro"
  ).trim();

  const videoProtocol: VideoProviderProtocol =
    clientConfig?.videoProtocol ||
    (process.env.VIDEO_PROTOCOL as VideoProviderProtocol) ||
    "kling";
  const videoApiKey = (clientConfig?.videoApiKey || process.env.VIDEO_API_KEY || "").trim();
  const videoSecretKey = (
    clientConfig?.videoSecretKey ||
    process.env.VIDEO_SECRET_KEY ||
    ""
  ).trim();
  const videoBaseUrl = (
    clientConfig?.videoBaseUrl ||
    process.env.VIDEO_API_BASE_URL ||
    defaultBaseUrlForProtocol(videoProtocol)
  )
    .trim()
    .replace(/\/+$/, "");
  const videoModel = (
    clientConfig?.videoModel ||
    process.env.VIDEO_MODEL ||
    "kling-v2-6"
  ).trim();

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
}): string {
  const ratio = params.aspectRatio || "3:4";
  const [w, h] =
    ratio === "16:9"
      ? [960, 540]
      : ratio === "9:16"
        ? [540, 960]
        : ratio === "1:1"
          ? [768, 768]
          : [720, 960];

  const accent = params.accentHex || "#3b82f6";
  const safeTitle = escapeXml(params.title.slice(0, 32));
  const safeSub = escapeXml(params.subtitle.slice(0, 74));
  const badge = escapeXml(params.badge || "DEMO VIEWFINDER");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="100%" height="100%" fill="#111214"/>
  <g opacity="0.16" stroke="#ededed" stroke-width="1">
    <line x1="0" y1="${Math.round(h * 0.333)}" x2="${w}" y2="${Math.round(h * 0.333)}"/>
    <line x1="0" y1="${Math.round(h * 0.666)}" x2="${w}" y2="${Math.round(h * 0.666)}"/>
    <line x1="${Math.round(w * 0.333)}" y1="0" x2="${Math.round(w * 0.333)}" y2="${h}"/>
    <line x1="${Math.round(w * 0.666)}" y1="0" x2="${Math.round(w * 0.666)}" y2="${h}"/>
  </g>
  <g stroke="#ededed" stroke-opacity="0.45" stroke-width="1.5" fill="none">
    <path d="M 32 56 L 32 32 L 56 32"/>
    <path d="M ${w - 56} 32 L ${w - 32} 32 L ${w - 32} 56"/>
    <path d="M 32 ${h - 56} L 32 ${h - 32} L 56 ${h - 32}"/>
    <path d="M ${w - 56} ${h - 32} L ${w - 32} ${h - 32} L ${w - 32} ${h - 56}"/>
  </g>
  <rect x="${Math.round(w * 0.16)}" y="${Math.round(h * 0.2)}" width="${Math.round(w * 0.68)}" height="${Math.round(h * 0.48)}" rx="16" fill="#191a1d" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
  <circle cx="${Math.round(w * 0.5)}" cy="${Math.round(h * 0.44)}" r="${Math.round(Math.min(w, h) * 0.13)}" fill="none" stroke="${accent}" stroke-width="1.5" stroke-opacity="0.85"/>
  <circle cx="${Math.round(w * 0.5)}" cy="${Math.round(h * 0.44)}" r="${Math.round(Math.min(w, h) * 0.045)}" fill="#ededed" fill-opacity="0.9"/>
  <text x="48" y="60" fill="#a1a1a6" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" letter-spacing="0.8">${badge}</text>
  <text x="${w - 110}" y="60" fill="#85858b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12">${ratio}</text>
  <text x="48" y="${h - 80}" fill="#ededed" font-family="system-ui, sans-serif" font-size="22" font-weight="500">${safeTitle}</text>
  <text x="48" y="${h - 48}" fill="#85858b" font-family="system-ui, sans-serif" font-size="13">${safeSub}</text>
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
