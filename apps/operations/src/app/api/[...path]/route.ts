import { checkStudioOrigin, readRequestBody } from "../../../../../../shared/http";
import { ledgerFetch } from "../../../../../../shared/ledger-client";
const allowed: Record<string, readonly string[]> = {
  "admin/session": ["GET", "POST", "DELETE"],
  "admin/report": ["GET"],
  "admin/billing": ["POST"],
  "admin/management": ["POST"],
  "admin/commerce": ["GET", "POST"],
  "integrations/commerce": ["POST"],
};
type Context = { params: Promise<{ path: string[] }> };
async function proxy(req: Request, ctx: Context) {
  const path = (await ctx.params).path.join("/");
  if (!Object.hasOwn(allowed, path)) return new Response(null, { status: 404 });
  if (!allowed[path].includes(req.method)) return new Response(null, { status: 405 });
  const denied = checkStudioOrigin(req);
  if (denied) return denied;
  const headers = new Headers();
  const session = req.headers.get("cookie")?.match(/(?:^|;\s*)(lf_ops_session=[0-9a-f]{64})(?=;|$)/)?.[1];
  if (path.startsWith("admin/") && session) headers.set("cookie", session);
  if (path === "integrations/commerce") headers.set("authorization", req.headers.get("authorization") ?? "");
  const init: RequestInit = { method: req.method, headers };
  if (req.method === "POST") {
    const body = await readRequestBody(req, "application/json", 2 * 1024 * 1024);
    if (body instanceof Response) return body;
    init.body = new Uint8Array(body);
    headers.set("content-type", "application/json");
  }
  try {
    const response = await ledgerFetch(path + new URL(req.url).search, process.env.LUMINAFLOW_OPS_KEY, init);
    const out = new Headers({ "Content-Type": "application/json", "Cache-Control": "private, no-store" });
    const cookie = response.headers.get("set-cookie");
    if (path === "admin/session" && cookie) {
      const secure = new URL(process.env.LUMINAFLOW_ORIGIN || req.url).protocol === "https:";
      out.set("set-cookie", cookie + (secure && !/;\s*secure\b/i.test(cookie) ? "; Secure" : ""));
    }
    return new Response(response.body, { status: response.status, headers: out });
  } catch {
    return Response.json(
      { error: "统一账本暂时不可用。请稍后重试。" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
export const dynamic = "force-dynamic";
export { proxy as GET, proxy as POST, proxy as DELETE };
