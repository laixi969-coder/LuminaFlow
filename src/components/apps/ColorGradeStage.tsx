"use client";

import React, { useState } from "react";

export interface ColorGradeConfig {
  lut: string;
  exposure: number;
  contrast: number;
  saturation: number;
  warmth: number;
}

interface ColorGradeStageProps {
  refImage: string | null;
  config: ColorGradeConfig;
  onChange: (patch: Partial<ColorGradeConfig>) => void;
}

export const LUT_PRESETS: Array<{ name: string; filter: string; values: ColorGradeConfig }> = [
  {
    name: "电影青橙 Teal & Orange",
    filter: "contrast(1.12) saturate(1.18) sepia(0.12) hue-rotate(-8deg)",
    values: { lut: "电影青橙 Teal & Orange", exposure: 102, contrast: 112, saturation: 118, warmth: 8 },
  },
  {
    name: "柯达胶片 Kodak 2383",
    filter: "contrast(1.16) saturate(1.08) sepia(0.18)",
    values: { lut: "柯达胶片 Kodak 2383", exposure: 100, contrast: 116, saturation: 108, warmth: 14 },
  },
  {
    name: "日系清透",
    filter: "brightness(1.08) contrast(0.92) saturate(0.9) hue-rotate(8deg)",
    values: { lut: "日系清透", exposure: 108, contrast: 92, saturation: 90, warmth: -10 },
  },
  {
    name: "暗调高级灰",
    filter: "brightness(0.92) contrast(1.22) saturate(0.72)",
    values: { lut: "暗调高级灰", exposure: 92, contrast: 122, saturation: 72, warmth: -6 },
  },
  {
    name: "暖金商业",
    filter: "brightness(1.04) contrast(1.08) saturate(1.15) sepia(0.22)",
    values: { lut: "暖金商业", exposure: 104, contrast: 108, saturation: 115, warmth: 20 },
  },
  {
    name: "高对比黑白",
    filter: "grayscale(1) contrast(1.3)",
    values: { lut: "高对比黑白", exposure: 100, contrast: 130, saturation: 0, warmth: 0 },
  },
];

export function ColorGradeStage({ refImage, config, onChange }: ColorGradeStageProps) {
  const [splitPercent, setSplitPercent] = useState(50);

  const cssFilter = `brightness(${config.exposure / 100}) contrast(${config.contrast / 100}) saturate(${
    config.saturation / 100
  }) sepia(${Math.max(0, config.warmth) / 100}) hue-rotate(${
    config.warmth < 0 ? config.warmth : 0
  }deg)`;

  return (
    <div className="w-full max-w-2xl space-y-4">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[var(--ink-1)]">电影级 LUT 实时前后对比舞台</span>
        <span className="font-mono text-[var(--ink-3)]">{config.lut}</span>
      </div>

      {/* Split Comparison Preview */}
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg)]">
        {refImage ? (
          <>
            {/* Original (Right) */}
            <img src={refImage} alt="original" className="h-full w-full object-cover" />
            {/* Graded (Left Clipped) */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
            >
              <img
                src={refImage}
                alt="graded"
                style={{ filter: cssFilter }}
                className="h-full w-full object-cover"
              />
            </div>
          </>
        ) : (
          <>
            <div
              className="h-full w-full"
              style={{
                background: "linear-gradient(135deg, #1e293b 0%, #475569 50%, #94a3b8 100%)",
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                clipPath: `inset(0 ${100 - splitPercent}% 0 0)`,
                background: "linear-gradient(135deg, #1e293b 0%, #475569 50%, #94a3b8 100%)",
                filter: cssFilter,
              }}
            />
          </>
        )}

        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/80"
          style={{ left: `${splitPercent}%` }}
        />
        <span className="absolute left-3 top-3 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white">
          调色后 ({config.lut})
        </span>
        <span className="absolute right-3 top-3 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white/80">
          原片
        </span>

        <input
          type="range"
          min={5}
          max={95}
          value={splitPercent}
          onChange={(e) => setSplitPercent(Number(e.target.value))}
          className="absolute bottom-3 left-1/2 w-56 -translate-x-1/2 accent-[var(--accent)]"
        />
      </div>

      {/* LUT Presets */}
      <div className="flex flex-wrap gap-1.5">
        {LUT_PRESETS.map((preset) => (
          <button
            key={preset.name}
            onClick={() => onChange(preset.values)}
            className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
              config.lut === preset.name
                ? "border-[var(--accent)] bg-[var(--panel-3)] text-[var(--ink-1)]"
                : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-2)] hover:text-[var(--ink-1)]"
            }`}
          >
            {preset.name}
          </button>
        ))}
      </div>
    </div>
  );
}
