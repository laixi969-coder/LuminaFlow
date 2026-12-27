"use client";

import type { CanvasProject } from "@/types/studio";
import { useStudioStore } from "@/store/useStudioStore";
import { invalidate } from "@/lib/director/revision";
import { asDataUrl } from "@/lib/remake/proof";
import { timelineDimensions } from "@/lib/remake/format";
import {
  audioRoles,
  timelineInputs,
  trackName,
  type AudioRole,
  type AudioTrack,
  type Timeline,
  type TimelineClip,
} from "@/lib/remake/timeline";

const field = "w-full rounded border border-[var(--border)] bg-[var(--panel-1)] px-1.5 py-1 text-xs";
const button =
  "rounded border border-[var(--border)] px-2 py-1 enabled:hover:text-[var(--accent)] disabled:opacity-40";
const formats = {
  aif: "audio/aiff",
  aiff: "audio/aiff",
  wav: "audio/wav",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  flac: "audio/flac",
};

export function FilmTimeline({ project, nodeId }: { project: CanvasProject; nodeId: string }) {
  const { target, videos, clips, planned, conflicts, sourceGain, silent, ratio } = timelineInputs(
    project,
    nodeId,
  );
  const audioOnly = target.data.nodeType === "audio";
  const editable = !target.data.remake && !planned;
  const timeline = target.data.timeline || {};
  const standard = timelineDimensions(ratio);
  const hd = timelineDimensions(ratio, true);
  const disabled = !!target.data.approved || target.data.status === "running";
  const cut = planned ? project.director?.cut : undefined;
  const duration = clips.reduce((sum, c) => sum + c.seconds, 0);
  const warn = (err: unknown) =>
    useStudioStore.getState().pushToast(err instanceof Error ? err.message : "更新轨道失败", "error");

  function change(fn: (t: Timeline) => Timeline) {
    const state = useStudioStore.getState();
    const current = state.projects.find((p) => p.id === project.id && !p.deleted);
    const node = current?.nodes.find((n) => n.id === nodeId);
    if (!node || !current) return;
    try {
      const ids = new Set([nodeId]);
      if (audioOnly) for (const e of current.edges) if (e.source === nodeId) ids.add(e.target);
      if (current.nodes.some((n) => ids.has(n.id) && (n.data.approved || n.data.status === "running")))
        throw Error("请先解除定稿或等待合片结束");
      const next = fn(node.data.timeline || {});
      const nodes = planned ? invalidate(current, nodeId) : current.nodes;
      const edited = nodes.map((n) => {
        if (!ids.has(n.id) || (n.id !== nodeId && n.data.nodeType !== "video-compose")) return n;
        const data = { ...n.data };
        if (n.id === nodeId) data.timeline = next;
        data.inputStamp = undefined;
        data.outputUrl = undefined;
        data.outputMediaType = undefined;
        data.outputNote = undefined;
        data.status = "idle";
        if (n.data.nodeType === "audio" && Object.values(next.tracks || {}).some((t) => !!t?.url)) {
          data.status = "done";
          data.outputNote = "已载入本地音轨";
        }
        return { ...n, data };
      });
      state.setProjectGraph(project.id, edited, current.edges);
    } catch (err) {
      warn(err);
    }
  }

  function editClip(index: number, patch: Partial<TimelineClip>, shift = 0) {
    const ordered = [...clips];
    const [clip] = ordered.splice(index, 1);
    ordered.splice(index + shift, 0, { ...clip, ...patch });
    change((t) => ({ ...t, clips: ordered, confirmVisual: false }));
  }

  function track(role: AudioRole, value?: AudioTrack) {
    change((t) => ({ ...t, tracks: { ...t.tracks, [role]: value } }));
  }
  async function upload(role: AudioRole, file: File) {
    try {
      if (file.size > 64 * 1024 * 1024 || !file.size) throw Error("请选择小于 64 MB 的有效音频");
      const ext = file.name.split(".").pop()?.toLowerCase() as keyof typeof formats;
      if (!Object.hasOwn(formats, ext)) throw Error("请选择 WAV、AIFF、MP3、M4A、OGG 或 FLAC 文件");
      const url = await asDataUrl(file.slice(0, file.size, formats[ext]));
      track(role, { name: file.name, url, gain: 1, offset: 0, trim: 0 });
    } catch (err) {
      warn(err);
    }
  }

  return (
    <details className="nodrag nowheel rounded-lg border border-[var(--border)] px-2 py-2 text-xs text-[var(--ink-2)]">
      <summary className="cursor-pointer font-medium text-[var(--ink-1)]">
        {audioOnly ? "本地音轨" : "剪辑与音轨 · " + clips.length + " 镜 · " + duration + " 秒"}
      </summary>
      <fieldset className="mt-2 min-w-0 space-y-2 disabled:opacity-70" disabled={disabled}>
        {!audioOnly && (
          <>
            {!clips.length && <p>连接视频片段后可排序、裁剪和添加字幕。</p>}
            {planned && <p>镜序和时长沿用分镜。{cut?.width && cut.width + " × " + cut.height}</p>}
            {editable && standard && hd && (
              <label className="block space-y-1">
                <span>输出尺寸</span>
                <select
                  className={field}
                  value={timeline.fullHD === true ? "hd" : "standard"}
                  onChange={(e) => {
                    const fullHD = e.target.value === "hd";
                    change((t) => ({ ...t, fullHD, confirmVisual: false }));
                  }}
                >
                  <option value="standard">标准 · {standard.join(" × ")}</option>
                  <option value="hd">高清 · {hd.join(" × ")}</option>
                </select>
              </label>
            )}
            <ol className="space-y-2">
              {clips.map((c, i) => {
                const video = videos.find((n) => n.id === c.id)!;
                const start = clips.slice(0, i).reduce((t, v) => t + v.seconds, 0);
                return (
                  <li key={c.id} className="space-y-1 rounded bg-[var(--panel-3)] p-1.5">
                    <div className="flex items-center gap-1">
                      <span className="tabular-nums">
                        {start}–{start + c.seconds}s
                      </span>
                      <span className="min-w-0 flex-1 truncate">{video.data.label}</span>
                      {editable && (
                        <>
                          <button
                            className={button}
                            type="button"
                            aria-label={"镜头 " + (i + 1) + " 上移"}
                            disabled={!i}
                            onClick={() => editClip(i, {}, -1)}
                          >
                            ↑
                          </button>
                          <button
                            className={button}
                            type="button"
                            aria-label={"镜头 " + (i + 1) + " 下移"}
                            disabled={i === clips.length - 1}
                            onClick={() => editClip(i, {}, 1)}
                          >
                            ↓
                          </button>
                        </>
                      )}
                    </div>
                    {editable && (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <label>
                            入点（秒）
                            <input
                              type="number"
                              className={field}
                              value={c.start}
                              min={0}
                              max={120}
                              step={0.1}
                              onChange={(e) => editClip(i, { start: Number(e.target.value) })}
                            />
                          </label>
                          <label>
                            时长（秒）
                            <input
                              type="number"
                              className={field}
                              value={c.seconds}
                              min={1}
                              max={10}
                              onChange={(e) => editClip(i, { seconds: Number(e.target.value) })}
                            />
                          </label>
                        </div>
                        <input
                          className={field}
                          placeholder="本镜字幕（可选）"
                          maxLength={48}
                          value={c.caption || ""}
                          onChange={(e) => editClip(i, { caption: e.target.value })}
                        />
                      </>
                    )}
                  </li>
                );
              })}
            </ol>
            <label className="flex items-center gap-2">
              <span>原声 {Math.round(sourceGain * 100)}%</span>
              <input
                type="range"
                className="min-w-0 flex-1"
                value={sourceGain}
                min={0}
                max={2}
                step={0.05}
                disabled={silent}
                onChange={(e) => change((t) => ({ ...t, sourceGain: Number(e.target.value) }))}
              />
            </label>
          </>
        )}
        {audioRoles.map((role) => {
          const value = timeline.tracks?.[role];
          const required =
            role === "voice" ? cut?.narration || target.data.remakeNarration : role === "music" && cut?.music;
          return (
            <div key={role} className="space-y-1.5 border-t border-[var(--border)] pt-2">
              <div className="flex items-center gap-1">
                <span className="min-w-0 flex-1 truncate" title={value?.name}>
                  {trackName[role]}
                  {required && " · 必填"}
                  {value && " · " + value.name}
                </span>
                <label className={button + " cursor-pointer"}>
                  {value ? "替换" : "选文件"}
                  <input
                    className="sr-only"
                    type="file"
                    accept=".mp3,.wav,.aiff,.aif,.ogg,.m4a,.flac"
                    aria-label={"上传" + trackName[role]}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void upload(role, file);
                    }}
                  />
                </label>
                {value && (
                  <button type="button" className={button} onClick={() => track(role)}>
                    移除
                  </button>
                )}
              </div>
              {value && (
                <>
                  <audio controls preload="none" className="h-8 w-full" src={value.url} />
                  <div className="grid grid-cols-3 gap-1">
                    <label>
                      入点（秒）
                      <input
                        className={field}
                        type="number"
                        step={0.1}
                        min={0}
                        max={120}
                        value={value.trim}
                        onChange={(e) => track(role, { ...value, trim: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      延时（秒）
                      <input
                        className={field}
                        type="number"
                        step={0.1}
                        min={0}
                        max={120}
                        value={value.offset}
                        onChange={(e) => track(role, { ...value, offset: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      音量 %
                      <input
                        className={field}
                        type="number"
                        min={0}
                        max={200}
                        value={Math.round(value.gain * 100)}
                        onChange={(e) => track(role, { ...value, gain: Number(e.target.value) / 100 })}
                      />
                    </label>
                  </div>
                </>
              )}
            </div>
          );
        })}
        {conflicts.length > 0 && <p role="alert">同类轨道重复，请只保留一条{conflicts.join("、")}。</p>}
        <p className="text-[var(--ink-3)]">仅上传有权使用的音频。合片素材合计不超过 64 MB。</p>
        {!audioOnly && (
          <label className="flex items-start gap-1">
            <input
              type="checkbox"
              checked={!!timeline.confirmVisual}
              onChange={(e) => change((t) => ({ ...t, confirmVisual: e.target.checked }))}
            />
            我已核实定格、黑场或闪帧为刻意设计
          </label>
        )}
      </fieldset>
    </details>
  );
}
