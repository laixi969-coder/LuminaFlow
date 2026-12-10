import { readJsonRequest } from "@/lib/api/request";
import { atomic } from "@/lib/operations/db";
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
    !["visit", "project", "template", "export", "inquiry"].includes(name) ||
    !tag(feature)
  )
    return Response.json({ error: "无效的运营事件" }, { status: 400 });
  const at = Date.now();
  atomic((db) => {
    db.prepare("INSERT OR IGNORE INTO visitors VALUES(?,?)").run(visitor, at);
    db.prepare("INSERT OR IGNORE INTO events VALUES(?,?,?,?,?,?,?)").run(
      id,
      at,
      visitor,
      name,
      tag(feature),
      tag(team),
      tag(project),
    );
  });
  return new Response(null, { status: 204 });
}
