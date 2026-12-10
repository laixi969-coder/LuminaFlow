import { json, requireAdmin } from "@/lib/operations/auth";
import { operationsReport } from "@/lib/operations/report";
export const dynamic = "force-dynamic";
export function GET(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const days = Number(new URL(req.url).searchParams.get("days") ?? 30);
  if (![7, 30, 90].includes(days)) return json({ error: "可选 7、30、90 天" }, 400);
  return json(operationsReport(days));
}
