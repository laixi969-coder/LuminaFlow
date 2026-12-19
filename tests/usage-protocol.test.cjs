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

test("weekly deliveries require a timed prior success, deduplicate by scope and preserve untimed history", () => {
  process.env.LUMINAFLOW_OPERATIONS_DB = ":memory:";
  const { operationsReport } = load("../apps/ledger/src/report");
  const monday = Date.parse("2026-03-02T00:00:00Z");
  const visitor = randomUUID(), events = [];
  function create(team, project, at, route = "/api/generate") {
    const request = randomUUID(), id = randomUUID();
    events.push({ type: "request", id: request, route, visitor, team, project, at: monday - 5000 },
      { type: "call", request, id, provider: "test", model: "image", payer: "deployment",
        feature: null, kind: "image", at: monday - 4000 },
      { type: "patch", target: id, at, change: { op: "media", images: 1 } });
    return id;
  }
  function deliver(team, project, offset) {
    events.push({ type: "activity", id: randomUUID(), name: "export", feature: "png",
      at: monday + offset, visitor, team, project });
  }
  const first = create("one", "same", monday - 2000);
  deliver("one", "same", -100);
  deliver("one", "same", 1);
  deliver("one", "same", 2);
  create("two", "same", monday + 3);
  deliver("two", "same", 4);
  create("one", "late", monday + 90);
  deliver("one", "late", 10);
  create("one", "test", monday + 1, "/api/test-connection");
  deliver("one", "test", 2);
  deliver("one", "demo", 2);
  deliver(null, "unmatched", 2);
  const legacy = create("one", "old", undefined);
  deliver("one", "old", 12);
  for (const target of [first, legacy])
    events.push({ type: "patch", target, at: monday + 200, change: { op: "media", images: 1 } });
  const batch = { source: randomUUID(), first: 1, events };
  ingest(batch);
  ingest(batch);
  const { weeklyDeliveries: rows, journey } = operationsReport(7, monday + 4000);
  assert.deepEqual([journey.real.created, journey.real.exported], [3, 2]);
  assert.deepEqual(rows, [
    { week: "2026-03-02", delivered: 2, unknownTime: 1, missingIds: 1, noPriorSuccess: 3 },
    { week: "2026-02-23", delivered: 1, unknownTime: 0, missingIds: 0, noPriorSuccess: 0 },
  ]);
});
