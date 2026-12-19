import { validActivity } from "../../../shared/journey";
import type { DatabaseSync } from "node:sqlite";
import { atomic } from "./db";
import type { UsageBatch, UsageEvent, ModelPatch } from "../../../shared/usage";

const uuid = (v: unknown) => typeof v === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v);
const job = (v: unknown) => typeof v === "string" && /^[a-f\d]{64}$/.test(v);
const tag = (v: unknown) => typeof v === "string" && /^[a-zA-Z0-9_.-]{1,120}$/.test(v);
const number = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1e12;
const time = (v: unknown) =>
  typeof v === "number" && Number.isSafeInteger(v) && v > 0 && v < 8640000000000000;
const label = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
function validPatch(c: ModelPatch) {
  if (!c) return false;
  switch (c.op) {
    case "state":
      return ["failed", "unknown", "success"].includes(c.state);
    case "usage":
      return (c.input === null || number(c.input)) && (c.output === null || number(c.output));
    case "seconds":
      return number(c.seconds);
    case "name":
      return label(c.model, 200);
    case "media":
      return c.images === null || number(c.images);
    default:
      return false;
  }
}
function valid(e: UsageEvent) {
  if (!e) return false;
  switch (e.type) {
    case "request":
      return (
        uuid(e.id) &&
        time(e.at) &&
        typeof e.route === "string" &&
        /^\/api\/[a-z/-]{1,80}$/.test(e.route) &&
        (e.visitor === null || uuid(e.visitor)) &&
        (e.team === null || tag(e.team)) &&
        (e.project === null || tag(e.project))
      );
    case "activity":
      return (
        uuid(e.id) &&
        uuid(e.visitor) &&
        time(e.at) &&
        validActivity(e.name,e.feature,e.team,e.project) &&
        tag(e.feature) &&
        (e.team === null || tag(e.team)) &&
        (e.project === null || tag(e.project))
      );
    case "call":
      return (
        uuid(e.id) &&
        uuid(e.request) &&
        time(e.at) &&
        label(e.provider, 260) &&
        label(e.model, 200) &&
        ["image", "video", "text"].includes(e.kind) &&
        ["local", "deployment", "customer"].includes(e.payer) &&
        (e.feature === null || tag(e.feature))
      );
    case "finish":
      return (
        uuid(e.id) && Number.isInteger(e.status) && e.status >= 100 && e.status <= 599 && number(e.duration)
      );
    case "patch":
      return (
        (uuid(e.target) ||
          (typeof e.target === "string" && e.target.startsWith("job:") && job(e.target.slice(4)))) &&
        (e.at === undefined || time(e.at)) && validPatch(e.change)
      );
    case "bind":
      return uuid(e.id) && job(e.job);
    case "poll":
      return uuid(e.request) && job(e.job);
    default:
      return false;
  }
}
function change(db: DatabaseSync, id: string, c: ModelPatch, at?: number) {
  // Capture the first successful transition, even for a delayed or replayed job
  // binding. An old client's untimed success must stay unknown on later polls.
  if (at !== undefined && (c.op === "media" || (c.op === "state" && c.state === "success"))) {
    db.prepare(`INSERT OR IGNORE INTO call_success_times(call_id,at)
      SELECT id,? FROM calls WHERE id=? AND at<=? AND state!='success'
      AND (state!='failed' OR ?='media')`).run(at, id, at, c.op);
  }
  switch (c.op) {
    case "media":
      db.prepare("UPDATE calls SET state='success',images=COALESCE(?,images) WHERE id=?").run(c.images, id);
      break;
    case "state":
      db.prepare("UPDATE calls SET state=? WHERE id=? AND state IN ('submitted','pending','unknown')").run(
        c.state,
        id,
      );
      break;
    case "usage":
      db.prepare(
        "UPDATE calls SET input_tokens=COALESCE(?,input_tokens), output_tokens=COALESCE(?,output_tokens) WHERE id=?",
      ).run(c.input, c.output, id);
      break;
    case "seconds":
      db.prepare("UPDATE calls SET seconds=? WHERE id=?").run(c.seconds, id);
      break;
    case "name":
      db.prepare("UPDATE calls SET model=? WHERE id=?").run(c.model, id);
      break;
  }
}
function apply(db: DatabaseSync, e: UsageEvent) {
  if ((e.type === "request" || e.type === "activity") && e.visitor)
    db.prepare(
      "INSERT INTO visitors VALUES(?,?) ON CONFLICT(id) DO UPDATE SET first_at=MIN(first_at,excluded.first_at)",
    ).run(e.visitor, e.at);
  switch (e.type) {
    case "request":
      db.prepare("INSERT INTO requests(id,at,route,visitor,team,project) VALUES(?,?,?,?,?,?)").run(
        e.id,
        e.at,
        e.route,
        e.visitor,
        e.team,
        e.project,
      );
      break;
    case "activity":
      db.prepare("INSERT OR IGNORE INTO events VALUES(?,?,?,?,?,?,?)").run(
        e.id,
        e.at,
        e.visitor,
        e.name,
        e.feature,
        e.team,
        e.project,
      );
      break;
    case "call":
      db.prepare(
        "INSERT INTO calls(id,request_id,at,provider,model,kind,payer,state,feature) VALUES(?,?,?,?,?,?,?,'submitted',?)",
      ).run(e.id, e.request, e.at, e.provider, e.model, e.kind, e.payer, e.feature);
      break;
    case "finish":
      db.prepare("UPDATE calls SET state='unknown' WHERE request_id=? AND state='submitted'").run(e.id);
      db.prepare("UPDATE requests SET status=?,duration_ms=? WHERE id=?").run(e.status, e.duration, e.id);
      break;
    case "bind":
      db.prepare("UPDATE calls SET job=?,state='pending' WHERE id=?").run(e.job, e.id);
      // Polling and submission may arrive from different product replicas.
      for (const r of db.prepare("SELECT body FROM usage_pending_jobs WHERE job=? ORDER BY rowid").all(e.job))
        apply(db, JSON.parse(String(r.body)));
      db.prepare("DELETE FROM usage_pending_jobs WHERE job=?").run(e.job);
      break;
    case "poll":
    case "patch": {
      if (e.type === "patch" && !e.target.startsWith("job:")) {
        change(db, e.target, e.change, e.at);
        break;
      }
      const key = e.type === "poll" ? e.job : e.target.slice(4);
      const call = db
        .prepare(
          "SELECT c.id,q.visitor,q.team,q.project FROM calls c JOIN requests q ON q.id=c.request_id WHERE c.job=? LIMIT 1",
        )
        .get(key);
      if (!call) {
        db.prepare("INSERT INTO usage_pending_jobs(job,body) VALUES(?,?)").run(key, JSON.stringify(e));
        break;
      }
      if (e.type === "patch") change(db, String(call.id), e.change, e.at);
      else if (call.team && call.visitor)
        db.prepare("UPDATE requests SET team=?,project=? WHERE id=? AND visitor=?").run(
          call.team,
          call.project,
          e.request,
          call.visitor,
        );
    }
  }
}
export class UsageInputError extends Error {}
export function ingest(batch: UsageBatch) {
  if (
    !batch ||
    !uuid(batch.source) ||
    !Number.isSafeInteger(batch.first) ||
    batch.first < 1 ||
    !Array.isArray(batch.events) ||
    !batch.events.length ||
    batch.events.length > 100 ||
    !batch.events.every(valid)
  )
    throw new UsageInputError("无效用量批次");
  return atomic((db) => {
    let through = Number(
      db.prepare("SELECT through FROM usage_senders WHERE source=?").get(batch.source)?.through ?? 0,
    );
    if (batch.first > through + 1) throw new UsageInputError("用量序号不连续");
    for (const [index, event] of batch.events.entries()) {
      const seq = batch.first + index;
      if (seq <= through) continue;
      apply(db, event);
      through = seq;
    }
    db.prepare(
      "INSERT INTO usage_senders VALUES(?,?) ON CONFLICT(source) DO UPDATE SET through=excluded.through",
    ).run(batch.source, through);
    return { source: batch.source, through };
  });
}
