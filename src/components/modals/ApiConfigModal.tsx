"use client";

import React, { useState } from "react";
import { Check, Loader2, PlugZap, RotateCcw, X } from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";
import { operationHeaders } from "@/lib/operations/activity";
import {
  DEFAULT_COMFYUI_WORKFLOW,
  defaultBaseUrlForProtocol,
  LATEST_IMAGE_MODELS,
  LATEST_LLM_MODELS,
  LATEST_VIDEO_MODELS,
} from "@/data/models";
import type { ImageProviderProtocol, VideoProviderProtocol } from "@/types/studio";

type ConfigTab = "llm" | "image" | "video" | "comfyui";

const LLM_PRESETS = [
  {
    name: "Google Gemini",
    llmBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    llmModel: "gemini-2.5-flash",
  },
  {
    name: "OpenAI",
    llmBaseUrl: "https://api.openai.com/v1",
    llmModel: "gpt-5.4-mini",
  },
  {
    name: "DeepSeek",
    llmBaseUrl: "https://api.deepseek.com/v1",
    llmModel: "deepseek-chat",
  },
  {
    name: "阿里云百炼 Qwen3",
    llmBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    llmModel: "qwen3-max",
  },
  {
    name: "硅基流动",
    llmBaseUrl: "https://api.siliconflow.cn/v1",
    llmModel: "Qwen/Qwen2.5-72B-Instruct",
  },
  {
    name: "OpenRouter",
    llmBaseUrl: "https://openrouter.ai/api/v1",
    llmModel: "anthropic/claude-sonnet-4-6",
  },
  {
    name: "Ollama 本地",
    llmBaseUrl: "http://127.0.0.1:11434/v1",
    llmModel: "qwen3:14b",
    llmApiKey: "ollama-local",
  },
];

const IMAGE_PROTOCOLS: Array<{ id: ImageProviderProtocol; label: string; desc: string; defaultModel: string }> = [
  { id: "fal", label: "Fal.ai", desc: "FLUX.2 Pro / Imagen 4 队列", defaultModel: "fal-ai/flux-2-pro" },
  { id: "jimeng", label: "即梦 (火山方舟)", desc: "Seedream 5.0 / 4.0", defaultModel: "doubao-seedream-5-0-260128" },
  { id: "kling", label: "可灵 Kling", desc: "官方 AK/SK JWT", defaultModel: "kling-v2-1" },
  { id: "comfyui", label: "ComfyUI 本地", desc: "127.0.0.1:8188", defaultModel: "comfyui-workflow" },
  { id: "openai-compat", label: "OpenAI / 硅基流动", desc: "/images/generations", defaultModel: "gpt-image-1.5" },
];

const VIDEO_PROTOCOLS: Array<{ id: VideoProviderProtocol; label: string; desc: string; defaultModel: string }> = [
  { id: "kling", label: "可灵 Kling 官方", desc: "V2.6 / V2.5 Turbo · HS256 JWT", defaultModel: "kling-v2-6" },
  { id: "jimeng", label: "即梦 Seedance", desc: "火山方舟 v3 异步任务", defaultModel: "doubao-seedance-2-0-260128" },
  { id: "fal", label: "Fal.ai 队列", desc: "Kling V3 / Veo 3 / Wan 2.2", defaultModel: "fal-ai/kling-video/v2.6/pro/text-to-video" },
  { id: "comfyui", label: "ComfyUI 本地", desc: "本地视频工作流", defaultModel: "comfyui-video-workflow" },
  { id: "custom-http", label: "自定义中转", desc: "通用 HTTP POST", defaultModel: "custom-video" },
];

export function ApiConfigModal() {
  const { apiModalOpen, setApiModalOpen, apiConfig, updateApiConfig } = useStudioStore();
  const [activeTab, setActiveTab] = useState<ConfigTab>("llm");
  const [savedFlash, setSavedFlash] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (!apiModalOpen) return null;

  const handleSave = () => {
    setSavedFlash(true);
    setTimeout(() => {
      setSavedFlash(false);
      setApiModalOpen(false);
    }, 350);
  };

  const handleTest = async (target: ConfigTab) => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/test-connection", {
        method: "POST",
        headers: operationHeaders(useStudioStore.getState().activeTeamId),
        body: JSON.stringify({ target, apiConfig }),
      });
      const data = await res.json();
      setTestResult({ ok: Boolean(data.ok), message: data.message || "测试完成" });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "测试请求失败",
      });
    } finally {
      setTesting(false);
    }
  };

  const filteredImageModels = LATEST_IMAGE_MODELS.filter(
    (m) => !m.protocol || m.protocol === apiConfig.imageProtocol
  );
  const filteredVideoModels = LATEST_VIDEO_MODELS.filter(
    (m) => !m.protocol || m.protocol === apiConfig.videoProtocol
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <div>
            <h2 className="text-base font-medium text-[var(--ink-1)]">API 适配层配置</h2>
            <p className="mt-0.5 text-xs text-[var(--ink-3)]">
              已内置可灵 Kling、即梦火山方舟、Fal.ai、本地 ComfyUI 与 OpenAI 兼容协议，配置后即时生效
            </p>
          </div>
          <button
            onClick={() => setApiModalOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-3)] transition-colors duration-150 hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-1 border-b border-[var(--border)] bg-[var(--page)] px-6 py-2">
          {(
            [
              { id: "llm", label: "1. LLM 编排", live: Boolean(apiConfig.llmApiKey) },
              {
                id: "image",
                label: "2. 图像生成",
                live: Boolean(apiConfig.imageApiKey || apiConfig.imageProtocol === "comfyui"),
              },
              {
                id: "video",
                label: "3. 视频生成",
                live: Boolean(apiConfig.videoApiKey || apiConfig.videoProtocol === "comfyui"),
              },
              { id: "comfyui", label: "4. ComfyUI 工作流", live: Boolean(apiConfig.comfyBaseUrl) },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setActiveTab(t.id);
                setTestResult(null);
              }}
              className={`flex h-8 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors duration-150 ${
                activeTab === t.id
                  ? "bg-[var(--panel-3)] text-[var(--ink-1)]"
                  : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  t.live ? "bg-[var(--up)]" : "bg-[var(--ink-3)]/40"
                }`}
              />
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {testResult && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                testResult.ok
                  ? "border-[var(--up)]/30 bg-[var(--up)]/10 text-[var(--up)]"
                  : "border-[var(--down)]/30 bg-[var(--down)]/10 text-[var(--down)]"
              }`}
            >
              {testResult.message}
            </div>
          )}

          {/* TAB 1: LLM */}
          {activeTab === "llm" && (
            <div className="space-y-4">
              <div>
                <div className="mb-2 text-xs text-[var(--ink-3)]">快速填入厂商端点</div>
                <div className="flex flex-wrap gap-1.5">
                  {LLM_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      onClick={() => updateApiConfig(p)}
                      className="rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 py-1.5 text-xs text-[var(--ink-2)] transition-colors duration-150 hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-xs text-[var(--ink-2)]">Base URL</span>
                  <input
                    value={apiConfig.llmBaseUrl}
                    onChange={(e) => updateApiConfig({ llmBaseUrl: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-[var(--ink-2)]">模型 ID（可手填或下方快捷选）</span>
                  <input
                    value={apiConfig.llmModel}
                    onChange={(e) => updateApiConfig({ llmModel: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs text-[var(--ink-2)]">API Key（仅保存在本地浏览器）</span>
                <input
                  type="password"
                  value={apiConfig.llmApiKey}
                  onChange={(e) => updateApiConfig({ llmApiKey: e.target.value })}
                  placeholder="sk-... 或 AIza..."
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </label>

              <div>
                <div className="mb-2 text-xs text-[var(--ink-3)]">最新推荐 LLM 模型清单</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {LATEST_LLM_MODELS.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => updateApiConfig({ llmModel: m.id })}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors duration-150 ${
                        apiConfig.llmModel === m.id
                          ? "border-[var(--accent)] bg-[var(--panel-3)]"
                          : "border-[var(--border)] bg-[var(--panel-2)] hover:bg-[var(--panel-3)]"
                      }`}
                    >
                      <div>
                        <div className="text-xs font-medium text-[var(--ink-1)]">{m.label}</div>
                        <div className="text-[11px] text-[var(--ink-3)]">{m.note}</div>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--ink-3)]">{m.provider}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: IMAGE */}
          {activeTab === "image" && (
            <div className="space-y-4">
              <div>
                <div className="mb-2 text-xs text-[var(--ink-3)]">选择图像平台协议适配器</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {IMAGE_PROTOCOLS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() =>
                        updateApiConfig({
                          imageProtocol: p.id,
                          imageBaseUrl: defaultBaseUrlForProtocol(p.id),
                          imageModel: p.defaultModel,
                        })
                      }
                      className={`rounded-lg border p-2.5 text-left transition-colors duration-150 ${
                        apiConfig.imageProtocol === p.id
                          ? "border-[var(--accent)] bg-[var(--panel-3)]"
                          : "border-[var(--border)] bg-[var(--panel-2)] hover:bg-[var(--panel-3)]"
                      }`}
                    >
                      <div className="text-xs font-medium text-[var(--ink-1)]">{p.label}</div>
                      <div className="mt-0.5 text-[11px] text-[var(--ink-3)]">{p.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {apiConfig.imageProtocol === "comfyui" ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 text-xs text-[var(--ink-2)]">
                  已选择本地 ComfyUI 协议。请求将发往{" "}
                  <code className="font-mono text-[var(--ink-1)]">{apiConfig.comfyBaseUrl}/prompt</code>
                  ，并自动轮询 <code className="font-mono text-[var(--ink-1)]">/history</code> 与拉取{" "}
                  <code className="font-mono text-[var(--ink-1)]">/view</code>。可在第 4 个标签页自定义工作流 JSON。
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[var(--ink-2)]">Endpoint Base URL</span>
                      <input
                        value={apiConfig.imageBaseUrl}
                        onChange={(e) => updateApiConfig({ imageBaseUrl: e.target.value })}
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[var(--ink-2)]">模型 ID / Fal Endpoint</span>
                      <input
                        value={apiConfig.imageModel}
                        onChange={(e) => updateApiConfig({ imageModel: e.target.value })}
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[var(--ink-2)]">
                        {apiConfig.imageProtocol === "kling"
                          ? "Access Key (AK) 或 Bearer Token"
                          : apiConfig.imageProtocol === "fal"
                            ? "FAL_KEY"
                            : apiConfig.imageProtocol === "jimeng"
                              ? "火山方舟 ARK_API_KEY"
                              : "API Key"}
                      </span>
                      <input
                        type="password"
                        value={apiConfig.imageApiKey}
                        onChange={(e) => updateApiConfig({ imageApiKey: e.target.value })}
                        placeholder="粘贴密钥"
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                      />
                    </label>

                    {apiConfig.imageProtocol === "kling" && (
                      <label className="block space-y-1.5">
                        <span className="text-xs text-[var(--ink-2)]">
                          Secret Key (SK · 留空则直接按 Bearer 使用)
                        </span>
                        <input
                          type="password"
                          value={apiConfig.imageSecretKey || ""}
                          onChange={(e) => updateApiConfig({ imageSecretKey: e.target.value })}
                          placeholder="自动本地签名 HS256 JWT"
                          className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                        />
                      </label>
                    )}
                  </div>
                </>
              )}

              <div>
                <div className="mb-2 text-xs text-[var(--ink-3)]">当前协议推荐最新图像模型</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {filteredImageModels.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => updateApiConfig({ imageModel: m.id })}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors duration-150 ${
                        apiConfig.imageModel === m.id
                          ? "border-[var(--accent)] bg-[var(--panel-3)]"
                          : "border-[var(--border)] bg-[var(--panel-2)] hover:bg-[var(--panel-3)]"
                      }`}
                    >
                      <div>
                        <div className="text-xs font-medium text-[var(--ink-1)]">{m.label}</div>
                        <div className="text-[11px] text-[var(--ink-3)]">{m.note}</div>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--ink-3)]">{m.provider}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: VIDEO */}
          {activeTab === "video" && (
            <div className="space-y-4">
              <div>
                <div className="mb-2 text-xs text-[var(--ink-3)]">选择视频平台协议适配器（内置异步轮询）</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {VIDEO_PROTOCOLS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() =>
                        updateApiConfig({
                          videoProtocol: p.id,
                          videoBaseUrl: defaultBaseUrlForProtocol(p.id),
                          videoModel: p.defaultModel,
                        })
                      }
                      className={`rounded-lg border p-2.5 text-left transition-colors duration-150 ${
                        apiConfig.videoProtocol === p.id
                          ? "border-[var(--accent)] bg-[var(--panel-3)]"
                          : "border-[var(--border)] bg-[var(--panel-2)] hover:bg-[var(--panel-3)]"
                      }`}
                    >
                      <div className="text-xs font-medium text-[var(--ink-1)]">{p.label}</div>
                      <div className="mt-0.5 text-[11px] text-[var(--ink-3)]">{p.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {apiConfig.videoProtocol === "comfyui" ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 text-xs text-[var(--ink-2)]">
                  视频任务将提交至本地 ComfyUI（{apiConfig.comfyBaseUrl}），请在「4. ComfyUI 工作流」中粘贴导出的 Wan 2.2 / LTX / SVD API JSON。
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[var(--ink-2)]">Endpoint Base URL</span>
                      <input
                        value={apiConfig.videoBaseUrl}
                        onChange={(e) => updateApiConfig({ videoBaseUrl: e.target.value })}
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[var(--ink-2)]">模型 ID / 端点路径</span>
                      <input
                        value={apiConfig.videoModel}
                        onChange={(e) => updateApiConfig({ videoModel: e.target.value })}
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[var(--ink-2)]">
                        {apiConfig.videoProtocol === "kling"
                          ? "Access Key (AK) 或中转 Bearer Token"
                          : apiConfig.videoProtocol === "fal"
                            ? "FAL_KEY"
                            : apiConfig.videoProtocol === "jimeng"
                              ? "火山方舟 ARK_API_KEY"
                              : "API Key"}
                      </span>
                      <input
                        type="password"
                        value={apiConfig.videoApiKey}
                        onChange={(e) => updateApiConfig({ videoApiKey: e.target.value })}
                        placeholder="粘贴密钥"
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                      />
                    </label>

                    {apiConfig.videoProtocol === "kling" && (
                      <label className="block space-y-1.5">
                        <span className="text-xs text-[var(--ink-2)]">
                          Secret Key (SK · 官方直连自动签 HS256 JWT)
                        </span>
                        <input
                          type="password"
                          value={apiConfig.videoSecretKey || ""}
                          onChange={(e) => updateApiConfig({ videoSecretKey: e.target.value })}
                          placeholder="留空则直接以 Bearer Token 发送"
                          className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                        />
                      </label>
                    )}
                  </div>

                  {apiConfig.videoProtocol === "kling" && (
                    <div className="flex items-center gap-3 text-xs text-[var(--ink-2)]">
                      <span>可灵画质档位</span>
                      {(["std", "pro"] as const).map((m) => (
                        <button
                          key={m}
                          onClick={() => updateApiConfig({ videoQualityMode: m })}
                          className={`rounded-md border px-3 py-1 font-mono text-xs ${
                            (apiConfig.videoQualityMode || "std") === m
                              ? "border-[var(--accent)] bg-[var(--panel-3)] text-[var(--ink-1)]"
                              : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-3)]"
                          }`}
                        >
                          {m === "std" ? "std 标准" : "pro 高品"}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}

              <div>
                <div className="mb-2 text-xs text-[var(--ink-3)]">当前协议推荐最新视频模型</div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {filteredVideoModels.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => updateApiConfig({ videoModel: m.id })}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors duration-150 ${
                        apiConfig.videoModel === m.id
                          ? "border-[var(--accent)] bg-[var(--panel-3)]"
                          : "border-[var(--border)] bg-[var(--panel-2)] hover:bg-[var(--panel-3)]"
                      }`}
                    >
                      <div>
                        <div className="text-xs font-medium text-[var(--ink-1)]">{m.label}</div>
                        <div className="text-[11px] text-[var(--ink-3)]">{m.note}</div>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--ink-3)]">{m.provider}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: COMFYUI LOCAL */}
          {activeTab === "comfyui" && (
            <div className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs text-[var(--ink-2)]">本地 ComfyUI 服务地址</span>
                <input
                  value={apiConfig.comfyBaseUrl}
                  onChange={(e) => updateApiConfig({ comfyBaseUrl: e.target.value })}
                  placeholder="http://127.0.0.1:8188"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 font-mono text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </label>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[var(--ink-2)]">
                    ComfyUI API 格式工作流 JSON（支持 {"{{PROMPT}}"} / {"{{SEED}}"} / {"{{WIDTH}}"} / {"{{HEIGHT}}"} 占位符，或直接粘贴导出 JSON 自动注入）
                  </span>
                  <button
                    onClick={() => updateApiConfig({ comfyWorkflowJson: DEFAULT_COMFYUI_WORKFLOW })}
                    className="flex items-center gap-1 text-xs text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} /> 恢复默认模板
                  </button>
                </div>
                <textarea
                  rows={12}
                  value={apiConfig.comfyWorkflowJson}
                  onChange={(e) => updateApiConfig({ comfyWorkflowJson: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--page)] p-3 font-mono text-xs leading-relaxed text-[var(--ink-2)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--page)] px-6 py-3.5">
          <button
            onClick={() => handleTest(activeTab)}
            disabled={testing}
            className="flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3.5 text-xs font-medium text-[var(--ink-1)] transition-colors duration-150 hover:bg-[var(--panel-3)] disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="h-4 w-4 animate-spin text-[var(--ink-3)]" strokeWidth={1.5} />
            ) : (
              <PlugZap className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
            )}
            <span>测试当前通道</span>
          </button>

          <button
            onClick={handleSave}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-[var(--on-accent)] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition-colors duration-150 hover:bg-white active:scale-[0.98]"
          >
            {savedFlash ? <Check className="h-4 w-4" strokeWidth={1.75} /> : null}
            <span>{savedFlash ? "已保存" : "保存并生效"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
