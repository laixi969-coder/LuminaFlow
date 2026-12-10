import { checkStudioOrigin, readJsonRequest } from "@/lib/api/request";
import { json, login, logout, requireAdmin } from "@/lib/operations/auth";

export function GET(req: Request) {
  return requireAdmin(req) || json({ ok: true });
}
export async function POST(req: Request) {
  const body = await readJsonRequest<{ password?: string }>(req, 4096);
  return body instanceof Response ? body : login(req, body.password);
}
export function DELETE(req: Request) {
  return checkStudioOrigin(req) || logout(req);
}
