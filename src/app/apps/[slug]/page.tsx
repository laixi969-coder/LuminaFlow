"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Clapperboard,
  Info,
  Loader2,
  RefreshCw,
  Sun,
  Upload,
  UserCheck,
  Wand2,
  Workflow,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { getAppBySlug } from "@/data/apps";
import { LATEST_IMAGE_MODELS, LATEST_VIDEO_MODELS } from "@/data/models";
import { useStudioStore } from "@/store/useStudioStore";
import type { ExternalPollRef, LightSourceConfig } from "@/types/studio";

const DEFAULT_LIGHTS: LightSourceConfig[] = [
  { id: "key", label: "主光 Key", x: -0.45, y: -0.35, intensity: 85, kelvin: 5200, color: "#ffd9a8" },
  { id: "fill", label: "辅光 Fill", x: 0.55, y: 0.15, intensity: 45, kelvin: 6200, color: "#93c5fd" },
  { id: "rim", label: "轮廓光 Rim", x: 0.1, y: -0.7, intensity: 70, kelvin: 7500, color: "#38bdf8" },
];

function expandBatchPrompts(template: string, maxVariants = 4): string[] {
  const match = template.match(/\{([^{}]+)\}/);
  if (!match) return [template];
  const options = match[1]
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  if (options.length <= 1) return [template];
  const expanded: string[] = [];
  for (const opt of options) {
    const next = template.replace(match[0], opt);
    for (const sub of expandBatchPrompts(next, maxVariants)) {
      if (expanded.length < maxVariants) expanded.push(sub);
    }
  }
  return expanded;
}

export default function SingleAppWorkbenchPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const app = getAppBySlug(params?.slug || "image-generate");
  const fileRef = useRef<HTMLInputElement>(null);

  const {
    tasks,
    brandKits,
    activeBrandKitId,
    apiConfig,
    addTask,
    updateTask,
    addAsset,
    addBrandKit,
    deductCredits,
    createProject,
    setApiModalOpen,
  } = useStudioStore();

  const isVideoApp = app?.category === "影片制作";
  const modelCatalog = isVideoApp ? LATEST_VIDEO_MODELS : LATEST_IMAGE_MODELS;
  const activeProtocol = isVideoApp ? apiConfig.videoProtocol : apiConfig.imageProtocol;

  const [prompt, setPrompt] = useState("");
  const [refImage, setRefImage] = useState<string | null>(null);
  const [model, setModel] = useState(
    (isVideoApp ? apiConfig.videoModel : apiConfig.imageModel) || modelCatalog[0].id
  );
  useEffect(() => {
    const configured = isVideoApp ? apiConfig.videoModel : apiConfig.imageModel;
    if (configured) setModel(configured);
  }, [isVideoApp, apiConfig.imageModel, apiConfig.videoModel]);
  const [aspectRatio, setAspectRatio] = useState(isVideoApp ? "16:9" : "3:4");
  const [clarity, setClarity] = useState("2K");
  const [duration, setDuration] = useState("5s");
  const [count, setCount] = useState(1);
  const [batchEnabled, setBatchEnabled] = useState(false);

  const [lights, setLights] = useState<LightSourceConfig[]>(DEFAULT_LIGHTS);
  const [selectedLightId, setSelectedLightId] = useState("key");
  const [cameraAzimuth, setCameraAzimuth] = useState(25);
  const [cameraElevation, setCameraElevation] = useState(12);
  const [focalLength, setFocalLength] = useState("50mm");
  const [charOutputs, setCharOutputs] = useState<string[]>(["立绘", "面部特写", "三视图"]);

  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<Array<{ url: string; mediaType: "image" | "video" }>>([]);
  const [resultNote, setResultNote] = useState<string | null>(null);
  const [activePoll, setActivePoll] = useState<{ taskId: string; ref: ExternalPollRef } | null>(null);

  if (!app) {
    return (
      <AppShell hideSidebar>
        <div className="flex h-full flex-col items-center justify-center">
          <p className="text-sm text-[#85858b]">未找到该应用</p>
          <Link href="/apps" className="mt-3 text-xs text-[#3b82f6] hover:underline">
            返回应用市场
          </Link>
        </div>
      </AppShell>
    );
  }

  const appTasks = tasks.filter((t) => t.appSlug === app.slug);
  const activeBrand = brandKits.find((b) => b.id === activeBrandKitId) || null;
  const activeLight = lights.find((l) => l.id === selectedLightId) || lights[0];

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setRefImage(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleAiRewrite = () => {
    const base = prompt.trim() || "极简阳极铝质感工业设计商品";
    setPrompt(
      `${base}，商业棚拍构图，主体居中占比 60%，45° 柔光主光叠加冷白轮廓光，真实材质细节与细腻接触阴影，${focalLength} 镜头，${clarity} 画质`
    );
  };

  const handleSphereClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setLights((prev) =>
      prev.map((l) =>
        l.id === selectedLightId
          ? { ...l, x: Math.max(-0.9, Math.min(0.9, nx)), y: Math.max(-0.9, Math.min(0.9, ny)) }
          : l
      )
    );
  };

  const pollAsyncJob = async (taskId: string, ref: ExternalPollRef) => {
    try {
      const res = await fetch("/api/generate/poll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ externalPoll: ref, apiConfig }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResultNote(data.error || "查询状态失败");
        updateTask(taskId, { status: "failed", error: data.error });
        setActivePoll(null);
        return;
      }
      if (data.status === "succeeded") {
        const mediaType: "image" | "video" = data.outputMediaType || "image";
        const outs: string[] = data.outputs || (data.outputUrl ? [data.outputUrl] : []);
        setResults(outs.map((url) => ({ url, mediaType })));
        setResultNote(data.note);
        updateTask(taskId, {
          status: "succeeded",
          outputUrl: outs[0],
          outputMediaType: mediaType,
          outputText: data.note,
        });
        if (outs[0]) {
          addAsset({
            name: `${app.name} · 成片`,
            type: mediaType === "video" ? "video" : "image",
            url: outs[0],
            source: `应用：${app.name}`,
          });
        }
        setActivePoll(null);
      } else {
        setResultNote(data.note || "云端渲染中，请稍后刷新");
      }
    } catch (err) {
      setResultNote(err instanceof Error ? err.message : "查询异常");
    }
  };

  const handleGenerate = async () => {
    if (running) return;
    setRunning(true);
    setResultNote(null);
    setActivePoll(null);

    const extraMeta =
      app.specialStage === "lighting"
        ? { lights }
        : app.specialStage === "director"
          ? { cameraAzimuth, cameraElevation, focalLength }
          : app.specialStage === "character"
            ? { charOutputs }
            : {};

    const finalPrompt =
      prompt.trim() ||
      (app.specialStage === "lighting"
        ? `三光源重布光（主光 ${lights[0].kelvin}K / 亮度 ${lights[0].intensity}%）`
        : app.specialStage === "director"
          ? `3D 导演台构图（水平 ${cameraAzimuth}° · 俯仰 ${cameraElevation}° · ${focalLength}）`
          : app.specialStage === "character"
            ? `专属数字模特资产生成（${charOutputs.join("、")}）`
            : `${app.name} 商业视觉生成`);

    const promptVariants = batchEnabled
      ? expandBatchPrompts(finalPrompt, 4)
      : [finalPrompt];

    try {
      const aggregatedOutputs: Array<{ url: string; mediaType: "image" | "video" }> = [];
      let lastNote = "";
      let totalCost = 0;

      for (const variantPrompt of promptVariants) {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            appSlug: app.slug,
            appName: app.name,
            prompt: variantPrompt,
            aspectRatio,
            quality: clarity,
            duration,
            model,
            count: batchEnabled && promptVariants.length > 1 ? 1 : count,
            referenceImageUrl: refImage || undefined,
            accentHex: activeBrand?.secondaryColor || "#3b82f6",
            extraMeta,
            apiConfig,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "生成失败");

        const batchItemCount = batchEnabled && promptVariants.length > 1 ? 1 : count;
        const cost = app.estimatedCredits * batchItemCount;
        totalCost += cost;
        const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

        const mediaType: "image" | "video" = data.outputMediaType || "image";
        const outs: string[] = data.outputs || (data.outputUrl ? [data.outputUrl] : []);
        lastNote = data.note || lastNote;

        addTask({
          id: taskId,
          appSlug: app.slug,
          appName: app.name,
          prompt: variantPrompt,
          status: data.status === "running" ? "running" : "succeeded",
          creditsUsed: cost,
          providerMode: data.providerMode,
          providerLabel: data.providerLabel,
          outputUrl: outs[0],
          outputMediaType: mediaType,
          outputText: data.note,
          externalPoll: data.externalPoll,
          createdAt: new Date().toISOString(),
        });

        if (data.status === "running" && data.externalPoll) {
          setActivePoll({ taskId, ref: data.externalPoll });
        } else {
          outs.forEach((url) => aggregatedOutputs.push({ url, mediaType }));
          if (outs[0]) {
            addAsset({
              name: `${app.name} · ${new Date().toLocaleTimeString()}`,
              type:
                app.specialStage === "character"
                  ? "character"
                  : mediaType === "video"
                    ? "video"
                    : "image",
              url: outs[0],
              source: `应用：${app.name}`,
            });
          }
        }
      }

      if (totalCost > 0) deductCredits(totalCost);
      setResultNote(
        promptVariants.length > 1
          ? `已完成批量变量展开（共 ${promptVariants.length} 组变体）· ${lastNote}`
          : lastNote
      );
      if (aggregatedOutputs.length > 0) {
        setResults(aggregatedOutputs);
      }
    } catch (err) {
      setResultNote(err instanceof Error ? err.message : "请求失败");
    } finally {
      setRunning(false);
    }
  };

  const handleSendToCanvas = (url: string) => {
    const proj = createProject(`${app.name} · 画布精修`, [
      {
        id: `n-from-app-${Date.now()}`,
        type: "studioNode",
        position: { x: 140, y: 140 },
        data: {
          label: `${app.name} 产出`,
          nodeType: "upload",
          outputUrl: url,
          outputMediaType: "image",
          status: "done",
        },
      },
      {
        id: `n-next-${Date.now() + 1}`,
        type: "studioNode",
        position: { x: 520, y: 140 },
        data: {
          label: "下游动态视频节点",
          nodeType: "video",
          prompt: "基于左侧首帧生成 5 秒商业镜头运镜视频",
          model: apiConfig.videoModel || "kling-v2-6",
          duration: "5s",
          status: "idle",
        },
      },
    ]);
    router.push(`/canvas/${proj.id}`);
  };

  return (
    <AppShell hideSidebar>
      <div className="flex h-full min-h-[calc(100vh-56px)] flex-col lg:flex-row">
        {/* Left Inspector */}
        <aside className="flex w-full shrink-0 flex-col border-b border-white/[0.08] bg-[#141415] lg:w-[344px] lg:border-b-0 lg:border-r">
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            <div>
              <Link
                href="/apps"
                className="inline-flex items-center gap-1.5 text-xs text-[#85858b] transition-colors duration-150 hover:text-[#ededed]"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
                <span>返回应用市场</span>
              </Link>
              <div className="mt-2.5 flex items-center justify-between">
                <h1 className="text-lg font-medium text-[#ededed]">{app.name}</h1>
                <button
                  onClick={() => setApiModalOpen(true)}
                  className="rounded border border-white/[0.08] bg-[#19191b] px-2 py-0.5 font-mono text-[11px] text-[#a1a1a6] hover:text-[#ededed]"
                >
                  {activeProtocol}
                </button>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#85858b]">{app.tagline}</p>
            </div>

            {/* Reference Upload */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-[#a1a1a6]">
                {app.specialStage === "character" ? "人物正脸照" : "参考素材"}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept={app.supportsVideoInput ? "image/*,video/*" : "image/*"}
                onChange={handleUpload}
                className="hidden"
              />
              {refImage ? (
                <div className="relative overflow-hidden rounded-lg border border-white/[0.08]">
                  <img src={refImage} alt="ref" className="h-36 w-full object-cover" />
                  <button
                    onClick={() => setRefImage(null)}
                    className="absolute right-2 top-2 rounded bg-black/75 px-2 py-1 text-[11px] text-[#ededed]"
                  >
                    移除
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => fileRef.current?.click()}
                  className="flex h-24 w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/[0.12] bg-[#19191b] text-xs text-[#85858b] transition-colors duration-150 hover:border-white/[0.25] hover:text-[#ededed]"
                >
                  <Upload className="h-4 w-4" strokeWidth={1.5} />
                  <span>{app.supportsVideoInput ? "上传图片或视频" : "上传参考图"}</span>
                </button>
              )}
            </div>

            {/* Lighting Controls */}
            {app.specialStage === "lighting" && (
              <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#19191b] p-4">
                <div className="flex items-center gap-2 text-xs font-medium text-[#ededed]">
                  <Sun className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
                  <span>三光源布光参数</span>
                </div>
                <div className="flex gap-1.5">
                  {lights.map((l) => (
                    <button
                      key={l.id}
                      onClick={() => setSelectedLightId(l.id)}
                      className={`h-7 flex-1 rounded-md text-[11px] font-medium transition-colors duration-150 ${
                        selectedLightId === l.id
                          ? "bg-[#ededed] text-[#111112]"
                          : "bg-[#232325] text-[#a1a1a6]"
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
                <label className="block space-y-1 text-xs">
                  <div className="flex justify-between text-[#a1a1a6]">
                    <span>亮度</span>
                    <span className="font-mono tabular-nums">{activeLight.intensity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activeLight.intensity}
                    onChange={(e) =>
                      setLights((prev) =>
                        prev.map((l) =>
                          l.id === selectedLightId ? { ...l, intensity: Number(e.target.value) } : l
                        )
                      )
                    }
                    className="w-full accent-[#ededed]"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <div className="flex justify-between text-[#a1a1a6]">
                    <span>色温</span>
                    <span className="font-mono tabular-nums">{activeLight.kelvin}K</span>
                  </div>
                  <input
                    type="range"
                    min={2500}
                    max={9000}
                    step={100}
                    value={activeLight.kelvin}
                    onChange={(e) =>
                      setLights((prev) =>
                        prev.map((l) =>
                          l.id === selectedLightId ? { ...l, kelvin: Number(e.target.value) } : l
                        )
                      )
                    }
                    className="w-full accent-[#ededed]"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-[#a1a1a6]">
                  <span>光源染色</span>
                  <input
                    type="color"
                    value={activeLight.color}
                    onChange={(e) =>
                      setLights((prev) =>
                        prev.map((l) =>
                          l.id === selectedLightId ? { ...l, color: e.target.value } : l
                        )
                      )
                    }
                    className="h-6 w-12 cursor-pointer rounded bg-transparent"
                  />
                </label>
              </div>
            )}

            {/* Director Controls */}
            {app.specialStage === "director" && (
              <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#19191b] p-4 text-xs">
                <div className="flex items-center gap-2 font-medium text-[#ededed]">
                  <Clapperboard className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
                  <span>机位与镜头</span>
                </div>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[#a1a1a6]">
                    <span>水平环绕</span>
                    <span className="font-mono tabular-nums">{cameraAzimuth}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={cameraAzimuth}
                    onChange={(e) => setCameraAzimuth(Number(e.target.value))}
                    className="w-full accent-[#ededed]"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[#a1a1a6]">
                    <span>俯仰角</span>
                    <span className="font-mono tabular-nums">{cameraElevation}°</span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={60}
                    value={cameraElevation}
                    onChange={(e) => setCameraElevation(Number(e.target.value))}
                    className="w-full accent-[#ededed]"
                  />
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {["24mm", "35mm", "50mm", "85mm"].map((fl) => (
                    <button
                      key={fl}
                      onClick={() => setFocalLength(fl)}
                      className={`h-7 rounded-md font-mono text-[11px] ${
                        focalLength === fl
                          ? "bg-[#ededed] text-[#111112]"
                          : "bg-[#232325] text-[#a1a1a6]"
                      }`}
                    >
                      {fl}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Character Controls */}
            {app.specialStage === "character" && (
              <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#19191b] p-4">
                <div className="flex items-center gap-2 text-xs font-medium text-[#ededed]">
                  <UserCheck className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
                  <span>输出资产组</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {["立绘", "面部特写", "表情包", "三视图"].map((item) => {
                    const checked = charOutputs.includes(item);
                    return (
                      <button
                        key={item}
                        onClick={() =>
                          setCharOutputs((prev) =>
                            checked ? prev.filter((x) => x !== item) : [...prev, item]
                          )
                        }
                        className={`h-8 rounded-lg border text-xs transition-colors duration-150 ${
                          checked
                            ? "border-[#3b82f6] bg-[#232325] text-[#ededed]"
                            : "border-white/[0.08] bg-[#141415] text-[#85858b]"
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Prompt */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#a1a1a6]">提示词</span>
                <button
                  onClick={handleAiRewrite}
                  className="flex items-center gap-1 text-xs text-[#85858b] hover:text-[#ededed]"
                >
                  <Wand2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>润色扩写</span>
                </button>
              </div>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  batchEnabled
                    ? "支持变量语法：耳机在 {灰岩台面|深胡桃木桌} 上"
                    : "描述主体、光影、材质与构图"
                }
                className="w-full resize-none rounded-lg border border-white/[0.08] bg-[#19191b] p-3 text-xs text-[#ededed] placeholder-[#85858b] outline-none focus:border-[#3b82f6]"
              />
            </div>

            {/* Latest 2026 Models & Params */}
            <div className="space-y-3 text-xs">
              <label className="block space-y-1.5">
                <span className="text-[#85858b]">模型（2026 最新）</span>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-2.5 font-mono text-xs text-[#ededed] outline-none"
                >
                  {!modelCatalog.some((m) => m.id === model) && model && (
                    <option value={model}>{model} · 自定义</option>
                  )}
                  {modelCatalog.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} · {m.provider}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[#85858b]">画幅比例</span>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-2.5 font-mono text-xs text-[#ededed] outline-none"
                  >
                    <option value="1:1">1:1</option>
                    <option value="3:4">3:4</option>
                    <option value="9:16">9:16</option>
                    <option value="16:9">16:9</option>
                  </select>
                </label>

                {isVideoApp ? (
                  <label className="space-y-1">
                    <span className="text-[#85858b]">时长</span>
                    <select
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                      className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-2.5 font-mono text-xs text-[#ededed] outline-none"
                    >
                      <option value="5s">5 秒</option>
                      <option value="10s">10 秒</option>
                    </select>
                  </label>
                ) : (
                  <label className="space-y-1">
                    <span className="text-[#85858b]">清晰度</span>
                    <select
                      value={clarity}
                      onChange={(e) => setClarity(e.target.value)}
                      className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-2.5 font-mono text-xs text-[#ededed] outline-none"
                    >
                      <option value="1K">1K 打样</option>
                      <option value="2K">2K 高清</option>
                      <option value="4K">4K 商业</option>
                    </select>
                  </label>
                )}
              </div>

              {!isVideoApp && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[#85858b]">数量</span>
                  <div className="flex gap-1.5">
                    {[1, 2, 4].map((n) => (
                      <button
                        key={n}
                        onClick={() => setCount(n)}
                        className={`h-7 rounded-md px-3 font-mono text-xs tabular-nums ${
                          count === n
                            ? "bg-[#ededed] font-medium text-[#111112]"
                            : "bg-[#232325] text-[#a1a1a6]"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {app.supportsBatch && (
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-[#19191b] px-3 py-2.5">
                  <div>
                    <div className="text-xs font-medium text-[#ededed]">批量变量模式</div>
                    <div className="text-[11px] text-[#85858b]">支持多变量提示词与多比例批处理</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={batchEnabled}
                    onChange={(e) => setBatchEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#ededed]"
                  />
                </label>
              )}
            </div>
          </div>

          <div className="border-t border-white/[0.08] bg-[#0f0f10] p-4">
            <button
              disabled={running}
              onClick={handleGenerate}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#ededed] text-xs font-medium text-[#111112] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition-colors duration-150 hover:bg-white active:scale-[0.98] disabled:opacity-50"
            >
              {running ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> : null}
              <span>{running ? "提交渲染中" : "执行生成"}</span>
              <span className="font-mono text-[11px] text-[#525252] tabular-nums">
                · {app.estimatedCredits * count} 额度
              </span>
            </button>
          </div>
        </aside>

        {/* Center Darkroom Stage */}
        <section className="flex flex-1 flex-col items-center justify-center overflow-y-auto bg-[#0f0f10] p-6">
          {activePoll && (
            <div className="mb-4 flex w-full max-w-xl items-center justify-between rounded-xl border border-white/[0.1] bg-[#19191b] px-4 py-3 text-xs">
              <span className="text-[#ededed]">{resultNote || "云端视频渲染中"}</span>
              <button
                onClick={() => pollAsyncJob(activePoll.taskId, activePoll.ref)}
                className="flex items-center gap-1.5 rounded-md bg-[#232325] px-3 py-1.5 text-xs text-[#ededed] hover:bg-[#ededed] hover:text-[#111112]"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>刷新进度</span>
              </button>
            </div>
          )}

          {app.specialStage === "lighting" && results.length === 0 ? (
            <div className="w-full max-w-lg space-y-4 text-center">
              <div className="text-sm font-medium text-[#ededed]">
                三光源球面布光舞台（点击球面调整当前光源方位）
              </div>
              <div
                onClick={handleSphereClick}
                className="relative mx-auto h-80 w-80 cursor-crosshair overflow-hidden rounded-full border border-white/[0.14] bg-[#141415]"
              >
                {refImage && (
                  <img
                    src={refImage}
                    alt="subject"
                    className="h-full w-full object-cover opacity-75"
                  />
                )}
                {lights.map((l) => (
                  <div
                    key={l.id}
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `radial-gradient(circle at ${((l.x + 1) / 2) * 100}% ${
                        ((l.y + 1) / 2) * 100
                      }%, ${l.color}${Math.round((l.intensity / 100) * 140)
                        .toString(16)
                        .padStart(2, "0")} 0%, transparent 62%)`,
                    }}
                  />
                ))}
                {lights.map((l) => (
                  <div
                    key={l.id}
                    style={{
                      left: `${((l.x + 1) / 2) * 100}%`,
                      top: `${((l.y + 1) / 2) * 100}%`,
                      backgroundColor: l.color,
                    }}
                    className={`pointer-events-none absolute -ml-3 -mt-3 flex h-6 w-6 items-center justify-center rounded-full border font-mono text-[10px] font-medium text-[#111112] ${
                      selectedLightId === l.id ? "border-white ring-2 ring-white/40" : "border-black/40"
                    }`}
                  >
                    {l.id[0].toUpperCase()}
                  </div>
                ))}
              </div>
              <div className="font-mono text-xs text-[#85858b] tabular-nums">
                {activeLight.label} · {activeLight.intensity}% · {activeLight.kelvin}K
              </div>
            </div>
          ) : app.specialStage === "director" && results.length === 0 ? (
            <div className="w-full max-w-xl space-y-4 text-center">
              <div className="text-sm font-medium text-[#ededed]">3D 导演台取景视口</div>
              <div
                className="relative mx-auto flex h-80 w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.1] bg-[#141415]"
                style={{ perspective: "800px" }}
              >
                <div
                  className="flex h-40 w-40 items-center justify-center rounded-xl border border-[#3b82f6] bg-[#19191b] font-mono text-xs text-[#ededed] transition-transform duration-150"
                  style={{
                    transform: `rotateY(${cameraAzimuth * 0.45}deg) rotateX(${
                      -cameraElevation * 0.6
                    }deg) scale(${focalLength === "85mm" ? 1.2 : focalLength === "24mm" ? 0.82 : 1})`,
                  }}
                >
                  {refImage ? (
                    <img src={refImage} alt="3d" className="h-full w-full rounded-xl object-cover" />
                  ) : (
                    <span>SUBJECT · {focalLength}</span>
                  )}
                </div>
                <div className="absolute bottom-3 left-3 font-mono text-[11px] text-[#85858b] tabular-nums">
                  AZ {cameraAzimuth}° · EL {cameraElevation}° · {focalLength}
                </div>
              </div>
            </div>
          ) : results.length > 0 ? (
            <div className="w-full max-w-3xl space-y-4">
              {resultNote && (
                <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#19191b] px-4 py-2.5 text-xs text-[#a1a1a6]">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#4cc38a]" strokeWidth={1.5} />
                    <span>{resultNote}</span>
                  </span>
                  {app.specialStage === "character" && (
                    <button
                      onClick={() => {
                        addBrandKit({
                          name: `专属模特套件 · ${new Date().toLocaleTimeString()}`,
                          scope: "personal",
                          primaryColor: "#141415",
                          secondaryColor: "#3b82f6",
                          accentColor: "#ededed",
                          fontFamily: "HarmonyOS Sans SC",
                          logoText: "MODEL",
                          fixedModelName: "已锁定数字模特",
                          fixedModelImage: results[0].url,
                          forbiddenRules: "保持人物五官、发型与比例严格一致",
                          toneOfVoice: "自然商业质感",
                        });
                        setResultNote("已将此专属模特锁定并存入工作台品牌套件");
                      }}
                      className="rounded-md bg-[#ededed] px-2.5 py-1 text-xs font-medium text-[#111112]"
                    >
                      存入品牌套件
                    </button>
                  )}
                </div>
              )}
              <div
                className={`grid gap-4 ${
                  results.length === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
                }`}
              >
                {results.map((item, idx) => (
                  <div
                    key={idx}
                    className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#141415]"
                  >
                    {item.mediaType === "video" ? (
                      <video src={item.url} controls className="w-full bg-black" />
                    ) : (
                      <img src={item.url} alt={`result-${idx}`} className="w-full object-contain" />
                    )}
                    <div className="flex items-center justify-between border-t border-white/[0.08] px-4 py-2.5">
                      <span className="font-mono text-xs text-[#85858b] tabular-nums">
                        #{idx + 1} · {aspectRatio} · {isVideoApp ? duration : clarity}
                      </span>
                      <button
                        onClick={() => handleSendToCanvas(item.url)}
                        className="flex items-center gap-1.5 rounded-md bg-[#232325] px-2.5 py-1 text-xs text-[#ededed] transition-colors duration-150 hover:bg-[#ededed] hover:text-[#111112]"
                      >
                        <Workflow className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>送入画布</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-lg text-center">
              <h2 className="text-lg font-medium text-[#ededed]">{app.name}</h2>
              <p className="mt-1.5 text-xs text-[#85858b]">{app.tagline}</p>
              <div className="mt-6 grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
                {app.guideSteps.map((step, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-white/[0.08] bg-[#141415] p-3.5 text-xs"
                  >
                    <div className="font-mono text-[#85858b]">0{i + 1}</div>
                    <div className="mt-1.5 leading-relaxed text-[#a1a1a6]">{step}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right History Rail */}
        <aside className="flex w-full shrink-0 flex-col border-t border-white/[0.08] bg-[#141415] lg:w-[264px] lg:border-l lg:border-t-0">
          <div className="border-b border-white/[0.08] px-4 py-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#ededed]">生成记录</span>
              <Info className="h-3.5 w-3.5 text-[#85858b]" strokeWidth={1.5} />
            </div>
            <p className="mt-1 text-[11px] text-[#85858b]">成功永久保留 · 进行中 24h</p>
          </div>
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
            {appTasks.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#85858b]">暂无记录</div>
            ) : (
              appTasks.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    if (t.outputUrl) {
                      setResults([
                        { url: t.outputUrl, mediaType: t.outputMediaType || "image" },
                      ]);
                    }
                  }}
                  className="w-full overflow-hidden rounded-lg border border-white/[0.08] bg-[#19191b] text-left transition-colors duration-150 hover:border-white/[0.18]"
                >
                  {t.outputUrl && t.outputMediaType !== "video" && (
                    <img src={t.outputUrl} alt={t.appName} className="h-24 w-full object-cover" />
                  )}
                  <div className="p-2.5">
                    <div className="line-clamp-1 text-xs text-[#ededed]">{t.prompt}</div>
                    <div className="mt-1 font-mono text-[11px] text-[#85858b] tabular-nums">
                      {new Date(t.createdAt).toLocaleTimeString()} · {t.providerLabel || t.providerMode}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
