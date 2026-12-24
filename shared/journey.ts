export const journeyStages = [
  "start",
  "view",
  "edit",
  "approve",
  "accept",
  "reject",
  "resume",
  "check",
  "download",
] as const;
export type JourneyStage = (typeof journeyStages)[number];

export function validActivity(name: unknown, feature: unknown, team: unknown, project: unknown) {
  if (typeof name !== "string" || typeof feature !== "string") return false;
  if (name === "example") return ["poster", "film", "campaign"].includes(feature);
  if (name !== "journey") return ["visit", "project", "template", "export", "inquiry"].includes(name);
  const [mode, stage, edition, brand, session, ...extra] = feature.split(".");
  return (
    !!team &&
    !!project &&
    !extra.length &&
    (mode === "live" || mode === "preview") &&
    journeyStages.some((key) => key === stage) &&
    (mode === "live" || (stage !== "accept" && stage !== "reject")) &&
    /^[1-9]\d{0,15}$/.test(edition) &&
    /^(?:none|\d+-\d+)$/.test(brand) &&
    (session === undefined || (/^(resume|download)$/.test(stage) && /^[0-9a-f]{32}$/.test(session)))
  );
}
