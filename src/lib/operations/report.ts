import { database } from "./db";

const dayMs = 86400000;
const date = (col: string) => "date(" + col + "/1000,'unixepoch')";
const applicable = (
  table: string,
  time: string,
  provider: string,
  model: string,
) => `LEFT JOIN rates rate ON rate.rowid=(
  SELECT r.rowid FROM rates r WHERE r.provider=${provider} AND r.model=${model}
  AND r.since<=${date(table + "." + time)} ORDER BY since DESC LIMIT 1)`;

export function operationsReport(days: number, now = Date.now()) {
  const db = database();
  db.exec("BEGIN");
  try {
    const data = readReport(days, now);
    db.exec("COMMIT");
    return data;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
function readReport(days: number, now: number) {
  const db = database(),
    end = (Math.floor(now / dayMs) + 1) * dayMs,
    start = end - days * dayMs;
  const last = new Date(end - dayMs).toISOString().slice(0, 10),
    first = new Date(start).toISOString().slice(0, 10);
  const period = (sql: string) => db.prepare(sql).all(start, end);
  // Only charge known quantities. A missing token receipt or a failed/pending call is not a free call.
  const rated = `WITH rated AS (
    SELECT c.*,q.route,q.visitor,q.team,q.project,rate.currency,
    CASE
      WHEN rate.unit='tokens' THEN (c.input_tokens*rate.price+c.output_tokens*rate.output_price)/1000000.0
      WHEN c.state='success' THEN CASE rate.unit WHEN 'call' THEN rate.price WHEN 'image' THEN c.images*rate.price
        WHEN 'second' THEN c.seconds*rate.price END
    END AS cost FROM calls c JOIN requests q ON q.id=c.request_id
    ${applicable("c", "at", "c.provider", "c.model")} WHERE c.at>=? AND c.at<?)`;
  const models = period(
    rated +
      ` SELECT provider,model,kind,payer,currency,COUNT(*) calls,
    SUM(state='success') succeeded,SUM(state='failed') failed,SUM(input_tokens) input,SUM(output_tokens) output,
    SUM(images) images,SUM(seconds) seconds,SUM(cost) cost,SUM(cost IS NULL) unknown FROM rated
    GROUP BY provider,model,kind,payer,currency ORDER BY currency,cost DESC,calls DESC`,
  );
  const previousModels = db
    .prepare(
      rated +
        " SELECT provider,model,payer,kind,currency,COUNT(*) calls,SUM(cost) cost,SUM(cost IS NULL) unknown FROM rated GROUP BY provider,model,payer,kind,currency",
    )
    .all(start - days * dayMs, start);
  const apiModels = period(
    rated +
      ` SELECT route,payer,currency,COUNT(*) calls,SUM(cost) cost,
    SUM(cost IS NULL) unknown FROM rated GROUP BY route,payer,currency ORDER BY currency,cost DESC`,
  );
  const apis =
    period(`SELECT q.route,COUNT(*) requests,SUM(q.status>=400) errors,ROUND(AVG(q.duration_ms)) latency,
    SUM(q.status IS NULL) unfinished FROM requests q WHERE q.at>=? AND q.at<? GROUP BY q.route ORDER BY requests DESC`);
  const apiFees = period(`SELECT q.route,rate.currency,COUNT(*) requests,SUM(rate.price) cost
    FROM requests q ${applicable("q", "at", "'luminaflow'", "q.route")} WHERE q.at>=? AND q.at<? GROUP BY q.route,rate.currency ORDER BY rate.currency,cost DESC`);
  const costs = period(
    rated +
      ` SELECT ${date("at")} day,payer,currency,SUM(cost) cost,COUNT(*) calls,SUM(cost IS NULL) unknown
    FROM rated GROUP BY day,payer,currency ORDER BY day`,
  );
  const recon = db
    .prepare(
      rated +
        `, estimates AS (
    SELECT ${date("at")} day,provider,model,currency,SUM(cost) estimate,COUNT(*) calls,SUM(cost IS NULL) missing
    FROM rated WHERE payer='deployment' GROUP BY day,provider,model,currency),
    bills AS (SELECT day,provider,model,currency,SUM(micros)/1000000.0 billed FROM bill_lines WHERE day>=? AND day<=? GROUP BY day,provider,model,currency),
    comparable AS (SELECT e.day,e.provider,e.model,COALESCE(e.currency,
      (SELECT CASE WHEN COUNT(*)=1 THEN MIN(b.currency) END FROM bills b WHERE (e.day,e.provider,e.model)=(b.day,b.provider,b.model))) currency,e.estimate,e.calls,e.missing FROM estimates e),
    keys AS (SELECT day,provider,model,currency FROM comparable UNION SELECT day,provider,model,currency FROM bills)
    SELECT k.*,e.estimate,e.calls,e.missing,b.billed,
      CASE WHEN b.billed IS NULL THEN '缺少账单' WHEN e.calls IS NULL THEN '缺少同币种估算' WHEN e.missing>0 THEN '用量或费率不全'
       WHEN ROUND(b.billed-e.estimate,6)=0 THEN '已核对' ELSE '金额有差异' END status,
      CASE WHEN e.missing=0 THEN ROUND(b.billed-e.estimate,6) END difference
    FROM keys k LEFT JOIN comparable e ON (k.day,k.provider,k.model)=(e.day,e.provider,e.model) AND e.currency IS k.currency
    LEFT JOIN bills b ON (k.day,k.provider,k.model,k.currency)=(b.day,b.provider,b.model,b.currency) ORDER BY k.day DESC,k.provider,k.model`,
    )
    .all(start, end, first, last);
  const active = "q.visitor IS NOT NULL AND q.route!='/api/test-connection'";
  const dailyRequests = period(
    `SELECT ${date("at")} day,COUNT(*) requests FROM requests WHERE at>=? AND at<? GROUP BY day`,
  );
  const dailyUsers =
    period(`SELECT ${date("c.at")} day,COUNT(*) calls, COUNT(DISTINCT CASE WHEN ${active} THEN q.visitor END) creators
    FROM calls c JOIN requests q ON q.id=c.request_id WHERE c.at>=? AND c.at<? GROUP BY day`);
  const newUsers = period(
    `SELECT ${date("first_at")} day,COUNT(*) n FROM visitors WHERE first_at>=? AND first_at<? GROUP BY day`,
  );
  const daily = Array.from({ length: days }, (_, i) => {
    const day = new Date(start + i * dayMs).toISOString().slice(0, 10);
    return {
      day,
      requests: Number(dailyRequests.find((r) => r.day === day)?.requests || 0),
      calls: Number(dailyUsers.find((r) => r.day === day)?.calls || 0),
      creators: Number(dailyUsers.find((r) => r.day === day)?.creators || 0),
      newUsers: Number(newUsers.find((r) => r.day === day)?.n || 0),
    };
  });
  const users =
    period(`SELECT COUNT(DISTINCT q.visitor) creators,COUNT(DISTINCT CASE WHEN c.state='success' THEN q.visitor END) successful
    FROM calls c JOIN requests q ON q.id=c.request_id WHERE c.at>=? AND c.at<? AND ${active}`)[0];
  const cohort = db
    .prepare(
      `WITH activity AS (SELECT q.visitor visitor,${date("c.at")} day,MAX(c.state='success') succeeded FROM calls c JOIN requests q ON q.id=c.request_id
    WHERE c.at>=? AND c.at<? AND ${active} GROUP BY q.visitor,day), cohorts AS (SELECT v.id,${date("v.first_at")} day FROM visitors v WHERE first_at>=? AND first_at<?)
    SELECT v.day,COUNT(*) entrants,
    SUM(EXISTS(SELECT 1 FROM activity a WHERE a.visitor=v.id)) started,
    SUM(EXISTS(SELECT 1 FROM activity a WHERE a.visitor=v.id AND a.succeeded=1)) activated,
    CASE WHEN date(v.day,'+1 day')<? THEN SUM(EXISTS(SELECT 1 FROM activity a WHERE a.visitor=v.id AND a.day=date(v.day,'+1 day'))) END d1,
    CASE WHEN date(v.day,'+7 days')<? THEN SUM(EXISTS(SELECT 1 FROM activity a WHERE a.visitor=v.id AND a.day=date(v.day,'+7 days'))) END d7
    FROM cohorts v GROUP BY v.day ORDER BY v.day DESC`,
    )
    .all(start, end, start, end, last, last);
  const events =
    period(`SELECT name,feature,COUNT(*) events,COUNT(DISTINCT visitor) people,COUNT(DISTINCT visitor||':'||project) projects
    FROM events WHERE at>=? AND at<? GROUP BY name,feature ORDER BY events DESC`);
  const teams =
    period(`SELECT visitor||'/'||team workspace,COUNT(DISTINCT CASE WHEN name='project' THEN project END) projects,
    COUNT(DISTINCT CASE WHEN name='export' THEN project END) exports,COUNT(*) events FROM events
    WHERE at>=? AND at<? AND team IS NOT NULL GROUP BY visitor,team ORDER BY exports DESC,projects DESC LIMIT 100`);
  const features = period(
    rated +
      ` SELECT COALESCE(feature,route) feature,payer,currency,COUNT(*) calls,SUM(cost) cost,
    SUM(state='success') succeeded FROM rated GROUP BY 1,payer,currency ORDER BY calls DESC`,
  );
  const attribution = period(
    rated +
      ` SELECT model,provider,payer,currency,CASE WHEN team IS NULL THEN '未关联' ELSE COALESCE(visitor,'匿名')||'/'||team END workspace,
    COALESCE((SELECT e.feature FROM events e WHERE e.name='template' AND e.visitor=r.visitor AND e.project=r.project LIMIT 1), feature,route) source,
    COUNT(*) calls,COUNT(DISTINCT visitor||':'||project) projects,
    COUNT(DISTINCT CASE WHEN EXISTS(SELECT 1 FROM events e WHERE e.name='export' AND e.visitor=r.visitor AND e.project=r.project)
      THEN visitor||':'||project END) exported,SUM(cost) cost,SUM(cost IS NULL) unknown
    FROM rated r GROUP BY model,provider,payer,currency,workspace,source ORDER BY cost DESC`,
  );
  return {
    first,
    last,
    days,
    daily,
    users,
    cohort,
    events,
    teams,
    features,
    attribution,
    models,
    previousModels,
    apis,
    apiModels,
    apiFees,
    costs,
    recon,
    rates: db.prepare("SELECT * FROM rates ORDER BY since DESC,provider,model").all(),
  };
}
export type OperationsReport = ReturnType<typeof operationsReport>;
