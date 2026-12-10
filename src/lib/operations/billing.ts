import { atomic } from "./db";

export class BillingInputError extends Error {}
const fail = (message: string): never => {
  throw new BillingInputError(message);
};
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
function dayValue(v: unknown) {
  const s = str(v);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    !Number.isFinite(Date.parse(s)) ||
    new Date(s).toISOString().slice(0, 10) !== s
  )
    fail("日期应为有效的 UTC 日期 YYYY-MM-DD");
  return s;
}
function currencyOf(v: unknown) {
  const s = str(v);
  if (!/^[A-Z]{3}$/.test(s)) fail("币种应为三个大写字母");
  return s;
}
function key(v: unknown) {
  const s = str(v);
  if (!s || s.length > 200 || /[\x00-\x1f]/.test(s)) fail("供应商、模型和账单行标识必填且最长为 200 字符");
  return s;
}
function decimal(v: unknown, signed = false) {
  const s = typeof v === "number" ? String(v) : str(v);
  if (!/^-?\d+(?:\.\d{1,6})?$/.test(s) || (!signed && s.startsWith("-")) || Math.abs(Number(s)) > 100000000)
    fail("金额须为最多六位小数的有效金额");
  return Number(s);
}
export function addRate(data: Record<string, unknown>) {
  const provider = key(data.provider).toLowerCase(),
    model = key(data.model),
    since = dayValue(data.since),
    currency = currencyOf(data.currency),
    unit = str(data.unit);
  if (!["call", "tokens", "image", "second", "request"].includes(unit)) fail("不支持的计价单位");
  if (
    (provider === "luminaflow") !== (unit === "request") ||
    (unit === "request" && !model.startsWith("/api/"))
  )
    fail("每请求费率请使用 luminaflow 和业务 API 路径");
  const price = decimal(data.price),
    out = unit === "tokens" ? decimal(data.outputPrice) : 0;
  return atomic((db) => {
    const old = db
      .prepare("SELECT * FROM rates WHERE provider=? AND model=? AND since=?")
      .get(provider, model, since);
    if (old) {
      if (old.price !== price || old.output_price !== out || old.unit !== unit || old.currency !== currency)
        fail("该生效日已有不同费率");
      return { inserted: 0 };
    }
    db.prepare("INSERT INTO rates VALUES(?,?,?,?,?,?,?)").run(
      provider,
      model,
      since,
      currency,
      unit,
      price,
      out,
    );
    return { inserted: 1 };
  });
}
// Parse the six-column normalized statement, including quoted identifiers and doubled quotes.
export function importStatement(csv: unknown) {
  if (typeof csv !== "string") throw new BillingInputError("请上传 CSV 账单");
  const lines = csv
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  if (
    lines.shift()?.trim() !== "provider,line_id,day,model,currency,amount" ||
    !lines.length ||
    lines.length > 10000
  )
    fail("账单需要标准六列表头及 1 至 10000 行记录");
  const rows = lines.map((line, index) => {
    const cells: string[] = [];
    const pattern = /(?:^|,)("(?:[^"]|"")*"|[^",]*)(?=,|$)/gy;
    let pos = 0;
    while (pos < line.length) {
      pattern.lastIndex = pos;
      const match = pattern.exec(line);
      if (!match || pattern.lastIndex === pos) break;
      const s = match[1];
      cells.push(s.startsWith('"') ? s.slice(1, -1).replace(/""/g, '"') : s);
      pos = pattern.lastIndex;
    }
    if (pos !== line.length || cells.length !== 6) fail("第 " + (index + 2) + " 行 CSV 格式无效");
    const [provider, id, day, model, currency, amount] = cells;
    return {
      provider: key(provider).toLowerCase(),
      id: key(id),
      day: dayValue(day),
      model: key(model),
      currency: currencyOf(currency),
      micros: Math.round(decimal(amount, true) * 1e6),
    };
  });
  return atomic((db) => {
    const get = db.prepare("SELECT * FROM bill_lines WHERE provider=? AND line_id=?");
    const put = db.prepare("INSERT INTO bill_lines VALUES(?,?,?,?,?,?)");
    let inserted = 0;
    for (const r of rows) {
      const old = get.get(r.provider, r.id);
      if (old) {
        if (
          old.day !== r.day ||
          old.currency !== r.currency ||
          old.model !== r.model ||
          old.micros !== r.micros
        )
          fail("同一账单行标识的内容不一致，整批未导入");
      } else {
        put.run(r.provider, r.id, r.day, r.model, r.currency, r.micros);
        inserted++;
      }
    }
    return { inserted, duplicates: rows.length - inserted };
  });
}
