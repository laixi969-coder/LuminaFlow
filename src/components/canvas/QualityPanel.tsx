"use client";
import { useState } from "react";
import type { CanvasProject } from "@/types/studio";
import {
  axes,
  grade,
  qualityCheck,
  validateOutcome,
  validateReview,
  type QualityReport,
} from "@/lib/director/quality";
import { PackageProof } from "./PackageProof";
import { editPlan } from "@/lib/director/run";
import { journey } from "@/lib/operations/activity";
import { useStudioStore } from "@/store/useStudioStore";

type Props = { p: CanvasProject; check: ReturnType<typeof qualityCheck>; busy: boolean };
export function QualityPanel({ p, check: q, busy }: Props) {
  const d = p.director!,
    edition = d.edition ?? 1;
  const [scores, setScores] = useState(q.current?.scores ?? axes.map(() => 0));
  const [reviewer, name] = useState(q.current?.reviewer ?? "");
  const [note, comment] = useState(q.current?.note ?? "");
  const [evidence, setEvidence] = useState(d.facts?.verified ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [gray, setGray] = useState(false);
  const [stats, record] = useState({ channel: "", impressions: "", clicks: "", orders: "", lessons: "" });
  const verifyCurrent = () => {
    const current = useStudioStore.getState().projects.find((item) => item.id === p.id && !item.deleted);
    if (!current || current.director !== p.director || qualityCheck(current).stamp !== q.stamp)
      throw Error("作品已变化，请重新核对");
  };
  function decide(decision: QualityReport["decision"]) {
    try {
      verifyCurrent();
      const report = {
        stamp: q.stamp,
        edition,
        reviewer: reviewer.trim(),
        at: new Date().toISOString(),
        decision,
        scores,
        note: note.trim(),
      };
      validateReview(report);
      if (decision === "accept" && (q.errors.length || !confirmed))
        throw Error("请处理阻断项并确认商品、授权与文件");
      editPlan(p.id, { qualityReports: [...(d.qualityReports ?? []), report] });
      if (d.mode === "live") journey(p, decision);
      setError("");
      setConfirmed(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function saveOutcome() {
    try {
      verifyCurrent();
      const { channel, impressions, clicks, orders, lessons } = stats;
      if (!impressions || !clicks || !orders) throw Error("请填写完整数据");
      const result = {
        edition,
        stamp: q.stamp,
        channel: channel.trim(),
        impressions: Number(impressions),
        clicks: Number(clicks),
        orders: Number(orders),
        lessons: lessons.trim(),
      };
      validateOutcome(result);
      editPlan(p.id, { outcomes: [...(d.outcomes ?? []), result] });
      record({ channel: "", impressions: "", clicks: "", orders: "", lessons: "" });
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const proofs = p.nodes.filter(
    (n) =>
      n.data.outputMediaType === "image" &&
      n.data.outputUrl &&
      d.steps.some((s) => s.id === n.id && s.deliver && (s.action === "layout" || s.action === "image")),
  );
  const product = p.nodes.find((n) => n.data.nodeType === "upload" && n.data.referenceRole === "商品外观")
    ?.data.outputUrl;
  const reviews = d.steps
    .filter((s) => s.action === "check" && proofs.some((n) => n.id === s.inputs[0]))
    .map((s) => p.nodes.find((n) => n.id === s.id)?.data)
    .filter((v) => v?.content);
  return (
    <section className="my-3 space-y-2 rounded-xl border border-[var(--border)] p-3 text-xs leading-relaxed">
      {q.errors.map((e) => (
        <p key={e} className="text-[var(--warn)]">
          需修正 · {e}
        </p>
      ))}
      {q.warnings.map((e) => (
        <p key={e}>请复核 · {e}</p>
      ))}
      <details>
        <summary className="cursor-pointer">核对或补充卖点来源</summary>
        <textarea
          className="studio-field mt-2"
          value={evidence}
          aria-label="卖点资料来源"
          placeholder="每行填写卖点｜资料来源"
          maxLength={2000}
          onChange={(e) => setEvidence(e.target.value)}
        />
        <button
          className="studio-secondary"
          type="button"
          disabled={busy || evidence === (d.facts?.verified ?? "")}
          onClick={() => {
            try {
              verifyCurrent();
              if (evidence.split("\n").some((line) => line.trim() && !/^[^｜|]+[｜|].+/.test(line.trim())))
                throw Error("每条卖点需要同时填写资料来源");
              editPlan(p.id, {
                facts: { pending: "", forbidden: "", audience: "", ...d.facts, verified: evidence },
              });
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          保存来源并重新核对
        </button>
      </details>
      {product && proofs.length > 0 && <PackageProof original={product} outputs={proofs} />}
      {d.mode === "live" && reviews.length > 0 && (
        <details>
          <summary className="cursor-pointer">查看逐图评审依据</summary>
          {reviews.map((r, i) => (
            <div key={i} className="mt-2 break-words">
              <strong>{r?.label}</strong>
              <p className="whitespace-pre-wrap text-[var(--ink-2)]">{r?.content}</p>
            </div>
          ))}
        </details>
      )}
      <details open={d.mode === "live" && !q.approved}>
        <summary className="cursor-pointer font-semibold">
          人工验收 ·{" "}
          {q.current
            ? (q.current.decision === "reject" ? "已退回" : q.approved ? "已通过" : "需复核") +
              " " +
              grade(q.current.scores) +
              " / 100 · " +
              q.current.reviewer
            : "待核对"}
        </summary>
        <fieldset disabled={busy} className="mt-3 grid min-w-0 gap-2">
          <p className="whitespace-pre-line break-words">
            {[
              d.productName,
              d.productKey,
              d.price && "¥" + d.price,
              d.facts?.verified && "依据 " + d.facts.verified,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {proofs.length > 0 && (
            <>
              <label>
                <input type="checkbox" checked={gray} onChange={(e) => setGray(e.target.checked)} />{" "}
                灰度查看缩略图
              </label>
              <div className="flex gap-3 overflow-x-auto">
                {proofs.map((n) => {
                  const review = n.data.artwork?.layout.review;
                  return (
                    <figure key={n.id} className="w-[168px] shrink-0">
                      <img
                        className={gray ? "w-full grayscale" : "w-full"}
                        src={n.data.outputUrl}
                        alt={n.data.label}
                      />
                      <figcaption>
                        <p>{n.data.label}</p>
                        {review &&
                          [
                            review.placement,
                            review.minContrast != null && "对比度 " + review.minContrast.toFixed(1),
                            review.thumbnailTitlePx != null &&
                              "标题 " + review.thumbnailTitlePx.toFixed(1) + "px",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </>
          )}
          <p>逐项给 1–5 分。商品与事实必须完全核实，权重仅用于复盘。</p>
          {axes.map(([title, weight, hint], i) => (
            <label key={title} className="flex items-center justify-between gap-2">
              <span>
                {title} · {weight}%<small className="block text-[var(--ink-2)]">{hint}</small>
              </span>
              <select
                aria-label={title}
                className="rounded bg-[var(--panel-2)] p-2"
                value={scores[i]}
                onChange={(e) => setScores(scores.map((v, k) => (k === i ? Number(e.target.value) : v)))}
              >
                {[0, 1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n || "待评"}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <input
            className="studio-field"
            placeholder="复核人"
            aria-label="复核人"
            maxLength={50}
            value={reviewer}
            onChange={(e) => name(e.target.value)}
          />
          <textarea
            className="studio-field"
            placeholder="记录原图、资料来源、抽查位置与结论或退回原因"
            aria-label="复核意见"
            maxLength={800}
            value={note}
            onChange={(e) => comment(e.target.value)}
          />
          <label>
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{" "}
            已核对商品、金额、必需文案、品牌禁忌和素材授权，已逐件查看成品
          </label>
          <div className="flex items-center gap-3">
            <button type="button" className="studio-secondary" onClick={() => decide("reject")}>
              退回修改
            </button>
            <button
              type="button"
              className="studio-secondary"
              disabled={!!q.errors.length || !confirmed}
              onClick={() => decide("accept")}
            >
              确认通过{scores.every(Boolean) ? " · " + grade(scores) + " 分" : ""}
            </button>
          </div>
        </fieldset>
      </details>
      {!!d.qualityReports?.length && (
        <details>
          <summary>验收历史（{d.qualityReports.length}）</summary>
          {d.qualityReports.map((r, i) => (
            <p key={i} className="break-words">
              V{r.edition} · {r.reviewer} · {r.decision === "accept" ? "通过" : "退回"} · {grade(r.scores)} 分
              · {r.note}
            </p>
          ))}
        </details>
      )}
      {d.mode === "live" && q.approved && (
        <details>
          <summary>渠道效果与下次建议</summary>
          {p.brandKitId && (
            <p className="my-2 text-[var(--ink-2)]">
              每条填一个渠道。下次同品牌在该渠道创作时可沿用本版建议，首页可取消。建议中请省去活动金额。
            </p>
          )}
          {d.outcomes?.map((r, i) => (
            <p key={i}>
              V{r.edition} · {r.channel} · 曝光 {r.impressions} · 点击 {r.clicks} · 成交 {r.orders} · 点击率{" "}
              {r.impressions ? ((100 * r.clicks) / r.impressions).toFixed(2) + "%" : "—"} · 点击成交率{" "}
              {r.clicks ? ((100 * r.orders) / r.clicks).toFixed(2) + "%" : "—"} · {r.lessons}
            </p>
          ))}
          <fieldset disabled={busy} className="mt-2 grid grid-cols-2 gap-2">
            {(["channel", "impressions", "clicks", "orders", "lessons"] as const).map((k, i) => (
              <input
                key={k}
                className="studio-field"
                type={i > 0 && i < 4 ? "number" : "text"}
                value={stats[k]}
                placeholder={["渠道，如小红书", "曝光", "点击", "成交", "下次沿用建议"][i]}
                maxLength={k === "channel" ? 80 : 400}
                onChange={(e) => record({ ...stats, [k]: e.target.value })}
              />
            ))}
            <button className="studio-secondary" onClick={saveOutcome}>
              保存本地记录
            </button>
          </fieldset>
        </details>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
