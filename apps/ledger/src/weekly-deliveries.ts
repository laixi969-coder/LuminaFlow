import type { DatabaseSync } from "node:sqlite";

const day = 86_400_000;
const week = 7 * day;

// A project qualifies if it has at least one export after a verified success.
// Group by its last export each week before looking up calls across all weeks.
export function weeklyDeliveries(db: DatabaseSync, start: number, now: number) {
  const monday = start - ((new Date(start).getUTCDay() + 6) % 7) * day;
  const rows = db.prepare(`
    WITH exports AS (
      SELECT CAST((at - ?) / ? AS INTEGER) AS bucket, visitor, team, project,
             MAX(at) last_export, COUNT(*) events
      FROM events WHERE at>=? AND at<=? AND name='export'
      GROUP BY bucket,visitor,team,project
    ), grouped AS (
      SELECT e.bucket,e.visitor,e.team,e.project,e.events,
        MAX(CASE WHEN t.at < e.last_export THEN 1 ELSE 0 END) AS matched,
        MAX(CASE WHEN c.id IS NOT NULL AND t.at IS NULL THEN 1 ELSE 0 END) AS unknown
      FROM exports e
      LEFT JOIN requests q ON q.visitor=e.visitor AND q.team=e.team AND q.project=e.project
        AND q.route!='/api/test-connection' AND q.at<=e.last_export
      LEFT JOIN calls c ON c.request_id=q.id AND c.state='success' AND c.at<=e.last_export
      LEFT JOIN call_success_times t ON t.call_id=c.id
      GROUP BY e.bucket,e.visitor,e.team,e.project
    )
    SELECT bucket,
      SUM(matched) delivered,
      SUM(CASE WHEN matched=0 THEN unknown ELSE 0 END) unknownTime,
      SUM(CASE WHEN visitor IS NULL OR team IS NULL OR project IS NULL THEN events ELSE 0 END) missingIds,
      SUM(CASE WHEN visitor IS NOT NULL AND team IS NOT NULL AND project IS NOT NULL
        AND matched=0 AND unknown=0 THEN 1 ELSE 0 END) noPriorSuccess
    FROM grouped GROUP BY bucket
  `).all(monday, week, monday, now);
  const buckets = new Map(rows.map(r => [Number(r.bucket), r]));
  return Array.from({ length: Math.floor((now - monday) / week) + 1 }, (_, i) => {
    const row = buckets.get(i);
    return {
      week: new Date(monday + i * week).toISOString().slice(0, 10),
      delivered: Number(row?.delivered ?? 0),
      unknownTime: Number(row?.unknownTime ?? 0),
      missingIds: Number(row?.missingIds ?? 0),
      noPriorSuccess: Number(row?.noPriorSuccess ?? 0),
    };
  }).reverse();
}
