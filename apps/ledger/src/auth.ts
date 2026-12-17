import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { atomic, database } from "./db";
import { checkStudioOrigin } from "../../../shared/http";

const adminEmail = "66445039@qq.com";
export type LoginInput = { email?: unknown; password?: unknown; setupKey?: unknown };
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
  return createHmac("sha256", key).update(adminEmail).update("\0").update(token).digest("hex");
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
    return json(
      {
        error: "请以超级管理员身份登录。",
        needsSetup: !database().prepare("SELECT 1 FROM admin_account").get(),
      },
      401,
    );
}

function derivePassword(password: string, salt: Uint8Array) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 }, (err, hash) => {
      if (err) reject(err);
      else resolve(hash);
    });
  });
}

// Keep memory-intensive password checks off the ledger event loop and bound their concurrency.
let activeChecks = 0;
export async function login(req: Request, { email, password, setupKey }: LoginInput) {
  const key = secret();
  if (!key) return json({ error: "服务器尚未配置超级管理员密钥。" }, 503);
  const db = database();
  const now = Date.now();
  db.prepare("DELETE FROM login_attempts WHERE at<=?").run(now - 5 * 60000);
  if (Number(db.prepare("SELECT COUNT(*) AS n FROM login_attempts").get()?.n) >= 20)
    return json({ error: "登录尝试过多，请在五分钟后重试。" }, 429);
  const account = db.prepare("SELECT email, salt, password_hash FROM admin_account WHERE id=1").get();
  const denied = () => {
    db.prepare("INSERT INTO login_attempts VALUES (?)").run(Date.now());
    return json(
      { error: account ? "邮箱或密码有误。" : "邮箱或初始化密钥有误。", needsSetup: !account },
      401,
    );
  };
  if (typeof password !== "string" || typeof email !== "string") return denied();
  const matchesEmail = email.trim().toLowerCase() === adminEmail;
  if (!account) {
    const hash = (s: string) => createHash("sha256").update(s).digest();
    if (!matchesEmail || typeof setupKey !== "string" || !timingSafeEqual(hash(setupKey), hash(key)))
      return denied();
    if (password.trim().length < 12 || password.length > 256 || password === key)
      return json({ error: "请设置 12 至 256 个字符的独立密码，不能使用初始化密钥。" }, 400);
  } else if (setupKey !== undefined) {
    return json({ error: "密码已设置，请直接登录。", needsSetup: false }, 409);
  }
  if (activeChecks >= 2) return json({ error: "登录服务繁忙，请稍后重试。" }, 429);
  const salt = account ? (account.salt as Uint8Array) : randomBytes(16);
  activeChecks++;
  let derived: Buffer;
  try {
    derived = await derivePassword(password, salt);
  } finally {
    activeChecks--;
  }
  if (
    account &&
    (!timingSafeEqual(derived, account.password_hash as Uint8Array) ||
      !matchesEmail ||
      account.email !== adminEmail)
  )
    return denied();

  return atomic((db) => {
    if (!account) {
      const created = db
        .prepare("INSERT OR IGNORE INTO admin_account VALUES (1,?,?,?)")
        .run(adminEmail, salt, derived);
      if (!created.changes) return json({ error: "密码已设置，请直接登录。", needsSetup: false }, 409);
      db.exec("DELETE FROM admin_sessions");
    }
    db.prepare("DELETE FROM admin_sessions WHERE expires<=?").run(Date.now());
    const token = randomBytes(32).toString("hex");
    db.prepare("INSERT INTO admin_sessions VALUES (?,?)").run(
      digest(token, key),
      Date.now() + lifetime * 1000,
    );
    return setCookie(req, json({ ok: true }), token, lifetime);
  });
}
export function logout(req: Request) {
  const key = secret(),
    token = cookieValue(req);
  if (key && token) database().prepare("DELETE FROM admin_sessions WHERE digest=?").run(digest(token, key));
  return setCookie(req, json({ ok: true }), "", 0);
}
