import { readJsonRequest } from "@/lib/api/request";
import { requireAdmin, json } from "@/lib/operations/auth";
import { ManagementError, updateManagement } from "@/lib/operations/management";

export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const body = await readJsonRequest<Record<string, unknown>>(req, 4096);
  if (body instanceof Response) return body;
  try {
    updateManagement(body);
    return json({ message: "已保存运营设置。" });
  } catch (e) {
    if (e instanceof ManagementError) return json({ error: e.message }, e.status);
    throw e;
  }
}
