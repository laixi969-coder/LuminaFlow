import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { atomic, database } from "./db";
import { checkStudioOrigin } from "../../../shared/http";

const cookieName = "lf_ops_session";
const lifetime = 8 * 3600;
function secret() {
  const value = process.env.LUMINAFLOW_ADMIN_SECRET;
  return value && value.length >= 32 ? value : undefined;
}
export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
function cookieValue(req: Request) {
  return req.headers.get("cookie")?.match(/(?:^|;\s*)lf_ops_session=([0-9a-f]{64})(?=;|$)/)?.[1];
}
function digest(token: string, key: string) {
  return createHmac("sha256", key).update(token).digest("hex");
}
function setCookie(req: Request, res: Response, token: string, age: number) {
  const secure = new URL(process.env.LUMINAFLOW_ORIGIN || req.url).protocol === "https:";
  res.headers.append(
    "Set-Cookie",
    cookieName +
      "=" +
      token +
      "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
      age +
      (secure ? "; Secure" : ""),
  );
  return res;
}
export function requireAdmin(req: Request) {
  const denied = checkStudioOrigin(req);
  if (denied) return denied;
  const key = secret(),
    token = cookieValue(req);
  if (!key) return json({ error: "请在服务器配置至少 32 字符的 LUMINAFLOW_ADMIN_SECRET。" }, 503);
  if (
    !token ||
    !database()
      .prepare("SELECT 1 FROM admin_sessions WHERE digest=? AND expires>?")
      .get(digest(token, key), Date.now())
  )
    return json({ error: "请以超级管理员身份登录。" }, 401);
}
export function login(req: Request, password: unknown) {
  const key = secret();
  if (!key) return json({ error: "服务器尚未配置超级管理员密钥。" }, 503);
  return atomic((db) => {
    const now = Date.now();
    db.prepare("DELETE FROM login_attempts WHERE at<=?").run(now - 5 * 60000);
    db.prepare("DELETE FROM admin_sessions WHERE expires<=?").run(now);
    if (Number(db.prepare("SELECT COUNT(*) AS n FROM login_attempts").get()?.n) >= 20)
      return json({ error: "登录尝试过多，请在五分钟后重试。" }, 429);
    const hash = (s: string) => createHash("sha256").update(s).digest();
    if (typeof password !== "string" || !timingSafeEqual(hash(password), hash(key))) {
      db.prepare("INSERT INTO login_attempts VALUES (?)").run(now);
      return json({ error: "管理员密钥无效。" }, 401);
    }
    const token = randomBytes(32).toString("hex");
    db.prepare("INSERT INTO admin_sessions VALUES (?,?)").run(digest(token, key), now + lifetime * 1000);
    return setCookie(req, json({ ok: true }), token, lifetime);
  });
}
export function logout(req: Request) {
  const key = secret(),
    token = cookieValue(req);
  if (key && token) database().prepare("DELETE FROM admin_sessions WHERE digest=?").run(digest(token, key));
  return setCookie(req, json({ ok: true }), "", 0);
}
