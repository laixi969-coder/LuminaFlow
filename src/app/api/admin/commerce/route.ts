import { requireAdmin, json } from "@/lib/operations/auth";
import { importCommerce, importCommerceCsv } from "@/lib/operations/commerce";
import { BillingInputError } from "@/lib/operations/csv";
import { readJsonRequest } from "@/lib/api/request";
import { database } from "@/lib/operations/db";
export function GET(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const params = new URL(req.url).searchParams,
    currency = params.get("currency") ?? "",
    customer = params.get("customer") ?? "",
    id = params.get("id") ?? "";
  if (!/^[A-Z]{3}$/.test(currency) || customer.length > 80 || id.length > 160)
    return json({ error: "筛选参数无效。" }, 400);
  const where = ["currency=?"],
    values = [currency];
  if (customer) {
    where.push("customer=?");
    values.push(customer);
  }
  if (id) {
    where.push("(event_id=? OR payment_id=? OR subscription_id=?)");
    values.push(id, id, id);
  }
  const rows = database()
    .prepare(
      "SELECT day,source,event_id,customer,type,currency,CASE WHEN type IN ('payment','refund') THEN micros/1e6 END amount,payment_id,subscription_id,due_day,next_due FROM commerce_events WHERE " +
        where.join(" AND ") +
        " ORDER BY day DESC,rowid DESC LIMIT 50",
    )
    .all(...values);
  return json({ rows });
}
export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const body = await readJsonRequest<Record<string, unknown>>(req);
  if (body instanceof Response) return body;
  try {
    return json("csv" in body ? importCommerceCsv(body.csv) : importCommerce([body.event]));
  } catch (e) {
    if (e instanceof BillingInputError) return json({ error: e.message }, 400);
    throw e;
  }
}
