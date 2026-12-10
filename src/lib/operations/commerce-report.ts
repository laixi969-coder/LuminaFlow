import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
type LedgerRow = Record<string, SQLOutputValue>;
type CustomerPeriod = {
  customer: string;
  currency: string;
  received: number;
  refunded: number;
  transactions: number;
  model: number;
  api: number;
  missing: number;
  net: number;
  profit: number | null;
  margin: number | null;
  reason: string;
};
export function commerceReport(
  db: DatabaseSync,
  first: string,
  last: string,
  costs: LedgerRow[],
  customers: LedgerRow[],
) {
  const coverageStart = db.prepare("SELECT date(MIN(at)/1000,'unixepoch') day FROM requests").get()?.day;
  const cash = db
    .prepare(
      "SELECT customer,currency,day,TOTAL(CASE WHEN type='payment' THEN micros ELSE 0 END)/1e6 received,TOTAL(CASE WHEN type='refund' THEN micros ELSE 0 END)/1e6 refunded,COUNT(*) n FROM commerce_events WHERE type IN ('payment','refund') AND day BETWEEN ? AND ? GROUP BY customer,currency,day ORDER BY day",
    )
    .all(first, last)
    .map((r) => ({
      customer: String(r.customer),
      currency: String(r.currency),
      day: String(r.day),
      received: Number(r.received),
      refunded: Number(r.refunded),
      n: Number(r.n),
    }));
  // Anchor the denominator on scheduled cycles, even if the customer paid early or paid late.
  const subscriptions = db
    .prepare(
      `WITH history AS (
    SELECT *,ROW_NUMBER() OVER(PARTITION BY source,subscription_id ORDER BY day DESC,
      CASE type WHEN 'cancel' THEN 2 WHEN 'renew' THEN 1 ELSE 0 END DESC,next_due DESC) recency
    FROM commerce_events WHERE subscription_id!='' AND day<=:last),
    cycles AS (
      SELECT source,subscription_id,next_due deadline FROM history WHERE next_due BETWEEN :first AND :last),
    outcomes AS (
      SELECT c.source,c.subscription_id,COUNT(*) due,COUNT(h.event_id) renewed FROM cycles c
      LEFT JOIN history h ON h.source=c.source AND h.subscription_id=c.subscription_id AND h.type='renew' AND h.due_day=c.deadline
      GROUP BY c.source,c.subscription_id),
    last_renew AS (SELECT source,subscription_id,MAX(day) renewedOn FROM history WHERE type='renew' GROUP BY source,subscription_id)
    SELECT h.*,COALESCE(o.due,0) due,COALESCE(o.renewed,0) renewed,l.renewedOn,
      CASE WHEN h.type='cancel' THEN '已取消' WHEN h.next_due<:last THEN '逾期未续'
      WHEN h.next_due<=date(:last,'+30 days') THEN '30 天内到期' ELSE '有效' END status
    FROM history h LEFT JOIN outcomes o USING(source,subscription_id) LEFT JOIN last_renew l USING(source,subscription_id)
    WHERE h.recency=1 ORDER BY h.next_due,h.customer,h.subscription_id`,
    )
    .all({ first, last })
    .map((r) => ({
      source: String(r.source),
      id: String(r.subscription_id),
      customer: String(r.customer),
      currency: String(r.currency),
      due: Number(r.due),
      renewed: Number(r.renewed),
      lastRenew: r.renewedOn === null ? null : String(r.renewedOn),
      nextDue: r.next_due ? String(r.next_due) : null,
      status: String(r.status),
    }));
  const rows = new Map<string, CustomerPeriod>(),
    moneyCurrencies = new Map<string, Set<string>>();
  function period(customer: string, currency: string) {
    const key = JSON.stringify([customer, currency]);
    let row = rows.get(key);
    if (!row) {
      row = {
        customer,
        currency,
        received: 0,
        refunded: 0,
        transactions: 0,
        model: 0,
        api: 0,
        missing: 0,
        net: 0,
        profit: null,
        margin: null,
        reason: "",
      };
      rows.set(key, row);
    }
    return row;
  }
  function trackCurrency(customer: string, currency: string) {
    const used = moneyCurrencies.get(customer) ?? new Set<string>();
    used.add(currency);
    moneyCurrencies.set(customer, used);
  }
  for (const r of cash) {
    const row = period(r.customer, r.currency);
    row.received += Math.round(r.received * 1e6);
    row.refunded += Math.round(r.refunded * 1e6);
    row.transactions += r.n;
    trackCurrency(r.customer, r.currency);
  }
  for (const s of subscriptions) period(s.customer, s.currency);
  const unknown = new Map<string, number>();
  for (const cost of costs) {
    if (cost.customer === null) continue;
    const customer = String(cost.customer);
    if (cost.currency === null) {
      unknown.set(customer, (unknown.get(customer) ?? 0) + Number(cost.missing));
      continue;
    }
    const currency = String(cost.currency),
      row = period(customer, currency);
    if (cost.category === "模型") row.model += Number(cost.amount);
    else row.api += Number(cost.amount);
    row.missing += Number(cost.missing);
    if (Number(cost.amount) !== 0 || Number(cost.missing) > 0) trackCurrency(customer, currency);
  }
  const spaces = new Map(customers.map((r) => [String(r.customer), Number(r.spaces)]));
  for (const r of rows.values()) {
    r.net = (r.received - r.refunded) / 1e6;
    r.received /= 1e6;
    r.refunded /= 1e6;
    r.missing += unknown.get(r.customer) ?? 0;
    if (!r.transactions) r.reason = "本期无同币种收支流水";
    else if (!spaces.get(r.customer)) r.reason = "未关联工作区";
    else if (r.missing) r.reason = "成本待计价";
    else if ((moneyCurrencies.get(r.customer)?.size ?? 0) > 1) r.reason = "涉及多币种";
    else if (typeof coverageStart !== "string" || coverageStart > first) r.reason = "成本采集历史不足";
    else {
      r.profit = r.net - r.model - r.api;
      if (r.net > 0) r.margin = (100 * r.profit) / r.net;
      r.reason = "可计算";
    }
  }
  const sources = db
    .prepare(
      "SELECT source,COUNT(*) records,MAX(day) latest FROM commerce_events WHERE day<=? GROUP BY source ORDER BY source",
    )
    .all(last)
    .map((r) => ({ source: String(r.source), records: Number(r.records), latest: String(r.latest) }));
  const currencies = db
    .prepare("SELECT DISTINCT currency FROM commerce_events WHERE day<=? ORDER BY currency")
    .all(last)
    .map((r) => String(r.currency));
  return { customers: Array.from(rows.values()), cash, subscriptions, sources, currencies };
}
export type CommerceReport = ReturnType<typeof commerceReport>;
