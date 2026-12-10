import type { ReactNode } from "react";
export type Cell = string | number | null;
export type Row = Record<string, Cell>;
export const total = (rows: Row[], field: string) => rows.reduce((n, r) => n + Number(r[field] ?? 0), 0);
export const money = (v: Cell | undefined) =>
  v == null ? "—" : Number(v).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
export const fmt = (v: Cell) =>
  v === null ? "—" : typeof v === "number" ? v.toLocaleString("zh-CN", { maximumFractionDigits: 3 }) : v;
export const ratio = (x: Cell, y: Cell) =>
  Number(y) ? ((100 * Number(x)) / Number(y)).toFixed(1) + "%" : "—";
export function Table({ head, rows }: { head: string[]; rows: Cell[][] }) {
  return rows.length ? (
    <div className="ops-scroll">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{fmt(c)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="ops-empty">所选范围内暂无记录。</p>
  );
}
export function Bars({
  rows,
  amount = false,
  percent = false,
}: {
  rows: [string, number][];
  amount?: boolean;
  percent?: boolean;
}) {
  const max = percent ? 100 : Math.max(0, ...rows.map((r) => r[1]));
  return rows.length ? (
    <div className="ops-bars">
      {rows.slice(0, 10).map(([label, n]) => (
        <div key={label}>
          <span>{label}</span>
          <i>
            <b style={{ width: (max ? (100 * n) / max : 0) + "%" }} />
          </i>
          <strong>{percent ? n.toFixed(1) + "%" : amount ? money(n) : fmt(n)}</strong>
        </div>
      ))}
    </div>
  ) : (
    <p className="ops-empty">暂无可排名的数据。</p>
  );
}
export function Trend({ rows, field, label }: { rows: Row[]; field: string; label: string }) {
  const max = Math.max(0, ...rows.map((r) => Number(r[field] || 0)));
  return (
    <>
      <div className="ops-trend" role="img" aria-label={label + "，峰值 " + max}>
        {rows.map((r) => (
          <div key={String(r.day)} title={r.day + " · " + fmt(r[field])}>
            <i style={{ height: (max ? (100 * Number(r[field] || 0)) / max : 0) + "%" }} />
          </div>
        ))}
      </div>
      <div className="ops-axis">
        <span>{rows[0]?.day}</span>
        <span>
          {label} · 峰值 {fmt(max)}
        </span>
        <span>{rows.at(-1)?.day}</span>
      </div>
    </>
  );
}
export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ops-card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
export function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}
