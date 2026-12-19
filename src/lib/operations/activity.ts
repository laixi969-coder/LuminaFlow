import type { CanvasProject } from "@/types/studio";
import type { JourneyStage } from "../../../shared/journey";
import { sourceStamp } from "@/lib/artwork/layout";

export function activity(
  name: "visit" | "project" | "template" | "export" | "inquiry" | "journey" | "example",
  feature: string,
  project?: string,
  team?: string,
) {
  if (typeof window === "undefined" || !globalThis.crypto?.randomUUID) return;
  void fetch("/api/activity", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: crypto.randomUUID(), name, feature, project, team }),
    keepalive: true,
  }).catch(() => {});
}

export function workspaceHeaders(team?: string, project?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  if (team && /^[a-zA-Z0-9_.-]{1,120}$/.test(team)) headers["X-Studio-Team"] = team;
  if (project && /^[a-zA-Z0-9_.-]{1,120}$/.test(project)) headers["X-Studio-Project"] = project;
  return headers;
}

export function operationHeaders(team?: string, project?: string): Record<string, string> {
  return { "Content-Type": "application/json", ...workspaceHeaders(team, project) };
}

// A tab session can survive reloads. If storage is blocked, omit attribution.
function sessionId() {
  try {
    const key = "lf-journey";
    const session = sessionStorage.getItem(key) ?? crypto.randomUUID().replaceAll("-", "");
    sessionStorage.setItem(key, session);
    return session;
  } catch {
    return undefined;
  }
}

// Only stable IDs and categorical metadata. Never send a brief, title, price or file.
export function journey(p: CanvasProject, stage: JourneyStage) {
  if (!p.director || !p.teamId) return;
  const brand = p.brandKitId ? sourceStamp(p.brandKitId) : "none";
  const session = stage === "resume" || stage === "download" ? sessionId() : undefined;
  activity(
    "journey",
    [p.director.mode, stage, p.director.edition ?? 1, brand, session].filter(Boolean).join("."),
    p.id,
    p.teamId,
  );
}
