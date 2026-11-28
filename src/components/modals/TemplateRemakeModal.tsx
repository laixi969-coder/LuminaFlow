"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles, Upload, Workflow, X } from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";
import { MediaPickerModal } from "./MediaPickerModal";
import type { WorkflowTemplate } from "@/types/studio";

interface TemplateRemakeModalProps {
  template: WorkflowTemplate | null;
  onClose: () => void;
}

export function TemplateRemakeModal({ template, onClose }: TemplateRemakeModalProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const {
    createProjectFromTemplate,
    apiConfig,
    addTask,
    addAsset,
    deductCredits,
    activeBrandKitId,
    brandKits,
  } = useStudioStore();

  const [productImage, setProductImage] = useState<string | null>(null);
  const [productLabel, setProductLabel] = useState("");
  const [headline, setHeadline] = useState(template?.defaultHeadline || "");
  const [sellingPoint, setSellingPoint] = useState(template?.defaultSellingPoint || "");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultNote, setResultNote] = useState<string | null>(null);

  if (!template) return null;

  const activeBrand = brandKits.find((b) => b.id === activeBrandKitId) || null;

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProductLabel(file.name);
    const reader = new FileReader();
    reader.onload = () => setProductImage(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleQuickRemake = async () => {
    if (generating) return;
    setGenerating(true);
    setResultNote(null);
    try {
      const prompt = `复刻模板「${template.name}」风格与构图（${template.description}），替换商品主体为「${
        productLabel || "我的主打商品"
      }」，主标题「${headline || template.defaultHeadline || template.name}」，核心卖点「${
        sellingPoint || template.defaultSellingPoint || "高质感商业视觉"
      }」`;

      const appSlug = template.mediaType === "video" ? "video-remake" : "poster-remake";
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appSlug,
          appName: `做同款 · ${template.name}`,
          prompt,
          aspectRatio: template.mediaType === "video" ? "9:16" : "3:4",
          referenceImageUrl: productImage || undefined,
          accentHex: activeBrand?.secondaryColor || "#e5a03b",
          apiConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "同款生成失败");

      const cost = template.mediaType === "video" ? 30 : 15;
      deductCredits(cost, `模板做同款：${template.name}`);
      addTask({
        id: `task-${Date.now()}`,
        appSlug,
        appName: `做同款 · ${template.name}`,
        prompt,
        status: data.status === "running" ? "running" : "succeeded",
        creditsUsed: cost,
        providerMode: data.providerMode,
        providerLabel: data.providerLabel,
        outputUrl: data.outputUrl,
        outputMediaType: data.outputMediaType,
        outputText: data.note,
        externalPoll: data.externalPoll,
        createdAt: new Date().toISOString(),
      });
      if (data.outputUrl) {
        setResultUrl(data.outputUrl);
        addAsset({
          name: `${template.name} · 同款成片`,
          type: data.outputMediaType === "video" ? "video" : "image",
          url: data.outputUrl,
          source: `模板同款：${template.name}`,
        });
      }
      setResultNote(data.note);
    } catch (err) {
      setResultNote(err instanceof Error ? err.message : "生成异常");
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenCanvas = () => {
    const proj = createProjectFromTemplate(template);
    onClose();
    router.push(`/canvas/${proj.id}`);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]">
        <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)]">
          <div
            className="relative flex h-36 items-end justify-between p-5"
            style={{ background: template.accentGradient }}
          >
            <button
              onClick={onClose}
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg bg-black/55 text-[var(--ink-1)] hover:bg-black/75"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <div>
              <span className="rounded bg-black/55 px-2 py-0.5 text-[11px] text-[var(--ink-1)]">
                {template.industry} · {template.format} · {template.nodes.length} 节点
              </span>
              <h2 className="mt-2 text-lg font-medium text-white">{template.name}</h2>
            </div>
          </div>

          <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-2">
            {/* Left: Quick Remake Controls */}
            <div className="space-y-3.5">
              <div className="text-xs font-medium text-[var(--ink-1)]">一键做同款（替换商品与文案）</div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleUpload}
                className="hidden"
              />
              {productImage ? (
                <div className="relative overflow-hidden rounded-xl border border-[var(--border)]">
                  <img src={productImage} alt="product" className="h-32 w-full object-cover" />
                  <button
                    onClick={() => {
                      setProductImage(null);
                      setProductLabel("");
                    }}
                    className="absolute right-2 top-2 rounded bg-black/75 px-2 py-1 text-[11px] text-[var(--ink-1)]"
                  >
                    更换
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => fileRef.current?.click()}
                    className="flex h-20 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/[0.14] bg-[var(--panel-2)] text-xs text-[var(--ink-2)] hover:border-white/[0.3] hover:text-[var(--ink-1)]"
                  >
                    <Upload className="h-4 w-4" strokeWidth={1.5} />
                    <span>上传我的商品图</span>
                  </button>
                  <button
                    onClick={() => setPickerOpen(true)}
                    className="flex h-20 flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] text-xs text-[var(--ink-2)] hover:border-white/[0.2] hover:text-[var(--ink-1)]"
                  >
                    <Sparkles className="h-4 w-4" strokeWidth={1.5} />
                    <span>从商品 / 素材选择</span>
                  </button>
                </div>
              )}

              <label className="block space-y-1 text-xs">
                <span className="text-[var(--ink-3)]">主标题文案</span>
                <input
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder={template.defaultHeadline || "输入活动或商品主标题"}
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-[var(--ink-3)]">核心卖点</span>
                <input
                  value={sellingPoint}
                  onChange={(e) => setSellingPoint(e.target.value)}
                  placeholder={template.defaultSellingPoint || "输入 1-2 条核心差异化卖点"}
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </label>

              <div className="flex gap-2 pt-1">
                <button
                  disabled={generating}
                  onClick={handleQuickRemake}
                  className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] text-xs font-medium text-[var(--on-accent)] hover:bg-white disabled:opacity-50"
                >
                  {generating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{generating ? "生成同款中..." : "立即做同款"}</span>
                </button>
                <button
                  onClick={handleOpenCanvas}
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--panel-2)] px-3.5 text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                >
                  <Workflow className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                  <span>载入节点画布</span>
                </button>
              </div>
            </div>

            {/* Right: Node Topology or Preview */}
            <div className="space-y-3">
              {resultUrl ? (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-[var(--up)]">同款已生成</div>
                  <img
                    src={resultUrl}
                    alt="remake result"
                    className="max-h-64 w-full rounded-xl border border-[var(--border)] object-contain"
                  />
                  {resultNote && <div className="text-[11px] text-[var(--ink-3)]">{resultNote}</div>}
                </div>
              ) : (
                <>
                  <div className="text-xs font-medium text-[var(--ink-1)]">内置工作流节点拓扑</div>
                  <p className="text-xs leading-relaxed text-[var(--ink-2)]">{template.description}</p>
                  <div className="space-y-1.5">
                    {template.nodes.map((n, idx) => (
                      <div
                        key={n.id}
                        className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 py-2 text-xs"
                      >
                        <span className="text-[var(--ink-1)]">
                          <span className="mr-2 font-mono text-[var(--ink-3)]">0{idx + 1}</span>
                          {n.data.label}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--ink-3)]">
                          {n.data.nodeType}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <MediaPickerModal
        open={pickerOpen}
        initialTab="products"
        onClose={() => setPickerOpen(false)}
        onSelect={(picked) => {
          setProductImage(picked.url || null);
          setProductLabel(picked.name);
          if (picked.description && !sellingPoint) {
            setSellingPoint(picked.description.slice(0, 60));
          }
        }}
      />
    </>
  );
}
