import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { database } from "./db";
import { checkStudioOrigin } from "@/lib/api/request";

type Kind = "text" | "image" | "video";
type Model = { kind: Kind; provider: string; model: string; payer: string; feature: string | null };
type Scope = { requestId: string; model?: Model; callId?: string };
const context = new AsyncLocalStorage<Scope>();
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function visitorOf(req: Request) {
  const id = req.headers.get("cookie")?.match(/(?:^|;\s*)lf_visitor=([^;]+)/)?.[1];
  return id && uuid.test(id) ? id : null;
}
// A telemetry fault must never turn a completed paid generation into a retriable API failure.
let lastWarning = 0;
function observe(work: () => void) {
  try {
    work();
  } catch {
    if (Date.now() - lastWarning > 60000) {
      lastWarning = Date.now();
      console.error("LuminaFlow operations ledger write failed. Check database path, disk and permissions.");
    }
  }
}
export function measuredApi(route: string, handle: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    const denied = checkStudioOrigin(req);
    if (denied) return denied;
    const id = randomUUID(),
      started = Date.now(),
      visitor = visitorOf(req);
    const tag = (name: string) => {
      const v = req.headers.get(name);
      return v && /^[a-zA-Z0-9_.-]{1,120}$/.test(v) ? v : null;
    };
    observe(() => {
      const db = database();
      if (visitor) db.prepare("INSERT OR IGNORE INTO visitors VALUES (?,?)").run(visitor, started);
      db.prepare("INSERT INTO requests(id,at,route,visitor,project,team) VALUES (?,?,?,?,?,?)").run(
        id,
        started,
        route,
        visitor,
        tag("x-studio-project"),
        tag("x-studio-team"),
      );
    });
    return context.run({ requestId: id }, async () => {
      let status = 500;
      try {
        const res = await handle(req);
        status = res.status;
        return res;
      } finally {
        observe(() => {
          // A transport can finish without a readable receipt or an accepted asynchronous job.
          database()
            .prepare("UPDATE calls SET state='unknown' WHERE request_id=? AND state='submitted'")
            .run(id);
          database()
            .prepare("UPDATE requests SET status=?,duration_ms=? WHERE id=?")
            .run(status, Date.now() - started, id);
        });
      }
    });
  };
}
export function describeModel(
  kind: Kind,
  base: string,
  model: string,
  clientKey: unknown,
  feature?: unknown,
  local = false,
) {
  const scope = context.getStore();
  if (!scope) return;
  let origin: URL;
  try {
    origin = new URL(base);
  } catch {
    return;
  }
  const host = origin.host;
  const isLocal =
    local ||
    (kind === "text" &&
      origin.port === "11434" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname));
  scope.model = {
    kind,
    model: model.slice(0, 200),
    provider: host,
    payer: isLocal ? "local" : typeof clientKey === "string" && clientKey.trim() ? "customer" : "deployment",
    feature: typeof feature === "string" && /^[a-z0-9-]{1,80}$/.test(feature) ? feature : null,
  };
}
export function startModel(actual?: string) {
  const s = context.getStore();
  if (!s?.model) return;
  const m = s.model;
  s.callId = randomUUID();
  observe(() => {
    database()
      .prepare(
        "INSERT INTO calls(id,request_id,at,provider,model,kind,payer,state,feature) VALUES(?,?,?,?,?,?,?,'submitted',?)",
      )
      .run(
        s.callId!,
        s.requestId,
        Date.now(),
        m.provider,
        (actual || m.model).slice(0, 200),
        m.kind,
        m.payer,
        m.feature,
      );
  });
}
export function modelState(state: "failed" | "success" | "unknown") {
  const s = context.getStore();
  if (!s?.callId) return;
  observe(() => {
    database()
      .prepare("UPDATE calls SET state=? WHERE id=? AND state IN ('submitted','pending','unknown')")
      .run(state, s.callId!);
  });
}
function measuredNumber(v: unknown) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1e12 ? v : null;
}
export function textReceipt(
  data: {
    model?: unknown;
    choices?: unknown;
    usage?: Parameters<typeof recordUsage>[0];
  } | null,
) {
  const callId = context.getStore()?.callId;
  if (!data || !callId) return;
  recordUsage(data.usage);
  if (typeof data.model === "string" && /^[a-zA-Z0-9_.:/-]{1,200}$/.test(data.model)) {
    const actual = data.model;
    observe(() => {
      database().prepare("UPDATE calls SET model=? WHERE id=?").run(actual, callId);
    });
  }
  if (Array.isArray(data.choices) && data.choices.length) modelState("success");
}
export function recordUsage(usage?: {
  prompt_tokens?: number;
  completion_tokens?: number;
  input_tokens?: number;
  output_tokens?: number;
}) {
  const s = context.getStore();
  if (!s?.callId || !usage) return;
  observe(() => {
    database()
      .prepare(
        "UPDATE calls SET input_tokens=COALESCE(?,input_tokens), output_tokens=COALESCE(?,output_tokens) WHERE id=?",
      )
      .run(
        measuredNumber(usage.prompt_tokens ?? usage.input_tokens),
        measuredNumber(usage.completion_tokens ?? usage.output_tokens),
        s.callId!,
      );
  });
}
function jobKey(base: string, key: string, kind: string, id: string) {
  return createHash("sha256")
    .update(JSON.stringify([base.replace(/\/+$/, ""), key, kind, id]))
    .digest("hex");
}
export function bindJob(base: string, key: string, kind: Kind, id: string, lookup = false) {
  const s = context.getStore();
  if (!s) return;
  const job = jobKey(base, key, kind, id);
  observe(() => {
    const db = database();
    if (lookup) {
      const row = db
        .prepare(
          "SELECT c.id,q.visitor,q.team,q.project FROM calls c JOIN requests q ON q.id=c.request_id WHERE c.job=? LIMIT 1",
        )
        .get(job);
      if (row) {
        s.callId = String(row.id);
        // A known job in the same browser keeps its original workspace when polled from the task drawer.
        if (row.visitor && row.team)
          db.prepare("UPDATE requests SET team=?,project=? WHERE id=? AND visitor=?").run(
            row.team,
            row.project,
            s.requestId,
            row.visitor,
          );
      }
    } else if (s.callId) db.prepare("UPDATE calls SET job=?,state='pending' WHERE id=?").run(job, s.callId);
  });
}
export function finishedMedia<
  T extends { status: string; outputMediaType: string; outputs?: string[]; outputUrl?: string },
>(r: T): T {
  const s = context.getStore();
  if (!s?.callId || r.status !== "succeeded") return r;
  const count = r.outputs?.length ?? (r.outputUrl ? 1 : 0);
  if (!count) {
    modelState("unknown");
    return r;
  }
  observe(() => {
    database()
      .prepare("UPDATE calls SET state='success', images=COALESCE(?,images) WHERE id=?")
      .run(r.outputMediaType === "image" ? count : null, s.callId!);
  });
  return r;
}
export function recordSeconds(value: unknown) {
  const s = context.getStore(),
    number = measuredNumber(typeof value === "string" && /^\d+(\.\d+)?$/.test(value) ? Number(value) : value);
  if (s?.callId && number !== null)
    observe(() => {
      database().prepare("UPDATE calls SET seconds=? WHERE id=?").run(number, s.callId!);
    });
}
