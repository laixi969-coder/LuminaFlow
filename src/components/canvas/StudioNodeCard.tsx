"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { TypeProof } from "./TypeProof";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  Mic,
  Play,
  Plus,
  Scissors,
  ScrollText,
  Trash2,
  Upload,
} from "lucide-react";
import type { CanvasNodeType, StudioNode, StudioNodeData } from "@/types/studio";
import { LATEST_IMAGE_MODELS, LATEST_VIDEO_MODELS } from "@/data/models";

export const NODE_META: Record<
  CanvasNodeType,
  {
    label: string;
    desc: string;
    dot: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }
> = {
  text: { label: "文字", desc: "剧本、广告词、品牌文案", dot: "#b4bac8", icon: FileText },
  image: { label: "图片", desc: "主图、海报、商业静帧", dot: "#e5a03b", icon: ImageIcon },
  video: { label: "视频", desc: "可灵 / 即梦 / Fal 动态镜头", dot: "#2fd3c5", icon: Film },
  audio: { label: "音频", desc: "口播配音与配乐", dot: "#b4bac8", icon: Mic },
  script: { label: "脚本", desc: "结构化分镜表", dot: "#b4bac8", icon: ScrollText },
  "video-compose": { label: "影片合成", desc: "多轨合成与成片导出", dot: "#35c48b", icon: Scissors },
  "image-editor": { label: "图片编辑台", desc: "局部重绘与图层合成", dot: "#e5a03b", icon: Layers },
  director: { label: "导演台", desc: "机位、焦段与运镜参数", dot: "#e5a03b", icon: Clapperboard },
  upload: { label: "素材上传", desc: "本地商品图与参考图", dot: "#8c93a6", icon: Upload },
};

interface StudioNodeCardProps extends NodeProps<StudioNode> {
  data: StudioNodeData & {
    onUpdate?: (patch: Partial<StudioNodeData>) => void;
    onDelete?: () => void;
    onDuplicate?: () => void;
    onRun?: () => void;
    nextSkills?: { href: string; name: string }[];
    onQuery?: () => void;
    onArtEdit?: () => void;
    onPreview?: (url: string) => void;
    onPickMedia?: () => void;
  };
}

export function StudioNodeCard({ data, selected }: StudioNodeCardProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const meta = NODE_META[data.nodeType] || NODE_META.text;
  const Icon = meta.icon;

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      data.onUpdate?.({
        label: file.name,
        outputUrl: String(reader.result),
        outputMediaType: file.type.startsWith("video/") ? "video" : "image",
        status: "done",
      });
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className={`lf-studio-node w-[320px] rounded-xl border bg-[var(--panel-2)] transition-colors duration-150 ${
        selected ? "border-[var(--accent)]" : "border-[var(--border-strong)] hover:border-[var(--border-strong)]"
      }`}
    >
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />

      {/* Node Header */}
      <div className="flex items-center justify-between border-b border-[var(--border)] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: meta.dot }}
          />
          <Icon className="h-4 w-4 shrink-0 text-[var(--ink-3)]" strokeWidth={1.5} />
          <input
            aria-label="节点名称"
            title={data.label}
            value={data.label}
            onChange={(e) => data.onUpdate?.({ label: e.target.value })}
            className="nodrag min-w-0 flex-1 bg-transparent text-sm font-semibold text-[var(--ink-1)] outline-none"
          />
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {data.nodeType !== "upload" && !(data.remake && ["script","text"].includes(data.nodeType)) && (
            <button
              onClick={data.onQuery || data.onRun}
              disabled={data.approved || (data.status === "running" && !data.remake && !data.onQuery)}
              title={data.approved ? "到作品模式解除锁定后可运行" : data.onQuery ? "查看生成任务" : "运行此节点"}
              className="nodrag flex min-h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--panel-3)] px-2 text-xs font-medium text-[var(--ink-1)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--on-accent)] disabled:opacity-50"
            >
              {data.status === "running" ? (
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
              ) : (
                <Play className="h-3 w-3" strokeWidth={1.5} />
              )}
              <span>{data.approved ? "已定稿" : data.onQuery ? "查询" : "运行"}</span>
            </button>
          )}
          <button
            onClick={() => data.onDuplicate?.()}
            title="复制节点"
            className="nodrag rounded-md p-1 text-[var(--ink-3)] transition-colors hover:text-[var(--ink-1)]"
          >
            <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <button
            onClick={() => data.onDelete?.()}
            title="删除节点"
            className="nodrag rounded-md p-1 text-[var(--ink-3)] transition-colors hover:text-[var(--down)]"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Node Body */}
      <div className="nodrag space-y-2.5 p-3.5 text-xs">
        {data.nodeType === "upload" && (
          <div className="space-y-2">
            <input
              ref={fileRef}
              type="file"
              accept={data.remake ? "image/png,image/webp,image/jpeg" : "image/*,video/*"}
              onChange={handleUpload}
              className="hidden"
            />
            {data.outputUrl ? (
              <div className="relative">
                {data.outputMediaType === "video" ? (
                  <video
                    src={data.outputUrl}
                    controls
                    className="h-40 w-full rounded-lg border border-[var(--border)] bg-black object-cover"
                  />
                ) : (
                  <img
                    src={data.outputUrl}
                    alt={data.label}
                    className="h-40 w-full rounded-lg border border-[var(--border)] object-cover"
                  />
                )}
                <div className="absolute bottom-2 right-2 flex gap-1">
                  <button
                    onClick={() => fileRef.current?.click()}
                    className="rounded-md bg-black/75 px-2 py-1 text-meta text-[var(--ink-1)]"
                  >
                    更换
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => fileRef.current?.click()}
                  className="flex h-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg)] text-xs text-[var(--ink-3)] hover:border-[var(--border-strong)] hover:text-[var(--ink-1)]"
                >
                  <Upload className="h-4 w-4" strokeWidth={1.5} />
                  <span>本地上传</span>
                </button>
                <button
                  onClick={() => data.onPickMedia?.()}
                  className="flex h-20 flex-col items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink-3)] hover:border-white/[0.2] hover:text-[var(--ink-1)]"
                >
                  <Layers className="h-4 w-4" strokeWidth={1.5} />
                  <span>从商品/素材选</span>
                </button>
              </div>
            )}
          </div>
        )}

        {(data.nodeType === "text" ||
          (data.nodeType === "script" && typeof data.content === "string") ||
          data.nodeType === "audio" ||
          data.nodeType === "video-compose") && (
          <div className="space-y-2">
            {data.nodeType === "audio" && (
              <div className="grid grid-cols-3 gap-1.5">
                <input
                  value={data.voiceTone || ""}
                  onChange={(e) => data.onUpdate?.({ voiceTone: e.target.value })}
                  placeholder="音色描述"
                  className="col-span-2 h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
                <select
                  value={data.voiceSpeed || "1.0x"}
                  onChange={(e) => data.onUpdate?.({ voiceSpeed: e.target.value })}
                  className="h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-1.5 font-mono text-xs text-[var(--ink-2)] outline-none"
                >
                  <option value="0.85x">0.85x</option>
                  <option value="1.0x">1.0x</option>
                  <option value="1.15x">1.15x</option>
                  <option value="1.3x">1.3x</option>
                </select>
              </div>
            )}
            <textarea
              rows={4}
              aria-label="节点内容"
              value={data.content || ""}
              onChange={(e) => data.onUpdate?.({ content: e.target.value })}
              className="w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-base leading-relaxed text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
            />
            {data.status === "done" && data.textSkillId === "editable-type-layout" && (
              <TypeProof content={data.content || ""} />
            )}
            {data.nextSkills?.map(next => (
              <Link key={next.href} className="nodrag block text-sm text-[var(--accent)]" href={next.href}>
                带入{next.name} →
              </Link>
            ))}
          </div>
        )}

        {data.nodeType === "script" && (
          <div className="space-y-2">
            {(data.shots || []).map((s, idx) => (
              <div
                key={s.id}
                className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-meta"
              >
                <div className="flex items-center justify-between font-medium text-[var(--ink-1)]">
                  <span>
                    <span className="font-mono text-[var(--ink-3)]">0{idx + 1}</span> {s.shot}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[var(--ink-3)] tabular-nums">{s.duration}</span>
                    {(data.shots || []).length > 1 && (
                      <button
                        onClick={() =>
                          data.onUpdate?.({
                            shots: (data.shots || []).filter((x) => x.id !== s.id),
                          })
                        }
                        className="text-[var(--ink-3)] hover:text-[var(--down)]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
                <input
                  value={s.visual}
                  onChange={(e) =>
                    data.onUpdate?.({
                      shots: (data.shots || []).map((x) =>
                        x.id === s.id ? { ...x, visual: e.target.value } : x
                      ),
                    })
                  }
                  placeholder="画面描述"
                  className="w-full rounded border border-[var(--border)] bg-[var(--panel-2)] px-2 py-1 text-xs text-[var(--ink-2)] outline-none focus:border-[var(--accent)]"
                />
                <input
                  value={s.voiceover}
                  onChange={(e) =>
                    data.onUpdate?.({
                      shots: (data.shots || []).map((x) =>
                        x.id === s.id ? { ...x, voiceover: e.target.value } : x
                      ),
                    })
                  }
                  placeholder="口播台词"
                  className="w-full rounded border border-[var(--border)] bg-[var(--panel-2)] px-2 py-1 text-xs text-[var(--ink-3)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            ))}
            <button
              onClick={() =>
                data.onUpdate?.({
                  shots: [
                    ...(data.shots || []),
                    {
                      id: `shot-${Date.now()}`,
                      shot: `镜头 ${(data.shots || []).length + 1}`,
                      duration: "3s",
                      visual: "补充新镜头画面描述",
                      camera: "平缓推近",
                      voiceover: "补充对应口播文案",
                    },
                  ],
                })
              }
              className="flex h-7 w-full items-center justify-center gap-1 rounded-lg border border-dashed border-[var(--border-strong)] text-xs text-[var(--ink-3)] hover:border-white/[0.2] hover:text-[var(--ink-1)]"
            >
              <Plus className="h-3 w-3" /> 添加分镜
            </button>
          </div>
        )}

        {data.nodeType === "director" && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-[var(--ink-3)]">焦段</span>
              <select
                value={data.focalLength || "50mm"}
                onChange={(e) => data.onUpdate?.({ focalLength: e.target.value })}
                className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs text-[var(--ink-1)] outline-none"
              >
                <option value="24mm">24mm</option>
                <option value="35mm">35mm</option>
                <option value="50mm">50mm</option>
                <option value="85mm">85mm</option>
                <option value="135mm">135mm</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[var(--ink-3)]">机位</span>
              <input
                value={data.shotAngle || "平视 10°"}
                onChange={(e) => data.onUpdate?.({ shotAngle: e.target.value })}
                className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--ink-1)] outline-none"
              />
            </label>
            <label className="col-span-2 space-y-1">
              <span className="text-[var(--ink-3)]">运镜轨迹</span>
              <input
                value={data.cameraMove || "30° 弧线环绕"}
                onChange={(e) => data.onUpdate?.({ cameraMove: e.target.value })}
                className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--ink-1)] outline-none"
              />
            </label>
            <Link
              href="/apps/director"
              className="col-span-2 flex h-7 items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--accent)] hover:bg-[var(--panel-3)]"
            >
              <ExternalLink className="h-3 w-3" /> 打开 3D 导演台全屏视口
            </Link>
          </div>
        )}

        {(data.nodeType === "image" ||
          data.nodeType === "video" ||
          data.nodeType === "image-editor") && (
          <div className="space-y-2">
            {data.nodeType === "image-editor" && (
              <div className="flex items-center justify-between gap-2">
                <select
                  value={data.editMode || "局部替换填充"}
                  onChange={(e) => data.onUpdate?.({ editMode: e.target.value })}
                  className="h-7 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--ink-1)] outline-none"
                >
                  <option value="局部替换填充">局部替换填充</option>
                  <option value="抠图换背景">抠图换背景</option>
                  <option value="智能消除">智能消除</option>
                  <option value="超清放大 4K">超清放大 4K</option>
                </select>
                <Link
                  href="/apps/region"
                  className="flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--accent)] hover:bg-[var(--panel-3)]"
                >
                  <ExternalLink className="h-3 w-3" /> 涂抹台
                </Link>
              </div>
            )}
            <textarea
              rows={3}
              aria-label="节点提示词"
              value={data.prompt || ""}
              onChange={(e) => data.onUpdate?.({ prompt: e.target.value })}
              placeholder="提示词（上游连线内容将自动注入）"
              className="w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-base text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none focus:border-[var(--accent)]"
            />
            <select
              value={
                data.model ||
                (data.nodeType === "video" ? "kling-v2-6" : "fal-ai/flux-2-pro")
              }
              onChange={(e) => data.onUpdate?.({ model: e.target.value })}
              className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs text-[var(--ink-2)] outline-none"
            >
              {data.model &&
                !(data.nodeType === "video" ? LATEST_VIDEO_MODELS : LATEST_IMAGE_MODELS).some(
                  (m) => m.id === data.model
                ) && <option value={data.model}>{data.model} (自定义)</option>}
              {(data.nodeType === "video" ? LATEST_VIDEO_MODELS : LATEST_IMAGE_MODELS).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.provider})
                </option>
              ))}
            </select>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="画幅"
                value={data.aspectRatio || (data.nodeType === "video" ? "16:9" : "3:4")}
                onChange={(e) => data.onUpdate?.({ aspectRatio: e.target.value })}
                className="h-8 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 text-xs tabular-nums text-[var(--ink-2)] outline-none"
              >
                <option value="1:1">1:1</option>
                <option value="3:4">3:4</option>
                {data.nodeType === "image" && <option value="4:3">4:3</option>}
                <option value="9:16">9:16</option>
                <option value="16:9">16:9</option>
              </select>
              {data.nodeType === "video" ? (
                <select
                  value={data.duration || "5s"}
                  onChange={(e) => data.onUpdate?.({ duration: e.target.value })}
                  className="h-8 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 text-xs tabular-nums text-[var(--ink-2)] outline-none"
                >
                  <option value="5s">5s</option>
                  <option value="10s">10s</option>
                </select>
              ) : (
                <select
                  value={data.quality || "2K"}
                  onChange={(e) => data.onUpdate?.({ quality: e.target.value })}
                  className="h-8 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 text-xs tabular-nums text-[var(--ink-2)] outline-none"
                >
                  <option value="1K">1K</option>
                  <option value="2K">2K</option>
                  <option value="4K">4K</option>
                </select>
              )}
              <span className="ml-auto text-meta text-[var(--ink-3)]">
                {data.status === "done"
                  ? "就绪"
                  : data.status === "running"
                    ? "渲染中"
                    : data.status === "error"
                      ? "异常"
                      : "待运行"}
              </span>
            </div>
          </div>
        )}

        {data.outputUrl && data.outputMediaType!=="video" && <button className="studio-secondary" onClick={()=>data.onArtEdit?.()}><Layers size={14}/>编辑图像与图层</button>}

        {/* Output Preview */}
        {data.outputUrl && data.nodeType !== "upload" && (
          <div className="group relative overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--page)]">
            {data.outputMediaType === "video" ? (
              <video src={data.outputUrl} controls className="max-h-48 w-full bg-black" />
            ) : (
              <>
                <img
                  src={data.outputUrl}
                  alt={data.label}
                  className="max-h-44 w-full cursor-zoom-in object-contain"
                  onClick={() => data.onPreview?.(data.outputUrl!)}
                />
                <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                  <button
                    onClick={() => data.onPreview?.(data.outputUrl!)}
                    title="大图预览"
                    className="flex h-6 w-6 items-center justify-center rounded bg-black/75 text-white"
                  >
                    <Maximize2 className="h-3 w-3" />
                  </button>
                  <a
                    href={data.outputUrl}
                    download={`${data.label}.png`}
                    title="下载"
                    className="flex h-6 w-6 items-center justify-center rounded bg-black/75 text-white"
                  >
                    <Download className="h-3 w-3" />
                  </a>
                </div>
              </>
            )}
            {data.outputNote && (
              <div className="border-t border-[var(--border)] px-2.5 py-1.5 text-meta text-[var(--ink-3)]">
                {data.outputNote}
              </div>
            )}
          </div>
        )}
        {!data.outputUrl && data.outputNote && (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2 text-meta text-[var(--ink-2)]">
            {data.outputNote}
          </div>
        )}
      </div>
    </div>
  );
}
