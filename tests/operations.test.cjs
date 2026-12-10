const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
const { mkdtempSync, rmSync } = require("node:fs");
const os = require("node:os"),
  path = require("node:path");
const { MockAgent } = require("undici");
const load = require("jiti").createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { database } = load("@/lib/operations/db");
const { operationsReport } = load("@/lib/operations/report");
const { importStatement, addRate } = load("@/lib/operations/billing");
const { publicConnection, localConnection } = load("@/lib/providers/addresses");
const route = (path) => load("@/app/api/" + path + "/route");
const report = () => operationsReport(7);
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
  assert.equal((await sessions.POST(req("admin/session", { password: "wrong" }))).status, 401);
  const logged = await sessions.POST(req("admin/session", { password: key }));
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
  const next = await sessions.POST(req("admin/session", { password: key }));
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
  })(req("generate", {}));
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
