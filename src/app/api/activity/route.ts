import { validActivity } from "../../../../shared/journey";
import { readJsonRequest } from "@/lib/api/request";
import { usage } from "@/lib/operations/outbox";
import { visitorOf } from "@/lib/operations/meter";

export async function POST(req: Request) {
  const body = await readJsonRequest<Record<string, unknown>>(req, 1600);
  if (body instanceof Response) return body;
  const visitor = visitorOf(req);
  if (!visitor) return new Response(null, { status: 204 });
  const { id, name, feature, project, team } = body;
  const tag = (v: unknown) => (typeof v === "string" && /^[a-zA-Z0-9_.-]{1,120}$/.test(v) ? v : null);
  if (
    typeof id !== "string" ||
    !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id) ||
    typeof name !== "string" ||
    !validActivity(name,feature,tag(team),tag(project)) ||
    !tag(feature)
  )
    return Response.json({ error: "无效的运营事件" }, { status: 400 });
  const at = Date.now();
  usage.enqueue({
    type: "activity",
    id,
    at,
    visitor,
    name,
    feature: tag(feature)!,
    team: tag(team),
    project: tag(project),
  });
  return new Response(null, { status: 204 });
}
