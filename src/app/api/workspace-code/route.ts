import { readJsonRequest } from "@/lib/api/request";
import { visitorOf } from "@/lib/operations/meter";
import { workspaceRef } from "@/lib/operations/management";
import { json } from "@/lib/operations/auth";

export async function POST(req: Request) {
  const body = await readJsonRequest<{ team?: unknown }>(req, 512);
  if (body instanceof Response) return body;
  const visitor = visitorOf(req);
  if (!visitor) return json({ error: "请先打开工作区并允许站点 Cookie。" }, 400);
  if (typeof body.team !== "string" || !/^[a-zA-Z0-9_.-]{1,120}$/.test(body.team))
    return json({ error: "无效的工作区。" }, 400);
  return json({ ref: workspaceRef(visitor, body.team) });
}
