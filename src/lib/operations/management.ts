import { randomBytes } from "node:crypto";
import { atomic } from "./db";

export class ManagementError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
const conflict = () => new ManagementError("记录已变化，请刷新后核对。", 409);
function dateString(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
    !Number.isFinite(Date.parse(v)) ||
    new Date(v).toISOString().slice(0, 10) !== v
  )
    throw new ManagementError("请输入有效的 UTC 日期。");
  return v;
}
export function workspaceRef(visitor: string, team: string) {
  return atomic((db) => {
    db.prepare(
      "INSERT INTO ops_workspaces(ref,visitor,team) VALUES(?,?,?) ON CONFLICT(visitor,team) DO NOTHING",
    ).run("LF-" + randomBytes(12).toString("hex").toUpperCase(), visitor, team);
    return String(
      db.prepare("SELECT ref FROM ops_workspaces WHERE visitor=? AND team=?").get(visitor, team)!.ref,
    );
  });
}
export function updateManagement(b: Record<string, unknown>, now = Date.now()) {
  if (!Number.isSafeInteger(b.revision) || Number(b.revision) < 0)
    throw new ManagementError("缺少有效的记录版本。");
  const rev = Number(b.revision);
  return atomic((db) => {
    if (b.action === "budget") {
      const month = new Date(now).toISOString().slice(0, 7),
        currency = b.currency;
      if (b.month !== month || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency))
        throw new ManagementError("请选择当前 UTC 月及有效币种。");
      const raw = typeof b.limit === "number" || typeof b.limit === "string" ? String(b.limit) : "",
        warn = typeof b.warning === "number" || typeof b.warning === "string" ? Number(b.warning) : NaN;
      if (
        !/^(?:\d{1,9}(?:\.\d{1,6})?|\.\d{1,6})$/.test(raw) ||
        Number(raw) <= 0 ||
        !Number.isInteger(warn) ||
        warn < 1 ||
        warn > 100
      )
        throw new ManagementError("预算应大于零，提醒阈值应为 1 至 100 的整数。");
      const micros = Math.round(Number(raw) * 1e6);
      const old = db.prepare("SELECT * FROM ops_budgets WHERE month=? AND currency=?").get(month, currency);
      if (old?.micros === micros && old.warning === warn) return;
      if ((old?.revision ?? 0) !== rev) throw conflict();
      db.prepare(
        "INSERT INTO ops_budgets VALUES(?,?,?,?,?) ON CONFLICT(month,currency) DO UPDATE SET micros=excluded.micros,warning=excluded.warning,revision=excluded.revision",
      ).run(month, currency, micros, warn, rev + 1);
      return;
    }
    const customer = typeof b.customer === "string" ? b.customer.trim().normalize("NFC") : "";
    if (customer.length > 80 || /[\x00-\x1f\x7f]/.test(customer))
      throw new ManagementError("客户标识最长 80 字符。");
    if (b.action === "bind") {
      if (typeof b.customer !== "string" || typeof b.ref !== "string")
        throw new ManagementError("请选择工作区并填写归属。");
      const row = db.prepare("SELECT * FROM ops_workspaces WHERE ref=?").get(b.ref);
      if (!row) throw new ManagementError("未找到该工作区识别码。", 404);
      if (row.customer === (customer || null)) return;
      if (row.revision !== rev) throw conflict();
      if (customer) db.prepare("INSERT OR IGNORE INTO ops_customers(customer) VALUES(?)").run(customer);
      db.prepare("UPDATE ops_workspaces SET customer=?,revision=revision+1 WHERE ref=?").run(
        customer || null,
        b.ref,
      );
      return;
    }
    if (b.action === "followup") {
      if (!customer || typeof b.followup !== "string" || !["待跟进", "跟进中", "本轮已跟进"].includes(b.followup))
        throw new ManagementError("客户或跟进状态无效。");
      const due = b.due === "" || b.due == null ? null : dateString(b.due);
      const row = db.prepare("SELECT * FROM ops_customers WHERE customer=?").get(customer);
      if (!row) throw new ManagementError("没有这个客户。", 404);
      if (row.followup === b.followup && row.due === due) return;
      if (row.revision !== rev) throw conflict();
      db.prepare(
        "UPDATE ops_customers SET followup=?,due=?,updated=?,revision=revision+1 WHERE customer=?",
      ).run(String(b.followup), due, now, customer);
      return;
    }
    throw new ManagementError("未知的运营操作。");
  });
}
