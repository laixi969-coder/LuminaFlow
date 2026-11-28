"use client";

import React, { useRef, useState } from "react";
import type { LightSourceConfig } from "@/types/studio";

interface LightingSphereStageProps {
  refImage: string | null;
  lights: LightSourceConfig[];
  selectedLightId: string;
  ambientIntensity: number;
  onSelectLight: (id: string) => void;
  onUpdateLights: (lights: LightSourceConfig[]) => void;
  onChangeAmbient: (v: number) => void;
}

const LIGHTING_PRESETS: Array<{ name: string; ambient: number; lights: LightSourceConfig[] }> = [
  {
    name: "商业棚拍柔光",
    ambient: 45,
    lights: [
      { id: "key", label: "主光 Key", x: -0.45, y: -0.35, intensity: 85, kelvin: 5200, color: "#ffd9a8" },
      { id: "fill", label: "辅光 Fill", x: 0.55, y: 0.15, intensity: 50, kelvin: 6000, color: "#93c5fd" },
      { id: "rim", label: "轮廓光 Rim", x: 0.1, y: -0.72, intensity: 70, kelvin: 7000, color: "#38bdf8" },
    ],
  },
  {
    name: "黄金日落暖调",
    ambient: 30,
    lights: [
      { id: "key", label: "主光 Key", x: -0.68, y: -0.1, intensity: 95, kelvin: 3200, color: "#fb923c" },
      { id: "fill", label: "辅光 Fill", x: 0.5, y: 0.25, intensity: 35, kelvin: 4800, color: "#fde68a" },
      { id: "rim", label: "轮廓光 Rim", x: 0.35, y: -0.65, intensity: 80, kelvin: 3500, color: "#f59e0b" },
    ],
  },
  {
    name: "冷调科技暗房",
    ambient: 18,
    lights: [
      { id: "key", label: "主光 Key", x: -0.5, y: -0.55, intensity: 80, kelvin: 7200, color: "#60a5fa" },
      { id: "fill", label: "辅光 Fill", x: 0.6, y: 0.3, intensity: 25, kelvin: 8000, color: "#38bdf8" },
      { id: "rim", label: "轮廓光 Rim", x: 0.0, y: -0.82, intensity: 92, kelvin: 8500, color: "#22d3ee" },
    ],
  },
  {
    name: "戏剧侧逆光",
    ambient: 15,
    lights: [
      { id: "key", label: "主光 Key", x: -0.78, y: -0.2, intensity: 92, kelvin: 4400, color: "#fdba74" },
      { id: "fill", label: "辅光 Fill", x: 0.65, y: 0.4, intensity: 15, kelvin: 6500, color: "#94a3b8" },
      { id: "rim", label: "轮廓光 Rim", x: 0.72, y: -0.45, intensity: 88, kelvin: 6800, color: "#e0f2fe" },
    ],
  },
  {
    name: "赛博双色霓虹",
    ambient: 22,
    lights: [
      { id: "key", label: "主光 Key", x: -0.6, y: -0.25, intensity: 88, kelvin: 4000, color: "#ec4899" },
      { id: "fill", label: "辅光 Fill", x: 0.62, y: 0.15, intensity: 76, kelvin: 7800, color: "#06b6d4" },
      { id: "rim", label: "轮廓光 Rim", x: 0.0, y: -0.75, intensity: 70, kelvin: 6500, color: "#e5a03b" },
    ],
  },
  {
    name: "高调白底通透",
    ambient: 82,
    lights: [
      { id: "key", label: "主光 Key", x: -0.25, y: -0.45, intensity: 75, kelvin: 5600, color: "#f5f6fa" },
      { id: "fill", label: "辅光 Fill", x: 0.35, y: -0.2, intensity: 72, kelvin: 5600, color: "#f8fafc" },
      { id: "rim", label: "轮廓光 Rim", x: 0.0, y: -0.7, intensity: 60, kelvin: 6000, color: "#e2e8f0" },
    ],
  },
];

export function LightingSphereStage({
  refImage,
  lights,
  selectedLightId,
  ambientIntensity,
  onSelectLight,
  onUpdateLights,
  onChangeAmbient,
}: LightingSphereStageProps) {
  const sphereRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const activeLight = lights.find((l) => l.id === selectedLightId) || lights[0];

  const moveLightToPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = sphereRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(-0.9, Math.min(0.9, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-0.9, Math.min(0.9, ((e.clientY - rect.top) / rect.height) * 2 - 1));
    onUpdateLights(
      lights.map((l) => (l.id === selectedLightId ? { ...l, x: nx, y: ny } : l))
    );
  };

  return (
    <div className="w-full max-w-xl space-y-5 text-center">
      <div className="space-y-1">
        <div className="text-sm font-medium text-[var(--ink-1)]">
          三光源球面布光舞台（支持直接拖拽光源球点调整方位）
        </div>
        <div className="text-xs text-[var(--ink-3)]">
          点击或拖拽球面移动「{activeLight.label}」，亦可一键套用下方影棚布光预设
        </div>
      </div>

      {/* Sphere */}
      <div
        ref={sphereRef}
        onPointerDown={(e) => {
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          moveLightToPointer(e);
        }}
        onPointerMove={(e) => {
          if (dragging) moveLightToPointer(e);
        }}
        onPointerUp={() => setDragging(false)}
        className="relative mx-auto h-80 w-80 cursor-grab overflow-hidden rounded-full border border-white/[0.15] bg-[var(--bg)] active:cursor-grabbing touch-none"
      >
        {refImage ? (
          <img
            src={refImage}
            alt="subject"
            style={{ filter: `brightness(${0.55 + (ambientIntensity / 100) * 0.65})` }}
            className="pointer-events-none h-full w-full select-none object-cover"
          />
        ) : (
          <div
            className="pointer-events-none flex h-full w-full items-center justify-center"
            style={{
              background: `radial-gradient(circle at 50% 45%, rgba(255,255,255,${
                0.04 + (ambientIntensity / 100) * 0.14
              }), #0a0b0e 72%)`,
            }}
          >
            <div className="h-28 w-28 rounded-2xl border border-[var(--border-strong)] bg-[var(--panel-2)]/80 shadow-2xl" />
          </div>
        )}

        {/* Longitude / Latitude Guides */}
        <div className="pointer-events-none absolute inset-6 rounded-full border border-dashed border-[var(--border)]" />
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/[0.07]" />
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/[0.07]" />

        {lights.map((l) => (
          <div
            key={l.id}
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(circle at ${((l.x + 1) / 2) * 100}% ${
                ((l.y + 1) / 2) * 100
              }%, ${l.color}${Math.round((l.intensity / 100) * 145)
                .toString(16)
                .padStart(2, "0")} 0%, transparent 62%)`,
            }}
          />
        ))}

        {lights.map((l) => (
          <button
            key={l.id}
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelectLight(l.id);
              setDragging(true);
            }}
            style={{
              left: `${((l.x + 1) / 2) * 100}%`,
              top: `${((l.y + 1) / 2) * 100}%`,
              backgroundColor: l.color,
            }}
            className={`absolute -ml-3.5 -mt-3.5 flex h-7 w-7 items-center justify-center rounded-full border font-mono text-[10px] font-semibold text-[var(--on-accent)] shadow-lg transition-transform ${
              selectedLightId === l.id
                ? "scale-110 border-white ring-2 ring-white/50"
                : "border-black/40 opacity-85"
            }`}
          >
            {l.id[0].toUpperCase()}
          </button>
        ))}
      </div>

      <div className="font-mono text-xs text-[var(--ink-3)] tabular-nums">
        {activeLight.label} · 方位 ({Math.round(activeLight.x * 90)}°, {Math.round(-activeLight.y * 90)}°) ·{" "}
        {activeLight.intensity}% · {activeLight.kelvin}K · 环境光 {ambientIntensity}%
      </div>

      {/* Presets */}
      <div className="flex flex-wrap justify-center gap-1.5">
        {LIGHTING_PRESETS.map((preset) => (
          <button
            key={preset.name}
            onClick={() => {
              onUpdateLights(preset.lights);
              onChangeAmbient(preset.ambient);
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 py-1.5 text-xs text-[var(--ink-2)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink-1)]"
          >
            {preset.name}
          </button>
        ))}
      </div>
    </div>
  );
}
