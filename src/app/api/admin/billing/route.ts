import { readJsonRequest } from "@/lib/api/request";
import { json, requireAdmin } from "@/lib/operations/auth";
import { addRate, BillingInputError, importStatement } from "@/lib/operations/billing";

export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const body = await readJsonRequest<Record<string, unknown>>(req, 2 * 1024 * 1024);
  if (body instanceof Response) return body;
  try {
    if (body.action === "rate") return json(addRate(body));
    if (body.action === "import") return json(importStatement(body.csv));
    return json({ error: "未知账单操作" }, 400);
  } catch (e) {
    if (e instanceof BillingInputError) return json({ error: e.message }, 400);
    throw e;
  }
}
