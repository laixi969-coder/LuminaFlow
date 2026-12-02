"use client";

import React, { useRef, useState } from "react";
import { studioImageUrl, type StudioImageKey } from "@/data/studioImages";
import { Check, Compass, RotateCcw } from "lucide-react";

interface DirectorViewportStageProps {
  refImage: string | null;
  azimuth: number;
  elevation: number;
  focalLength: string;
  subjectType: string;
  cameraMove: string;
  onChangeAzimuth: (v: number) => void;
  onChangeElevation: (v: number) => void;
  onChangeFocalLength: (v: string) => void;
  onChangeSubjectType: (v: string) => void;
  onChangeCameraMove: (v: string) => void;
  onConfirmComposition: () => void;
}

const SUBJECT_IMAGES: Record<string, StudioImageKey> = {
  产品静物: "cyber-audio",
  人物模特: "character-portrait",
  室内场景: "wood-rack",
  汽车大件: "road-still",
};

const ANGLE_PRESETS = [
  { label: "平视标准", az: 0, el: 0, fl: "50mm", move: "固定三脚架（无位移）", note: "中性客观，无权力倾向" },
  { label: "英雄低仰拍", az: 24, el: -18, fl: "35mm", move: "5秒匀速缓推（Dolly In）", note: "仰视放大气场，主体显得高大尊贵" },
  { label: "电商 45° 俯拍", az: -35, el: 32, fl: "50mm", move: "固定三脚架（无位移）", note: "清晰交代台面布局与体积结构" },
  { label: "特写微距", az: 12, el: 6, fl: "85mm", move: "5秒匀速缓推（Dolly In）", note: "浅景深聚焦材质肌理与反光细节" },
  { label: "广角张力", az: -48, el: -12, fl: "24mm", move: "低位缓慢升起（Crane Up）", note: "近大远小强化前景透视冲击" },
];

const EMOTION_PRESETS = [
  { label: "权力·威压", az: 0, el: -20, fl: "50mm", move: "固定三脚架（无位移）", note: "低角度正面居中，仰视令主体不可动摇" },
  { label: "孤独·疏离", az: 145, el: 12, fl: "24mm", move: "5秒缓慢拉出（Pull Out）", note: "略高背影配广角负空间，切忌给特写" },
  { label: "亲密·信任", az: 35, el: -6, fl: "85mm", move: "固定三脚架（无位移）", note: "四分之三侧略低平视 + 85mm 浅景深" },
  { label: "压迫·被困", az: 0, el: 28, fl: "85mm", move: "5秒匀速缓推（Dolly In）", note: "高角度中长焦压缩空间，无退路感" },
  { label: "紧张·窥视", az: -75, el: 4, fl: "135mm", move: "手持轻微抖动（Handheld）", note: "长焦侧面加前景遮挡与轻微手持" },
  { label: "悲伤·克制", az: 110, el: 14, fl: "85mm", move: "固定三脚架（无位移）", note: "略高侧背与留白，悲伤不需要运镜" },
];

const CAMERA_MOVE_OPTIONS = [
  "固定三脚架（无位移）",
  "5秒匀速缓推（Dolly In）",
  "5秒缓慢拉出（Pull Out）",
  "90° 缓慢环绕（Arc）",
  "缓慢水平横移（Truck）",
  "手持轻微抖动（Handheld）",
  "低位缓慢升起（Crane Up）",
  "水平慢摇扫视（Pan）",
];

export function DirectorViewportStage({
  refImage,
  azimuth,
  elevation,
  focalLength,
  subjectType,
  cameraMove,
  onChangeAzimuth,
  onChangeElevation,
  onChangeFocalLength,
  onChangeSubjectType,
  onChangeCameraMove,
  onConfirmComposition,
}: DirectorViewportStageProps) {
  const dragStartRef = useRef<{ x: number; y: number; az: number; el: number } | null>(null);
  const [locked, setLocked] = useState(false);
  const [activePresetNote, setActivePresetNote] = useState<string | null>(null);

  const scale =
    focalLength === "135mm"
      ? 1.32
      : focalLength === "85mm"
        ? 1.18
        : focalLength === "50mm"
          ? 1
          : focalLength === "35mm"
            ? 0.88
            : 0.78;

  return (
    <div className="w-full max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-medium text-[var(--ink-1)]">
          <Compass className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} />
          <span>3D 导演台取景视口（在画布上按住拖拽自由环绕机位）</span>
        </div>
        <button
          onClick={() => {
            onChangeAzimuth(0);
            onChangeElevation(8);
            onChangeFocalLength("50mm");
            setLocked(false);
          }}
          className="flex items-center gap-1 text-[var(--ink-3)] hover:text-[var(--ink-1)]"
        >
          <RotateCcw className="h-3.5 w-3.5" /> 重置机位
        </button>
      </div>

      {/* 3D Orbit Viewport */}
      <div
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragStartRef.current = { x: e.clientX, y: e.clientY, az: azimuth, el: elevation };
        }}
        onPointerMove={(e) => {
          if (!dragStartRef.current) return;
          const dx = e.clientX - dragStartRef.current.x;
          const dy = e.clientY - dragStartRef.current.y;
          onChangeAzimuth(Math.max(-180, Math.min(180, Math.round(dragStartRef.current.az + dx * 0.6))));
          onChangeElevation(Math.max(-45, Math.min(60, Math.round(dragStartRef.current.el - dy * 0.4))));
        }}
        onPointerUp={() => {
          dragStartRef.current = null;
        }}
        className="relative flex h-80 w-full cursor-grab items-center justify-center overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] active:cursor-grabbing touch-none"
        style={{ perspective: "900px" }}
      >
        {/* Rule of thirds reticle */}
        <div className="pointer-events-none absolute inset-6 border border-[var(--border)]">
          <div className="absolute inset-y-0 left-1/3 w-px bg-white/[0.05]" />
          <div className="absolute inset-y-0 left-2/3 w-px bg-white/[0.05]" />
          <div className="absolute inset-x-0 top-1/3 h-px bg-white/[0.05]" />
          <div className="absolute inset-x-0 top-2/3 h-px bg-white/[0.05]" />
        </div>

        {/* 3D Stage Floor & Subject */}
        <div
          className="relative flex items-center justify-center transition-transform duration-75"
          style={{
            transform: `rotateX(${-elevation * 0.75}deg) rotateY(${azimuth * 0.55}deg) scale(${scale})`,
            transformStyle: "preserve-3d",
          }}
        >
          <div className="relative flex h-44 w-44 flex-col items-center justify-center overflow-hidden rounded-xl border border-[var(--accent)] bg-[var(--panel-2)] shadow-[0_24px_48px_rgba(0,0,0,0.65)]">
            <img
              src={refImage || studioImageUrl(SUBJECT_IMAGES[subjectType] ?? "cyber-audio")}
              alt={refImage ? "取景参考主体" : `${subjectType}取景示例`}
              draggable={false}
              className="pointer-events-none h-full w-full object-cover"
            />
            {!refImage && <span className="absolute bottom-2 left-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-white">示例 · {subjectType}</span>}
          </div>
        </div>

        {/* HUD Readout */}
        <div className="pointer-events-none absolute bottom-3 left-4 flex items-center gap-3 font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
          <span>AZ {azimuth}°</span>
          <span>EL {elevation}°</span>
          <span>LENS {focalLength}</span>
          <span>MOVE {cameraMove}</span>
        </div>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            setLocked(true);
            onConfirmComposition();
          }}
          className="absolute bottom-3 right-4 flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--on-accent)] hover:bg-white"
        >
          {locked && <Check className="h-3.5 w-3.5" />}
          <span>{locked ? "构图已确认 · 点击生成" : "确认构图"}</span>
        </button>
      </div>

      {/* Angle Presets, Emotion Presets & Subject Selector */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[var(--ink-3)]">常规机位</span>
            {ANGLE_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                title={p.note}
                onClick={() => {
                  onChangeAzimuth(p.az);
                  onChangeElevation(p.el);
                  onChangeFocalLength(p.fl);
                  onChangeCameraMove(p.move);
                  setActivePresetNote(`${p.label}：${p.note}`);
                }}
                className="rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 py-1.5 text-xs text-[var(--ink-2)] hover:border-[var(--accent)] hover:text-[var(--ink-1)]"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <select
              value={subjectType}
              onChange={(e) => onChangeSubjectType(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2 text-xs text-[var(--ink-1)] outline-none"
            >
              {Object.keys(SUBJECT_IMAGES).map((subject) => (
                <option key={subject} value={subject}>{subject}</option>
              ))}
            </select>
            <select
              value={cameraMove}
              onChange={(e) => onChangeCameraMove(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2 text-xs text-[var(--ink-1)] outline-none"
            >
              {!CAMERA_MOVE_OPTIONS.includes(cameraMove) && (
                <option value={cameraMove}>{cameraMove}</option>
              )}
              {CAMERA_MOVE_OPTIONS.map((move) => (
                <option key={move} value={move}>{move}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-[var(--ink-3)]">情绪处方</span>
          {EMOTION_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              title={p.note}
              onClick={() => {
                onChangeAzimuth(p.az);
                onChangeElevation(p.el);
                onChangeFocalLength(p.fl);
                onChangeCameraMove(p.move);
                setActivePresetNote(`${p.label}：${p.note}`);
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 py-1 text-[11px] text-[var(--ink-2)] hover:border-[var(--accent)] hover:text-[var(--ink-1)]"
            >
              {p.label}
            </button>
          ))}
        </div>

        {activePresetNote && (
          <p className="text-[11px] text-[var(--ink-3)]">{activePresetNote}</p>
        )}
      </div>
    </div>
  );
}
