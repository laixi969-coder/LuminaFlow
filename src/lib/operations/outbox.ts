import { DatabaseSync } from "node:sqlite";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { ledgerFetch } from "../../../shared/ledger-client";
import type { UsageEvent } from "../../../shared/usage";

let store: { path: string; db: DatabaseSync; source: string } | undefined;
function queue() {
  const path =
    process.env.LUMINAFLOW_USAGE_OUTBOX ||
    (process.env.NODE_TEST_CONTEXT ? ":memory:" : resolve(".luminaflow", "usage-outbox.sqlite"));
  if (store?.path === path) return store;
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    closeSync(openSync(path, "a", 0o600));
  }
  const db = new DatabaseSync(path);
  try {
    db.exec(
      "PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS sender(id INTEGER PRIMARY KEY,source TEXT NOT NULL); CREATE TABLE IF NOT EXISTS outgoing(seq INTEGER PRIMARY KEY AUTOINCREMENT,body TEXT NOT NULL)",
    );
    db.prepare("INSERT OR IGNORE INTO sender VALUES(1,?)").run(randomUUID());
    const source = String(db.prepare("SELECT source FROM sender WHERE id=1").get()!.source);
    store?.db.close();
    store = { path, db, source };
    return store;
  } catch (e) {
    db.close();
    throw e;
  }
}

let draining: Promise<void> | undefined,
  timer: NodeJS.Timeout | undefined,
  lastWarning = 0;
function warn() {
  if (Date.now() - lastWarning > 60000) {
    lastWarning = Date.now();
    console.error("用量队列不可用或尚未送达账本，请检查产品磁盘、账本地址和服务凭证。");
  }
}
async function deliver() {
  const { db, source } = queue();
  while (true) {
    const rows = db.prepare("SELECT seq,body FROM outgoing ORDER BY seq LIMIT 100").all();
    if (!rows.length) return;
    const response = await ledgerFetch("usage", process.env.LUMINAFLOW_PRODUCT_KEY, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        source,
        first: rows[0].seq,
        events: rows.map((r) => JSON.parse(String(r.body))),
      }),
    });
    if (!response.ok) throw new Error("用量传输失败");
    const last = Number(rows[rows.length - 1].seq),
      ack = await response.json();
    if (ack.source !== source || !Number.isSafeInteger(ack.through) || ack.through < last)
      throw new Error("账本尚未确认本批用量");
    db.prepare("DELETE FROM outgoing WHERE seq<=?").run(last);
  }
}
export function flushUsage() {
  if (!draining)
    draining = deliver()
      .catch(warn)
      .finally(() => {
        draining = undefined;
      });
  return draining;
}
export function startDelivery() {
  if (timer) return;
  timer = setInterval(() => {
    void flushUsage();
  }, 3000);
  timer.unref();
  void flushUsage();
}
export const usage = {
  enqueue(event: UsageEvent) {
    // A local disk fault must never cause an already-paid generation to be retried.
    try {
      queue().db.prepare("INSERT INTO outgoing(body) VALUES(?)").run(JSON.stringify(event));
    } catch {
      warn();
    }
  },
  async workspace(visitor: string, team: string) {
    const response = await ledgerFetch("workspace", process.env.LUMINAFLOW_PRODUCT_KEY, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ visitor, team }),
    });
    if (!response.ok) throw new Error("账本不可用");
    return String((await response.json()).ref);
  },
};
