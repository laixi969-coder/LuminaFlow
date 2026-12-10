"use client";
import { useState } from "react";
import { Bars, Card, Metric, Table, money, ratio, total, type Row, type Cell } from "./widgets";

export type Decisions = {
  customers: Row[];
  workspaces: Row[];
  customerCosts: Row[];
  drivers: Row[];
  budgets: Row[];
  month: string;
  priorFirst: string;
  priorLast: string;
  comparableHistory: boolean;
};
type Props = {
  data: Decisions;
  currency: string;
  busy: boolean;
  save: (payload: Record<string, unknown>) => Promise<unknown>;
};
const isDue = (c: Row, today: string) => typeof c.due === "string" && c.due <= today;
const needsHelp = (c: Row) => c.segment === "上期活跃、本期沉默" || c.segment === "生成受阻";
function budgetText(b: Row | undefined) {
  return b ? String(b.status) : "未设置";
}
function costFor(rows: Row[], currency: string) {
  const selected = rows.filter((r) => r.currency === currency),
    known = selected.some((r) => r.amount !== null);
  return {
    amount: known ? total(selected, "amount") : null,
    missing: total(
      rows.filter((r) => r.currency === currency || r.currency === null),
      "missing",
    ),
  };
}
export function DecisionSummary({
  data,
  currency,
  today,
  navigate,
}: {
  data: Decisions;
  currency: string;
  today: string;
  navigate: (page: string) => void;
}) {
  const due = data.customers.filter((c) => isDue(c, today)).length,
    risks = data.customers.filter(needsHelp).length;
  const budget = data.budgets.find((b) => b.currency === currency);
  return (
    <Card title="运营待办">
      <div className="ops-actions">
        <button onClick={() => navigate("客户运营")}>
          到期跟进 {due} 户 · 沉默或受阻 {risks} 户 →
        </button>
        <button onClick={() => navigate("成本诊断")}>
          本月模型预算 · {currency} · {budgetText(budget)} →
        </button>
      </div>
    </Card>
  );
}
function WorkspaceBinding({ data, save, busy }: Pick<Props, "data" | "save" | "busy">) {
  const [ref, setRef] = useState(""),
    [customer, setCustomer] = useState("");
  const selected = data.workspaces.find((w) => w.ref === ref.trim().toUpperCase());
  return (
    <Card title="关联客户工作区">
      <p>
        让客户在「账户 → 显示当前工作区识别码」取得识别码。同一客户的不同工作区使用相同的 CRM
        编号或内部简称。修改归属后，该工作区的历史活动与费用随之归集。
      </p>
      <form
        className="ops-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (selected && customer.trim())
            void save({
              action: "bind",
              ref: selected.ref,
              customer: customer.trim(),
              revision: selected.revision,
            });
        }}
      >
        <label>
          工作区识别码
          <input
            required
            list="ops-refs"
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            placeholder="LF-…"
          />
        </label>
        <datalist id="ops-refs">
          {data.workspaces.map((w) => (
            <option key={String(w.ref)} value={String(w.ref)}>
              {w.customer || "未归属"}
            </option>
          ))}
        </datalist>
        <label>
          客户标识
          <input
            required
            maxLength={80}
            list="ops-customer-ids"
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
          />
        </label>
        <datalist id="ops-customer-ids">
          {data.customers.map((c) => (
            <option key={String(c.customer)} value={String(c.customer)} />
          ))}
        </datalist>
        <button disabled={busy || !selected || !customer.trim()}>保存归属</button>
        {selected?.customer && (
          <button
            type="button"
            className="ops-secondary"
            disabled={busy}
            onClick={() =>
              void save({ action: "bind", ref: selected.ref, customer: "", revision: selected.revision })
            }
          >
            解除该归属
          </button>
        )}
      </form>
      {ref && (
        <p>
          {selected
            ? "当前归属：" + (selected.customer ?? "未归属")
            : "未找到识别码。若客户刚获取，请刷新看板。"}
        </p>
      )}
    </Card>
  );
}
function Followup({ customer, busy, save }: { customer: Row } & Pick<Props, "busy" | "save">) {
  return (
    <form
      className="ops-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save({
          ...Object.fromEntries(new FormData(e.currentTarget)),
          action: "followup",
          customer: customer.customer,
          revision: customer.revision,
        });
      }}
    >
      <label>
        跟进状态
        <select name="followup" defaultValue={String(customer.followup)}>
          {["待跟进", "跟进中", "本轮已跟进"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label>
        下次跟进日（UTC）
        <input type="date" name="due" defaultValue={String(customer.due ?? "")} />
      </label>
      <button disabled={busy}>保存跟进</button>
    </form>
  );
}
export function CustomerOperations({ data, currency, today, busy, save }: Props & { today: string }) {
  const [filter, setFilter] = useState("全部客户"),
    [query, setQuery] = useState(""),
    [choice, setChoice] = useState("");
  const feeByCustomer = new Map<Cell, Row[]>();
  for (const r of data.customerCosts) {
    const list = feeByCustomer.get(r.customer) ?? [];
    list.push(r);
    feeByCustomer.set(r.customer, list);
  }
  const results = data.customers.filter(
    (c) =>
      String(c.customer).toLowerCase().includes(query.trim().toLowerCase()) &&
      (filter === "全部客户" ||
        (filter === "跟进到期" && isDue(c, today)) ||
        (filter === "需关注" && needsHelp(c)) ||
        c.segment === filter),
  );
  const selected = results.find((r) => r.customer === choice) ?? results[0];
  const unassigned = costFor(feeByCustomer.get(null) ?? [], currency);
  const active = data.customers.filter((c) => Number(c.calls) > 0);
  const segments = new Map<string, number>();
  for (const c of data.customers) {
    const name = String(c.segment);
    segments.set(name, (segments.get(name) ?? 0) + 1);
  }
  const costs = results
    .map((c) => ({ c, ...costFor(feeByCustomer.get(c.customer) ?? [], currency) }))
    .sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1));
  return (
    <>
      <div className="ops-kpis">
        <Metric label="已关联客户" value={data.customers.filter((c) => Number(c.spaces) > 0).length} />
        <Metric label="本期创作客户" value={active.length} />
        <Metric
          label="上期活跃、本期沉默"
          value={data.customers.filter((c) => c.segment === "上期活跃、本期沉默").length}
        />
        <Metric label="跟进到期（含今天）" value={data.customers.filter((c) => isDue(c, today)).length} />
      </div>
      <Card title="客户创作状态分布">
        <Bars rows={Array.from(segments).sort((a, b) => b[1] - a[1])} />
      </Card>
      <Card title="客户跟进清单">
        <div className="ops-controls">
          <label>
            客户分组
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              {[
                "全部客户",
                "跟进到期",
                "需关注",
                "首次创作",
                "持续创作",
                "恢复创作",
                "上期活跃、本期沉默",
                "生成受阻",
                "待首次创作",
                "近期未创作",
                "无关联工作区",
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            搜索客户
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </div>
        <Table
          head={[
            "客户",
            "活动分组",
            "工作区",
            "上期调用",
            "本期调用",
            "创作天数",
            "成功 / 失败",
            "导出项目",
            "最近创作（UTC）",
            "跟进状态",
            "下次跟进",
          ]}
          rows={results.map((c) => [
            c.customer,
            c.segment,
            c.spaces,
            c.previous,
            c.calls,
            c.activeDays,
            c.success + " / " + c.failed,
            c.exported,
            c.lastAt == null ? null : new Date(Number(c.lastAt)).toISOString().slice(0, 10),
            c.followup,
            c.due,
          ])}
        />
        <p>
          沉默指上一个等长周期有真实创作、本期尚未创作。生成受阻指本期至少 3
          次失败且没有成功。连接测试不计入创作。跟进到期取管理员设置的日期。
        </p>
      </Card>
      {selected && (
        <Card title="客户明细与跟进">
          <label>
            查看客户
            <select value={String(selected.customer)} onChange={(e) => setChoice(e.target.value)}>
              {results.map((c) => (
                <option key={String(c.customer)}>{c.customer}</option>
              ))}
            </select>
          </label>
          <Followup
            key={selected.customer + "/" + selected.revision}
            customer={selected}
            save={save}
            busy={busy}
          />
          <Table
            head={["费用项", "供应商", "模型或接口", "次数", "币种", "已知费用", "待计价"]}
            rows={(feeByCustomer.get(selected.customer) ?? [])
              .filter((r) => r.currency === currency || r.currency === null)
              .map((r) => [r.category, r.provider, r.item, r.n, r.currency, money(r.amount), r.missing])}
          />
          <p>
            关联工作区：
            {data.workspaces
              .filter((w) => w.customer === selected.customer)
              .map((w) => w.ref)
              .join("、") || "暂无"}
          </p>
        </Card>
      )}
      <Card title={"客户成本与交付 · " + currency}>
        <Bars
          amount
          rows={costs.flatMap(({ c, amount }) =>
            amount === null ? [] : [[String(c.customer), amount] as [string, number]],
          )}
        />
        <Table
          head={["客户", "已知部署方费用", "待计价项", "导出项目", "已知费用 / 导出项目"]}
          rows={costs.map(({ c, amount, missing }) => [
            c.customer,
            money(amount),
            missing,
            c.exported,
            amount !== null && Number(c.exported) > 0 ? money(amount / Number(c.exported)) : null,
          ])}
        />
        <p>
          本期已计价的部署方模型费和接口自身费用除以同期去重导出项目数。未归属的已知费用为{" "}
          {money(unassigned.amount)} {currency}，另有 {unassigned.missing} 个待计价项。
        </p>
      </Card>
      <WorkspaceBinding data={data} save={save} busy={busy} />
    </>
  );
}
function BudgetForm({
  budget,
  month,
  currency,
  busy,
  save,
}: { budget: Row | undefined; month: string; currency: string } & Pick<Props, "busy" | "save">) {
  return (
    <form
      className="ops-form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void save({
          action: "budget",
          month,
          currency,
          limit: f.get("limit"),
          warning: f.get("warning"),
          revision: budget?.revision ?? 0,
        });
      }}
    >
      <label>
        模型预算（{currency}）
        <input
          type="number"
          min="0.000001"
          step="0.000001"
          required
          name="limit"
          defaultValue={String(budget?.limit ?? "")}
        />
      </label>
      <label>
        提醒阈值（%）
        <input
          type="number"
          min="1"
          max="100"
          required
          name="warning"
          defaultValue={Number(budget?.warning ?? 80)}
        />
      </label>
      <button disabled={busy}>保存月预算</button>
    </form>
  );
}
export function CostOperations({ data, currency, busy, save }: Props) {
  const [scope, setScope] = useState("全部费用项");
  const b = data.budgets.find((row) => row.currency === currency);
  const drivers = data.drivers.filter(
    (r) =>
      (r.currency === currency || r.currency === null) && (scope === "全部费用项" || r.category === scope),
  );
  const gain = drivers.filter((r) => r.delta !== null && Number(r.delta) > 0);
  return (
    <>
      <Card title={"本月部署方模型预算 · " + data.month + " · " + currency}>
        {b ? (
          <div className="ops-kpis">
            <Metric label="本月已知费用" value={money(b.spent)} />
            <Metric label="预算使用率" value={ratio(b.spent, b.limit)} />
            <Metric label="预计月末费用" value={money(b.forecast)} />
            <Metric label="预算状态" value={String(b.status)} />
          </div>
        ) : (
          <p>该币种本月尚未设置模型预算。</p>
        )}
        <BudgetForm
          key={data.month + "/" + currency + "/" + (b?.revision ?? 0)}
          budget={b}
          month={data.month}
          currency={currency}
          save={save}
          busy={busy}
        />
        <p>
          自然月按 UTC 计算，预算只包含部署方模型费。预测取最近 7
          个完整日的日均费用，月初覆盖不足或有待计价调用时暂缓预测。
          {b ? "本月待计价 " + b.missing + " 次。" : ""}
        </p>
      </Card>
      <Card title={"成本增加最多的项目 · " + currency}>
        <label>
          费用范围
          <select value={scope} onChange={(e) => setScope(e.target.value)}>
            {["全部费用项", "模型", "API 接口费"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {gain.length ? (
          <Bars amount rows={gain.map((r) => [r.item + " · " + r.provider, Number(r.delta)])} />
        ) : (
          <p>所选范围暂无可确认的成本增量。</p>
        )}
      </Card>
      <Card title="费用变化原因">
        <Table
          head={[
            "费用项",
            "供应商",
            "模型或接口",
            "币种",
            "上期次数",
            "本期次数",
            "上期已知费用",
            "本期已知费用",
            "增减额",
            "次数变化贡献",
            "单次费用变化贡献",
            "比较口径",
          ]}
          rows={drivers.map((r) => [
            r.category,
            r.provider,
            r.item,
            r.currency,
            r.priorCalls,
            r.calls,
            money(r.priorCost),
            money(r.cost),
            money(r.delta),
            money(r.volume),
            money(r.unit),
            r.reason,
          ])}
        />
        <p>
          上期为 {data.priorFirst} 至 {data.priorLast}，末日截到与本期相同的 UTC
          时刻。次数贡献按上期平均单次费用计算，剩余差额归入单次费用变化。新增和停用项目单列；缺少价格或上期采集历史时显示已知金额。
        </p>
      </Card>
    </>
  );
}
