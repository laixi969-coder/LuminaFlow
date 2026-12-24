import type { DatabaseSync } from "node:sqlite";
import type { JourneyStage } from "../../../shared/journey";
import { expenses } from "./pricing";

// Stage timestamps come from the product service. Reopening the same edition
// cannot increase the number of projects or change its first-view latency.
type Project = Partial<Record<JourneyStage, number>> & {
  brand?: string;
  lastDownload?: number;
  resumes?: Set<string>;
  converted?: boolean;
  first?: boolean;
  views?: Set<string>;
  initialEdition?: string;
  firstVerdict?: "accept" | "reject";
  passedAt?: number;
  acceptedEdition?: string;
  downloadedAfterPass?: boolean;
};

function median(values: number[]) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  return (values[Math.floor(values.length / 2)] + values[Math.floor((values.length - 1) / 2)]) / 2;
}

// Limit both the denominator and attributed spend to the same project cohort.
// A missing tariff or a project with no attributable expense makes the mean unknown.
function qualityReport(db: DatabaseSync, start: number, now: number, live: Map<string, Project>) {
  const started = [...live.values()].filter((p) => p.start != null);
  const passed = started.filter((p) => p.passedAt != null);
  const observed = new Set<Project>();
  const totals = new Map<string, number>();
  let missing = 0;
  if (passed.length) {
    const items = db.prepare(
      expenses +
        `
      SELECT at,visitor,team,project,currency,cost FROM expenses
      WHERE visitor IS NOT NULL AND team IS NOT NULL AND project IS NOT NULL AND route!='/api/test-connection'`,
    );
    for (const item of items.iterate(start, now + 1, start, now + 1)) {
      const p = live.get([item.visitor, item.team, item.project].join(":"));
      if (p?.passedAt == null || Number(item.at) < p.start! || Number(item.at) > p.passedAt) continue;
      observed.add(p);
      if (!item.currency || item.cost == null) {
        missing++;
        continue;
      }
      const currency = String(item.currency);
      totals.set(currency, (totals.get(currency) ?? 0) + Number(item.cost));
    }
  }
  return {
    started: started.length,
    reviewed: started.filter((p) => p.firstVerdict).length,
    firstPassed: started.filter((p) => p.firstVerdict === "accept").length,
    passed: passed.length,
    medianMs: median(passed.map((p) => p.passedAt! - p.start!)),
    downloaded: passed.filter((p) => p.downloadedAfterPass).length,
    missing,
    unattributed: passed.length - observed.size,
    costs:
      !passed.length || missing || observed.size !== passed.length
        ? null
        : [...totals].map(([currency, amount]) => ({ currency, amount, unit: amount / passed.length })),
  };
}
export function journeyReport(db: DatabaseSync, start: number, now: number) {
  const byMode = { preview: new Map<string, Project>(), live: new Map<string, Project>() };
  const experienced = new Set<string>();
  for (const row of db
    .prepare(
      `SELECT DISTINCT visitor,substr(feature,1,instr(feature,'.')-1) mode FROM events
    WHERE name='journey' AND feature LIKE '%.start.%' AND at<?`,
    )
    .iterate(start))
    experienced.add(row.visitor + ":" + row.mode);
  for (const row of db
    .prepare(
      `SELECT visitor,team,project,feature,at FROM events
    WHERE at BETWEEN ? AND ? AND name='journey' AND project IS NOT NULL AND team IS NOT NULL ORDER BY at,rowid`,
    )
    .iterate(start, now)) {
    const [mode, action, edition, brand, session] = String(row.feature).split(".");
    const set = mode === "preview" ? byMode.preview : byMode.live;
    const key = [row.visitor, row.team, row.project].join(":");
    const project: Project = set.get(key) ?? {};
    const stage = action as JourneyStage;
    const at = Number(row.at);
    project[stage] ??= at;
    if (stage === "start") {
      project.initialEdition ??= edition;
      const browser = row.visitor + ":" + mode;
      if (!experienced.has(browser)) project.first = true;
      experienced.add(browser);
      if (brand !== "none") project.brand = [row.visitor, row.team, brand].join(":");
    }
    if ((stage === "accept" || stage === "reject") && project.start != null) {
      if (edition === project.initialEdition) project.firstVerdict ??= stage;
      if (stage === "accept") {
        project.passedAt ??= at;
        project.acceptedEdition = edition;
      } else if (project.acceptedEdition === edition) {
        project.acceptedEdition = undefined;
      }
    }
    if (stage === "view") (project.views ??= new Set()).add(edition);
    if (stage === "resume" && session) (project.resumes ??= new Set()).add(session);
    if (stage === "download") {
      project.lastDownload = at;
      if (project.acceptedEdition === edition) project.downloadedAfterPass = true;
      if (session && project.resumes?.has(session)) project.converted = true;
    }
    set.set(key, project);
  }
  const modes = Object.entries(byMode).map(([mode, projects]) => {
    const all = Array.from(projects.values());
    const started = all.filter((p) => p.start != null);
    const viewed = started.filter((p) => p.view != null && p.view >= p.start!);
    const firstProjects = viewed.filter((p) => p.first);
    const medianMs = median(firstProjects.map((p) => p.view! - p.start!));
    const resumed = all.filter((p) => p.resumes?.size);
    const engaged = (p: Project) =>
      (p.edit != null && p.edit >= p.view!) || (p.approve != null && p.approve >= p.view!);
    const brands = new Map<string, number>();
    for (const p of started) if (p.brand) brands.set(p.brand, (brands.get(p.brand) ?? 0) + 1);
    return {
      mode,
      started: started.length,
      viewed: viewed.length,
      medianMs,
      engaged: viewed.filter(engaged).length,
      viewedEditions: all.reduce((n, p) => n + (p.views?.size ?? 0), 0),
      firstStarted: started.filter((p) => p.first).length,
      firstViewed: firstProjects.length,
      firstEngaged: firstProjects.filter(engaged).length,
      checked: viewed.filter((p) => p.check != null && p.check >= p.view!).length,
      downloaded: viewed.filter(
        (p) => p.check != null && p.check >= p.view! && p.lastDownload != null && p.lastDownload >= p.check,
      ).length,
      resumed: resumed.length,
      afterResume: resumed.filter((p) => p.converted).length,
      brands: brands.size,
      repeatBrands: Array.from(brands.values()).filter((count) => count >= 2).length,
    };
  });
  // Same time window for the first observed success in the period and subsequent export.
  const real = db
    .prepare(
      `WITH successes AS (
    SELECT r.visitor,r.team,r.project,MIN(t.at) first_success
    FROM call_success_times t JOIN calls c ON c.id=t.call_id JOIN requests r ON r.id=c.request_id
    WHERE t.at BETWEEN ? AND ? AND r.route!='/api/test-connection' AND c.state='success'
    AND r.project IS NOT NULL AND r.visitor IS NOT NULL AND r.team IS NOT NULL
    GROUP BY r.visitor,r.team,r.project
  ) SELECT COUNT(*) created,COUNT(CASE WHEN EXISTS(
      SELECT 1 FROM events e WHERE e.name='export' AND e.visitor=s.visitor AND e.team=s.team
      AND e.project=s.project AND e.at>s.first_success AND e.at<=?) THEN 1 END) exported FROM successes s`,
    )
    .get(start, now, now)!;
  return {
    modes,
    real,
    quality: qualityReport(db, start, now, byMode.live),
    entry: db
      .prepare(
        `SELECT COUNT(DISTINCT CASE WHEN name='visit' THEN visitor END) visits,
    COUNT(DISTINCT CASE WHEN name='example' THEN visitor END) examples,
    COUNT(DISTINCT CASE WHEN name='journey' AND feature LIKE '%.start.%' THEN visitor END) creators
    FROM events WHERE at BETWEEN ? AND ?`,
      )
      .get(start, now)!,
  };
}
