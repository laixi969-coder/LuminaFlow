"use client";
import { useEffect, useState } from "react";
import type { CommerceReport } from "../../../../../../shared/commerce-types";
import { commerceColumns } from "../../../../../../shared/commerce-format";
import { Bars, Card, Metric, Table, Trend, money, ratio, type Row } from "./widgets";

type Customer = CommerceReport["customers"][number];
const measures = {
  received: "收款",
  refunded: "退款",
  net: "净收入",
  model: "模型费",
  api: "API 接口费",
  profit: "毛利",
  loss: "毛利最低",
};
type Measure = keyof typeof measures;
type Save = (payload: Record<string, unknown>) => Promise<boolean>;
const eventNames = {
  payment: "收款",
  refund: "退款",
  start: "订阅开通",
  renew: "确认续费",
  cancel: "取消生效",
};
function EntryForm({
  customers,
  currency,
  busy,
  save,
}: {
  customers: Row[];
  currency: string;
  busy: boolean;
  save: Save;
}) {
  const [type, setType] = useState<keyof typeof eventNames>("payment"),
    [result, setResult] = useState("");
  const cash = type === "payment" || type === "refund";
  return (
    <Card title="经营流水登记">
      <details>
        <summary>登记一笔已发生的业务</summary>
        <form
          className="ops-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const event = Object.fromEntries(new FormData(form));
            setResult("");
            if (await save({ event })) {
              setResult("已登记 · " + event.event_id);
              form.reset();
              setType("payment");
            }
          }}
        >
          <label>
            业务类型
            <select name="type" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
              {Object.entries(eventNames).map(([v, name]) => (
                <option key={v} value={v}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            业务来源
            <input name="source" defaultValue="manual" maxLength={160} required />
          </label>
          <label>
            业务记录编号
            <input name="event_id" placeholder="例如收款单号" maxLength={160} required />
          </label>
          <label>
            入账客户标识
            <input name="customer" list="ops-commerce-customers" maxLength={80} required />
          </label>
          <datalist id="ops-commerce-customers">
            {customers.map((c) => (
              <option key={String(c.customer)} value={String(c.customer)} />
            ))}
          </datalist>
          <label>
            生效日（UTC）
            <input type="date" name="day" defaultValue={new Date().toISOString().slice(0, 10)} required />
          </label>
          <label>
            流水币种
            <input name="currency" pattern="[A-Z]{3}" defaultValue={currency} required />
          </label>
          {cash && (
            <label>
              实际金额
              <input name="amount" type="number" step="0.000001" min="0.000001" required />
            </label>
          )}
          {type === "refund" && (
            <label>
              原收款编号
              <input name="payment_id" required />
            </label>
          )}
          {!cash && (
            <label>
              订阅编号
              <input name="subscription_id" required />
            </label>
          )}
          {type === "renew" && (
            <label>
              本次对应到期日
              <input type="date" name="due_day" required />
            </label>
          )}
          {!cash && type !== "cancel" && (
            <label>
              下次到期日
              <input type="date" name="next_due" required />
            </label>
          )}
          <button disabled={busy}>保存经营记录</button>
        </form>
        {result && <p role="status">{result}</p>}
        <p>使用来源系统的稳定单号，手工登记可自行编号。订阅开通或续费另有实际收款时，再登记一笔收款。</p>
      </details>
    </Card>
  );
}
function AmountRank({ rows }: { rows: [string, number][] }) {
  if (!rows.some(([, n]) => n < 0)) return <Bars rows={rows} amount />;
  const max = Math.max(...rows.map(([, n]) => Math.abs(n)));
  return (
    <div className="ops-bars">
      {rows.map(([label, n]) => (
        <div key={label}>
          <span>{label}</span>
          <i className="ops-signed">
            <b
              className={n < 0 ? "ops-negative" : "ops-positive"}
              style={{ width: (50 * Math.abs(n)) / max + "%" }}
            />
          </i>
          <strong>{money(n)}</strong>
        </div>
      ))}
    </div>
  );
}
function LedgerDetails({
  customer,
  currency,
  revision,
}: {
  customer: string;
  currency: string;
  revision: number;
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [id, setId] = useState("");
  const [items, setItems] = useState<Row[] | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setItems(null);
    setError("");
    fetch("/api/admin/commerce?" + new URLSearchParams({ customer, currency, id }), {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error || "流水读取失败。");
        if (!controller.signal.aborted) setItems(body.rows);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [customer, currency, id, open, revision]);
  return (
    <Card title="收支与订阅原始记录">
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>查询业务记录编号</summary>
        <form
          className="ops-form"
          onSubmit={(e) => {
            e.preventDefault();
            setId(query.trim());
          }}
        >
          <label>
            业务、原收款或订阅编号
            <input maxLength={160} value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <button>查询流水</button>
        </form>
        <p>按当前客户及币种查询全部日期，最多显示最近 50 条。</p>
        {error ? (
          <p role="alert">{error}</p>
        ) : items ? (
          <Table
            head={[
              "生效日",
              "来源",
              "业务编号",
              "客户",
              "类型",
              "金额",
              "原收款",
              "订阅编号",
              "本次到期",
              "下次到期",
            ]}
            rows={items.map((r) => [
              r.day,
              r.source,
              r.event_id,
              r.customer,
              eventNames[r.type as keyof typeof eventNames],
              money(r.amount),
              r.payment_id || null,
              r.subscription_id || null,
              r.due_day || null,
              r.next_due || null,
            ])}
          />
        ) : (
          <p>正在读取流水…</p>
        )}
      </details>
    </Card>
  );
}
function ImportLedger({ busy, save }: { busy: boolean; save: Save }) {
  const [error, setError] = useState("");
  return (
    <Card title="导入经营流水">
      <label>
        上传收款、退款和订阅 CSV
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            setError("");
            if (!file) return;
            if (file.size > 1800000) {
              setError("请将流水拆分为小于 1.8 MB 的文件。");
              return;
            }
            try {
              await save({ csv: await file.text() });
            } catch {
              setError("文件读取失败。");
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <a
        download="customer-commerce.csv"
        href={"data:text/csv;charset=utf-8," + encodeURIComponent(commerceColumns.join(",") + "\n")}
      >
        下载经营流水 CSV 表头
      </a>
      <p>
        使用「客户运营」中的客户标识，新客户随首笔记录建立。收款填 payment，退款填 refund 并在 payment_id
        填原收款的 event_id。金额均为正数。
      </p>
      <p>
        订阅开通填 start 和 next_due，确认续费填 renew、对应的 due_day 和新的 next_due，取消生效填
        cancel。订阅编号填 subscription_id。相同来源和事件编号可安全重传。
      </p>
    </Card>
  );
}
export function CommerceView({
  data,
  currency,
  days,
  costs,
  customers,
  busy,
  save,
}: {
  data: CommerceReport;
  currency: string;
  days: Row[];
  costs: Row[];
  customers: Row[];
  busy: boolean;
  save: Save;
}) {
  const [customer, setCustomer] = useState(""),
    [measure, setMeasure] = useState<Measure>("received"),
    [trend, setTrend] = useState<"received" | "refunded">("received");
  const inCurrency = data.customers.filter((r) => r.currency === currency);
  const matching = (r: { customer: string; currency: string }) =>
    r.currency === currency && (!customer || r.customer === customer);
  const rows = inCurrency.filter(matching),
    subs = data.subscriptions.filter(matching);
  const sum = (key: "received" | "refunded" | "net" | "profit") =>
    rows.reduce((n, r) => n + (r[key] ?? 0), 0);
  const available = rows.filter((r) => r.profit !== null).length,
    transactions = rows.some((r) => r.transactions > 0);
  const value = (r: Customer) => (measure === "loss" ? r.profit : r[measure]);
  const ranking = rows
    .filter((r) => value(r) !== null)
    .sort(
      (a, b) =>
        (measure === "loss" ? 1 : -1) * (Number(value(a)) - Number(value(b))) ||
        a.customer.localeCompare(b.customer),
    );
  const daily = new Map<string, number>();
  for (const r of data.cash.filter(matching)) daily.set(r.day, (daily.get(r.day) ?? 0) + r[trend]);
  const due = subs.reduce((n, s) => n + s.due, 0),
    renewed = subs.reduce((n, s) => n + s.renewed, 0);
  const cycles = new Map<string, { due: number; renewed: number }>();
  for (const s of subs) {
    const r = cycles.get(s.customer) ?? { due: 0, renewed: 0 };
    r.due += s.due;
    r.renewed += s.renewed;
    cycles.set(s.customer, r);
  }
  const renewalRank = Array.from(cycles)
    .filter(([, r]) => r.due > 0)
    .sort((a, b) => b[1].renewed / b[1].due - a[1].renewed / a[1].due || b[1].due - a[1].due);
  const unassigned = costs.filter(
    (r) => r.customer === null && (r.currency === currency || r.currency === null),
  );
  return (
    <>
      <EntryForm customers={customers} currency={currency} busy={busy} save={save} />
      <div className="ops-controls">
        <label>
          经营分析客户
          <select value={customer} onChange={(e) => setCustomer(e.target.value)}>
            <option value="">全部客户</option>
            {customers.map((r) => (
              <option key={String(r.customer)}>{r.customer}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="ops-kpis">
        <Metric label={"收款 · " + currency} value={money(transactions ? sum("received") : null)} />
        <Metric label="退款" value={money(transactions ? sum("refunded") : null)} />
        <Metric label="净收入" value={money(transactions ? sum("net") : null)} />
        <Metric label={"可计算毛利 · " + available + " 户"} value={money(available ? sum("profit") : null)} />
      </div>
      <Card title="客户经营排行">
        <label>
          排行指标
          <select value={measure} onChange={(e) => setMeasure(e.target.value as Measure)}>
            {Object.entries(measures).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <AmountRank rows={ranking.slice(0, 10).map((r) => [r.customer, Number(value(r))])} />
        <Table
          head={[
            "客户",
            "收款",
            "退款",
            "净收入",
            "已知模型费",
            "已知 API 接口费",
            "待计价项",
            "毛利",
            "毛利率",
            "核算状态",
          ]}
          rows={[...ranking, ...rows.filter((r) => value(r) === null)].map((r) => [
            r.customer,
            money(r.received),
            money(r.refunded),
            money(r.net),
            money(r.model),
            money(r.api),
            r.missing,
            money(r.profit),
            r.margin === null ? null : r.margin.toFixed(1) + "%",
            r.reason,
          ])}
        />
        <p>
          经营毛利按实际收付日统计，由净收入扣除同期已归属的部署方模型费和接口自身费用。核算状态会标出未归属、计价或采集历史不足、币种混合及缺少收支流水的客户。净收入为零或负数时，毛利率留空。
        </p>
        <p>
          全平台本期尚有 {money(unassigned.reduce((n, r) => n + Number(r.amount ?? 0), 0))} {currency}{" "}
          已知费用未归属客户，另有 {unassigned.reduce((n, r) => n + Number(r.missing), 0)} 个未归属待计价项。
        </p>
      </Card>
      <Card title="每日收款与退款">
        <label>
          趋势指标
          <select value={trend} onChange={(e) => setTrend(e.target.value as typeof trend)}>
            <option value="received">收款</option>
            <option value="refunded">退款</option>
          </select>
        </label>
        {transactions ? (
          <Trend
            rows={days.map((d) => ({ day: d.day, amount: daily.get(String(d.day)) ?? 0 }))}
            field="amount"
            label={measures[trend] + " · " + currency}
          />
        ) : (
          <p>所选范围内暂无收支流水。</p>
        )}
      </Card>
      <Card title="订阅与续费">
        <div className="ops-kpis">
          <Metric label="本期应续期次" value={due} />
          <Metric label="已续期次" value={renewed} />
          <Metric label="到期续费率" value={ratio(renewed, due)} />
          <Metric label="逾期未续订阅" value={subs.filter((r) => r.status === "逾期未续").length} />
        </div>
        <h3>客户续费率排行</h3>
        <Bars
          percent
          rows={renewalRank.map(([name, r]) => [
            name + " · " + r.renewed + "/" + r.due + " 期",
            (100 * r.renewed) / r.due,
          ])}
        />
        <h3>订阅到期清单</h3>
        <Table
          head={["客户", "来源", "订阅编号", "当前状态", "下次到期（UTC）", "最近续费", "本期应续", "已续"]}
          rows={[...subs]
            .sort((a, b) => (a.nextDue ?? "9999").localeCompare(b.nextDue ?? "9999"))
            .map((s) => [s.customer, s.source, s.id, s.status, s.nextDue, s.lastRenew, s.due, s.renewed])}
        />
        <p>
          按原定到期日归入统计周期，每个到期期次只计一次。提前或逾期续费按对应期次核销，取消后原定到期仍计入分母。续费记录只更新订阅状态，收入以实收流水为准。
        </p>
      </Card>
      <ImportLedger busy={busy} save={save} />
      <LedgerDetails
        customer={customer}
        currency={currency}
        revision={data.sources.reduce((n, s) => n + s.records, 0)}
      />
      <Card title="已接入的数据来源">
        <Table
          head={["来源", "累计事件数", "最近业务日期（UTC）"]}
          rows={data.sources.map((s) => [s.source, s.records, s.latest])}
        />
      </Card>
    </>
  );
}
