import { DatabaseSync } from "node:sqlite";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname, resolve } from "node:path";

let opened: { path: string; connection: DatabaseSync } | undefined;

export function database() {
  const path =
    process.env.LUMINAFLOW_OPERATIONS_DB ||
    (process.env.NODE_TEST_CONTEXT ? ":memory:" : resolve(".luminaflow", "operations.sqlite"));
  if (opened?.path === path) return opened.connection;
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    closeSync(openSync(path, "a", 0o600));
  }
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA busy_timeout=5000;
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS usage_senders (source TEXT PRIMARY KEY, through INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS usage_pending_jobs (job TEXT NOT NULL,body TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS pending_job_key ON usage_pending_jobs(job);
      CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY, at INTEGER NOT NULL, route TEXT NOT NULL, visitor TEXT,
        status INTEGER, duration_ms INTEGER, project TEXT, team TEXT
      );
      CREATE INDEX IF NOT EXISTS requests_at ON requests(at);
      CREATE TABLE IF NOT EXISTS calls (
        id TEXT PRIMARY KEY, request_id TEXT NOT NULL, at INTEGER NOT NULL,
        provider TEXT NOT NULL, model TEXT NOT NULL, kind TEXT NOT NULL,
        payer TEXT NOT NULL, state TEXT NOT NULL, job TEXT,
        input_tokens INTEGER, output_tokens INTEGER, images INTEGER, seconds REAL,
        feature TEXT
      );
      CREATE INDEX IF NOT EXISTS requests_project ON requests(visitor,team,project);
      CREATE TABLE IF NOT EXISTS call_success_times (
        call_id TEXT PRIMARY KEY, at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS calls_at ON calls(at);
      CREATE INDEX IF NOT EXISTS calls_request ON calls(request_id);
      CREATE INDEX IF NOT EXISTS calls_job ON calls(job);
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY, at INTEGER NOT NULL, visitor TEXT NOT NULL,
        name TEXT NOT NULL, feature TEXT, team TEXT, project TEXT
      );
      CREATE INDEX IF NOT EXISTS events_at ON events(at);
      CREATE INDEX IF NOT EXISTS events_project ON events(visitor,project,name);
      CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, first_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS rates (
        provider TEXT NOT NULL, model TEXT NOT NULL, since TEXT NOT NULL,
        currency TEXT NOT NULL, unit TEXT NOT NULL, price REAL NOT NULL, output_price REAL NOT NULL,
        PRIMARY KEY(provider,model,since)
      );
      CREATE TABLE IF NOT EXISTS bill_lines (
        provider TEXT NOT NULL, line_id TEXT NOT NULL, day TEXT NOT NULL,
        model TEXT NOT NULL, currency TEXT NOT NULL, micros INTEGER NOT NULL,
        PRIMARY KEY(provider,line_id)
      );
      CREATE INDEX IF NOT EXISTS bills_day ON bill_lines(day);
      CREATE TABLE IF NOT EXISTS ops_customers (
        customer TEXT PRIMARY KEY, followup TEXT NOT NULL DEFAULT '待跟进', due TEXT,
        updated INTEGER, revision INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS ops_workspaces (
        ref TEXT PRIMARY KEY, visitor TEXT NOT NULL, team TEXT NOT NULL, customer TEXT,
        revision INTEGER NOT NULL DEFAULT 0, UNIQUE(visitor,team)
      );
      CREATE TABLE IF NOT EXISTS ops_budgets (
        month TEXT NOT NULL, currency TEXT NOT NULL, micros INTEGER NOT NULL,
        warning INTEGER NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(month,currency)
      );
      CREATE INDEX IF NOT EXISTS requests_workspace ON requests(visitor,team,at);
      CREATE TABLE IF NOT EXISTS commerce_events (
        source TEXT NOT NULL, event_id TEXT NOT NULL, customer TEXT NOT NULL, type TEXT NOT NULL,
        day TEXT NOT NULL, currency TEXT NOT NULL, micros INTEGER NOT NULL, payment_id TEXT NOT NULL,
        subscription_id TEXT NOT NULL, due_day TEXT NOT NULL, next_due TEXT NOT NULL,
        PRIMARY KEY(source,event_id)
      );
      CREATE INDEX IF NOT EXISTS commerce_day ON commerce_events(day);
      CREATE INDEX IF NOT EXISTS commerce_currency_day ON commerce_events(currency,day DESC);
      CREATE INDEX IF NOT EXISTS commerce_refunds ON commerce_events(source,payment_id) WHERE type='refund';
      CREATE INDEX IF NOT EXISTS commerce_subscription ON commerce_events(source,subscription_id,day) WHERE subscription_id!='';
      CREATE TABLE IF NOT EXISTS admin_account (
        id INTEGER PRIMARY KEY CHECK(id=1), email TEXT NOT NULL, salt BLOB NOT NULL, password_hash BLOB NOT NULL
      );
      CREATE TABLE IF NOT EXISTS admin_sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS login_attempts (at INTEGER NOT NULL);
    `);
  } catch (error) {
    db.close();
    throw error;
  }
  opened?.connection.close();
  opened = { path, connection: db };
  return db;
}

export function atomic<T>(work: (db: DatabaseSync) => T) {
  const db = database();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work(db);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
