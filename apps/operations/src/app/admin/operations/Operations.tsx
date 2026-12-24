"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { total, money, fmt, ratio, Table, Bars, Trend, Card, Metric, type Row, type Cell } from "./widgets";
import { CustomerOperations, CostOperations, DecisionSummary, type Decisions } from "./DecisionViews";
import { CommerceView } from "./CommerceView";
import type { CommerceReport } from "../../../../../../shared/commerce-types";
type Report = {
  commerce: CommerceReport;
  weeklyDeliveries?: Row[];
  journey?: {modes:Row[];real:Row;entry:Row;quality?:{started:number;reviewed:number;firstPassed:number;passed:number;medianMs:number|null;downloaded:number;missing:number;unattributed:number;costs:null|Array<{currency:string;amount:number;unit:number}>}};
  first: string;
  last: string;
  days: number;
  users: Row;
  decisions: Decisions;
} & Record<
  | "attribution"
  | "previousModels"
  | "daily"
  | "cohort"
  | "models"
  | "apis"
  | "apiModels"
  | "apiFees"
  | "events"
  | "teams"
  | "features"
  | "costs"
  | "recon"
  | "rates",
  Row[]
>;
const pages = [
  "运营总览",
  "客户运营",
  "收入与续费",
  "成本诊断",
  "模型消耗排行",
  "API 成本与用量",
  "用户增长",
  "创作留存",
  "工作区",
  "应用与模板",
  "调用质量",
  "作品交付",
  "企业咨询",
  "模型计价",
  "供应商账单",
];
const payers: Record<string, string> = {
  deployment: "部署方承担",
  customer: "用户自带密钥",
  local: "本地推理",
};
const kinds: Record<string, string> = { text: "文本", image: "图像", video: "视频" };
const units: Record<string, string> = {
  tokens: "每百万 Token",
  image: "每张",
  second: "每秒",
  call: "每次成功模型调用",
  request: "每次 API 请求",
};
async function send(url: string, body: unknown) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
}
export default function Operations() {
  const [page, setPage] = useState(pages[0]),
    [days, setDays] = useState(30),
    [rev, refresh] = useState(0);
  const [data, setData] = useState<Report | null>(null),
    [loginNeeded, setLogin] = useState(false),
    [needsSetup, setNeedsSetup] = useState(false);
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [payer, setPayer] = useState("deployment"),
    [currency, setCurrency] = useState("CNY"),
    [kind, setKind] = useState("all"),
    [order, setOrder] = useState("cost"),
    [rateUnit, setRateUnit] = useState("tokens");
  useEffect(() => {
    let current = true;
    const ac = new AbortController();
    setError("");
    fetch("/api/admin/report?days=" + days, { cache: "no-store", signal: ac.signal })
      .then(async (r) => {
        const v = await r.json();
        if (!current) return;
        if (r.status === 401) {
          setData(null);
          setNeedsSetup(v.needsSetup === true);
          setLogin(true);
          return;
        }
        if (!r.ok) {
          setData(null);
          throw new Error(v.error || "无法读取运营账本");
        }
        setLogin(false);
        setData(v);
        const currencies = new Set<string>(
          [...v.rates, ...v.recon, ...v.decisions.budgets]
            .map((r: Row) => r.currency)
            .filter((s): s is string => typeof s === "string"),
        );
        for (const c of v.commerce.currencies) currencies.add(c);
        if (currencies.size) setCurrency((c) => (currencies.has(c) ? c : Array.from(currencies)[0]));
      })
      .catch((e) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
      ac.abort();
    };
  }, [days, rev]);
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fields = new FormData(e.currentTarget);
      const password = fields.get("password");
      if (needsSetup && password !== fields.get("confirmPassword"))
        throw new Error("两次输入的密码不一致。");
      const r = await send("/api/admin/session", {
        email: fields.get("email"),
        password,
        setupKey: needsSetup ? fields.get("setupKey") : undefined,
      });
      if (!r.ok) {
        const v = await r.json();
        if (typeof v.needsSetup === "boolean") setNeedsSetup(v.needsSetup);
        throw new Error(v.error || "登录失败");
      }
      setNeedsSetup(false);
      setLogin(false);
      refresh((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "登录失败");
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    try {
      const r = await fetch("/api/admin/session", { method: "DELETE" });
      if (!r.ok) throw new Error();
      location.reload();
    } catch {
      setError("退出失败，请重试。");
    }
  }
  async function save(payload: unknown, endpoint = "/api/admin/billing") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await send(endpoint, payload),
        v = await r.json();
      if (r.status === 401) {
        setData(null);
        setLogin(true);
      }
      if (!r.ok) throw new Error(v.error || "保存失败");
      setMessage(
        v.message ??
          "已新增 " +
            v.inserted +
            " 条记录" +
            (v.duplicates != null ? "，已跳过 " + v.duplicates + " 条重复账单。" : "。"),
      );
      refresh((n) => n + 1);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
      return false;
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <main className="ops-login ops">
        <div>
          <p className="ops-eyebrow">LuminaFlow / 超级管理员</p>
          <h1>运营看板</h1>
          {loginNeeded ? (
            <form key={needsSetup ? "setup" : "login"} method="post" onSubmit={login}>
              {needsSetup && <p>首次登录，请用账本服务的管理员密钥验证身份，再设置登录密码。</p>}
              <label>
                管理员邮箱
                <input type="email" name="email" autoComplete="username" required />
              </label>
              {needsSetup && (
                <label>
                  初始化密钥
                  <input type="password" name="setupKey" autoComplete="off" required />
                </label>
              )}
              <label>
                {needsSetup ? "新密码（至少 12 个字符）" : "登录密码"}
                <input
                  type="password"
                  name="password"
                  autoComplete={needsSetup ? "new-password" : "current-password"}
                  minLength={needsSetup ? 12 : undefined}
                  maxLength={256}
                  required
                />
              </label>
              {needsSetup && (
                <label>
                  确认新密码
                  <input type="password" name="confirmPassword" autoComplete="new-password" required />
                </label>
              )}
              <button disabled={busy}>{needsSetup ? "设置密码并登录" : "登录"}</button>
            </form>
          ) : (
            <p>{error ? "暂时无法打开看板。" : "正在读取服务器账本…"}</p>
          )}
          {error && (
            <p role="alert">
              {error} <button onClick={() => refresh((v) => v + 1)}>重试</button>
            </p>
          )}
        </div>
      </main>
    );
  const currs = Array.from(
    new Set([
      currency,
      ...data.commerce.currencies,
      ...[...data.rates, ...data.recon, ...data.decisions.budgets]
        .map((r) => r.currency)
        .filter((s): s is string => typeof s === "string"),
    ]),
  );
  const scoped = data.models.filter((r) => r.payer === payer && (kind === "all" || r.kind === kind));
  const withAmount = (r: Row) => r.currency === currency && r.cost !== null;
  const ranked = scoped.filter(withAmount).sort((a, b) => Number(b.cost) - Number(a.cost));
  const grouped = new Map<string, number>();
  for (const r of scoped) {
    if (order === "cost" && !withAmount(r)) continue;
    if (
      order === "usage" &&
      (r.kind === "text"
        ? r.input === null && r.output === null
        : r.kind === "image"
          ? r.images === null
          : r.seconds === null)
    )
      continue;
    const key = r.model + " · " + r.provider;
    const usage =
      r.kind === "text"
        ? Number(r.input || 0) + Number(r.output || 0)
        : Number((r.kind === "image" ? r.images : r.seconds) || 0);
    grouped.set(key, (grouped.get(key) || 0) + (order === "usage" ? usage : Number(r[order] || 0)));
  }
  const ranks = Array.from(grouped).sort((a, b) => b[1] - a[1]);
  const old = data.previousModels.filter(
    (r) => r.payer === payer && (kind === "all" || r.kind === kind) && r.currency === currency,
  );
  const shifts = ranked.map((r) => {
    const prev = old.find((x) => x.provider === r.provider && x.model === r.model && x.kind === r.kind);
    const unknownCurrency = [...scoped, ...data.previousModels].some(
      (x) =>
        x.payer === payer &&
        x.provider === r.provider &&
        x.model === r.model &&
        x.kind === r.kind &&
        x.currency === null,
    );
    const complete =
      data.decisions.comparableHistory &&
      !unknownCurrency &&
      !Number(r.unknown) &&
      (!prev || !Number(prev.unknown));
    const prevCost = prev?.cost ?? null;
    return [
      r.provider,
      r.model,
      money(r.cost),
      money(prevCost),
      complete && prevCost !== null ? money(Number(r.cost) - Number(prevCost)) : null,
      r.calls,
      prev?.calls ?? null,
    ] as Cell[];
  });
  const billed = new Map<string, number>();
  for (const row of data.recon) {
    if (row.currency === currency && row.billed !== null) {
      const key = row.model + " · " + row.provider;
      billed.set(key, (billed.get(key) || 0) + Number(row.billed));
    }
  }
  const prices = data.models.filter((r) => r.payer === "deployment" && withAmount(r));
  const dailyCost = data.daily.map((d) => ({
    ...d,
    cost: total(
      data.costs.filter((r) => r.payer === "deployment" && r.day === d.day && withAmount(r)),
      "cost",
    ),
  }));
  const api = data.apis.map((r) => {
    const models = data.apiModels.filter((m) => m.route === r.route && m.payer === payer),
      matched = models.filter(withAmount),
      fees = data.apiFees.filter((m) => m.route === r.route),
      own = fees.filter(withAmount);
    const upstream = matched.length ? total(matched, "cost") : models.length ? null : 0,
      fee = payer !== "deployment" ? null : own.length ? total(own, "cost") : null;
    return {
      requests: r.requests,
      errors: r.errors,
      latency: r.latency,
      route: String(r.route),
      calls: total(models, "calls"),
      upstream,
      fee,
      known: upstream === null && fee === null ? null : Number(upstream || 0) + Number(fee || 0),
      pending: total(models, "unknown"),
      unpriced:
        payer === "deployment"
          ? total(
              fees.filter((f) => f.currency == null),
              "requests",
            )
          : null,
    };
  });
  const scope = (
    <div className="ops-controls">
      <label>
        费用归属
        <select value={payer} onChange={(e) => setPayer(e.target.value)}>
          {Object.entries(payers).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
  const events = (name: string) => data.events.filter((r) => r.name === name);
  const modelTable = (
    <Table
      head={[
        "供应商",
        "执行模型",
        "类型",
        "承担方",
        "调用",
        "已成功",
        "失败",
        "输入 Token",
        "输出 Token",
        "图片张数",
        "视频秒数",
        "币种",
        "已知估算",
        "待计价调用",
      ]}
      rows={scoped.map((r) => [
        r.provider,
        r.model,
        kinds[String(r.kind)],
        payers[String(r.payer)],
        r.calls,
        r.succeeded,
        r.failed,
        r.input,
        r.output,
        r.images,
        r.seconds,
        r.currency,
        money(r.cost),
        r.unknown,
      ])}
    />
  );
  let view: ReactNode;
  if (page === "运营总览")
    view = (
      <>
        <div className="ops-kpis">
          <Metric label="业务 API 请求" value={fmt(total(data.apis, "requests"))} />
          <Metric label="实际模型调用" value={fmt(total(data.models, "calls"))} />
          <Metric label="活跃创作浏览器" value={fmt(data.users.creators)} />
          <Metric
            label={"已计价部署方模型费用 · " + currency}
            value={prices.length ? money(total(prices, "cost")) : "—"}
          />
        </div>
        <DecisionSummary data={data.decisions} currency={currency} today={data.last} navigate={setPage} />
        <Card title="每日业务请求">
          <Trend rows={data.daily} field="requests" label="请求数" />
        </Card>
        <Card title={"每日已计价模型费用 · " + currency}>
          {prices.length ? (
            <Trend rows={dailyCost} field="cost" label={currency} />
          ) : (
            <p className="ops-empty">所选币种暂无已计价调用，可在「模型计价」登记适用费率。</p>
          )}
          <p>
            金额只覆盖具有费率及用量依据的部署方调用。尚有{" "}
            {total(
              data.models.filter((r) => r.payer === "deployment"),
              "unknown",
            )}{" "}
            次调用待计价。
          </p>
        </Card>
        <Card title="每日创作活动">
          <Table
            head={["UTC 日期", "API 请求", "模型调用", "新增浏览器", "活跃创作浏览器"]}
            rows={data.daily
              .slice()
              .reverse()
              .map((r) => [r.day, r.requests, r.calls, r.newUsers, r.creators])}
          />
        </Card>
      </>
    );
  else if (page === "客户运营")
    view = (
      <CustomerOperations
        data={data.decisions}
        currency={currency}
        today={data.last}
        busy={busy}
        save={(p) => save(p, "/api/admin/management")}
      />
    );
  else if (page === "收入与续费")
    view = (
      <CommerceView
        key={currency}
        data={data.commerce}
        currency={currency}
        costs={data.decisions.customerCosts}
        customers={data.decisions.customers}
        days={data.daily}
        busy={busy}
        save={(payload) => save(payload, "/api/admin/commerce")}
      />
    );
  else if (page === "成本诊断")
    view = (
      <CostOperations
        data={data.decisions}
        currency={currency}
        busy={busy}
        save={(p) => save(p, "/api/admin/management")}
      />
    );
  else if (page === "模型消耗排行")
    view = (
      <>
        {scope}
        <Card title="模型消耗排名">
          <div className="ops-controls">
            <select
              aria-label="模型类型"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                if (e.target.value === "all" && order === "usage") setOrder("calls");
              }}
            >
              <option value="all">全部模型类型</option>
              {Object.entries(kinds).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select aria-label="排行方式" value={order} onChange={(e) => setOrder(e.target.value)}>
              <option value="cost">按已计价金额 · {currency}</option>
              <option value="calls">按调用次数</option>
              {kind !== "all" && (
                <option value="usage">
                  按{kind === "text" ? " Token" : kind === "image" ? "图片张数" : "视频秒数"}
                </option>
              )}
            </select>
          </div>
          <Bars rows={ranks} amount={order === "cost"} />
          {ranked.length > 0 && (
            <p>
              所选币种的已计价费用中，{ranked[0].model} 占 {ratio(ranked[0].cost, total(ranked, "cost"))}。
            </p>
          )}
        </Card>
        <Card title="费用流向与交付">
          <Table
            head={[
              "模型",
              "供应商",
              "工作区",
              "模板 / 入口",
              "调用",
              "关联项目",
              "已导出项目",
              "币种",
              "已知费用",
              "待计价",
            ]}
            rows={data.attribution
              .filter(
                (r) =>
                  r.payer === payer && scoped.some((m) => m.model === r.model && m.provider === r.provider),
              )
              .map((r) => [
                r.model,
                r.provider,
                r.workspace,
                r.source,
                r.calls,
                r.projects,
                r.exported,
                r.currency,
                money(r.cost),
                r.unknown,
              ])}
          />
          <p>导出按同一浏览器与项目关联到目前为止的交付事件，一个项目可以使用多个模型。</p>
        </Card>
        <Card title="与上一等长周期比较">
          <Table
            head={["供应商", "模型", "本期已知费用", "上期已知费用", "完整可比差额", "本期调用", "上期调用"]}
            rows={shifts}
          />
          <p>两个周期比较到相同 UTC 时刻。采集历史不足或计价不全时，差额留空。</p>
        </Card>
        <Card title="计量与费用依据">
          {modelTable}
          <p>缺少供应商用量回执或适用价格时显示待计价。不同币种各自汇总。</p>
        </Card>
      </>
    );
  else if (page === "API 成本与用量")
    view = (
      <>
        {scope}
        <Card title={"接口已知费用排行 · " + currency}>
          <Bars
            amount
            rows={api
              .filter((r) => r.known !== null)
              .map((r) => [r.route, Number(r.known)] as [string, number])
              .sort((a, b) => b[1] - a[1])}
          />
        </Card>
        <Card title="接口调用量排行">
          <Bars rows={api.map((r) => [r.route, Number(r.requests)])} />
        </Card>
        <Card title="业务请求与上游推理">
          <Table
            head={[
              "业务 API",
              "请求",
              "HTTP 错误",
              "平均耗时 ms",
              "所选承担方模型调用",
              "模型费",
              "接口费",
              "已知小计",
              "待计价模型调用",
              "无接口费率请求",
            ]}
            rows={api.map((r) => [
              r.route,
              r.requests,
              r.errors,
              r.latency,
              r.calls,
              money(r.upstream),
              money(r.fee),
              money(r.known),
              r.pending,
              r.unpriced,
            ])}
          />
          <p>
            接口费按部署方配置的每请求费率计算。上游费用与模型页来自同一台账。轮询和本地合片只增加 API 请求。
          </p>
        </Card>
      </>
    );
  else if (page === "用户增长" || page === "创作留存")
    view = (
      <>
        <div className="ops-kpis">
          <Metric label="新增浏览器" value={total(data.daily, "newUsers")} />
          <Metric label="发起真实创作" value={fmt(data.users.creators)} />
          <Metric label="真实生成成功" value={fmt(data.users.successful)} />
        </div>
        {page === "用户增长" ? (
          <>
            <Card title="本期新用户的创作转化">
              <Bars
                rows={[
                  ["首次出现", total(data.cohort, "entrants")],
                  ["发起模型创作", total(data.cohort, "started")],
                  ["生成成功", total(data.cohort, "activated")],
                ]}
              />
            </Card>
            <Card title="新增浏览器趋势">
              <Trend rows={data.daily} field="newUsers" label="新增浏览器" />
              <Table
                head={["访问入口", "浏览量", "去重浏览器"]}
                rows={events("visit").map((r) => [r.feature, r.events, r.people])}
              />
            </Card>
          </>
        ) : (
          <Card title="新增浏览器的创作留存">
            <Table
              head={[
                "首次出现日期",
                "新增",
                "次日创作人数",
                "次日留存率",
                "第 7 日创作人数",
                "第 7 日留存率",
              ]}
              rows={data.cohort.map((r) => [
                r.day,
                r.entrants,
                r.d1,
                r.d1 == null ? null : ratio(r.d1, r.entrants),
                r.d7,
                r.d7 == null ? null : ratio(r.d7, r.entrants),
              ])}
            />
          </Card>
        )}
        <p>
          身份按本部署的匿名浏览器标识去重，清除 Cookie
          或更换设备会产生新的标识。活跃以实际发起模型创作为准，排除连接测试。留存仅显示已结束的 UTC 自然日。
        </p>
      </>
    );
  else if (page === "工作区")
    view = (
      <Card title="本地工作区活动">
        <Table
          head={["浏览器 / 工作区标识", "新建项目", "已导出项目", "活动事件"]}
          rows={data.teams.map((r) => [r.workspace, r.projects, r.exports, r.events])}
        />
        <p>本地团队标识按浏览器隔离，按导出数列出前 100 个工作区。</p>
      </Card>
    );
  else if (page === "应用与模板")
    view = (
      <>
        <Card title="应用模型使用">
          <Table
            head={["入口", "承担方", "调用", "成功", "币种", "已知估算"]}
            rows={data.features.map((r) => [
              r.feature,
              payers[String(r.payer)],
              r.calls,
              r.succeeded,
              r.currency,
              money(r.cost),
            ])}
          />
        </Card>
        <Card title="从模板开始制作">
          <Table
            head={["模板标识", "创建项目数", "创作者"]}
            rows={events("template").map((r) => [r.feature, r.projects, r.people])}
          />
        </Card>
      </>
    );
  else if (page === "调用质量")
    view = (
      <Card title="模型调用结果">
        <Table
          head={["供应商", "模型", "承担方", "已提交", "成功", "失败", "处理中或结果未知"]}
          rows={data.models.map((r) => [
            r.provider,
            r.model,
            payers[String(r.payer)],
            r.calls,
            r.succeeded,
            r.failed,
            Number(r.calls) - Number(r.succeeded) - Number(r.failed),
          ])}
        />
      </Card>
    );
  else if (page === "作品交付" || page === "企业咨询")
    view = (
      <>
        {page==="作品交付"&&data.journey?.quality&&((q)=>(
          <Card title="正式作品人工验收">
            <Table head={["期间新建","首稿通过 / 已评首稿","首次通过耗时中位数","通过后下载 / 已通过","每个通过项目实际成本"]}
              rows={[[q.started,q.firstPassed+" / "+q.reviewed+" · "+ratio(q.firstPassed,q.reviewed),q.medianMs===null?"—":fmt(q.medianMs/1000)+" 秒",q.downloaded+" / "+q.passed+" · "+ratio(q.downloaded,q.passed),q.costs?.map(c=>c.currency+" "+money(c.unit)).join(" · ")||"未知"]]}/>
            <p>仅统计本期新建的正式项目。按首次人工决定计算首稿通过率，下载仅计通过后同版客户包。实际成本含首次通过前的返修，按币种分列。本期缺价 {q.missing} 条，缺费用记录 {q.unattributed} 个项目。</p>
          </Card>
        ))(data.journey.quality)}
        {page === "作品交付" && data.journey && (
          <Card title="从创作到交付">
            <p>
              访问 {fmt(data.journey.entry.visits)} 个浏览器，试做案例 {fmt(data.journey.entry.examples)}{" "}
              个，创建制作计划 {fmt(data.journey.entry.creators)} 个。各自去重，用户可跳过案例。
            </p>
            <p>
              期间有成功真实调用的项目 {fmt(data.journey.real.created)} 个，随后导出{" "}
              {fmt(data.journey.real.exported)} 个，导出率{" "}
              {ratio(data.journey.real.exported, data.journey.real.created)}
              。排除连接测试和缺少项目归属、成功时间的记录。
            </p>
            <Table
              head={["首次创作", "新建", "看见成品", "首次可见中位数", "改稿或定稿"]}
              rows={data.journey.modes.map((r) => [
                r.mode === "preview" ? "本地预演" : "正式项目",
                r.firstStarted,
                r.firstViewed,
                r.medianMs === null ? "—" : fmt(Number(r.medianMs) / 1000) + " 秒",
                ratio(r.firstEngaged, r.firstViewed),
              ])}
            />
            <Table
              head={["制作计划", "新建", "看见成品", "改稿或定稿", "核对清单", "下载成品包"]}
              rows={data.journey.modes.map((r) => [
                r.mode === "preview" ? "本地预演" : "正式项目",
                r.started,
                r.viewed,
                ratio(r.engaged, r.viewed),
                r.checked,
                r.downloaded,
              ])}
            />
            <Table
              head={[
                "制作计划",
                "看过的版本",
                "恢复待办",
                "当次下载",
                "使用品牌数",
                "再次创作的品牌",
                "复用率",
              ]}
              rows={data.journey.modes.map((r) => [
                r.mode === "preview" ? "本地预演" : "正式项目",
                r.viewedEditions,
                r.resumed,
                ratio(r.afterResume, r.resumed),
                r.brands,
                r.repeatBrands,
                ratio(r.repeatBrands, r.brands),
              ])}
            />
            <p>
              首次创作按每个浏览器在各模式下首次记录的新建计划统计。制作计划按本期新建项目从创建到首次显示、核对、发起客户包下载统计。改稿或定稿比例按已看成品的项目计算。另统计本期查看过的不同版本，以及从项目列表重开待办后在同一标签页会话下载客户包的比例。按浏览器、团队、项目去重，品牌复用要求同一浏览器和团队内该品牌新建至少两个计划。零分母显示为
              —。本地预演单列，正式项目可包含本地改价，真实调用以账本为准。
            </p>
          </Card>
        )}
        {page === "作品交付" && data.weeklyDeliveries && (
          <Card title="每周真实创作后导出的项目">
            <Table
              head={[
                "周一开始 · UTC",
                "符合条件的项目",
                "缺成功时间的项目",
                "缺标识的导出事件",
                "无先前成功记录的项目",
              ]}
              rows={data.weeklyDeliveries.map((r) => [
                r.week,
                r.delivered,
                r.unknownTime,
                r.missingIds,
                r.noPriorSuccess,
              ])}
            />
            <p>
              按导出周、浏览器、团队及画布去重。首次成功可早于本周，连接测试和 Demo 不计入。
              首周从周一算起，本周截至当前。旧记录不能确定先后时单列。导出事件无法证明已收件。
            </p>
          </Card>
        )}
        <Card title={page === "作品交付" ? "按导出格式查看" : "按咨询入口查看"}>
          <Table
            head={["格式 / 入口", "事件次数", "去重浏览器", ...(page === "作品交付" ? ["去重项目"] : [])]}
            rows={events(page === "作品交付" ? "export" : "inquiry").map((r) => [
              r.feature,
              r.events,
              r.people,
              ...(page === "作品交付" ? [r.projects] : []),
            ])}
          />
          <p>
            {page === "作品交付"
              ? "统计编辑台及项目文件的导出事件。client-zip 为客户成品，studio-zip 为团队档案。"
              : "仅采集咨询提交事件。联系方式和需求正文保留在本地工作区。"}
          </p>
        </Card>
      </>
    );
  else if (page === "模型计价")
    view = (
      <>
        <Card title="登记合同费率">
          <form
            className="ops-form"
            onSubmit={(e) => {
              e.preventDefault();
              void save({
                ...Object.fromEntries(new FormData(e.currentTarget)),
                action: "rate",
                unit: rateUnit,
              });
            }}
          >
            <label>
              供应商主机或 luminaflow
              <input name="provider" required placeholder="api.openai.com" />
            </label>
            <label>
              完整执行模型或 API 路径
              <input name="model" required />
            </label>
            <label>
              UTC 生效日
              <input type="date" name="since" required />
            </label>
            <label>
              币种
              <input name="currency" defaultValue={currency} pattern="[A-Z]{3}" required />
            </label>
            <label>
              计价单位
              <select value={rateUnit} onChange={(e) => setRateUnit(e.target.value)}>
                {Object.entries(units).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {rateUnit === "tokens" ? "输入单价" : "单价"}
              <input name="price" type="number" min="0" step="0.000001" required />
            </label>
            {rateUnit === "tokens" && (
              <label>
                输出单价
                <input name="outputPrice" type="number" min="0" step="0.000001" required />
              </label>
            )}
            <button disabled={busy}>保存费率</button>
          </form>
          <p>
            按调用发生日匹配生效的费率。每请求费率使用供应商 luminaflow 和完整业务 API
            路径。请根据合同或供应商账单登记实际价格。
          </p>
        </Card>
        <Card title="费率历史">
          <Table
            head={["供应商", "模型 / 接口", "生效日", "币种", "单位", "单价", "输出单价"]}
            rows={data.rates.map((r) => [
              r.provider,
              r.model,
              r.since,
              r.currency,
              units[String(r.unit)],
              money(r.price),
              r.unit === "tokens" ? money(r.output_price) : null,
            ])}
          />
        </Card>
      </>
    );
  else
    view = (
      <>
        <Card title="导入供应商账单">
          <label>
            标准化 CSV 文件
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                if (f.size > 1800000) {
                  setError("请将账单拆分为小于 1.8 MB 的文件。");
                  return;
                }
                try {
                  await save({ action: "import", csv: await f.text() });
                } catch {
                  setError("账单文件读取失败。");
                }
              }}
            />
          </label>
          <a
            href={
              "data:text/csv;charset=utf-8," +
              encodeURIComponent("provider,line_id,day,model,currency,amount\n")
            }
            download="provider-statement.csv"
          >
            下载 CSV 表头
          </a>
          <p>
            每行填写供应商主机、稳定的账单行编号、UTC
            用量日期、执行模型、币种和金额。支持负数抵扣，重复导入按行去重。
          </p>
        </Card>
        <Card title={"供应商账单净额排行 · " + currency}>
          <Table
            head={["模型与供应商", "账单净额"]}
            rows={Array.from(billed)
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => [k, money(v)])}
          />
        </Card>
        <Card title="部署方费用对账">
          <Table
            head={[
              "UTC 用量日期",
              "供应商",
              "模型",
              "币种",
              "调用",
              "待计价",
              "已知估算",
              "账单金额",
              "差额（账单减估算）",
              "核对状态",
            ]}
            rows={data.recon.map((r) => [
              r.day,
              r.provider,
              r.model,
              r.currency,
              r.calls,
              r.missing,
              money(r.estimate),
              money(r.billed),
              money(r.difference),
              r.status,
            ])}
          />
        </Card>
      </>
    );
  return (
    <main className="ops ops-shell">
      <aside>
        <b>LuminaFlow</b>
        <small>超级管理员</small>
        <nav>
          {pages.map((p) => (
            <button
              key={p}
              aria-current={page === p ? "page" : undefined}
              onClick={() => {
                setPage(p);
                setMessage("");
                setError("");
              }}
            >
              {p}
            </button>
          ))}
        </nav>
        <a className="ops-preview" href="/admin/operations-preview.html">静态看板预览</a>
        <button onClick={logout}>退出登录</button>
      </aside>
      <article>
        <header>
          <div>
            <p className="ops-eyebrow">服务器运营账本 · UTC</p>
            <h1>{page}</h1>
            <p>
              {data.first} 至 {data.last}
            </p>
          </div>
          <div className="ops-controls">
            <label>
              统计周期
              <select
                value={days}
                onChange={(e) => {
                  setData(null);
                  setDays(+e.target.value);
                }}
              >
                {[1, 7, 30, 90].map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "今天（UTC）" : "近 " + n + " 天"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              查看币种
              <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {currs.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <button onClick={() => refresh((n) => n + 1)}>刷新</button>
          </div>
        </header>
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        {view}
      </article>
    </main>
  );
}
