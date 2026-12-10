import { createHash, timingSafeEqual } from "node:crypto";
import { json } from "@/lib/operations/auth";
import { importCommerce } from "@/lib/operations/commerce";
import { BillingInputError } from "@/lib/operations/csv";
import { readJsonRequest } from "@/lib/api/request";
export async function POST(req: Request) {
  const key = process.env.LUMINAFLOW_COMMERCE_SYNC_SECRET;
  if (!key || key.length < 32) return json({ error: "经营数据同步尚未启用。" }, 503);
  const auth = req.headers.get("authorization") ?? "";
  const hash = (v: string) => createHash("sha256").update(v).digest();
  if (!timingSafeEqual(hash(auth), hash("Bearer " + key)))
    return json({ error: "经营数据同步凭证无效。" }, 401);
  const body = await readJsonRequest<Record<string, unknown>>(req);
  if (body instanceof Response) return body;
  try {
    return json(importCommerce(body.events));
  } catch (e) {
    if (e instanceof BillingInputError) return json({ error: e.message }, 400);
    throw e;
  }
}
