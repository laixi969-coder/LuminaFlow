const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const load = require("jiti").createJiti(__filename);
const { ingest } = load("../apps/ledger/src/ingest");
const { database } = load("../apps/ledger/src/db");
test("ledger commits consecutive events and acknowledgements together, including overlapping retries and late job bindings", () => {
  process.env.LUMINAFLOW_OPERATIONS_DB = ":memory:";
  const db = database(),
    a = randomUUID(),
    b = randomUUID(),
    request = randomUUID(),
    poll = randomUUID(),
    call = randomUUID(),
    visitor = randomUUID(),
    job = "0".repeat(64),
    at = Date.now();
  const open = {
    type: "request",
    id: request,
    at,
    route: "/api/generate",
    visitor,
    team: "original",
    project: "project",
  };
  const start = {
    type: "call",
    id: call,
    request,
    at,
    provider: "provider.test",
    model: "image",
    kind: "image",
    payer: "deployment",
    feature: null,
  };
  const bind = { type: "bind", id: call, job };
  const push = (source, first, events) => ingest({ source, first, events });
  push(b, 1, [
    { ...open, id: poll, route: "/api/generate/poll", team: null, project: null },
    { type: "poll", request: poll, job },
    { type: "patch", target: "job:" + job, change: { op: "media", images: 2 } },
  ]);
  assert.equal(db.prepare("SELECT count(*) n FROM usage_pending_jobs").get().n, 2);
  assert.throws(() => push(a, 2, [start]), /序号/);
  assert.deepEqual(push(a, 1, [open]), { source: a, through: 1 });
  assert.throws(() => push(a, 2, [start, start])); // Both mutations and the acknowledgement must roll back.
  assert.equal(db.prepare("SELECT COUNT(*) n FROM calls").get().n, 0);
  assert.deepEqual(push(a, 1, [open, start, bind]), { source: a, through: 3 });
  assert.deepEqual(push(a, 2, [start, bind]), { source: a, through: 3 });
  const receipt = db.prepare("SELECT * FROM calls WHERE id=?").get(call);
  assert.equal(receipt.state, "success");
  assert.equal(receipt.images, 2);
  assert.equal(db.prepare("SELECT team FROM requests WHERE id=?").get(poll).team, "original");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM usage_pending_jobs").get().n, 0);
  assert.throws(
    () => push(a, 4, [{ type: "patch", target: call, change: { op: "usage", input: -1, output: 0 } }]),
    /批次/,
  );
  assert.equal(db.prepare("SELECT through FROM usage_senders WHERE source=?").get(a).through, 3);
});
