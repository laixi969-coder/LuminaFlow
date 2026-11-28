"use client";

import React, { useRef } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Clapperboard,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Play,
  Scissors,
  ScrollText,
  Trash2,
  Upload,
} from "lucide-react";
import type { CanvasNodeType, StudioNode, StudioNodeData } from "@/types/studio";
import { LATEST_IMAGE_MODELS, LATEST_VIDEO_MODELS } from "@/data/models";

export const NODE_META: Record<
  CanvasNodeType,
  { label: string; desc: string; dot: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }
> = {
  text: { label: "文字", desc: "剧本、广告词、品牌文案", dot: "#a1a1a6", icon: FileText },
  image: { label: "图片", desc: "主图、海报、商业静帧", dot: "#3b82f6", icon: ImageIcon },
  video: { label: "视频", desc: "可灵 / 即梦 / Fal 动态镜头", dot: "#4cc38a", icon: Film },
  audio: { label: "音频", desc: "口播配音与配乐", dot: "#a1a1a6", icon: Mic },
  script: { label: "脚本", desc: "结构化分镜表", dot: "#a1a1a6", icon: ScrollText },
  "video-compose": { label: "影片合成", desc: "多轨合成与成片导出", dot: "#4cc38a", icon: Scissors },
  "image-editor": { label: "图片编辑台", desc: "局部重绘与图层合成", dot: "#3b82f6", icon: Layers },
  director: { label: "导演台", desc: "机位、焦段与运镜参数", dot: "#d4a054", icon: Clapperboard },
  upload: { label: "素材上传", desc: "本地商品图与参考图", dot: "#85858b", icon: Upload },
};

interface StudioNodeCardProps extends NodeProps<StudioNode> {
  data: StudioNodeData & {
    onUpdate?: (patch: Partial<StudioNodeData>) => void;
    onDelete?: () => void;
    onRun?: () => void;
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
        outputMediaType: "image",
        status: "done",
      });
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className={`w-[312px] rounded-xl border bg-[#19191b] transition-colors duration-150 ${
        selected ? "border-[#3b82f6]" : "border-white/[0.1] hover:border-white/[0.18]"
      }`}
    >
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />

      {/* Node Header */}
      <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: meta.dot }}
          />
          <Icon className="h-4 w-4 shrink-0 text-[#85858b]" strokeWidth={1.5} />
          <input
            value={data.label}
            onChange={(e) => data.onUpdate?.({ label: e.target.value })}
            className="nodrag min-w-0 flex-1 bg-transparent text-xs font-medium text-[#ededed] outline-none"
          />
        </div>
        <div className="flex items-center gap-1">
          {data.nodeType !== "upload" && (
            <button
              onClick={() => data.onRun?.()}
              disabled={data.status === "running"}
              title="运行此节点"
              className="nodrag flex h-6 items-center gap-1 rounded-md border border-white/[0.08] bg-[#232325] px-2 text-[11px] font-medium text-[#ededed] transition-colors duration-150 hover:bg-[#ededed] hover:text-[#111112] disabled:opacity-50"
            >
              {data.status === "running" ? (
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
              ) : (
                <Play className="h-3 w-3" strokeWidth={1.5} />
              )}
              <span>运行</span>
            </button>
          )}
          <button
            onClick={() => data.onDelete?.()}
            title="删除节点"
            className="nodrag rounded-md p-1 text-[#85858b] transition-colors duration-150 hover:text-[#e5484d]"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Node Body */}
      <div className="nodrag space-y-2.5 p-3.5 text-xs">
        {data.nodeType === "upload" && (
          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleUpload}
              className="hidden"
            />
            {data.outputUrl ? (
              <div className="relative">
                <img
                  src={data.outputUrl}
                  alt={data.label}
                  className="h-40 w-full rounded-lg border border-white/[0.08] object-cover"
                />
                <button
                  onClick={() => fileRef.current?.click()}
                  className="absolute bottom-2 right-2 rounded-md bg-black/75 px-2 py-1 text-[11px] text-[#ededed]"
                >
                  更换
                </button>
              </div>
            ) : (
              <button
                onClick={() => fileRef.current?.click()}
                className="flex h-24 w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/[0.12] bg-[#141415] text-[#85858b] transition-colors duration-150 hover:border-white/[0.25] hover:text-[#ededed]"
              >
                <Upload className="h-4 w-4" strokeWidth={1.5} />
                <span>选择本地参考图</span>
              </button>
            )}
          </div>
        )}

        {(data.nodeType === "text" ||
          data.nodeType === "audio" ||
          data.nodeType === "video-compose") && (
          <div className="space-y-2">
            {data.nodeType === "audio" && (
              <input
                value={data.voiceTone || ""}
                onChange={(e) => data.onUpdate?.({ voiceTone: e.target.value })}
                placeholder="音色与语速"
                className="h-8 w-full rounded-lg border border-white/[0.08] bg-[#141415] px-2.5 text-xs text-[#ededed] outline-none focus:border-[#3b82f6]"
              />
            )}
            <textarea
              rows={4}
              value={data.content || ""}
              onChange={(e) => data.onUpdate?.({ content: e.target.value })}
              className="w-full resize-none rounded-lg border border-white/[0.08] bg-[#141415] p-2.5 text-xs leading-relaxed text-[#ededed] outline-none focus:border-[#3b82f6]"
            />
          </div>
        )}

        {data.nodeType === "script" && (
          <div className="space-y-2">
            {(data.shots || []).map((s, idx) => (
              <div
                key={s.id}
                className="rounded-lg border border-white/[0.08] bg-[#141415] p-2.5 text-[11px]"
              >
                <div className="flex items-center justify-between font-medium text-[#ededed]">
                  <span>
                    <span className="font-mono text-[#85858b]">0{idx + 1}</span> {s.shot}
                  </span>
                  <span className="font-mono text-[#85858b] tabular-nums">{s.duration}</span>
                </div>
                <div className="mt-1 text-[#a1a1a6]">{s.visual}</div>
                <div className="mt-1 text-[#85858b]">
                  {s.camera} · {s.voiceover}
                </div>
              </div>
            ))}
          </div>
        )}

        {data.nodeType === "director" && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-[#85858b]">焦段</span>
              <select
                value={data.focalLength || "50mm"}
                onChange={(e) => data.onUpdate?.({ focalLength: e.target.value })}
                className="h-8 w-full rounded-lg border border-white/[0.08] bg-[#141415] px-2 font-mono text-xs text-[#ededed] outline-none"
              >
                <option value="24mm">24mm</option>
                <option value="35mm">35mm</option>
                <option value="50mm">50mm</option>
                <option value="85mm">85mm</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#85858b]">机位</span>
              <input
                value={data.shotAngle || "平视 10°"}
                onChange={(e) => data.onUpdate?.({ shotAngle: e.target.value })}
                className="h-8 w-full rounded-lg border border-white/[0.08] bg-[#141415] px-2 text-xs text-[#ededed] outline-none"
              />
            </label>
            <label className="col-span-2 space-y-1">
              <span className="text-[#85858b]">运镜轨迹</span>
              <input
                value={data.cameraMove || "30° 弧线环绕"}
                onChange={(e) => data.onUpdate?.({ cameraMove: e.target.value })}
                className="h-8 w-full rounded-lg border border-white/[0.08] bg-[#141415] px-2 text-xs text-[#ededed] outline-none"
              />
            </label>
          </div>
        )}

        {(data.nodeType === "image" ||
          data.nodeType === "video" ||
          data.nodeType === "image-editor") && (
          <div className="space-y-2">
            <textarea
              rows={3}
              value={data.prompt || ""}
              onChange={(e) => data.onUpdate?.({ prompt: e.target.value })}
              placeholder="提示词（上游连线内容将自动注入）"
              className="w-full resize-none rounded-lg border border-white/[0.08] bg-[#141415] p-2.5 text-xs text-[#ededed] placeholder-[#85858b] outline-none focus:border-[#3b82f6]"
            />
            <select
              value={
                data.model ||
                (data.nodeType === "video" ? "kling-v2-6" : "fal-ai/flux-2-pro")
              }
              onChange={(e) => data.onUpdate?.({ model: e.target.value })}
              className="h-8 w-full rounded-lg border border-white/[0.08] bg-[#141415] px-2 font-mono text-[11px] text-[#a1a1a6] outline-none"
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
            <div className="flex items-center gap-1.5">
              <select
                value={data.aspectRatio || (data.nodeType === "video" ? "16:9" : "3:4")}
                onChange={(e) => data.onUpdate?.({ aspectRatio: e.target.value })}
                className="h-7 rounded-md border border-white/[0.08] bg-[#141415] px-2 font-mono text-[11px] text-[#a1a1a6] outline-none"
              >
                <option value="1:1">1:1</option>
                <option value="3:4">3:4</option>
                <option value="9:16">9:16</option>
                <option value="16:9">16:9</option>
              </select>
              {data.nodeType === "video" ? (
                <select
                  value={data.duration || "5s"}
                  onChange={(e) => data.onUpdate?.({ duration: e.target.value })}
                  className="h-7 rounded-md border border-white/[0.08] bg-[#141415] px-2 font-mono text-[11px] text-[#a1a1a6] outline-none"
                >
                  <option value="5s">5s</option>
                  <option value="10s">10s</option>
                </select>
              ) : (
                <select
                  value={data.quality || "2K"}
                  onChange={(e) => data.onUpdate?.({ quality: e.target.value })}
                  className="h-7 rounded-md border border-white/[0.08] bg-[#141415] px-2 font-mono text-[11px] text-[#a1a1a6] outline-none"
                >
                  <option value="1K">1K</option>
                  <option value="2K">2K</option>
                  <option value="4K">4K</option>
                </select>
              )}
              <span className="ml-auto font-mono text-[11px] text-[#85858b]">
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

        {/* Output Preview */}
        {data.outputUrl && data.nodeType !== "upload" && (
          <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#0f0f10]">
            {data.outputMediaType === "video" ? (
              <video src={data.outputUrl} controls className="max-h-48 w-full bg-black" />
            ) : (
              <img src={data.outputUrl} alt={data.label} className="max-h-44 w-full object-cover" />
            )}
            {data.outputNote && (
              <div className="border-t border-white/[0.06] px-2.5 py-1.5 text-[11px] text-[#85858b]">
                {data.outputNote}
              </div>
            )}
          </div>
        )}
        {!data.outputUrl && data.outputNote && (
          <div className="rounded-lg border border-white/[0.08] bg-[#141415] px-2.5 py-2 text-[11px] text-[#a1a1a6]">
            {data.outputNote}
          </div>
        )}
      </div>
    </div>
  );
}
