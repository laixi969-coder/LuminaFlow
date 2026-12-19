const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const path = require("node:path"),
  os = require("node:os"),
  http = require("node:http");
const { spawn, execFileSync } = require("node:child_process");
const { randomBytes, randomUUID } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");

async function waitFor(check, label) {
  const until = Date.now() + 30000;
  let last;
  while (Date.now() < until) {
    try {
      if (await check()) return;
    } catch (e) {
      last = e;
    }
    await delay(125);
  }
  throw new Error(label, { cause: last });
}
async function port() {
  const s = http.createServer();
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
}
test(
  "independent releases keep metering through operations outage, upgrade and rollback",
  { timeout: 360000 },
  async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), "lf-deploy-"));
    const releases = process.env.LUMINAFLOW_TEST_RELEASES || path.join(tmp, "releases");
    const children = new Map();
    const upstream = http.createServer((req, res) => {
      if (req.url !== "/v1/chat/completions") {
        res.writeHead(404).end();
        return;
      }
      req.resume();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [{ message: { content: "test output" } }],
          usage: { prompt_tokens: 1000, completion_tokens: 500 },
        }),
      );
    });
    let inspector;
    async function stop(name) {
      const child = children.get(name);
      if (child && child.exitCode === null && child.signalCode === null) {
        const done = once(child, "exit");
        child.kill();
        await done;
      }
      children.delete(name);
    }
    try {
      if (!process.env.LUMINAFLOW_TEST_RELEASES) {
        for (const [service, version] of [
          ["product", "r1"],
          ["ledger", "r1"],
          ["operations", "r1"],
          ["operations", "r2"],
        ])
          execFileSync(process.execPath, [path.join(__dirname, "../scripts/release.mjs"), service, version], {
            env: { ...process.env, LUMINAFLOW_RELEASE_DIR: releases },
            stdio: "inherit",
          });
      }
      const versionId = (v) =>
        readFileSync(path.join(releases, "operations", v, "apps/operations/.next/BUILD_ID"), "utf8").trim();
      assert.notEqual(versionId("r1"), versionId("r2"));
      upstream.listen(0, "127.0.0.1");
      await once(upstream, "listening");
      const ports = { product: await port(), operations: await port(), ledger: await port() };
      const url = (name) => "http://127.0.0.1:" + ports[name],
        key = () => randomBytes(32).toString("hex");
      const productKey = key(),
        opsKey = key(),
        secret = key(),
        commerceKey = key(),
        sqlite = path.join(tmp, "ledger.sqlite"),
        outbox = path.join(tmp, "pending.sqlite");
      const config = {
        product: {
          LUMINAFLOW_ORIGIN: url("product"),
          LUMINAFLOW_USAGE_OUTBOX: outbox,
          LUMINAFLOW_PRODUCT_KEY: productKey,
          LUMINAFLOW_LEDGER_URL: url("ledger"),
          LLM_MODEL: "writer",
          LLM_API_KEY: "test-provider-key",
          LLM_BASE_URL: "http://127.0.0.1:" + upstream.address().port + "/v1",
        },
        operations: {
          LUMINAFLOW_ORIGIN: url("operations"),
          LUMINAFLOW_OPS_KEY: opsKey,
          LUMINAFLOW_LEDGER_URL: url("ledger"),
        },
        ledger: {
          LUMINAFLOW_OPERATIONS_DB: sqlite,
          LUMINAFLOW_PRODUCT_KEY: productKey,
          LUMINAFLOW_OPS_KEY: opsKey,
          LUMINAFLOW_ADMIN_SECRET: secret,
          LUMINAFLOW_COMMERCE_SYNC_SECRET: commerceKey,
        },
      };
      async function start(name, version = "r1") {
        const dir = path.join(releases, name, version);
        const child = spawn(process.execPath, [path.join(dir, "start.cjs")], {
          cwd: dir,
          stdio: ["ignore", "ignore", "pipe"],
          env: {
            PATH: process.env.PATH,
            NODE_ENV: "production",
            HOSTNAME: "127.0.0.1",
            PORT: String(ports[name]),
            ...config[name],
          },
        });
        children.set(name, child);
        let log = "";
        child.stderr.on("data", (chunk) => {
          log = (log + chunk).slice(-3000);
        });
        await waitFor(async () => {
          if (child.exitCode !== null) throw Error(log);
          const res = await fetch(
            url(name) + (name === "ledger" ? "/health" : name === "operations" ? "/admin/operations" : "/"),
          );
          return res.ok;
        }, "服务启动失败：" + name);
        return child.pid;
      }
      const post = (name, p, data, headers = {}) =>
        fetch(url(name) + p, {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify(data),
        });
      // A rate created by the original single-app schema must survive the cutover in place.
      const legacy = new DatabaseSync(sqlite);
      legacy.exec(
        "CREATE TABLE rates(provider TEXT NOT NULL,model TEXT NOT NULL,since TEXT NOT NULL,currency TEXT NOT NULL,unit TEXT NOT NULL,price REAL NOT NULL,output_price REAL NOT NULL,PRIMARY KEY(provider,model,since))",
      );
      const provider = "127.0.0.1:" + upstream.address().port;
      legacy
        .prepare("INSERT INTO rates VALUES(?,?,?,?,?,?,?)")
        .run(provider, "writer", "2025-01-01", "CNY", "tokens", 2, 4);
      legacy.close();
      await start("ledger");
      const productPid = await start("product");
      const about = await fetch(url("product") + "/about");
      assert.equal(about.status, 200);
      assert.match(await about.text(), /上新素材/);
      await start("operations");
      for (const path of [
        "/admin/operations",
        "/admin/operations-preview.html",
        "/api/admin/report",
        "/api/integrations/commerce",
      ])
        assert.equal((await fetch(url("product") + path)).status, 404, path);
      assert.equal((await post("operations", "/api/rewrite-prompt", { prompt: "test" })).status, 404);
      assert.equal((await fetch(url("operations") + "/admin/operations-preview.html")).status, 200);
      assert.equal((await fetch(url("operations") + "/api/admin/report")).status, 401);
      assert.equal(
        (await fetch(url("ledger") + "/v1/admin/report", { headers: { "x-lf-service-key": productKey } }))
          .status,
        401,
      );
      assert.equal((await post("ledger", "/v1/usage", {}, { "x-lf-service-key": opsKey })).status, 401);
      const credentials = { email: "66445039@qq.com", password: key() };
      const sessionPath = "/api/admin/session";
      const setup = await post("operations", sessionPath, { ...credentials, setupKey: secret });
      assert.equal(setup.status, 200);
      assert.equal((await post("operations", sessionPath, { password: secret })).status, 401);
      const login = await post("operations", sessionPath, credentials);
      assert.equal(login.status, 200);
      const cookie = login.headers.get("set-cookie").split(";")[0];
      assert.equal(
        (await post("operations", "/api/admin/management", {}, { cookie, origin: url("product") })).status,
        403,
      );
      const visitor = "lf_visitor=aaaaaaaa-bbbb-4ccc-abcd-000000000001";
      const code = await (
        await post("product", "/api/workspace-code", { team: "team" }, { cookie: visitor })
      ).json();
      assert.match(code.ref, /^LF-/);
      assert.equal(
        (
          await post(
            "operations",
            "/api/admin/management",
            { action: "bind", ref: code.ref, customer: "test-customer", revision: 0 },
            { cookie },
          )
        ).status,
        200,
      );
      const ready = async (n) => {
        await waitFor(
          () =>
            inspector
              .prepare("SELECT COUNT(*) n FROM requests WHERE route='/api/rewrite-prompt' AND status=200")
              .get().n === n,
          "账本未收到全部 API 调用",
        );
        assert.equal(
          inspector
            .prepare(
              "SELECT COUNT(*) n FROM calls WHERE model='writer' AND state='success' AND input_tokens=1000 AND output_tokens=500",
            )
            .get().n,
          n,
        );
      };
      const create = async () => {
        const res = await post(
          "product",
          "/api/rewrite-prompt",
          { prompt: "isolated test", appSlug: "image-edit" },
          { cookie: visitor, "x-studio-team": "team" },
        );
        assert.equal(res.status, 200);
        assert.equal((await res.json()).providerMode, "live");
      };
      const read = async () => {
        const res = await fetch(url("operations") + "/api/admin/report?days=7", { headers: { cookie } });
        assert.equal(res.status, 200);
        return res.json();
      };
      inspector = new DatabaseSync(sqlite, { readOnly: true });
      await create();
      await ready(1);
      const ledgerPid = children.get("ledger").pid;
      await stop("operations");
      await create();
      await ready(2);
      await start("operations", "r2");
      await create();
      await ready(3);
      assert.equal((await read()).models[0].calls, 3);
      await stop("operations");
      await create();
      await ready(4);
      await start("operations", "r1");
      assert.equal((await read()).decisions.customers[0].calls, 4);
      assert.equal(children.get("ledger").pid, ledgerPid);
      assert.equal(children.get("product").pid, productPid);

      // An interrupted preview must retain its funnel, without becoming a real provider export.
      const stage = async (action) => {
        const activity = await post("product", "/api/activity", {
          id: randomUUID(), name: "journey", project: "poster", team: "team",
          feature: "preview." + action + ".1.none",
        }, { cookie: visitor });
        assert.equal(activity.status, 204);
      };
      await stage("start");
      await stage("view");

      // A lost ledger connection (and a product restart before reconnect) must not lose paid receipts.
      await stop("ledger");
      await stage("check");
      await stage("download");
      await create();
      await stop("product");
      await start("product");
      await create();
      await start("ledger");
      await ready(6);
      await waitFor(async () => (await read()).journey.modes[0].downloaded === 1, "未恢复预演交付步骤");
      const restored = await read();
      assert.equal(restored.journey.modes[0].firstViewed, 1);
      assert.equal(restored.journey.modes[1].downloaded, 0);
      assert.equal(restored.journey.real.exported, 0);
      assert.equal(restored.models[0].calls, 6);
      assert.ok(Math.abs(restored.models[0].cost - 0.024) < 1e-10);
      assert.equal(restored.rates.find((r) => r.provider === provider).output_price, 4);
      const queue = new DatabaseSync(outbox, { readOnly: true });
      try {
        await waitFor(
          () => queue.prepare("SELECT COUNT(*) n FROM outgoing").get().n === 0,
          "已确认事件未清出队列",
        );
      } finally {
        queue.close();
      }
    } finally {
      inspector?.close();
      for (const name of ["operations", "product", "ledger"]) await stop(name);
      if (upstream.listening) {
        upstream.closeAllConnections();
        await new Promise((r) => upstream.close(r));
      }
      rmSync(tmp, { recursive: true, force: true });
    }
  },
);
