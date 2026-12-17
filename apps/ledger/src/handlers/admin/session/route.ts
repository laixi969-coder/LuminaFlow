import { checkStudioOrigin, readJsonRequest } from "../../../../../../shared/http";
import { json, login, logout, requireAdmin, type LoginInput } from "../../../auth";

export function GET(req: Request) {
  return requireAdmin(req) || json({ ok: true });
}
export async function POST(req: Request) {
  const body = await readJsonRequest<LoginInput>(req, 4096);
  return body instanceof Response ? body : login(req, body);
}
export function DELETE(req: Request) {
  return checkStudioOrigin(req) || logout(req);
}
