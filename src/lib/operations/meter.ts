import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { usage } from "./outbox";
import type { ModelPatch } from "../../../shared/usage";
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
function patch(change: ModelPatch) {
  const target = context.getStore()?.callId;
  if (target) usage.enqueue({ type: "patch", target, change, at: Date.now() });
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
    usage.enqueue({
      type: "request",
      id,
      at: started,
      route,
      visitor,
      project: tag("x-studio-project"),
      team: tag("x-studio-team"),
    });
    return context.run({ requestId: id }, async () => {
      let status = 500;
      try {
        const res = await handle(req);
        status = res.status;
        return res;
      } finally {
        usage.enqueue({ type: "finish", id, status, duration: Math.max(0, Date.now() - started) });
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
  usage.enqueue({
    type: "call",
    id: s.callId,
    request: s.requestId,
    at: Date.now(),
    provider: m.provider,
    model: (actual || m.model).slice(0, 200),
    kind: m.kind,
    payer: m.payer,
    feature: m.feature,
  });
}
export function modelState(state: "failed" | "success" | "unknown") {
  patch({ op: "state", state });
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
    patch({ op: "name", model: data.model });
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
  patch({
    op: "usage",
    input: measuredNumber(usage.prompt_tokens ?? usage.input_tokens),
    output: measuredNumber(usage.completion_tokens ?? usage.output_tokens),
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
  if (lookup) {
    s.callId = "job:" + job;
    usage.enqueue({ type: "poll", request: s.requestId, job });
  } else if (s.callId) usage.enqueue({ type: "bind", id: s.callId, job });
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
  patch({ op: "media", images: r.outputMediaType === "image" ? count : null });
  return r;
}
export function recordSeconds(value: unknown) {
  const s = context.getStore(),
    number = measuredNumber(typeof value === "string" && /^\d+(\.\d+)?$/.test(value) ? Number(value) : value);
  if (s?.callId && number !== null) patch({ op: "seconds", seconds: number });
}
