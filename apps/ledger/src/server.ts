import { createServer, type IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import { createHash, timingSafeEqual } from "node:crypto";
import { isAbsolute } from "node:path";
import { database } from "./db";
import { ingest, UsageInputError } from "./ingest";
import { workspaceRef } from "./management";
import { json } from "./auth";
import { readJsonRequest } from "../../../shared/http";
import type { UsageBatch } from "../../../shared/usage";
import * as session from "./handlers/admin/session/route";
import * as report from "./handlers/admin/report/route";
import * as billing from "./handlers/admin/billing/route";
import * as management from "./handlers/admin/management/route";
import * as commerce from "./handlers/admin/commerce/route";
import * as sync from "./handlers/integrations/commerce/route";

type Handler = (r: Request) => Response | Promise<Response>;
const staff: Record<string, Partial<Record<string, Handler>>> = {
  "admin/session": session,
  "admin/report": { GET: report.GET },
  "admin/billing": billing,
  "admin/management": management,
  "admin/commerce": commerce,
  "integrations/commerce": sync,
};
const digest = (s: string) => createHash("sha256").update(s).digest();
async function handle(input: IncomingMessage) {
  const url = new URL(input.url ?? "/", "http://localhost");
  if (url.pathname === "/health" && input.method === "GET") return json({ ok: true });
  if (!url.pathname.startsWith("/v1/")) return json({ error: "未知接口" }, 404);
  const path = url.pathname.slice(4);
  const product = path === "usage" || path === "workspace";
  if (!product && !Object.hasOwn(staff, path)) return json({ error: "未知接口" }, 404);
  const token = input.headers["x-lf-service-key"];
  const key = product ? process.env.LUMINAFLOW_PRODUCT_KEY : process.env.LUMINAFLOW_OPS_KEY;
  if (typeof token !== "string" || !key || !timingSafeEqual(digest(key), digest(token)))
    return json({ error: "服务凭证无效" }, 401);
  const method = input.method ?? "GET";
  const headers = new Headers();
  for (const name of ["content-type", "content-length", "cookie", "authorization"]) {
    const value = input.headers[name];
    if (typeof value === "string") headers.set(name, value);
  }
  // The authenticated gateway already verified the browser origin. Never trust a forwarded Host.
  const init: RequestInit & { duplex?: "half" } = { method, headers };
  if (method !== "GET" && method !== "HEAD") {
    init.body = Readable.toWeb(input) as ReadableStream<Uint8Array>;
    init.duplex = "half";
  }
  const request = new Request(url, init);
  if (!product) {
    const handler = Object.hasOwn(staff[path], method) ? staff[path][method] : undefined;
    return typeof handler === "function" ? handler(request) : json({ error: "方法无效" }, 405);
  }
  if (method !== "POST") return json({ error: "方法无效" }, 405);
  if (path === "usage") {
    const b = await readJsonRequest<UsageBatch>(request, 256 * 1024);
    if (b instanceof Response) return b;
    try {
      return json(ingest(b));
    } catch (e) {
      if (e instanceof UsageInputError) return json({ error: e.message }, 400);
      throw e;
    }
  }
  const b = await readJsonRequest<{ visitor?: unknown; team?: unknown }>(request, 512);
  if (b instanceof Response) return b;
  if (
    typeof b.visitor !== "string" ||
    !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(b.visitor) ||
    typeof b.team !== "string" ||
    !/^[a-zA-Z0-9_.-]{1,120}$/.test(b.team)
  )
    return json({ error: "工作区无效" }, 400);
  return json({ ref: workspaceRef(b.visitor, b.team) });
}
if (!isAbsolute(process.env.LUMINAFLOW_OPERATIONS_DB ?? ""))
  throw new Error("账本需要 LUMINAFLOW_OPERATIONS_DB 指向持久卷上的绝对路径");
const keys = [process.env.LUMINAFLOW_PRODUCT_KEY, process.env.LUMINAFLOW_OPS_KEY];
if (keys.some((k) => !k || k.length < 32) || keys[0] === keys[1])
  throw new Error("请分别设置两项独立的服务凭证，均至少 32 字符");
database();
const server = createServer(async (req, res) => {
  try {
    const result = await handle(req);
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    console.error("账本请求处理失败，请检查账本存储及服务日志。");
    if (!res.headersSent)
      res.writeHead(500, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ error: "账本暂时不可用" }));
  }
});
server.listen(Number(process.env.PORT || 3102), process.env.HOSTNAME_BIND || "127.0.0.1");
