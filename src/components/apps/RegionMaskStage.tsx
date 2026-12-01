"use client";

import React, { useEffect, useRef, useState } from "react";
import { Eraser, Paintbrush, RotateCcw, Square, Trash2 } from "lucide-react";

import { StudioImage } from "@/components/StudioImage";
import type { StudioImageKey } from "@/data/studioImages";

export type RegionEditMode = "局部替换" | "智能填充" | "智能消除";

interface RegionMaskStageProps {
  imageUrl: string | null;
  sample: StudioImageKey;
  regionMode: RegionEditMode;
  onChangeRegionMode: (m: RegionEditMode) => void;
  onLoadSample: () => void;
  onMaskChange: (hasMask: boolean) => void;
}

export function RegionMaskStage({
  imageUrl,
  sample,
  regionMode,
  onChangeRegionMode,
  onLoadSample,
  onMaskChange,
}: RegionMaskStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<"brush" | "rect" | "eraser">("brush");
  const [brushSize, setBrushSize] = useState(28);
  const [drawing, setDrawing] = useState(false);
  const [rectStart, setRectStart] = useState<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const [strokeCount, setStrokeCount] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    historyRef.current = [];
    setStrokeCount(0);
    onMaskChange(false);
  }, [imageUrl, onMaskChange]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (historyRef.current.length > 15) historyRef.current.shift();

    const pt = getPoint(e);
    setDrawing(true);

    if (tool === "rect") {
      setRectStart(pt);
      return;
    }

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = brushSize;
    if (tool === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0,0,0,1)";
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = "rgba(59, 130, 246, 0.55)";
    }
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
    ctx.stroke();
    ctx.restore();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const pt = getPoint(e);

    if (tool === "rect" && rectStart) {
      const prev = historyRef.current[historyRef.current.length - 1];
      if (prev) ctx.putImageData(prev, 0, 0);
      ctx.save();
      ctx.fillStyle = "rgba(59, 130, 246, 0.42)";
      ctx.strokeStyle = "#e5a03b";
      ctx.lineWidth = 2;
      const w = pt.x - rectStart.x;
      const h = pt.y - rectStart.y;
      ctx.fillRect(rectStart.x, rectStart.y, w, h);
      ctx.strokeRect(rectStart.x, rectStart.y, w, h);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = brushSize;
    if (tool === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0,0,0,1)";
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = "rgba(59, 130, 246, 0.55)";
    }
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();
  };

  const handlePointerUp = () => {
    if (!drawing) return;
    setDrawing(false);
    setRectStart(null);
    setStrokeCount((c) => c + 1);
    onMaskChange(true);
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || historyRef.current.length === 0) return;
    const prev = historyRef.current.pop()!;
    ctx.putImageData(prev, 0, 0);
    setStrokeCount((c) => Math.max(0, c - 1));
    if (historyRef.current.length === 0) onMaskChange(false);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    historyRef.current = [];
    setStrokeCount(0);
    onMaskChange(false);
  };

  return (
    <div className="flex w-full max-w-2xl flex-col items-center gap-4">
      {/* Mode & Tool Toolbar */}
      <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs">
        <div className="flex gap-1">
          {(["局部替换", "智能填充", "智能消除"] as RegionEditMode[]).map((m) => (
            <button
              key={m}
              onClick={() => onChangeRegionMode(m)}
              className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
                regionMode === m ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setTool("brush")}
            title="画笔涂抹"
            className={`flex h-7 items-center gap-1 rounded-md px-2 ${
              tool === "brush" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
            }`}
          >
            <Paintbrush className="h-3.5 w-3.5" />
            <span>画笔</span>
          </button>
          <button
            onClick={() => setTool("rect")}
            title="矩形框选"
            className={`flex h-7 items-center gap-1 rounded-md px-2 ${
              tool === "rect" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
            }`}
          >
            <Square className="h-3.5 w-3.5" />
            <span>框选</span>
          </button>
          <button
            onClick={() => setTool("eraser")}
            title="橡皮擦"
            className={`flex h-7 items-center gap-1 rounded-md px-2 ${
              tool === "eraser" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
            }`}
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
          <input
            type="range"
            min={10}
            max={64}
            value={brushSize}
            onChange={(e) => setBrushSize(Number(e.target.value))}
            className="w-16 accent-[var(--accent)]"
            title="画笔粗细"
          />
          <button
            onClick={handleUndo}
            title="撤销上一笔"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleClear}
            title="清空蒙版"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--down)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Mask Canvas */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg)]">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt="局部精修原图"
            className="pointer-events-none h-full w-full select-none object-contain"
          />
        ) : (
          <div className="lf-image-cover flex h-full w-full flex-col items-center justify-end gap-2 p-4 text-center">
            <StudioImage image={sample} sizes="(min-width: 768px) 670px, 100vw" className="lf-cover-photo" />
            <p className="text-xs text-white">选择自己的原图，或用这张茶礼图试画蒙版。</p>
            <button
              onClick={onLoadSample}
              className="h-8 rounded-lg border border-[var(--border-strong)] bg-[var(--panel-2)] px-3.5 text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
            >
              载入示例商品图体验涂抹
            </button>
          </div>
        )}

        <canvas
          ref={canvasRef}
          width={800}
          height={600}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className={`absolute inset-0 h-full w-full ${imageUrl ? "cursor-crosshair touch-none" : "pointer-events-none"}`}
        />
      </div>

      <div className="flex w-full items-center justify-between font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
        <span>模式：{regionMode} · 工具：{tool === "brush" ? `画笔 ${brushSize}px` : tool === "rect" ? "矩形框选" : "橡皮擦"}</span>
        <span>已标记选区笔触：{strokeCount}</span>
      </div>
    </div>
  );
}
