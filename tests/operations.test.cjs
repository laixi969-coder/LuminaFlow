const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
const { mkdtempSync, rmSync } = require("node:fs");
const os = require("node:os"),
  path = require("node:path");
const { MockAgent } = require("undici");
const load = require("jiti").createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { database } = load("../apps/ledger/src/db");
const { operationsReport } = load("../apps/ledger/src/report");
const { importStatement, addRate } = load("../apps/ledger/src/billing");
const { workspaceRef, updateManagement } = load("../apps/ledger/src/management");
const { publicConnection, localConnection } = load("@/lib/providers/addresses");
const route = (path) =>
  load((path.startsWith("admin/") ? "../apps/ledger/src/handlers/" : "@/app/api/") + path + "/route");
const report = () => operationsReport(7);
const email = "66445039@qq.com";
const host = "http://localhost:3000",
  user = randomUUID(),
  today = new Date().toISOString().slice(0, 10);
const csvHeader = "provider,line_id,day,model,currency,amount\n";
let tmp, saved, pub, local;
function req(path, body, options = {}) {
  return new Request(host + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: { origin: host, "content-type": "application/json", cookie: "lf_visitor=" + user, ...options },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
beforeEach((t) => {
  const { usage } = load("@/lib/operations/outbox"),
    { ingest } = load("../apps/ledger/src/ingest");
  const source = randomUUID();
  let first = 0;
  t.mock.method(usage, "enqueue", (event) => ingest({ source, first: ++first, events: [event] }));
  t.mock.method(usage, "workspace", async (visitor, team) => workspaceRef(visitor, team));
  saved = { ...process.env };
  tmp = mkdtempSync(path.join(os.tmpdir(), "lf-ops-"));
  process.env.LUMINAFLOW_OPERATIONS_DB = path.join(tmp, "data.sqlite");
  for (const k of Object.keys(process.env))
    if (/^(?:LLM_|IMAGE_|VIDEO_|COMFYUI_|LUMINAFLOW_ORIGIN$|LUMINAFLOW_ADMIN_SECRET$)/.test(k))
      delete process.env[k];
  pub = new MockAgent();
  local = new MockAgent();
  for (const [connection, mock] of [
    [publicConnection, pub],
    [localConnection, local],
  ]) {
    mock.disableNetConnect();
    t.mock.method(connection, "dispatch", mock.dispatch.bind(mock));
  }
});
afterEach(async () => {
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
  Object.assign(process.env, saved);
  await Promise.all([pub.close(), local.close()]);
  rmSync(tmp, { recursive: true, force: true });
});
test("only the designated email can set a password once, with the server key", async () => {
  const sessions = route("admin/session");
  const setupKey = process.env.LUMINAFLOW_ADMIN_SECRET = randomBytes(32).toString("hex");
  const password = randomUUID();
  const post = (body) => sessions.POST(req("admin/session", body));
  const needsSetup = async () => (await sessions.GET(req("admin/session")).json()).needsSetup;
  assert.equal(await needsSetup(), true);
  for (const body of [
    { password: setupKey },
    { email, password },
    { email, password, setupKey: "wrong" },
    { email: "other@example.com", password, setupKey },
  ]) assert.equal((await post(body)).status, 401);
  assert.equal((await post({ email, password: "short", setupKey })).status, 400);
  assert.equal((await post({ email, password: setupKey, setupKey })).status, 400);
  assert.equal(await needsSetup(), true);
  const attempts = await Promise.all([post({ email, password, setupKey }), post({ email, password, setupKey })]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
  assert.equal(await needsSetup(), false);
  const account = database().prepare("SELECT * FROM admin_account").get();
  assert.equal(account.email, email);
  assert.equal(account.salt.length, 16);
  assert.equal(account.password_hash.length, 32);
  assert.equal((await post({ email, password: randomUUID(), setupKey })).status, 409);
  assert.equal((await post({ email: "other@example.com", password })).status, 401);
  assert.equal((await post({ password })).status, 401);
  assert.equal((await post({ email, password: setupKey })).status, 401);
  assert.equal((await post({ email: " 66445039@QQ.COM ", password })).status, 200);
});
test("admin report and imports require same-origin revocable sessions, expiry and secret rotation", async () => {
  const sessions = route("admin/session"),
    reports = route("admin/report"),
    billing = route("admin/billing");
  const get = (cookie) => req("admin/report", null, { cookie: cookie || "" });
  assert.equal(reports.GET(get()).status, 503);
  const key = randomBytes(32).toString("hex");
  process.env.LUMINAFLOW_ADMIN_SECRET = key;
  assert.equal(reports.GET(get()).status, 401);
  assert.equal((await billing.POST(req("admin/billing", { action: "rate" }))).status, 401);
  const password = randomBytes(24).toString("hex");
  const logged = await sessions.POST(req("admin/session", { email, setupKey: key, password }));
  assert.equal(logged.status, 200);
  const header = logged.headers.get("set-cookie");
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=Strict/);
  const cookie = header.split(";")[0];
  assert.deepEqual((await reports.GET(get(cookie)).json()).models, []);
  assert.equal(
    (
      await billing.POST(
        req("admin/billing", { action: "rate" }, { cookie, origin: "https://unrelated.example" }),
      )
    ).status,
    403,
  );
  assert.match(reports.GET(get(cookie)).headers.get("cache-control"), /no-store/);
  process.env.LUMINAFLOW_ADMIN_SECRET = randomBytes(32).toString("hex");
  assert.equal(reports.GET(get(cookie)).status, 401);
  process.env.LUMINAFLOW_ADMIN_SECRET = key;
  sessions.DELETE(get(cookie));
  assert.equal(reports.GET(get(cookie)).status, 401);
  const next = await sessions.POST(req("admin/session", { email, password }));
  database().prepare("UPDATE admin_sessions SET expires=0").run();
  assert.equal(reports.GET(get(next.headers.get("set-cookie").split(";")[0])).status, 401);
});
test("real dispatch and receipt meter once, separate BYOK, demo, API cost and bill reconciliation", async () => {
  process.env.LLM_API_KEY = "server-test-key";
  process.env.LLM_BASE_URL = "https://provider.example/v1";
  process.env.LLM_MODEL = "writer";
  const body = { rawPrompt: "private-text", appSlug: "catalog" };
  const respond = (scope) =>
    scope.intercept({ path: "/v1/chat/completions", method: "POST" }).reply(200, {
      choices: [{ message: { content: "rewritten" } }],
      usage: { prompt_tokens: 1200, completion_tokens: 100 },
    });
  respond(local.get("https://provider.example"));
  respond(local.get("https://provider.example"));
  const rewrite = route("rewrite-prompt");
  const a = await rewrite.POST(req("rewrite-prompt", body));
  assert.equal((await a.json()).providerMode, "live");
  const b = await rewrite.POST(
    req("rewrite-prompt", {
      ...body,
      apiConfig: { llmApiKey: "customer-test-key", llmBaseUrl: process.env.LLM_BASE_URL, llmModel: "writer" },
    }),
  );
  assert.equal((await b.json()).providerMode, "live");
  delete process.env.LLM_API_KEY;
  assert.equal((await (await rewrite.POST(req("rewrite-prompt", body))).json()).providerMode, "demo");
  assert.equal(report().models.length, 2);
  assert(report().models.every((m) => m.cost === null));
  addRate({
    provider: "provider.example",
    model: "writer",
    currency: "USD",
    since: today,
    unit: "tokens",
    price: 2,
    outputPrice: 10,
  });
  addRate({
    provider: "luminaflow",
    model: "/api/rewrite-prompt",
    currency: "USD",
    since: today,
    unit: "request",
    price: 0.01,
  });
  const r = report();
  assert.equal(r.apis[0].requests, 3);
  assert.equal(r.apiFees[0].cost, 0.03);
  assert.deepEqual(r.models.map((m) => m.payer).sort(), ["customer", "deployment"]);
  for (const m of r.models) {
    assert.equal(m.calls, 1);
    assert.equal(m.input, 1200);
    assert.equal(m.output, 100);
    assert.equal(m.cost, 0.0034);
  }
  assert.equal(r.users.creators, 1);
  assert.equal(r.users.successful, 1);
  assert(r.apiModels.every((m) => m.cost === 0.0034));
  const csv = csvHeader + "provider.example,line-1," + today + ",writer,USD,0.003400";
  assert.deepEqual(importStatement(csv), { inserted: 1, duplicates: 0 });
  assert.equal(importStatement(csv).duplicates, 1);
  assert.equal(report().recon[0].status, "已核对");
  assert.equal(report().recon[0].difference, 0);
  assert.throws(() =>
    importStatement(
      csvHeader +
        "provider.example,line-new," +
        today +
        ",writer,USD,2\n" +
        csv.split("\n")[1].replace("0.003400", "1.2"),
    ),
  );
  assert.equal(database().prepare("SELECT count(*) n FROM bill_lines").get().n, 1);
  const material = JSON.stringify(database().prepare("SELECT * FROM calls").all());
  assert(!material.includes("private-text") && !material.includes("test-key"));
});
test("poll completion is idempotent and cannot create extra submissions", async () => {
  const meter = load("@/lib/operations/meter");
  const base = "https://queue.fal.run",
    job = "task-1",
    model = "fal-ai/flux-2-pro";
  await meter.measuredApi("/api/generate", async () => {
    meter.describeModel("image", base, model, null);
    meter.startModel();
    meter.bindJob(base, "fixture-key", "image", job);
    return Response.json({ ok: true });
  })(req("generate", {}, { "x-studio-team": "submission-team", "x-studio-project": "submission-project" }));
  process.env.IMAGE_PROTOCOL = "fal";
  process.env.IMAGE_API_KEY = "fixture-key";
  process.env.IMAGE_API_BASE_URL = base;
  const resultPath = "/" + model + "/requests/" + job;
  const ref = {
    taskId: job,
    protocol: "fal",
    kind: "image",
    baseUrl: base,
    statusUrl: base + resultPath + "/status",
    responseUrl: base + resultPath,
  };
  for (let i = 0; i < 2; i++) {
    pub
      .get(base)
      .intercept({ path: resultPath + "/status" })
      .reply(200, { status: "COMPLETED" });
    pub
      .get(base)
      .intercept({ path: resultPath })
      .reply(200, { images: [{ url: "https://cdn.example/a" }, { url: "https://cdn.example/b" }] });
    const r = await route("generate/poll").POST(req("generate/poll", { externalPoll: ref }));
    assert.equal(r.status, 200, await r.text());
  }
  const summary = report();
  assert.equal(summary.models.length, 1);
  assert.equal(summary.models[0].calls, 1);
  assert.equal(summary.models[0].images, 2);
  assert.equal(summary.apis.find((x) => x.route === "/api/generate/poll").requests, 2);
  assert.equal(
    database()
      .prepare(
        "SELECT COUNT(*) n FROM requests WHERE route='/api/generate/poll' AND team='submission-team' AND project='submission-project'",
      )
      .get().n,
    2,
  );
});
test("events deduplicate and retention only includes mature cohorts", async () => {
  const events = route("activity"),
    evt = { id: randomUUID(), name: "export", project: "project-1", team: "team-default", feature: "png" };
  await events.POST(req("activity", evt));
  await events.POST(req("activity", evt));
  assert.equal(report().events[0].events, 1);
  assert.equal(report().teams[0].exports, 1);
  assert.equal(report().cohort[0].d7, null);
  assert.equal(report().daily.at(-1).newUsers, 1);
});

test("an accepted generation survives unavailable polls and is charged once when its file arrives", async (t) => {
  const base = "https://queue.fal.run", model = "fal-ai/flux-2-pro", id = "queued-cover";
  const apiConfig = { imageProtocol: "fal", imageBaseUrl: base, imageModel: model, imageApiKey: "fixture" };
  const queue = pub.get(base);
  const resultPath = "/" + model + "/requests/" + id, statusPath = resultPath + "/status";
  queue.intercept({ method: "POST", path: "/" + model }).reply(200, {
    request_id: id, status_url: base + statusPath, response_url: base + resultPath,
  });
  queue.intercept({ path: statusPath }).reply(503, {});
  const response = await route("generate").POST(req("generate", { prompt: "茶杯", appSlug: "image-generate", apiConfig }));
  assert.equal(response.status, 200);
  const accepted = await response.json();
  assert.equal(accepted.status, "running");
  assert.equal(accepted.externalPoll.taskId, id);
  assert.equal(database().prepare("SELECT state FROM calls").get().state, "pending");

  const { pollGenerationTask } = load("@/lib/api/pollGenerationTask");
  t.mock.method(globalThis, "fetch", async (path, init) => {
    assert.equal(path, "/api/generate/poll");
    return route("generate/poll").POST(req("generate/poll", JSON.parse(init.body)));
  });
  const poll = () => pollGenerationTask(accepted.externalPoll, apiConfig);
  queue.intercept({ path: statusPath }).reply(429, {});
  await assert.rejects(poll, /429/);
  queue.intercept({ path: statusPath }).reply(200, { status: "COMPLETED" });
  queue.intercept({ path: resultPath }).reply(200, { images: [] });
  await assert.rejects(poll, /媒体文件/);
  assert.equal(database().prepare("SELECT state FROM calls").get().state, "pending");

  const output = "https://media.example/cover.png";
  queue.intercept({ path: statusPath }).reply(200, { status: "COMPLETED" });
  queue.intercept({ path: resultPath }).reply(200, { images: [{ url: output }] });
  assert.equal((await poll()).outputUrl, output);
  addRate({ provider: "queue.fal.run", model, since: today, currency: "CNY", unit: "image", price: 2 });
  const [row] = report().models;
  assert.deepEqual([row.calls, row.succeeded, row.images, row.cost], [1, 1, 1, 2]);
  pub.assertNoPendingInterceptors();
});
test("reconciliation reports missing prices, currency mismatch and bill-only lines", () => {
  const db = database(),
    now = Date.now(),
    id = randomUUID();
  db.prepare("INSERT INTO requests(id,at,route) VALUES(?,?,?)").run(id, now, "/api/agent");
  db.prepare(
    "INSERT INTO calls(id,request_id,at,provider,model,kind,payer,state) VALUES(?,?,?,?,?,?,?,?)",
  ).run(randomUUID(), id, now, "example.org", "m", "text", "deployment", "success");
  const csv = csvHeader + "example.org,a," + today + ",m,USD,1\nexample.org,b," + today + ",other,USD,-0.01";
  importStatement(csv);
  assert.equal(report().recon.find((r) => r.model === "m").status, "用量或费率不全");
  addRate({ provider: "example.org", model: "m", since: today, unit: "call", currency: "CNY", price: 5 });
  const rs = report().recon;
  assert.equal(rs.find((r) => r.currency === "CNY").status, "缺少账单");
  assert.equal(rs.find((r) => r.model === "other").billed, -0.01);
  assert(rs.every((r) => r.difference === null));
});

test("synchronous media receipts attribute measured output and same-browser project delivery", async () => {
  process.env.IMAGE_PROTOCOL = "openai-compat";
  process.env.IMAGE_API_BASE_URL = "https://images.example/v1";
  process.env.IMAGE_API_KEY = "fixture";
  process.env.IMAGE_MODEL = "studio-image";
  local
    .get("https://images.example")
    .intercept({ method: "POST", path: "/v1/images/generations" })
    .reply(200, { data: [{ url: "https://images.example/a" }, { url: "https://images.example/b" }] });
  const endpoint = route("activity");
  for (const [name, feature] of [
    ["template", "poster-remake"],
    ["export", "png"],
  ])
    await endpoint.POST(
      req("activity", { id: randomUUID(), name, feature, project: "proj-1", team: "team-1" }),
    );
  const response = await route("generate").POST(
    req(
      "generate",
      { appSlug: "image-generate", prompt: "product", count: 4 },
      { "x-studio-project": "proj-1", "x-studio-team": "team-1" },
    ),
  );
  assert.equal(response.status, 200);
  addRate({
    provider: "images.example",
    model: "studio-image",
    since: today,
    currency: "CNY",
    unit: "image",
    price: 1.5,
  });
  const r = report();
  assert.equal(r.models[0].images, 2);
  assert.equal(r.models[0].cost, 3);
  assert.equal(r.attribution[0].source, "poster-remake");
  assert.equal(r.attribution[0].exported, 1);
  assert.equal(r.attribution[0].workspace, user + "/team-1");
});

test("project counts, template sources and deliveries are scoped to each visitor and team", async () => {
  const apiConfig = { imageProtocol: "openai-compat", imageApiKey: "fixture", imageBaseUrl: "https://images.example/v1" };
  const project = "catalog";
  for (const team of ["team-a", "team-b", null]) {
    const headers = { "x-studio-project": project };
    if (team) headers["x-studio-team"] = team;
    const record = (name, feature) => route("activity").POST(req("activity", {
      id: randomUUID(), name, feature, project, team,
    }));
    await record("project", "canvas");
    if (team !== "team-b") {
      await record("export", "png");
      await record("template", team ? "poster" : "legacy");
    }
    pub.get("https://images.example").intercept({ method: "POST", path: "/v1/images/generations" })
      .reply(200, { data: [{ url: "https://media.example/cover.png" }] });
    const result = await route("generate").POST(req("generate", {
      prompt: "catalog cover", appSlug: "image-generate", apiConfig,
    }, headers));
    assert.equal(result.status, 200);
  }
  const r = report();
  assert.equal(r.events.find((e) => e.name === "project").projects, 3);
  const rows = Object.fromEntries(r.attribution.map((a) => [a.workspace, [a.source, a.exported]]));
  assert.deepEqual(rows[user + "/team-a"], ["poster", 1]);
  assert.deepEqual(rows[user + "/team-b"], ["image-generate", 0]);
  assert.deepEqual(rows["未关联"], ["legacy", 1]);
});

test("model selection uses the provider receipt and failed submissions stay unpriced", async () => {
  process.env.LLM_API_KEY = "fixture";
  process.env.LLM_MODEL = "alias";
  process.env.LLM_BASE_URL = "https://writer.example/v1";
  const upstream = local.get("https://writer.example");
  upstream
    .intercept({ method: "POST", path: "/v1/chat/completions" })
    .reply(200, { model: "resolved-model", choices: [{ message: { content: "ok" } }] });
  upstream.intercept({ method: "POST", path: "/v1/chat/completions" }).reply(429, { error: "rate limited" });
  for (let i = 0; i < 2; i++) await route("rewrite-prompt").POST(req("rewrite-prompt", { prompt: "test" }));
  const rows = report().models;
  assert.equal(rows.find((r) => r.model === "resolved-model").succeeded, 1);
  assert.equal(rows.find((r) => r.model === "alias").failed, 1);
  assert(rows.every((r) => r.cost === null && r.unknown === 1));
});

const sampleTime = Date.parse("2026-10-15T12:00Z");
const dayMs = 86400000;
function sampleCall(at, overrides = {}) {
  const {
    visitor = user,
    team = "team-a",
    model = "writer",
    state = "success",
    payer = "deployment",
    api = "/api/agent",
  } = overrides;
  const id = randomUUID(),
    db = database();
  db.prepare("INSERT INTO requests(id,at,route,visitor,team) VALUES(?,?,?,?,?)").run(
    id,
    at,
    api,
    visitor,
    team,
  );
  db.prepare(
    "INSERT INTO calls(id,request_id,at,provider,model,kind,payer,state) VALUES(?,?,?,'example.org',?,'text',?,?)",
  ).run(randomUUID(), id, at, model, payer, state);
}
const sampleRate = (model, price, currency = "CNY", since = "2026-01-01") =>
  addRate({ provider: "example.org", model, unit: "call", price, currency, since });
const decisions = () => operationsReport(7, sampleTime).decisions;

test("workspace codes disclose only the caller's code and management requires a same-origin admin session", async () => {
  process.env.LUMINAFLOW_ADMIN_SECRET = randomBytes(32).toString("hex");
  const codes = route("workspace-code"),
    manage = route("admin/management"),
    sessions = route("admin/session");
  const getCode = (headers = {}) => codes.POST(req("workspace-code", { team: "team-a" }, headers));
  assert.equal((await getCode({ cookie: "" })).status, 400);
  assert.equal((await getCode({ origin: "https://other.example" })).status, 403);
  const { ref } = await (await getCode()).json();
  assert.match(ref, /^LF-[A-F0-9]{24}$/);
  const bind = { action: "bind", ref, customer: "studio-1", revision: 0 };
  assert.equal((await manage.POST(req("admin/management", bind))).status, 401);
  const session = await sessions.POST(
    req("admin/session", { email, setupKey: process.env.LUMINAFLOW_ADMIN_SECRET, password: randomUUID() }),
  );
  const cookie = session.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (await manage.POST(req("admin/management", bind, { cookie, origin: "https://other.example" }))).status,
    403,
  );
  assert.equal((await manage.POST(req("admin/management", bind, { cookie }))).status, 200);
  assert.deepEqual(await (await getCode()).json(), { ref });
  assert.notEqual((await (await getCode({ cookie: "lf_visitor=" + randomUUID() })).json()).ref, ref);
});

test("confirmed customer workspaces aggregate history, lifecycle, delivery and only deployment costs", () => {
  const other = randomUUID(),
    unbound = randomUUID();
  sampleRate("writer", 2);
  addRate({
    provider: "luminaflow",
    model: "/api/agent",
    unit: "request",
    currency: "CNY",
    price: 1,
    since: "2026-01-01",
  });
  sampleCall(sampleTime - 8 * dayMs);
  sampleCall(sampleTime);
  sampleCall(sampleTime - dayMs, { visitor: other, payer: "customer" });
  sampleCall(sampleTime, { visitor: unbound });
  sampleCall(sampleTime, { api: "/api/test-connection" });
  for (const [visitor, feature] of [
    [user, "png"],
    [user, "jpeg"],
    [other, "png"],
    [unbound, "png"],
  ]) {
    database()
      .prepare(
        "INSERT INTO events(id,at,visitor,name,feature,team,project) VALUES(?,?,?,'export',?,'team-a','p')",
      )
      .run(randomUUID(), sampleTime, visitor, feature);
  }
  const bind = (visitor, customer, revision = 0) =>
    updateManagement({ action: "bind", ref: workspaceRef(visitor, "team-a"), customer, revision });
  bind(user, "A");
  bind(other, "A");
  bind(other, "A");
  assert.throws(() => bind(other, "B"), { status: 409 });
  let d = decisions(),
    c = d.customers[0];
  assert.deepEqual(
    [c.spaces, c.segment, c.calls, c.previous, c.activeDays, c.exported],
    [2, "持续创作", 2, 1, 2, 2],
  );
  const amount = (who, cat) =>
    d.customerCosts
      .filter((r) => r.customer === who && r.category === cat)
      .reduce((sum, r) => sum + Number(r.amount), 0);
  assert.equal(amount("A", "模型"), 4); // includes the billed connection test, excludes customer-paid calls
  assert.equal(amount("A", "API 接口费"), 2);
  assert.equal(amount(null, "模型"), 2);
  const follow = { action: "followup", customer: "A", followup: "跟进中", due: "2026-10-15", revision: 0 };
  updateManagement(follow, sampleTime);
  updateManagement(follow, sampleTime);
  assert.throws(() => updateManagement({ ...follow, due: "2026-10-16" }), { status: 409 });
  assert.throws(() => updateManagement({ ...follow, due: "2026-02-30", revision: 1 }), { status: 400 });
  bind(other, "B", 1);
  d = decisions();
  assert.deepEqual(
    d.customers.map((r) => [r.customer, r.spaces, r.calls, r.exported, r.segment, r.due]),
    [
      ["A", 1, 1, 1, "持续创作", "2026-10-15"],
      ["B", 1, 1, 1, "首次创作", null],
    ],
  );
  assert.equal(amount("B", "模型"), 0);
  assert.equal(amount("B", "API 接口费"), 1);
  bind(other, "", 2);
  assert.equal(decisions().customers.find((r) => r.customer === "B").segment, "无关联工作区");
});

test("customer follow-up segments distinguish silent, blocked, returning and never-active customers", () => {
  for (const team of ["silent", "blocked", "return", "waiting"]) {
    updateManagement({ action: "bind", ref: workspaceRef(user, team), customer: team, revision: 0 });
  }
  sampleCall(sampleTime - 8 * dayMs, { team: "silent" });
  for (let i = 0; i < 3; i++) sampleCall(sampleTime, { team: "blocked", state: "failed" });
  sampleCall(sampleTime - 70 * dayMs, { team: "return" });
  sampleCall(sampleTime, { team: "return" });
  sampleCall(sampleTime, { team: "waiting", api: "/api/test-connection" });
  assert.deepEqual(
    decisions().customers.map((r) => [r.customer, r.segment]),
    [
      ["blocked", "生成受阻"],
      ["return", "恢复创作"],
      ["silent", "上期活跃、本期沉默"],
      ["waiting", "待首次创作"],
    ],
  );
});

test("cost drivers use comparable hours, isolate API fees and split volume and unit cost", () => {
  sampleRate("writer", 2);
  sampleRate("writer", 3, "CNY", "2026-10-09");
  sampleRate("new", 4, "USD");
  sampleRate("stopped", 5);
  addRate({
    provider: "luminaflow",
    model: "/api/agent",
    unit: "request",
    currency: "CNY",
    price: 0.5,
    since: "2026-01-01",
  });
  for (const day of [8, 7, 6, 2, 1, 0]) sampleCall(sampleTime - day * dayMs);
  sampleCall(sampleTime - 7 * dayMs + 1000); // outside the previous period's matching UTC cutoff
  sampleCall(sampleTime - 8 * dayMs, { model: "stopped" });
  sampleCall(sampleTime, { model: "new" });
  sampleCall(sampleTime, { payer: "customer" });
  assert.equal(decisions().drivers.find((r) => r.item === "writer").delta, null);
  sampleCall(sampleTime - 80 * dayMs);
  let d = decisions();
  const item = (name) => d.drivers.find((r) => r.item === name);
  assert.deepEqual(
    [
      item("writer").calls,
      item("writer").priorCalls,
      item("writer").cost,
      item("writer").priorCost,
      item("writer").delta,
      item("writer").volume,
      item("writer").unit,
    ],
    [4, 2, 12, 4, 8, 4, 4],
  );
  assert.deepEqual([item("new").currency, item("new").delta, item("new").volume], ["USD", 4, null]);
  assert.deepEqual([item("stopped").delta, item("stopped").unit], [-5, null]);
  assert.equal(item("/api/agent").delta, 1.5);
  sampleCall(sampleTime, { state: "failed" });
  d = decisions();
  assert.deepEqual(
    [item("writer").cost, item("writer").delta, item("writer").reason],
    [12, null, "计价不全"],
  );
});

test("monthly budget forecasts use seven complete days and suppress unreliable estimates", () => {
  const budget = (currency, limit, revision = 0) =>
    updateManagement(
      { action: "budget", month: "2026-10", currency, limit, warning: 80, revision },
      sampleTime,
    );
  sampleRate("writer", 10);
  sampleRate("usd", 100, "USD");
  sampleCall(sampleTime, { model: "usd" });
  budget("CNY", 200);
  budget("USD", 100);
  budget("USD", 100);
  assert.throws(() => budget("USD", 200), { status: 409 });
  for (let i = 1; i <= 7; i++) sampleCall(sampleTime - i * dayMs);
  sampleCall(sampleTime);
  sampleCall(sampleTime);
  const row = (currency, now = sampleTime) =>
    operationsReport(7, now).decisions.budgets.find((x) => x.currency === currency);
  assert.equal(row("CNY").forecast, null);
  sampleCall(sampleTime - 50 * dayMs);
  assert.deepEqual([row("CNY").spent, row("CNY").forecast, row("CNY").status], [90, 240, "预计超预算"]);
  assert.equal(row("USD").status, "已达预算");
  assert.equal(row("CNY", Date.parse("2026-10-06T10:00Z")).forecast, null);
  budget("CNY", 100, 1);
  assert.equal(row("CNY").status, "接近预算");
  sampleCall(sampleTime, { model: "missing-rate" });
  assert.deepEqual([row("CNY").missing, row("USD").missing, row("CNY").forecast], [1, 1, null]);
  assert.deepEqual(operationsReport(30, Date.parse("2026-11-01T00:00Z")).decisions.budgets, []);
});

test("journey attribution separates modes, brands, first projects, versions and resumed sessions", async (t) => {
  let now = Date.now() - 30000;
  t.mock.method(Date, "now", () => now);
  const emit = async (feature, project = "p", team = "a", name = "journey") => {
    const response = await route("activity").POST(
      req("activity", { id: randomUUID(), name, feature, team, project }),
    );
    return response.status;
  };
  for (const feature of [
    "preview.view.0.none",
    "live.view.1.private",
    "preview.spoof.1.none",
    "live.download.1.none.secret",
  ])
    assert.equal(await emit(feature), 400);
  assert.equal(await emit("live.start.1.none", null), 400);
  assert.equal(await emit("other", "p", "a", "example"), 400);
  assert.equal(await emit("poster", "p", "a", "example"), 204);
  const stage = async (...args) => assert.equal(await emit(...args), 204);
  const a = "a".repeat(32),
    b = "b".repeat(32);
  await stage("preview.start.1.7-56");
  now += 1250;
  await stage("preview.view.1.7-56");
  now += 100;
  await stage("preview.view.1.7-56");
  await stage("preview.edit.2.7-56");
  await stage("preview.view.2.7-56");
  await stage("preview.check.2.7-56");
  await stage("preview.resume.2.7-56." + a);
  await stage("preview.download.2.7-56." + b);
  await stage("preview.start.1.7-56", "q");
  await stage("preview.start.1.7-56", "p", "another");
  await stage("live.start.1.none");
  now += 9000;
  await stage("preview.view.1.7-56", "q");
  await stage("live.view.1.none");
  const { modes, entry, real } = report().journey;
  const [preview, live] = modes;
  assert.deepEqual([preview.started, preview.viewed, preview.viewedEditions, preview.engaged], [3, 2, 3, 1]);
  assert.deepEqual(
    [preview.firstStarted, preview.firstViewed, preview.firstEngaged, preview.medianMs],
    [1, 1, 1, 1250],
  );
  assert.deepEqual(
    [preview.brands, preview.repeatBrands, preview.resumed, preview.afterResume],
    [2, 1, 1, 0],
  );
  assert.deepEqual([live.started, live.viewed, live.medianMs, live.brands], [1, 1, 9000, 0]);
  assert.deepEqual([entry.examples, entry.creators, real.created], [1, 1, 0]);
  await stage("preview.download.2.7-56." + a);
  const combined = report().journey.modes[0];
  assert.deepEqual([combined.checked, combined.downloaded, combined.afterResume], [1, 1, 1]);
  assert.equal(await emit("preview.accept.1.none"),400);
  await stage("live.reject.1.none");
  now+=1000;
  await stage("live.accept.2.none");
  await stage("live.download.1.none."+a);
  const q=report().journey.quality;
  assert.deepEqual([q.reviewed,q.firstPassed,q.passed,q.downloaded,q.medianMs,q.costs],[1,0,1,0,10000,null]);
  await stage("live.download.2.none."+a);
  await stage("live.download.2.none."+a);
  assert.equal(report().journey.quality.downloaded,1);
  now += 9 * dayMs;
  await stage("preview.start.1.none", "later");
  const later = report().journey.modes[0];
  assert.deepEqual([later.started, later.firstStarted, later.medianMs], [1, 0, null]);
});
