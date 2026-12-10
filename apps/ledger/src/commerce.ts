import { atomic } from "./db";
import { BillingInputError, parseCsv } from "./csv";
import { currencyOf, dayValue, decimal } from "./billing";
import { commerceColumns } from "../../../shared/commerce-format";

type EventType = "payment" | "refund" | "start" | "renew" | "cancel";
function invalid(message: string): never {
  throw new BillingInputError(message);
}
function field(value: unknown, limit = 160) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || value.length > limit || /[\x00-\x1f\x7f]/.test(value))
    invalid("标识或字段格式无效。");
  return value.trim().normalize("NFC");
}
function normalize(input: unknown, today: string) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return invalid("每项都应为一条事件记录。");
  const r = input as Record<string, unknown>;
  const source = field(r.source),
    event_id = field(r.event_id),
    customer = field(r.customer, 80);
  const type = field(r.type) as EventType,
    day = dayValue(r.day),
    currency = currencyOf(r.currency);
  if (!source || !event_id || !customer || !["payment", "refund", "start", "renew", "cancel"].includes(type))
    invalid("来源、稳定事件编号、客户和有效事件类型为必填项。");
  if (day > today) invalid("只接收已经生效的事件。");
  const payment_id = field(r.payment_id),
    subscription_id = field(r.subscription_id);
  const due_day = field(r.due_day),
    next_due = field(r.next_due);
  const cash = type === "payment" || type === "refund";
  const rawAmount = typeof r.amount === "string" && r.amount.startsWith(".") ? "0" + r.amount : r.amount;
  const amount = cash ? decimal(rawAmount) : 0;
  if (
    cash &&
    (amount <= 0 || subscription_id || due_day || next_due || Boolean(payment_id) !== (type === "refund"))
  )
    invalid("收款和退款使用正金额，退款必须关联原收款事件编号。");
  if (!cash) {
    if (!subscription_id || payment_id || (r.amount != null && r.amount !== ""))
      invalid("订阅事件需要订阅编号，金额和原收款编号应留空。");
    if (Boolean(due_day) !== (type === "renew") || Boolean(next_due) !== (type !== "cancel"))
      invalid("开通和续费需要下次到期日，续费还需要本次对应的到期日。");
    if (due_day) dayValue(due_day);
    if (next_due && dayValue(next_due) <= (type === "renew" ? due_day : day))
      invalid("开通后的到期日须晚于开通日，续费后的到期日须晚于本次到期日。");
  }
  return {
    source,
    event_id,
    customer,
    type,
    day,
    currency,
    micros: Math.round(amount * 1e6),
    payment_id,
    subscription_id,
    due_day,
    next_due,
  };
}
export function importCommerceCsv(csv: unknown) {
  const records = parseCsv(csv, commerceColumns).map((cells) =>
    Object.fromEntries(commerceColumns.map((key, i) => [key, cells[i]])),
  );
  return importCommerce(records);
}
export function importCommerce(input: unknown, now = Date.now()) {
  if (!Array.isArray(input) || !input.length || input.length > 10000)
    return invalid("每批需要 1 至 10000 条经营记录。");
  const today = new Date(now).toISOString().slice(0, 10);
  const records = input.map((r, i) => {
    try {
      return normalize(r, today);
    } catch (e) {
      if (e instanceof BillingInputError) invalid("第 " + (i + 1) + " 条记录：" + e.message);
      throw e;
    }
  });
  return atomic((db) => {
    const get = db.prepare("SELECT * FROM commerce_events WHERE source=? AND event_id=?");
    const put = db.prepare(
      "INSERT INTO commerce_events(source,event_id,customer,type,day,currency,micros,payment_id,subscription_id,due_day,next_due) VALUES(:source,:event_id,:customer,:type,:day,:currency,:micros,:payment_id,:subscription_id,:due_day,:next_due)",
    );
    const customer = db.prepare("INSERT OR IGNORE INTO ops_customers(customer) VALUES(?)");
    const refunds = new Map<string, [string, string]>(),
      subscriptions = new Map<string, [string, string]>();
    let inserted = 0;
    for (const r of records) {
      const prev = get.get(r.source, r.event_id);
      if (prev) {
        if (Object.entries(r).some(([key, value]) => prev[key] !== value))
          invalid("同一来源的事件编号内容冲突，整批未写入。");
        continue;
      }
      put.run(r);
      customer.run(r.customer);
      inserted++;
      if (r.payment_id) refunds.set(JSON.stringify([r.source, r.payment_id]), [r.source, r.payment_id]);
      if (r.subscription_id)
        subscriptions.set(JSON.stringify([r.source, r.subscription_id]), [r.source, r.subscription_id]);
    }
    // Validate after inserting the batch so an export may list refunds or renewals first.
    const totals = db.prepare(
      "SELECT customer,currency,MIN(day) firstDay,TOTAL(micros) amount FROM commerce_events WHERE source=? AND payment_id=? AND type='refund' GROUP BY customer,currency",
    );
    for (const [source, id] of refunds.values()) {
      const original = get.get(source, id);
      if (!original || original.type !== "payment") invalid("退款缺少同一来源的原收款，请补齐后重试。");
      for (const r of totals.all(source, id)) {
        if (
          r.customer !== original.customer ||
          r.currency !== original.currency ||
          String(r.firstDay) < String(original.day) ||
          Number(r.amount) > Number(original.micros)
        )
          invalid("退款的客户、币种、日期或累计金额与原收款不符。");
      }
    }
    const timeline = db.prepare(
      "SELECT * FROM commerce_events WHERE source=? AND subscription_id=? AND subscription_id!='' ORDER BY day,CASE type WHEN 'start' THEN 0 WHEN 'renew' THEN 1 ELSE 2 END,next_due",
    );
    for (const [source, id] of subscriptions.values()) {
      const rows = timeline.all(source, id);
      const first = rows[0];
      if (first.type !== "start") invalid("订阅缺少开通记录，请补齐后重试。");
      let due = first.next_due;
      for (const row of rows.slice(1)) {
        if (
          !due ||
          row.customer !== first.customer ||
          row.currency !== first.currency ||
          row.type === "start" ||
          (row.type === "renew" && row.due_day !== due)
        )
          invalid("订阅归属、币种或续期记录不连续，请核对后重试。");
        due = row.next_due;
      }
    }
    return { inserted, duplicates: records.length - inserted };
  });
}
