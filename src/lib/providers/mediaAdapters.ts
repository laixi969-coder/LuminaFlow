import { startModel, modelState, bindJob, recordSeconds, recordUsage } from "@/lib/operations/meter";
import crypto from "node:crypto";
import { FormData, Headers as UpstreamHeaders, fetch as fetchUpstream, type RequestInit as UpstreamRequestInit } from "undici";
import { checkAddress, publicConnection, localConnection, ProviderPolicyError } from "./addresses";
export { ProviderPolicyError };
import type {
  ExternalPollRef,
  ImageProviderProtocol,
  VideoProviderProtocol,
} from "@/types/studio";
import { DEFAULT_COMFYUI_WORKFLOW } from "@/data/models";

export interface MediaAdapterResult {
  status: "succeeded" | "running";
  providerMode: "live";
  providerLabel: string;
  outputUrl?: string;
  outputs?: string[];
  outputMediaType: "image" | "video";
  note: string;
  externalPoll?: ExternalPollRef;
}

const metadataHosts = new Set(["metadata.google.internal", "metadata.goog"]);

export interface SafeUrlOptions {
  privateBase?: URL;
  maxResponseBytes?: number;
  allowedHostSuffixes?: string[];
  expectedOrigin?: string;
  expectedPath?: string;
  expectedSearch?: string;
}

type ProviderChannel = "llm" | "image" | "video" | "comfy";

export function cloudMediaUrlOptions(base: string, protocol: "kling" | "jimeng" | "fal"): SafeUrlOptions {
  const options = { expectedOrigin: base, allowedHostSuffixes: protocol === "fal" ? ["fal.run", "fal.ai"] : undefined };
  const url = assertSafeUrl(base, options);
  if (url.protocol !== "https:" || url.search || url.hash) throw new ProviderPolicyError("请填写云端通道的 HTTPS 基础地址");
  return options;
}

export function providerFailureMessage(label: string, status: number) {
  const hint = status === 401 || status === 403 ? "，请检查通道凭证和权限" : status === 429 ? "，请检查供应商配额或稍后重试" : "";
  return `${label}（HTTP ${status}）${hint}`;
}

/** Private connections are granted to complete server-configured bases and the two local presets. */
export function providerUrlOptions(channel: ProviderChannel, raw: string): SafeUrlOptions {
  if (!URL.canParse(raw)) throw new ProviderPolicyError("无效的通道基础地址");
  const base = new URL(raw);
  if (base.hash || (base.search && channel !== "video")) throw new ProviderPolicyError("通道基础地址格式无效");
  const path = base.pathname.replace(/\/+$/, "");
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname);
  const localPreset = loopback && base.protocol === "http:" && !base.search && (
    (channel === "llm" && base.port === "11434" && path === "/v1") ||
    (channel === "comfy" && base.port === "8188" && path === "")
  );
  const configured = {
    llm: process.env.LLM_BASE_URL,
    image: process.env.IMAGE_API_BASE_URL,
    video: process.env.VIDEO_API_BASE_URL,
    comfy: process.env.COMFYUI_BASE_URL,
  }[channel]?.trim();
  const trusted = localPreset || (configured && URL.canParse(configured) &&
    new URL(configured).href.replace(/\/+$/, "") === base.href.replace(/\/+$/, ""));
  if (!trusted && base.protocol !== "https:") throw new ProviderPolicyError("自定义通道需要 HTTPS，私网服务请在服务端配置完整地址");
  const opts = { expectedOrigin: base.origin, privateBase: trusted ? base : undefined };
  assertSafeUrl(raw, opts);
  return opts;
}

/**
 * SSRF & protocol guard for outbound server-side fetches.
 */
export function assertSafeUrl(
  rawUrl: string,
  options: SafeUrlOptions = {}
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ProviderPolicyError("无效的目标 URL");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new ProviderPolicyError(`不允许的协议: ${parsed.protocol}`);
  }

  if (parsed.username || parsed.password) {
    throw new ProviderPolicyError("目标 URL 不允许包含内嵌凭证");
  }

  const rawHost = parsed.hostname.toLowerCase().replace(/\.$/, "");
  const host =
    rawHost.startsWith("[") && rawHost.endsWith("]") ? rawHost.slice(1, -1) : rawHost;

  if (options.privateBase) {
    const base = options.privateBase;
    const path = base.pathname.replace(/\/+$/, "");
    if (parsed.origin !== base.origin || (parsed.pathname !== path && !parsed.pathname.startsWith(path + "/"))) {
      throw new ProviderPolicyError("目标超出服务端配置的通道范围");
    }
  }
  checkAddress(host, Boolean(options.privateBase));
  if (metadataHosts.has(host)) throw new ProviderPolicyError("禁止访问云元数据地址");
  if ((host === "localhost" || host.endsWith(".localhost")) && !options.privateBase) {
    throw new ProviderPolicyError("当前通道不允许访问本地回环地址");
  }

  if (options.allowedHostSuffixes && options.allowedHostSuffixes.length > 0) {
    if (parsed.protocol !== "https:") {
      throw new ProviderPolicyError("远程 API 轮询 URL 必须使用 HTTPS");
    }
    const matched = options.allowedHostSuffixes.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
    if (!matched) {
      throw new ProviderPolicyError(`轮询域名不在允许白名单内: ${host}`);
    }
  }

  if (options.expectedOrigin) {
    const expected = new URL(options.expectedOrigin);
    if (parsed.origin !== expected.origin) {
      throw new ProviderPolicyError(`轮询地址与配置的端点域不一致: ${parsed.origin}`);
    }
  }

  if (options.expectedPath && (parsed.pathname !== options.expectedPath || parsed.search !== (options.expectedSearch ?? "") || parsed.hash))
    throw new ProviderPolicyError("轮询地址与当前任务不一致");

  return parsed;
}

// Only inference submissions use this entry point. Polls and media transfers are not submissions.
export function fetchModel(url: string, init: UpstreamRequestInit, timeoutMs: number, options: SafeUrlOptions, actualModel?: string) {
  return fetchWithTimeout(url, init, timeoutMs, options, { actualModel });
}

export async function fetchWithTimeout(
  url: string,
  init: UpstreamRequestInit = {},
  timeoutMs = 30000,
  safeUrlOptions?: SafeUrlOptions,
  submission?: { actualModel?: string }
): Promise<Response> {
  const maxRedirects = 3;
  let currentUrl = url;
  const deadline = Date.now() + timeoutMs;

  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const target = assertSafeUrl(currentUrl, safeUrlOptions);
      if (target.protocol !== "https:" && !safeUrlOptions?.privateBase && new UpstreamHeaders(init.headers).has("authorization"))
        throw new ProviderPolicyError("带有凭证的远程请求需要 HTTPS");
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) throw new DOMException("Timeout", "TimeoutError");
      const request = {
        ...init,
        dispatcher: safeUrlOptions?.privateBase ? localConnection : publicConnection,
        redirect: "manual" as const,
        signal: AbortSignal.timeout(remainingMs),
      };
      if (submission && hop === 0) startModel(submission.actualModel);
      const res = await fetchUpstream(currentUrl, request);

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        await res.body?.cancel();
        if (!location) throw new Error("上游返回了缺少目标地址的重定向");
        if (hop === maxRedirects) {
          throw new Error("上游重定向次数过多");
        }
        const nextUrl = new URL(location, currentUrl).toString();
        assertSafeUrl(nextUrl, safeUrlOptions);
        // Prevent forwarding Authorization headers across origins on redirect
        if (new URL(nextUrl).origin !== new URL(currentUrl).origin) {
          throw new ProviderPolicyError("安全策略阻止跨源重定向携带请求凭证");
        }
        currentUrl = nextUrl;
        continue;
      }

      if (submission && !res.ok) modelState("failed");
      const responseInit = {status:res.status, statusText:res.statusText, headers:Object.fromEntries(res.headers)};
      if (!res.body) return new Response(null, responseInit);
      const maxBytes = safeUrlOptions?.maxResponseBytes ?? 512 * 1024;
      if (Number(res.headers.get("content-length")) > maxBytes) {
        await res.body.cancel();
        throw new Error("上游响应超过通道大小限制");
      }
      const reader=res.body.getReader();
      const chunks:Uint8Array<ArrayBuffer>[]=[];
      let size=0;
      try {
        for (;;) {
          const next=await reader.read();
          if (next.done) break;
          size+=next.value.byteLength;
          if (size>maxBytes) { await reader.cancel(); throw new Error("上游响应超过通道大小限制"); }
          chunks.push(new Uint8Array(next.value));
        }
      } finally { reader.releaseLock(); }
      return new Response(new Blob(chunks),responseInit);
    }
    throw new Error("上游重定向次数过多");
  } catch (err) {
    if (submission) modelState("unknown");
    if (err instanceof Error && err.name === "TimeoutError") {
      throw new Error(`上游服务请求超时（${Math.round(timeoutMs / 1000)}s）`);
    }
    throw err;
  }
}

/**
 * Generate official Kling AI HS256 JWT from Access Key (AK) & Secret Key (SK).
 * If secretKey is omitted, assumes accessKey is already a Bearer token / proxy key.
 */
export function buildKlingBearerToken(accessKey: string, secretKey?: string): string {
  const ak = accessKey.trim();
  const sk = (secretKey || "").trim();
  if (!sk) return ak;

  const b64url = (input: Buffer | string) =>
    Buffer.from(input)
      .toString("base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");

  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ iss: ak, exp: now + 1800, nbf: now - 5 }));
  const sig = b64url(
    crypto.createHmac("sha256", sk).update(`${header}.${payload}`).digest()
  );
  return `${header}.${payload}.${sig}`;
}

/**
 * Kling official API requires raw base64 WITHOUT `data:image/...;base64,` prefix,
 * or a plain public HTTP(S) image URL.
 */
function normalizeKlingImageInput(imageInput: string): string {
  return imageInput.replace(/^data:image\/[^;]+(?:;[^;,]+)*;base64,/i, "").trim();
}

export async function referenceBlob(url: string, options: SafeUrlOptions = {}): Promise<Blob> {
  const maxBytes = 9 * 1024 * 1024;
  const imageType = /^image\/(png|jpeg|webp)$/;
  if (url.startsWith("data:")) {
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url);
    if (!match || match[2].length > maxBytes * 4 / 3) throw new Error("参考图需要 9 MB 以内的 PNG、JPEG 或 WebP");
    return new Blob([new Uint8Array(Buffer.from(match[2], "base64"))], { type: match[1] });
  }
  const response = await fetchWithTimeout(url, {}, 30000, { ...options, maxResponseBytes: maxBytes });
  const blob = await response.blob();
  if (!response.ok || !imageType.test(blob.type)) throw new Error("无法读取参考图，请上传 PNG、JPEG 或 WebP");
  return blob;
}

function mapAspectToDimensions(aspectRatio: string): {
  width: number;
  height: number;
  falSize: string;
  openaiSize: string;
} {
  switch (aspectRatio) {
    case "4:3":
      return { width: 1152, height: 864, falSize: "landscape_4_3", openaiSize: "1536x1024" };
    case "16:9":
      return { width: 1344, height: 768, falSize: "landscape_16_9", openaiSize: "1536x1024" };
    case "9:16":
      return { width: 768, height: 1344, falSize: "portrait_16_9", openaiSize: "1024x1536" };
    case "3:4":
      return { width: 896, height: 1152, falSize: "portrait_4_3", openaiSize: "1024x1536" };
    case "1:1":
    default:
      return { width: 1024, height: 1024, falSize: "square_hd", openaiSize: "1024x1024" };
  }
}

export class ProviderTaskFailedError extends Error {}

function taskFailed(message: string): never {
  modelState("failed");
  throw new ProviderTaskFailedError(message);
}

function mediaFiles(values: unknown[]) {
  const outputs = values.filter((value): value is string => typeof value === "string" && !!value.trim());
  if (!outputs.length) throw new Error("生成通道未返回可读取的媒体文件");
  return { outputUrl: outputs[0], outputs };
}

async function pollSubmittedTask(
  pending: MediaAdapterResult,
  attempts: number,
  intervalMs: number,
  poll: () => Promise<MediaAdapterResult>,
): Promise<MediaAdapterResult> {
  for (let i = 0; i < attempts; i++) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    try {
      const result = await poll();
      if (result.status === "succeeded") return result;
    } catch (error) {
      if (error instanceof ProviderPolicyError || error instanceof ProviderTaskFailedError) throw error;
      // Submission already succeeded. Give the caller the receipt so it can resume this job.
      return { ...pending, note: "任务已提交，暂时无法查询进度，可在生成任务中继续查询。" };
    }
  }
  return pending;
}

export function sanitizeSafeId(id: string, label: string): string {
  const clean = typeof id === "string" ? id.trim() : "";
  if (!/^[a-zA-Z0-9._-]{1,128}$/.test(clean) || clean === "." || clean.includes("..")) {
    throw new ProviderPolicyError(`非法的 ${label}`);
  }
  return clean;
}

/**
 * Recursively substitutes placeholder tokens inside a parsed ComfyUI workflow object
 * without risking JSON syntax corruption from newlines or quotes in prompts.
 */
function substituteComfyTokens(
  value: unknown,
  tokens: { prompt: string; seed: number; width: number; height: number; promptBytes: number; remainingBytes: number }
): { value: unknown; replacedPrompt: boolean } {
  if (typeof value === "string") {
    if (value === "{{SEED}}") return { value: tokens.seed, replacedPrompt: false };
    if (value === "{{WIDTH}}") return { value: tokens.width, replacedPrompt: false };
    if (value === "{{HEIGHT}}") return { value: tokens.height, replacedPrompt: false };
    if (value.includes("{{PROMPT}}")) {
      const parts = value.split("{{PROMPT}}");
      tokens.remainingBytes -= (parts.length - 1) * Math.max(0, tokens.promptBytes - "{{PROMPT}}".length);
      if (tokens.remainingBytes < 0) throw new ProviderPolicyError("ComfyUI 工作流展开后过大");
      return {
        value: parts.join(tokens.prompt),
        replacedPrompt: true,
      };
    }
    return { value, replacedPrompt: false };
  }
  if (Array.isArray(value)) {
    let replacedPrompt = false;
    const next = value.map((item) => {
      const res = substituteComfyTokens(item, tokens);
      if (res.replacedPrompt) replacedPrompt = true;
      return res.value;
    });
    return { value: next, replacedPrompt };
  }
  if (value && typeof value === "object") {
    let replacedPrompt = false;
    const out: Record<string, unknown> = Object.create(null);
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const res = substituteComfyTokens(v, tokens);
      if (res.replacedPrompt) replacedPrompt = true;
      out[k] = res.value;
    }
    return { value: out, replacedPrompt };
  }
  return { value, replacedPrompt: false };
}

// =====================================================================
// 1. KLING AI OFFICIAL ADAPTER (可灵官方 API — JWT HS256 + 异步轮询)
// =====================================================================
export async function runKlingAdapter(params: {
  kind: "image" | "video";
  baseUrl: string;
  accessKey: string;
  secretKey?: string;
  model: string;
  prompt: string;
  aspectRatio: string;
  duration?: string;
  mode?: "std" | "pro";
  referenceImageUrl?: string;
  count?: number;
}): Promise<MediaAdapterResult> {
  const base = (params.baseUrl || "https://api-singapore.klingai.com").replace(/\/+$/, "");
  const options = cloudMediaUrlOptions(base, "kling");
  const token = buildKlingBearerToken(params.accessKey, params.secretKey);
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  const isI2V = params.kind === "video" && Boolean(params.referenceImageUrl);
  const videoMode = isI2V ? "image2video" : "text2video";
  const endpoint = klingEndpoint(base, params.kind, videoMode);

  const klingImage = params.referenceImageUrl
    ? normalizeKlingImageInput(params.referenceImageUrl)
    : undefined;

  const body =
    params.kind === "image"
      ? {
          model_name: params.model || "kling-v2-1",
          prompt: params.prompt,
          aspect_ratio: params.aspectRatio || "3:4",
          n: Math.min(Math.max(params.count || 1, 1), 4),
          ...(klingImage ? { image: klingImage } : {}),
        }
      : isI2V
        ? {
            model_name: params.model || "kling-v2-6",
            image: klingImage,
            prompt: params.prompt,
            mode: params.mode || "std",
            duration: (params.duration || "5").replace(/s$/i, ""),
            cfg_scale: 0.5,
          }
        : {
            model_name: params.model || "kling-v2-6",
            prompt: params.prompt,
            mode: params.mode || "std",
            duration: (params.duration || "5").replace(/s$/i, ""),
            aspect_ratio: params.aspectRatio || "16:9",
            cfg_scale: 0.5,
          };

  const submitRes = await fetchModel(
    endpoint,
    { method: "POST", headers, body: JSON.stringify(body) },
    30000,
    options
  );
  if (!submitRes.ok) {

    throw new Error(providerFailureMessage("可灵 Kling 提交失败", submitRes.status));
  }
  const submitJson = await submitRes.json();
  const rawTaskId: string = submitJson?.data?.task_id || submitJson?.task_id || "";
  if (!rawTaskId) {
    throw new Error("可灵 Kling 未返回 task_id");
  }
  const taskId = sanitizeSafeId(rawTaskId, "Kling task_id");
  bindJob(base, params.accessKey, params.kind, taskId);
  const pollUrl = `${endpoint}/${taskId}`;

  const pending: MediaAdapterResult = {
    status: "running",
    providerMode: "live",
    providerLabel: `Kling · ${params.model}`,
    outputMediaType: params.kind,
    note: `可灵任务已提交（ID: ${taskId}），云端渲染中，系统将自动轮询成片`,
    externalPoll: {
      protocol: "kling",
      taskId,
      statusUrl: pollUrl,
      baseUrl: base,
      kind: params.kind,
      videoMode,
    },
  };
  return pollSubmittedTask(pending, params.kind === "image" ? 6 : 2, 2000, () =>
    pollKlingTask({
      baseUrl: base,
      taskId,
      videoMode,
      accessKey: params.accessKey,
      secretKey: params.secretKey,
      kind: params.kind,
    })
  );
}

function klingEndpoint(base: string, kind: "image" | "video", videoMode?: string) {
  return base + (kind === "image" ? "/v1/images/generations" :
    videoMode === "image2video" ? "/v1/videos/image2video" : "/v1/videos/text2video");
}

export async function pollKlingTask(params: {
  baseUrl: string;
  taskId: string;
  statusUrl?: string;
  videoMode?: string;
  accessKey: string;
  secretKey?: string;
  kind: "image" | "video";
}): Promise<MediaAdapterResult> {
  const taskId = sanitizeSafeId(params.taskId, "Kling task_id");
  // Older video tasks may carry the generated status URL without a separate mode.
  const imageToVideo = klingEndpoint(params.baseUrl, "video", "image2video") + "/" + taskId;
  const videoMode = params.videoMode ?? (params.statusUrl === imageToVideo ? "image2video" : "text2video");
  const pollUrl = klingEndpoint(params.baseUrl, params.kind, videoMode) + "/" + taskId;
  const safeOpts = { expectedOrigin: params.baseUrl, expectedPath: new URL(pollUrl).pathname };
  if (params.statusUrl !== undefined) assertSafeUrl(params.statusUrl, safeOpts);
  const token = buildKlingBearerToken(params.accessKey, params.secretKey);
  const res = await fetchWithTimeout(
    pollUrl,
    { headers: { Authorization: `Bearer ${token}` } },
    20000,
    safeOpts
  );
  if (!res.ok) {
    throw new Error(`可灵状态查询失败 (${res.status})`);
  }
  const json = await res.json();
  const taskStatus = json?.data?.task_status || json?.task_status;
  if (taskStatus === "failed") {
    taskFailed("可灵任务失败，请在供应商任务记录中查看详情");
  }
  if (taskStatus === "succeed" || taskStatus === "succeeded") {
    const result = json?.data?.task_result;
    if (params.kind === "image") {
      const urls = (result?.images || []).map((img: { url?: string }) => img?.url);
      return {
        status: "succeeded",
        providerMode: "live",
        providerLabel: "Kling 官方",
        ...mediaFiles(urls),
        outputMediaType: "image",
        note: "可灵 Kling 图像渲染完成",
      };
    }
    recordSeconds(result?.videos?.[0]?.duration);
    const videoUrl: string | undefined = result?.videos?.[0]?.url;
    return {
      status: "succeeded",
      providerMode: "live",
      providerLabel: "Kling 官方",
      ...mediaFiles([videoUrl]),
      outputMediaType: "video",
      note: "可灵 Kling 视频渲染完成",
    };
  }
  return {
    status: "running",
    providerMode: "live",
    providerLabel: "Kling 官方",
    outputMediaType: params.kind,
    note: `可灵渲染中（状态：${taskStatus || "processing"}）`,
  };
}

// =====================================================================
// 2. JIMENG / VOLCENGINE ARK ADAPTER (即梦 · 火山方舟 Seedream / Seedance)
// =====================================================================
export async function runJimengAdapter(params: {
  kind: "image" | "video";
  baseUrl: string;
  apiKey: string;
  model: string;
  prompt: string;
  aspectRatio: string;
  referenceImageUrl?: string;
}): Promise<MediaAdapterResult> {
  const base = (params.baseUrl || "https://ark.cn-beijing.volces.com/api/v3").replace(/\/+$/, "");
  const options = cloudMediaUrlOptions(base, "jimeng");
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${params.apiKey}`,
  };

  if (params.kind === "image") {
    const { width, height } = mapAspectToDimensions(params.aspectRatio);
    const res = await fetchModel(
      `${base}/images/generations`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: params.model || "doubao-seedream-5-0-260128",
          prompt: params.prompt,
          size: `${width}x${height}`,
          response_format: "url",
          watermark: false,
          ...(params.referenceImageUrl ? { image: params.referenceImageUrl } : {}),
        }),
      },
      60000,
      options
    );
    if (!res.ok) {

      throw new Error(providerFailureMessage("即梦 Seedream 生图失败", res.status));
    }
    const json = await res.json();
    recordUsage(json.usage);
    const urls = (json?.data || [])
      .map((item: { url?: string; b64_json?: string }) =>
        item.url ? item.url : item.b64_json ? `data:image/png;base64,${item.b64_json}` : ""
      );

    return {
      status: "succeeded",
      providerMode: "live",
      providerLabel: `即梦 · ${params.model}`,
      ...mediaFiles(urls),
      outputMediaType: "image",
      note: `即梦 Seedream（${params.model}）出图完成`,
    };
  }

  const content: Array<Record<string, unknown>> = [
    { type: "text", text: `${params.prompt} --ratio ${params.aspectRatio || "16:9"}` },
  ];
  if (params.referenceImageUrl) {
    content.push({
      type: "image_url",
      image_url: { url: params.referenceImageUrl },
    });
  }

  const submitRes = await fetchModel(
    `${base}/contents/generations/tasks`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: params.model || "doubao-seedance-2-0-260128",
        content,
      }),
    },
    30000,
    options
  );
  if (!submitRes.ok) {

    throw new Error(providerFailureMessage("即梦 Seedance 创建任务失败", submitRes.status));
  }
  const submitJson = await submitRes.json();
  const rawTaskId: string = submitJson?.id || submitJson?.task_id || "";
  if (!rawTaskId) {
    throw new Error("即梦 Seedance 未返回任务 ID");
  }
  const taskId = sanitizeSafeId(rawTaskId, "Jimeng task_id");
  bindJob(base, params.apiKey, "video", taskId);
  const pollUrl = `${base}/contents/generations/tasks/${taskId}`;

  const pending: MediaAdapterResult = {
    status: "running",
    providerMode: "live",
    providerLabel: `即梦 · ${params.model}`,
    outputMediaType: "video",
    note: `即梦 Seedance 任务已入队（ID: ${taskId}），正在自动轮询成片`,
    externalPoll: {
      protocol: "jimeng",
      taskId,
      statusUrl: pollUrl,
      baseUrl: base,
      kind: "video",
    },
  };
  return pollSubmittedTask(pending, 2, 2000, () => pollJimengTask({ baseUrl: base, taskId, apiKey: params.apiKey }));
}

export async function pollJimengTask(params: {
  baseUrl: string;
  taskId: string;
  statusUrl?: string;
  apiKey: string;
}): Promise<MediaAdapterResult> {
  const pollUrl = params.baseUrl + "/contents/generations/tasks/" + sanitizeSafeId(params.taskId, "Jimeng task_id");
  const safeOpts = { expectedOrigin: params.baseUrl, expectedPath: new URL(pollUrl).pathname };
  if (params.statusUrl !== undefined) assertSafeUrl(params.statusUrl, safeOpts);
  const res = await fetchWithTimeout(
    pollUrl,
    { headers: { Authorization: `Bearer ${params.apiKey}` } },
    20000,
    safeOpts
  );
  if (!res.ok) throw new Error(`即梦任务查询失败 (${res.status})`);
  const json = await res.json();
  const st = json?.status;
  if (st === "failed" || st === "cancelled") {
    taskFailed(`即梦任务未完成（${st}）`);
  }
  if (st === "succeeded") {
    recordUsage(json.usage);
    recordSeconds(json.duration);
    const videoUrl = json?.content?.video_url || json?.output?.video_url;
    return {
      status: "succeeded",
      providerMode: "live",
      providerLabel: "即梦 Seedance",
      ...mediaFiles([videoUrl]),
      outputMediaType: "video",
      note: "即梦 Seedance 视频渲染完成",
    };
  }
  return {
    status: "running",
    providerMode: "live",
    providerLabel: "即梦 Seedance",
    outputMediaType: "video",
    note: `即梦 Seedance 渲染中（状态：${st || "running"}）`,
  };
}

// =====================================================================
// 3. FAL.AI QUEUE REST ADAPTER (Authorization: Key {FAL_KEY})
// =====================================================================
export async function runFalAdapter(params: {
  kind: "image" | "video";
  baseUrl: string;
  apiKey: string;
  model: string;
  prompt: string;
  aspectRatio: string;
  duration?: string;
  referenceImageUrl?: string;
  styleReferenceUrl?: string;
  additionalImages?: string[];
  requireReference?: boolean;
  count?: number;
}): Promise<MediaAdapterResult> {
  const base = (params.baseUrl || "https://queue.fal.run").replace(/\/+$/, "");
  const queueOptions = cloudMediaUrlOptions(base, "fal");
  let modelPath = (
    params.model ||
    (params.kind === "image"
      ? "fal-ai/flux-2-pro"
      : "fal-ai/kling-video/v2.6/pro/text-to-video")
  )
    .replace(/^\/+/, "");
  if (!/^[\w-][\w.-]*(?:\/[\w-][\w.-]*)+$/.test(modelPath)) throw new ProviderPolicyError("Fal.ai 模型路径无效");

  if (params.referenceImageUrl) {
    if (["fal-ai/flux-2-pro", "fal-ai/flux-2"].includes(modelPath)) modelPath += "/edit";
    if (params.requireReference && (modelPath.includes("/imagen4/") || modelPath.endsWith("/motion-control") || modelPath === "fal-ai/veo3")) throw new Error("此模型不支持当前同款参考图流程，请切换到 FLUX 图像编辑或 Kling 图生视频模型");
    if (modelPath.endsWith("/text-to-video")) modelPath = modelPath.replace(/text-to-video$/, "image-to-video");
  }
  const { falSize } = mapAspectToDimensions(params.aspectRatio);
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Key ${params.apiKey}`,
  };

  const payload =
    params.kind === "image"
      ? {
          prompt: params.prompt,
          image_size: falSize,
          num_images: Math.min(Math.max(params.count || 1, 1), 4),
          ...(params.referenceImageUrl ? { [modelPath.endsWith("/edit") ? "image_urls" : "image_url"]: modelPath.endsWith("/edit") ? [params.referenceImageUrl, params.styleReferenceUrl,...(params.additionalImages||[])].filter(Boolean) : params.referenceImageUrl } : {}),
        }
      : {
          prompt: params.prompt,
          aspect_ratio: params.aspectRatio || "16:9",
          duration: (params.duration || "5").replace(/s$/i, ""),
          ...(params.referenceImageUrl ? { [modelPath.includes("/kling-video/") ? "start_image_url" : "image_url"]: params.referenceImageUrl } : {}),
        };

  const submitRes = await fetchModel(
    `${base}/${modelPath}`,
    { method: "POST", headers, body: JSON.stringify(payload) },
    30000,
    { ...queueOptions, expectedPath: new URL(base + "/" + modelPath).pathname }, modelPath
  );
  if (!submitRes.ok) {

    throw new Error(providerFailureMessage("Fal.ai 提交失败", submitRes.status));
  }
  const submitJson = await submitRes.json();
  const statusUrl: string = submitJson.status_url;
  const responseUrl: string = submitJson.response_url;
  const requestId = sanitizeSafeId(submitJson.request_id || "", "Fal request_id");

  bindJob(base, params.apiKey, params.kind, requestId);
  if (!statusUrl || !responseUrl) {
    throw new Error("Fal.ai 未返回 status_url / response_url");
  }

  const pending: MediaAdapterResult = {
    status: "running",
    providerMode: "live",
    providerLabel: `Fal.ai · ${modelPath}`,
    outputMediaType: params.kind,
    note: `Fal.ai 队列执行中（Request: ${requestId}），系统将自动拉取结果`,
    externalPoll: {
      protocol: "fal",
      baseUrl: base,
      taskId: requestId,
      statusUrl,
      responseUrl,
      kind: params.kind,
    },
  };
  return pollSubmittedTask(pending, params.kind === "image" ? 10 : 3, 1800, () =>
    pollFalTask({
      baseUrl: base,
      taskId: requestId,
      statusUrl,
      responseUrl,
      apiKey: params.apiKey,
      kind: params.kind,
      modelLabel: modelPath,
    })
  );
}

export async function pollFalTask(params: {
  baseUrl: string;
  taskId: string;
  statusUrl: string;
  responseUrl: string;
  apiKey: string;
  kind: "image" | "video";
  modelLabel?: string;
}): Promise<MediaAdapterResult> {
  const taskId = sanitizeSafeId(params.taskId, "Fal request_id");
  const queueOptions = cloudMediaUrlOptions(params.baseUrl, "fal");
  const result = assertSafeUrl(params.responseUrl, queueOptions);
  const basePath = new URL(params.baseUrl).pathname.replace(/\/+$/, "") + "/";
  const path = result.pathname.startsWith(basePath) ? result.pathname.slice(basePath.length) : "";
  const match = /^(?:[\w-][\w.-]*\/)+requests\/([\w.-]+)$/.exec(path);
  if (!match || match[1] !== taskId || result.search || result.hash)
    throw new ProviderPolicyError("Fal.ai 结果地址与当前任务不一致");
  const status = assertSafeUrl(params.statusUrl, queueOptions);
  const expectedSearch = ["?logs=0", "?logs=1"].includes(status.search) ? status.search : "";
  const statusOptions = { ...queueOptions, expectedPath: result.pathname + "/status", expectedSearch };
  assertSafeUrl(params.statusUrl, statusOptions);

  const headers = { Authorization: `Key ${params.apiKey}` };
  const stRes = await fetchWithTimeout(params.statusUrl, { headers }, 20000, statusOptions);
  if (!stRes.ok) throw new Error(`Fal.ai 状态查询失败 (${stRes.status})`);
  const stJson = await stRes.json();
  if (stJson.status === "FAILED") {
    taskFailed("Fal.ai 任务失败，请在供应商任务记录中查看详情");
  }
  if (stJson.status === "COMPLETED") {
    const finalRes = await fetchWithTimeout(params.responseUrl, { headers }, 25000, { ...queueOptions, expectedPath: result.pathname });
    if (!finalRes.ok) throw new Error(`Fal.ai 拉取结果失败 (${finalRes.status})`);
    const data = await finalRes.json();
    if (params.kind === "image") {
      const urls = (data.images || []).map((x: { url?: string }) => x?.url);
      return {
        status: "succeeded",
        providerMode: "live",
        providerLabel: `Fal.ai · ${params.modelLabel || "Image"}`,
        ...mediaFiles(urls),
        outputMediaType: "image",
        note: "Fal.ai 图像渲染完成",
      };
    }
    recordSeconds(data.video?.duration);
    const videoUrl: string | undefined = data.video?.url || data.url;
    return {
      status: "succeeded",
      providerMode: "live",
      providerLabel: `Fal.ai · ${params.modelLabel || "Video"}`,
      ...mediaFiles([videoUrl]),
      outputMediaType: "video",
      note: "Fal.ai 视频渲染完成",
    };
  }

  return {
    status: "running",
    providerMode: "live",
    providerLabel: `Fal.ai · ${params.modelLabel || "Queue"}`,
    outputMediaType: params.kind,
    note: `Fal.ai 队列状态：${stJson.status || "IN_PROGRESS"}`,
  };
}

// =====================================================================
// 4. COMFYUI LOCAL ADAPTER (http://127.0.0.1:8188 /prompt -> /history -> /view)
// =====================================================================
export async function runComfyUIAdapter(params: {
  kind: "image" | "video";
  baseUrl: string;
  workflowJson?: string;
  referenceImageUrl?: string;
  prompt: string;
  aspectRatio: string;
}): Promise<MediaAdapterResult> {
  const base = (params.baseUrl || "http://127.0.0.1:8188").replace(/\/+$/, "");
  const comfySafeOpts = providerUrlOptions("comfy", base);
  const { width, height } = mapAspectToDimensions(params.aspectRatio);
  const seed = Math.floor(Math.random() * 2147483647);

  const template = (params.workflowJson || "").trim() || DEFAULT_COMFYUI_WORKFLOW;
  const templateBytes = Buffer.byteLength(template);
  if (templateBytes > 2 * 1024 * 1024) throw new ProviderPolicyError("ComfyUI 工作流超过 2 MB");
  const remainingBytes = 8 * 1024 * 1024 - templateBytes;
  const promptBytes = Buffer.byteLength(JSON.stringify(params.prompt)) - 2;
  if (promptBytes > remainingBytes) throw new ProviderPolicyError("ComfyUI 工作流展开后过大");
  let rawGraph: unknown;
  try {
    rawGraph = JSON.parse(template);
  } catch {
    throw new Error("ComfyUI 工作流 JSON 格式无效，请检查「API 配置 → ComfyUI 工作流」");
  }

  const { value: substituted, replacedPrompt } = substituteComfyTokens(rawGraph, {
    prompt: params.prompt,
    seed,
    width,
    height,
    promptBytes,
    remainingBytes,
  });

  const graph = substituted as Record<string, { class_type?: string; inputs?: Record<string, unknown> }>;

  if (params.referenceImageUrl) {
    const loaders = Object.values(graph).filter(n => n.class_type === "LoadImage" && n.inputs);
    const loader = loaders.find(n => n.inputs?.image === "{{REFERENCE_IMAGE}}") ?? (loaders.length === 1 ? loaders[0] : undefined);
    if (!loader?.inputs) throw new Error("参考图需要连接到生成节点的 LoadImage。多个 LoadImage 时，请将参考图输入的 image 设为 {{REFERENCE_IMAGE}}。");
    const reference = params.referenceImageUrl;
    const view = new URL(base + "/view");
    // A previous local output can be read through this ComfyUI instance's view endpoint.
    const source = URL.canParse(reference) && !reference.startsWith("data:") ? new URL(reference) : undefined;
    const viewOptions = source?.origin === view.origin && source.pathname === view.pathname
      ? { ...comfySafeOpts, expectedPath: view.pathname, expectedSearch: source.search }
      : undefined;
    const blob = await referenceBlob(reference, viewOptions);
    const fileName = "remake-" + crypto.randomUUID() + "." + blob.type.split("/")[1];
    const upload = new FormData();
    upload.append("image", blob, fileName);
    const uploaded = await fetchWithTimeout(base + "/upload/image", { method: "POST", body: upload }, 30000, comfySafeOpts);
    if (!uploaded.ok) throw new Error("ComfyUI 未能接收商品参考图");
    const stored = await uploaded.json();
    if (!stored.name) throw new Error("ComfyUI 未返回参考图文件名");
    loader.inputs.image = [stored.subfolder, stored.name].filter(Boolean).join("/");
  }

  // Smart fallback injection when user pasted an exported API JSON without {{PROMPT}} tokens
  if (!replacedPrompt && graph && typeof graph === "object") {
    let injectedPrompt = false;
    for (const node of Object.values(graph)) {
      if (node?.class_type === "CLIPTextEncode" && !injectedPrompt && node.inputs) {
        node.inputs.text = params.prompt;
        injectedPrompt = true;
      }
      if (node?.class_type === "KSampler" && node.inputs && typeof node.inputs.seed === "number") {
        node.inputs.seed = seed;
      }
      if (node?.class_type === "EmptyLatentImage" && node.inputs) {
        node.inputs.width = width;
        node.inputs.height = height;
      }
    }
  }

  const submitRes = await fetchModel(
    `${base}/prompt`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: graph, client_id: `luminaflow-${Date.now()}` }),
    },
    20000,
    comfySafeOpts
  );
  if (!submitRes.ok) {

    throw new Error(providerFailureMessage("本地 ComfyUI 提交失败", submitRes.status));
  }
  const submitJson = await submitRes.json();
  const promptId = sanitizeSafeId(String(submitJson.prompt_id || ""), "ComfyUI prompt_id");

  bindJob(base, "", params.kind, promptId);
  const pending: MediaAdapterResult = {
    status: "running",
    providerMode: "live",
    providerLabel: "ComfyUI 本地",
    outputMediaType: params.kind,
    note: `ComfyUI 任务已入队（prompt_id: ${promptId}），本地 GPU 渲染中`,
    externalPoll: {
      protocol: "comfyui",
      taskId: promptId,
      baseUrl: base,
      kind: params.kind,
      inlineOutput: Boolean(params.referenceImageUrl),
    },
  };
  return pollSubmittedTask(pending, 12, 1500, () =>
    pollComfyUITask({ baseUrl: base, promptId, kind: params.kind, inlineOutput: !!params.referenceImageUrl })
  );
}

export async function pollComfyUITask(params: {
  baseUrl: string;
  promptId: string;
  inlineOutput?: boolean;
  kind: "image" | "video";
}): Promise<MediaAdapterResult> {
  const base = params.baseUrl.replace(/\/+$/, "");
  const comfySafeOpts = providerUrlOptions("comfy", base);
  const safeId = sanitizeSafeId(params.promptId, "ComfyUI prompt_id");

  const res = await fetchWithTimeout(`${base}/history/${safeId}`, {}, 15000, comfySafeOpts);
  if (!res.ok) throw new Error(`ComfyUI /history 查询失败 (${res.status})`);
  const history = await res.json();
  const entry = history?.[safeId];
  if (!entry) {
    return {
      status: "running",
      providerMode: "live",
      providerLabel: "ComfyUI 本地",
      outputMediaType: params.kind,
      note: "ComfyUI 本地队列计算中",
    };
  }

  const urls: string[] = [];
  if (entry.status?.status_str === "error") {
    taskFailed("ComfyUI 工作流执行失败，请查看本地队列日志");
  }
  for (const nodeOut of Object.values(entry.outputs || {}) as Array<{
    images?: Array<{ filename: string; subfolder?: string; type?: string }>;
    gifs?: Array<{ filename: string; subfolder?: string; type?: string }>;
    videos?: Array<{ filename: string; subfolder?: string; type?: string }>;
  }>) {
    const list = [...(nodeOut.images || []), ...(nodeOut.gifs || []), ...(nodeOut.videos || [])];
    for (const file of list) {
      const matches = params.kind === "video" ? /\.(mp4|webm|mov)$/i : /\.(png|jpe?g|webp)$/i;
      if (!matches.test(file.filename)) continue;
      const qs = new URLSearchParams({
        filename: file.filename,
        subfolder: file.subfolder || "",
        type: file.type || "output",
      });
      urls.push(`${base}/view?${qs.toString()}`);
    }
  }

  if (entry.status?.completed && !urls.length) taskFailed("ComfyUI 工作流没有输出所需的" + (params.kind === "image" ? "图片" : "视频"));
  if (urls.length > 0) {
    if (params.inlineOutput) {
      const media = await fetchWithTimeout(urls[0], {}, 30000, { ...comfySafeOpts, maxResponseBytes:params.kind==="image"?9*1024*1024:32*1024*1024 });
      if (!media.ok) throw new Error("读取 ComfyUI 成品失败");
      const ext = new URL(urls[0]).searchParams.get("filename")?.split(".").at(-1)?.toLowerCase();
      const mime = params.kind==="video" ? ext==="webm"?"video/webm":ext==="mov"?"video/quicktime":"video/mp4" : ext==="webp"?"image/webp":ext==="png"?"image/png":"image/jpeg";
      urls[0] = "data:"+mime+";base64," + Buffer.from(await media.arrayBuffer()).toString("base64");
    }
    return {
      status: "succeeded",
      providerMode: "live",
      providerLabel: "ComfyUI 本地",
      outputUrl: urls[0],
      outputs: urls,
      outputMediaType: params.kind,
      note: "本地 ComfyUI 工作流渲染完成",
    };
  }

  return {
    status: "running",
    providerMode: "live",
    providerLabel: "ComfyUI 本地",
    outputMediaType: params.kind,
    note: "ComfyUI 渲染中",
  };
}

export function isMediaProtocolConfigured(params: {
  protocol: ImageProviderProtocol | VideoProviderProtocol;
  apiKey?: string;
  baseUrl?: string;
  comfyBaseUrl?: string;
}): boolean {
  if (params.protocol === "comfyui") {
    return Boolean((params.comfyBaseUrl || params.baseUrl || "").trim());
  }
  if (params.protocol === "custom-http") {
    return Boolean(params.apiKey?.trim() && params.baseUrl?.trim());
  }
  return Boolean(params.apiKey?.trim());
}
