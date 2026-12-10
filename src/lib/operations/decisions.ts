import type { DatabaseSync } from "node:sqlite";
import { applicable, date, rated } from "./pricing";

const dayMs = 86400000;
const iso = (at: number) => new Date(at).toISOString().slice(0, 10);

// Keep the model charge and the business API's own request fee as distinct ledger items.
const expenses =
  rated +
  `, expenses AS (
  SELECT at,visitor,team,'模型' category,provider,model item,currency,cost FROM rated WHERE payer='deployment'
  UNION ALL
  SELECT q.at,q.visitor,q.team,'API 接口费','luminaflow',q.route,rate.currency,rate.price
  FROM requests q ${applicable("q", "at", "'luminaflow'", "q.route")} WHERE q.at>=? AND q.at<?)`;

type Totals = { n: number; known: number; missing: number };
type Window = {
  category: string;
  provider: string;
  item: string;
  currency: string | null;
  current: Totals;
  previous: Totals;
};
function costDrivers(
  db: DatabaseSync,
  start: number,
  until: number,
  period: number,
  firstRequest: number | null,
) {
  const prior = start - period;
  const rows = db
    .prepare(
      expenses +
        ` SELECT category,provider,item,currency,CASE WHEN at>=? THEN 1 ELSE 0 END recent,
    COUNT(*) n,SUM(cost) amount,SUM(cost IS NULL) missing FROM expenses WHERE at>=? OR at<?
    GROUP BY category,provider,item,currency,recent`,
    )
    .all(prior, until, prior, until, start, start, until - period);
  const windows = new Map<string, Window>();
  const key = (category: string, provider: string, item: string, currency: string | null) =>
    JSON.stringify([category, provider, item, currency]);
  for (const row of rows) {
    const category = String(row.category),
      provider = String(row.provider),
      item = String(row.item),
      currency = row.currency === null ? null : String(row.currency);
    const k = key(category, provider, item, currency);
    const w = windows.get(k) ?? {
      category,
      provider,
      item,
      currency,
      current: { n: 0, known: 0, missing: 0 },
      previous: { n: 0, known: 0, missing: 0 },
    };
    w[row.recent ? "current" : "previous"] = {
      n: Number(row.n),
      known: Number(row.amount ?? 0),
      missing: Number(row.missing),
    };
    windows.set(k, w);
  }
  const history = firstRequest !== null && firstRequest <= prior;
  return Array.from(windows.values(), (w) => {
    const a = w.current,
      b = w.previous;
    const unassigned = windows.get(key(w.category, w.provider, w.item, null));
    const missing =
      a.missing +
      b.missing +
      (w.currency !== null && unassigned ? unassigned.current.missing + unassigned.previous.missing : 0);
    const complete = history && w.currency !== null && missing === 0;
    const delta = complete ? a.known - b.known : null;
    const decompose = complete && a.n > 0 && b.n > 0;
    const volume = decompose ? ((a.n - b.n) * b.known) / b.n : null;
    return {
      category: w.category,
      provider: w.provider,
      item: w.item,
      currency: w.currency,
      calls: a.n,
      priorCalls: b.n,
      cost: a.n === a.missing && a.n > 0 ? null : a.known,
      priorCost: b.n === b.missing && b.n > 0 ? null : b.known,
      delta,
      volume,
      unit: volume !== null && delta !== null ? delta - volume : null,
      reason: missing
        ? "计价不全"
        : !history
          ? "上期观察不足"
          : !b.n
            ? "本币种新增"
            : !a.n
              ? "本币种停用"
              : "连续可比",
    };
  }).sort((a, b) => (b.delta ?? -Infinity) - (a.delta ?? -Infinity));
}
function monthlyBudgets(db: DatabaseSync, now: number, firstRequest: number | null) {
  const month = iso(now).slice(0, 7),
    start = Date.parse(month + "-01"),
    today = Math.floor(now / dayMs) * dayMs;
  const lastDay = new Date(
    Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() + 1, 0),
  ).getUTCDate();
  const rows = db
    .prepare(
      rated +
        ` SELECT currency,SUM(cost) spent,SUM(cost IS NULL) missing,
    SUM(CASE WHEN at<? THEN cost ELSE 0 END) throughYesterday,
    SUM(CASE WHEN at>=? AND at<? THEN cost ELSE 0 END) recent
    FROM rated WHERE payer='deployment' GROUP BY currency`,
    )
    .all(start, now + 1, today, today - 7 * dayMs, today);
  const completeDays = (today - start) / dayMs;
  return db
    .prepare("SELECT * FROM ops_budgets WHERE month=? ORDER BY currency")
    .all(month)
    .map((b) => {
      const currency = String(b.currency),
        r = rows.find((x) => x.currency === currency);
      const spent = Number(r?.spent ?? 0),
        limit = Number(b.micros) / 1e6,
        missing = Number(r?.missing ?? 0) + Number(rows.find((x) => x.currency === null)?.missing ?? 0);
      const covered = firstRequest !== null && firstRequest <= start;
      // Use only completed days in the daily average; include today once in the forecast.
      const forecast =
        covered && completeDays >= 7 && !missing
          ? Math.max(
              spent,
              Number(r?.throughYesterday ?? 0) + (Number(r?.recent ?? 0) / 7) * (lastDay - completeDays),
            )
          : null;
      const status =
        spent >= limit
          ? "已达预算"
          : spent * 100 >= limit * Number(b.warning)
            ? "接近预算"
            : forecast !== null && forecast >= limit
              ? "预计超预算"
              : missing || !covered
                ? "覆盖不足"
                : "预算内";
      return {
        month,
        currency,
        limit,
        warning: Number(b.warning),
        revision: Number(b.revision),
        spent,
        missing,
        covered,
        forecast,
        status,
      };
    });
}
export function decisionReport(db: DatabaseSync, days: number, now: number) {
  const today = Math.floor(now / dayMs) * dayMs,
    span = days * dayMs,
    start = today + dayMs - span,
    until = now + 1;
  const first = db.prepare("SELECT MIN(at) at FROM requests").get()?.at;
  const firstRequest = typeof first === "number" ? first : null;
  const customers = db
    .prepare(
      `WITH activity AS (
    SELECT w.customer,MAX(c.at) lastAt,MIN(c.at) firstAt,
      SUM(c.at>=:start) calls,SUM(c.at>=:start AND c.state='success') success,
      SUM(c.at>=:start AND c.state='failed') failed,
      SUM(c.at>=:prior AND c.at<:start) previous,
      COUNT(DISTINCT CASE WHEN c.at>=:start THEN ${date("c.at")} END) activeDays
    FROM ops_workspaces w JOIN requests q ON (q.visitor,q.team)=(w.visitor,w.team)
    JOIN calls c ON c.request_id=q.id WHERE w.customer IS NOT NULL AND q.route!='/api/test-connection' AND c.at<:until GROUP BY w.customer),
    exports AS (SELECT w.customer,COUNT(DISTINCT e.visitor||'/'||e.team||'/'||e.project) exported FROM events e
      JOIN ops_workspaces w ON (e.visitor,e.team)=(w.visitor,w.team) WHERE e.name='export' AND e.at>=:start AND e.at<:until GROUP BY w.customer),
    memberships AS (SELECT customer,COUNT(*) spaces FROM ops_workspaces WHERE customer IS NOT NULL GROUP BY customer)
    SELECT k.*,COALESCE(m.spaces,0) spaces,a.lastAt,COALESCE(a.calls,0) calls,COALESCE(a.success,0) success,
    COALESCE(a.failed,0) failed,COALESCE(a.previous,0) previous,COALESCE(a.activeDays,0) activeDays,COALESCE(e.exported,0) exported,
    CASE WHEN m.spaces IS NULL THEN '无关联工作区' WHEN a.firstAt IS NULL THEN '待首次创作'
      WHEN a.calls=0 AND a.previous>0 THEN '上期活跃、本期沉默' WHEN a.calls=0 THEN '近期未创作'
      WHEN a.success=0 AND a.failed>=3 THEN '生成受阻' WHEN a.firstAt>=:start THEN '首次创作'
      WHEN a.previous=0 THEN '恢复创作' ELSE '持续创作' END segment
    FROM ops_customers k LEFT JOIN activity a USING(customer) LEFT JOIN memberships m USING(customer) LEFT JOIN exports e USING(customer)
    ORDER BY k.customer`,
    )
    .all({ start, prior: start - span, until });
  const customerCosts = db
    .prepare(
      expenses +
        ` SELECT w.customer,category,provider,item,currency,COUNT(*) n,
    SUM(cost) amount,SUM(cost IS NULL) missing FROM expenses e LEFT JOIN ops_workspaces w ON (w.visitor,w.team)=(e.visitor,e.team)
    GROUP BY w.customer,category,provider,item,currency ORDER BY amount DESC`,
    )
    .all(start, until, start, until);
  return {
    customers,
    customerCosts,
    workspaces: db.prepare("SELECT ref,customer,revision FROM ops_workspaces ORDER BY ref").all(),
    drivers: costDrivers(db, start, until, span, firstRequest),
    budgets: monthlyBudgets(db, now, firstRequest),
    comparableHistory: firstRequest !== null && firstRequest <= start - span,
    month: iso(now).slice(0, 7),
    priorFirst: iso(start - span),
    priorLast: iso(now - span),
  };
}
