"use client";

import React, { useState } from "react";
import { Film, Music, Pause, Play, Plus, Scissors, Trash2, Type } from "lucide-react";

interface TimelineClip {
  id: string;
  label: string;
  duration: number;
  color: string;
}

interface SubtitleCue {
  id: string;
  start: number;
  end: number;
  text: string;
}

interface VideoTimelineStageProps {
  editRange: [number, number];
  onChangeEditRange: (range: [number, number]) => void;
  onApplyQuickPreset: (preset: string) => void;
  bgmPreset: string;
  onChangeBgmPreset: (bgm: string) => void;
  subtitleText: string;
  onChangeSubtitleText: (t: string) => void;
}

const EDIT_PRESETS = ["换背景为极简暗房棚景", "换服装为浅灰羊毛大衣", "去除画面角落水印", "转为胶片电影风格", "增加柔和晨光丁达尔特效"];
const BGM_OPTIONS = ["无配乐", "轻快 Lo-fi 电商节拍", "高级感极简电子", "温暖人声木吉他", "震撼科技 CG 鼓点"];

export function VideoTimelineStage({
  editRange,
  onChangeEditRange,
  onApplyQuickPreset,
  bgmPreset,
  onChangeBgmPreset,
  subtitleText,
  onChangeSubtitleText,
}: VideoTimelineStageProps) {
  const [subTab, setSubTab] = useState<"ai-edit" | "timeline">("ai-edit");
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(2.4);
  const [clips, setClips] = useState<TimelineClip[]>([
    { id: "c1", label: "镜头 1 · 产品微距钩子", duration: 3, color: "#e5a03b" },
    { id: "c2", label: "镜头 2 · 场景演示", duration: 5, color: "#06b6d4" },
    { id: "c3", label: "镜头 3 · 品牌定版", duration: 4, color: "#35c48b" },
  ]);
  const [subtitles, setSubtitles] = useState<SubtitleCue[]>([
    { id: "s1", start: 0, end: 3, text: "一眼心动的极简工业质感" },
    { id: "s2", start: 3, end: 8, text: "阳极铝机身搭配 48dB 静谧空间" },
  ]);

  const totalDuration = clips.reduce((sum, c) => sum + c.duration, 0);

  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-1.5">
        <div className="flex gap-1">
          <button
            onClick={() => setSubTab("ai-edit")}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
              subTab === "ai-edit" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
            }`}
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>一句话改视频</span>
          </button>
          <button
            onClick={() => setSubTab("timeline")}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
              subTab === "timeline" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            <span>多轨时间轴剪辑</span>
          </button>
        </div>
        <span className="pr-2 font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
          总时长 {totalDuration.toFixed(1)}s
        </span>
      </div>

      {subTab === "ai-edit" ? (
        <div className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5">
          <div>
            <div className="text-xs font-medium text-[var(--ink-1)]">编辑时间范围（秒）</div>
            <div className="mt-2 grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <div className="flex justify-between text-[var(--ink-3)]">
                  <span>开始时间</span>
                  <span className="font-mono tabular-nums">{editRange[0]}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={14}
                  step={0.5}
                  value={editRange[0]}
                  onChange={(e) => {
                    const s = Number(e.target.value);
                    onChangeEditRange([s, Math.max(s + 0.5, editRange[1])]);
                  }}
                  className="w-full accent-[var(--accent)]"
                />
              </label>
              <label className="space-y-1">
                <div className="flex justify-between text-[var(--ink-3)]">
                  <span>结束时间</span>
                  <span className="font-mono tabular-nums">{editRange[1]}s</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={15}
                  step={0.5}
                  value={editRange[1]}
                  onChange={(e) => {
                    const end = Number(e.target.value);
                    onChangeEditRange([Math.min(editRange[0], end - 0.5), end]);
                  }}
                  className="w-full accent-[var(--accent)]"
                />
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--ink-1)]">常用一句话指令预设</div>
            <div className="flex flex-wrap gap-1.5">
              {EDIT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  onClick={() => onApplyQuickPreset(preset)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 py-1.5 text-xs text-[var(--ink-2)] transition-colors hover:border-[var(--accent)] hover:text-[var(--ink-1)]"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
          {/* Transport & Scrubber */}
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
            <button
              onClick={() => setPlaying(!playing)}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--on-accent)]"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? "暂停预览" : "时间轴预览"}</span>
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(1, totalDuration)}
              step={0.1}
              value={playhead}
              onChange={(e) => setPlayhead(Number(e.target.value))}
              className="flex-1 accent-[var(--accent)]"
            />
            <span className="font-mono text-xs text-[var(--ink-1)] tabular-nums">
              {playhead.toFixed(1)}s / {totalDuration.toFixed(1)}s
            </span>
          </div>

          {/* Video Track */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[var(--ink-3)]">
              <span className="flex items-center gap-1">
                <Film className="h-3.5 w-3.5" /> 视频轨 (V1)
              </span>
              <button
                onClick={() =>
                  setClips((prev) => [
                    ...prev,
                    {
                      id: `c-${Date.now()}`,
                      label: `镜头 ${prev.length + 1} · 新增片段`,
                      duration: 3,
                      color: "#e5a03b",
                    },
                  ])
                }
                className="flex items-center gap-1 text-[var(--ink-1)] hover:text-[var(--accent)]"
              >
                <Plus className="h-3 w-3" /> 添加片段
              </button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--page)] p-2">
              {clips.map((c) => (
                <div
                  key={c.id}
                  style={{ flexGrow: c.duration, borderColor: c.color }}
                  className="flex min-w-[110px] items-center justify-between rounded-md border bg-[var(--panel-2)] px-2.5 py-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[var(--ink-1)]">{c.label}</div>
                    <div className="font-mono text-[10px] text-[var(--ink-3)]">{c.duration}s</div>
                  </div>
                  {clips.length > 1 && (
                    <button
                      onClick={() => setClips((prev) => prev.filter((x) => x.id !== c.id))}
                      className="ml-1 text-[var(--ink-3)] hover:text-[var(--down)]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Audio Track */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[var(--ink-3)]">
              <span className="flex items-center gap-1">
                <Music className="h-3.5 w-3.5" /> 配乐轨 (A1)
              </span>
              <select
                value={bgmPreset}
                onChange={(e) => onChangeBgmPreset(e.target.value)}
                className="h-6 rounded border border-[var(--border)] bg-[var(--panel-2)] px-2 text-[11px] text-[var(--ink-1)] outline-none"
              >
                {BGM_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div className="rounded-lg border border-[var(--up)]/25 bg-[var(--up)]/10 px-3 py-2 text-[11px] text-[var(--up)]">
              {bgmPreset} · 自动音量闪避 (-18dB)
            </div>
          </div>

          {/* Subtitle Track */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[var(--ink-3)]">
              <span className="flex items-center gap-1">
                <Type className="h-3.5 w-3.5" /> 字幕轨 (T1)
              </span>
            </div>
            <div className="space-y-1.5">
              {subtitles.map((cue) => (
                <div
                  key={cue.id}
                  className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 py-1.5 text-xs"
                >
                  <span className="font-mono text-[10px] text-[var(--ink-3)] tabular-nums">
                    {cue.start}s–{cue.end}s
                  </span>
                  <input
                    value={cue.text}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSubtitles((prev) =>
                        prev.map((x) => (x.id === cue.id ? { ...x, text: val } : x))
                      );
                      onChangeSubtitleText(val);
                    }}
                    className="min-w-0 flex-1 bg-transparent text-xs text-[var(--ink-1)] outline-none"
                  />
                </div>
              ))}
              {subtitleText && (
                <div className="text-[11px] text-[var(--ink-3)]">当前字幕已同步至导出指令</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
