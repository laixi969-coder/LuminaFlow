import { readJsonRequest } from "@/lib/api/request";
import { visitorOf } from "@/lib/operations/meter";
import { usage } from "@/lib/operations/outbox";
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(req: Request) {
  const body = await readJsonRequest<{ team?: unknown }>(req, 512);
  if (body instanceof Response) return body;
  const visitor = visitorOf(req);
  if (!visitor) return json({ error: "请先打开工作区并允许站点 Cookie。" }, 400);
  if (typeof body.team !== "string" || !/^[a-zA-Z0-9_.-]{1,120}$/.test(body.team))
    return json({ error: "无效的工作区。" }, 400);
  try {
    return json({ ref: await usage.workspace(visitor, body.team) });
  } catch {
    return json({ error: "暂时无法取得识别码，请稍后重试。" }, 503);
  }
}
