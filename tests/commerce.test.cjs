const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
const { mkdtempSync, rmSync } = require("node:fs");
const os = require("node:os"),
  path = require("node:path");
const load = require("jiti").createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { database } = load("../apps/ledger/src/db"),
  { importCommerce, importCommerceCsv } = load("../apps/ledger/src/commerce");
const { operationsReport } = load("../apps/ledger/src/report"),
  { addRate } = load("../apps/ledger/src/billing");
const { workspaceRef, updateManagement } = load("../apps/ledger/src/management");
const { commerceColumns } = load("../shared/commerce-format");
const route = (p) => load("../apps/ledger/src/handlers/" + p + "/route");
const now = Date.parse("2026-10-15T12:00Z"),
  report = (at = now) => operationsReport(7, at).commerce;
let temp, saved;
beforeEach(() => {
  saved = { ...process.env };
  temp = mkdtempSync(path.join(os.tmpdir(), "lf-commerce-"));
  process.env.LUMINAFLOW_OPERATIONS_DB = path.join(temp, "ledger.sqlite");
  for (const key of ["LUMINAFLOW_ORIGIN", "LUMINAFLOW_ADMIN_SECRET", "LUMINAFLOW_COMMERCE_SYNC_SECRET"])
    delete process.env[key];
});
afterEach(() => {
  for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
  Object.assign(process.env, saved);
  rmSync(temp, { recursive: true, force: true });
});
function event(type, id, day, extra = {}) {
  return { source: "books", event_id: id, customer: "A", type, day, currency: "CNY", ...extra };
}
const put = (events) => importCommerce(events, now);
const req = (p, body, headers = {}) =>
  new Request("http://localhost:3000/api/" + p, {
    method: body ? "POST" : "GET",
    headers: { origin: "http://localhost:3000", "content-type": "application/json", ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
test("manual entry, CSV and service sync share one idempotent ledger and separate credentials", async () => {
  const admin = route("admin/commerce"),
    sync = route("integrations/commerce"),
    session = route("admin/session");
  const p = event("payment", "receipt", "2026-10-01", { amount: "100.000001" });
  const push = (auth, rows = [p], headers = {}) =>
    sync.POST(req("integrations/commerce", { events: rows }, { authorization: auth, ...headers }));
  assert.equal((await push("")).status, 503);
  const key = randomBytes(32).toString("hex"),
    machine = randomBytes(32).toString("hex");
  process.env.LUMINAFLOW_ADMIN_SECRET = key;
  process.env.LUMINAFLOW_COMMERCE_SYNC_SECRET = machine;
  assert.equal((await push("Bearer " + key)).status, 401);
  const auth = "Bearer " + machine;
  assert.equal((await admin.POST(req("admin/commerce", { event: p }, { authorization: auth }))).status, 401);
  assert.equal(admin.GET(req("admin/commerce?currency=CNY", null, { authorization: auth })).status, 401);
  assert.equal((await push(auth, [p], { origin: "https://other.example" })).status, 403);
  assert.deepEqual(await (await push(auth)).json(), { inserted: 1, duplicates: 0 });
  const logged = await session.POST(req("admin/session", { email: "66445039@qq.com", setupKey: key, password: randomUUID() })),
    cookie = logged.headers.get("set-cookie").split(";")[0];
  const submit = (body) => admin.POST(req("admin/commerce", body, { cookie }));
  assert.deepEqual(await (await submit({ event: p })).json(), { inserted: 0, duplicates: 1 });
  const csv = commerceColumns.join(",") + "\n" + "books,receipt,A,payment,2026-10-01,CNY,100.000001,,,,";
  assert.deepEqual(await (await submit({ csv })).json(), { inserted: 0, duplicates: 1 });
  const query = admin.GET(req("admin/commerce?currency=CNY&customer=A&id=receipt", null, { cookie }));
  assert.equal((await query.json()).rows[0].amount, 100.000001);
  assert.equal((await push(auth, [{ ...p, amount: "101" }])).status, 400);
  assert.equal((await push(auth, { unexpected: 1 })).status, 400);
  const empty = await admin.GET(req("admin/commerce?currency=USD", null, { cookie })).json();
  assert.deepEqual(empty.rows, []);
});
test("partial and cross-period refunds enforce the original receipt, currency and customer atomically", () => {
  const charge = event("payment", "p", "2026-10-03", { amount: "0.300001" });
  const partial = event("refund", "r1", "2026-10-10", { amount: "0.1", payment_id: "p" });
  const rest = event("refund", "r2", "2026-10-11", { amount: "0.200001", payment_id: "p" });
  assert.throws(() => put([partial]));
  assert.equal(report().sources.length, 0);
  assert.deepEqual(put([rest, partial, charge]), { inserted: 3, duplicates: 0 });
  assert.deepEqual(put([charge, rest]), { inserted: 0, duplicates: 2 });
  for (const overrides of [
    { amount: "0.000001" },
    { currency: "USD" },
    { customer: "B" },
    { day: "2026-10-02" },
    { payment_id: "r1" },
    { source: "another" },
  ]) {
    assert.throws(() =>
      put([
        event("payment", "transient", "2026-10-14", { amount: 1, customer: "should-rollback" }),
        { ...partial, event_id: "bad", ...overrides },
      ]),
    );
    assert.equal(report().sources[0].records, 3);
    assert.equal(
      database().prepare("SELECT COUNT(*) n FROM ops_customers WHERE customer='should-rollback'").get().n,
      0,
    );
  }
  const row = report().customers[0];
  assert.deepEqual([row.received, row.refunded, row.net], [0, 0.300001, -0.300001]);
  const quoted = commerceColumns.join(",") + '\nbooks,p2,"Studio, ""West""",payment,2026-10-14,USD,2,,,,';
  assert.equal(importCommerceCsv(quoted).inserted, 1);
  assert.throws(() => importCommerceCsv(quoted.replace("USD,2,,,,", "USD,2,,,")));
  assert.equal(report().customers.find((r) => r.customer === 'Studio, "West"').received, 2);
});
test("renewals match due cycles across windows, distinguish overdue and cancellation, and never generate income", () => {
  const start = (id, due) => event("start", "s-" + id, "2026-09-01", { subscription_id: id, next_due: due });
  const early = event("renew", "early", "2026-10-06", {
    subscription_id: "1",
    due_day: "2026-10-10",
    next_due: "2026-11-10",
  });
  const late = event("renew", "late", "2026-10-15", {
    subscription_id: "2",
    due_day: "2026-10-14",
    next_due: "2026-11-14",
  });
  const cancel = event("cancel", "cancel", "2026-10-09", { subscription_id: "3" });
  put([
    early,
    late,
    cancel,
    start("1", "2026-10-10"),
    start("2", "2026-10-14"),
    start("3", "2026-10-12"),
    start("4", "2026-10-11"),
  ]);
  const r = report(),
    byId = (id) => r.subscriptions.find((s) => s.id === id);
  assert.equal(r.cash.length, 0);
  assert.equal(r.customers[0].profit, null);
  assert.deepEqual([byId("1").status, byId("1").due, byId("1").renewed], ["30 天内到期", 1, 1]);
  assert.deepEqual([byId("2").lastRenew, byId("2").renewed], ["2026-10-15", 1]);
  assert.deepEqual([byId("3").status, byId("3").due, byId("3").renewed], ["已取消", 1, 0]);
  assert.deepEqual([byId("4").status, byId("4").due], ["逾期未续", 1]);
  assert.equal(report(Date.parse("2026-10-14T12:00Z")).subscriptions.find((s) => s.id === "2").renewed, 0);
  for (const change of [
    { ...early, event_id: "another" },
    { ...late, event_id: "r3", subscription_id: "3" },
    { ...late, event_id: "r4", subscription_id: "4", due_day: "2026-10-11", customer: "B" },
    { ...late, event_id: "wrong-due", due_day: "2026-04-01" },
  ])
    assert.throws(() => put([change]));
});
test("a late catch-up renewal advances only the settled cycle while a later unpaid cycle remains overdue", () => {
  const start = event("start", "start", "2026-09-01", { subscription_id: "late", next_due: "2026-10-09" });
  const renew = event("renew", "renew", "2026-10-15", {
    subscription_id: "late",
    due_day: "2026-10-09",
    next_due: "2026-10-14",
  });
  put([renew, start]);
  const sub = report().subscriptions[0];
  assert.deepEqual([sub.due, sub.renewed, sub.nextDue, sub.status], [2, 1, "2026-10-14", "逾期未续"]);
});
test("customer margin deducts deployment model and own API fees once and suppresses incomplete or mixed-currency results", () => {
  const db = database(),
    visitor = randomUUID();
  updateManagement({ action: "bind", ref: workspaceRef(visitor, "team"), customer: "A", revision: 0 });
  const call = (payer, model, identity = visitor) => {
    const id = randomUUID();
    db.prepare("INSERT INTO requests(id,at,visitor,team,route) VALUES(?,?,?,'team','/api/agent')").run(
      id,
      now,
      identity,
    );
    db.prepare(
      "INSERT INTO calls(id,request_id,at,provider,model,kind,payer,state) VALUES(?,?,?,'provider',?,'text',?,'success')",
    ).run(randomUUID(), id, now, model, payer);
  };
  call("deployment", "m");
  call("customer", "m");
  call("deployment", "m", randomUUID());
  addRate({ provider: "provider", model: "m", since: "2026-01-01", unit: "call", currency: "CNY", price: 2 });
  addRate({
    provider: "luminaflow",
    model: "/api/agent",
    since: "2026-01-01",
    unit: "request",
    currency: "CNY",
    price: 0.5,
  });
  put([
    event("payment", "p", "2026-10-12", { amount: 10 }),
    event("refund", "r", "2026-10-13", { amount: 2, payment_id: "p" }),
    event("payment", "b", "2026-10-13", { customer: "B", amount: 40 }),
  ]);
  const get = () => report().customers.find((r) => r.customer === "A" && r.currency === "CNY");
  assert.equal(get().reason, "成本采集历史不足");
  assert.equal(get().profit, null);
  db.prepare("INSERT INTO requests(id,at,route) VALUES(?,?,'/api/agent')").run(
    randomUUID(),
    now - 90 * 86400000,
  );
  assert.deepEqual(
    [get().received, get().refunded, get().net, get().model, get().api, get().profit, get().margin],
    [10, 2, 8, 2, 1, 5, 62.5],
  );
  assert.equal(report().customers.find((r) => r.customer === "B").reason, "未关联工作区");
  put([event("refund", "r2", "2026-10-13", { amount: 8, payment_id: "p" })]);
  assert.deepEqual([get().net, get().profit, get().margin], [0, -3, null]);
  call("deployment", "other");
  assert.equal(get().profit, null);
  assert.equal(get().reason, "成本待计价");
  addRate({
    provider: "provider",
    model: "other",
    since: "2026-01-01",
    unit: "call",
    currency: "USD",
    price: 1,
  });
  assert.equal(get().reason, "涉及多币种");
  assert.equal(get().profit, null);
});
