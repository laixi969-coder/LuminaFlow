import type { CanvasProject, StudioNode } from "@/types/studio";
import { workspaceHeaders } from "@/lib/operations/activity";
import { assemble, asDataUrl } from "./proof";
import { captionOverlay } from "./captions";
import { isTimelineVideo, timelineParents, timelineRatio } from "../affectedNodes";
import { timelineDimensions } from "./format";

export const audioRoles = ["voice", "music", "ambience"] as const;
export type AudioRole = (typeof audioRoles)[number];
export const trackName = { voice: "旁白", music: "配乐", ambience: "环境声" };
export type AudioTrack = { name: string; url: string; gain: number; offset: number; trim: number };
export type TimelineClip = { id: string; start: number; seconds: number; caption?: string };
export type Timeline = {
  clips?: TimelineClip[];
  tracks?: Partial<Record<AudioRole, AudioTrack>>;
  sourceGain?: number;
  confirmVisual?: boolean;
  fullHD?: boolean;
};

export function timelineInputs(p: CanvasProject, id: string) {
  const target = p.nodes.find((n) => n.id === id);
  if (!target) throw Error("找不到合片节点");
  const timeline = target.data.timeline;
  const parents = timelineParents(p, id);
  const videos = parents.filter(isTimelineVideo);
  const ratio = timelineRatio(target, videos);
  const tracks = { ...timeline?.tracks };
  const conflicts: string[] = [];
  for (const n of parents.filter((n) => n.data.nodeType === "audio")) {
    for (const role of audioRoles) {
      const track = n.data.timeline?.tracks?.[role];
      if (track) {
        if (tracks[role]) conflicts.push(trackName[role]);
        else tracks[role] = track;
      }
    }
  }
  // The assembly step in a locked director plan always follows its script.
  const planned = p.director?.steps.some((s) => s.id === id && s.action === "assemble");
  const template = parents.find((n) => n.data.nodeType === "script")?.data.shots;
  const saved = !target.data.remake && !planned ? timeline?.clips : undefined;
  const connected = new Set(videos.map((n) => n.id));
  const clips = (saved || []).filter((c) => connected.delete(c.id));
  for (const [index, v] of videos.entries()) {
    if (!connected.delete(v.id)) continue;
    const length = planned
      ? p.director?.cut?.seconds[index]
      : parseFloat(template?.[v.data.remakeShot ?? -1]?.duration || v.data.duration || "5");
    clips.push({ id: v.id, start: 0, seconds: length || 5 });
  }
  const silent = planned && /静音|无声(?:版|短片|视频)|去掉原声|不要原声/.test(p.director!.request);
  const sourceGain = silent ? 0 : (timeline?.sourceGain ?? 1);
  return { target, videos, clips, tracks, conflicts, planned, sourceGain, silent, ratio };
}

export function requireTracks(tracks: Timeline["tracks"], narration?: boolean, music?: boolean) {
  for (const role of audioRoles) {
    if ((role === "voice" && narration) || (role === "music" && music)) {
      const track = tracks?.[role];
      if (!track?.url || !(track.gain > 0))
        throw Error("请先在合片节点上传并启用" + trackName[role] + "音轨，再继续制作");
    }
  }
}

export async function composeTimeline(p: CanvasProject, nodeId: string) {
  const { target, videos, clips, tracks, conflicts, sourceGain, planned, ratio } = timelineInputs(p, nodeId);
  if (planned) throw Error("请从制作计划运行成片合成");
  if (!clips.length) throw Error("请连接已完成的视频片段");
  if (conflicts.length) throw Error("同类音轨重复，请保留一条" + conflicts.join("、"));
  requireTracks(tracks, target.data.remakeNarration);
  const inputs = clips.map((c, i) => {
    const data = videos.find((n) => n.id === c.id)!.data;
    if (!data.outputUrl || data.outputMediaType !== "video" || data.status !== "done")
      throw Error("镜头 " + (i + 1) + " 尚未完成，请先检查上游视频");
    return data.outputUrl;
  });
  const seconds = clips.map((c) => c.seconds);
  const dimensions = timelineDimensions(ratio, target.data.timeline?.fullHD === true);
  if (!dimensions) throw Error("不支持此短片画幅");
  const [width, height] = dimensions;
  const captions = clips.some((c) => c.caption?.trim())
    ? await Promise.all(clips.map((c) => captionOverlay(c.caption || "")))
    : [];
  const file = await assemble(inputs, seconds, ratio, false, workspaceHeaders(p.teamId, p.id), {
    width,
    height,
    starts: clips.map((c) => c.start),
    captions,
    tracks,
    sourceGain,
    confirmVisual: target.data.timeline?.confirmVisual,
    narration: !!target.data.remakeNarration,
  });
  const total = seconds.reduce((a, b) => a + b, 0);
  return {
    outputUrl: await asDataUrl(file),
    outputMediaType: "video" as const,
    duration: total + "s",
    aspectRatio: ratio,
    outputNote: clips.length + " 镜 · " + total + " 秒 · " + width + " × " + height + " · 本地合成",
  };
}
