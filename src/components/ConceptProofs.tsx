"use client";
import { useEffect, useRef, useState } from "react";
import type { BrandKit } from "@/types/studio";
import { posterSample } from "@/lib/director/files";
import { creativeDirections, initialTitle, type DirectorPlan } from "@/lib/director/plan";
import { posterDesign, readOffer } from "@/lib/director/commerce";
import { imageOrders } from "@/lib/director/brief";
import { composite, loadImage, newCanvas, type PosterReview } from "@/lib/artwork/layout";
import { posterArtwork } from "@/lib/artwork/poster";

type Proof = { image: string; review: PosterReview };

export function ConceptProofs({
  request,
  url,
  brand,
  choice,
  onChoose,
}: {
  request: string;
  url?: string;
  brand: BrandKit | null;
  choice: DirectorPlan["choice"];
  onChoose: (id: DirectorPlan["choice"]) => void;
}) {
  const [proofs, set] = useState<Proof[]>([]);
  const [gray, setGray] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const enlarged = proofs[index];
  const direction = creativeDirections[index];
  const selected = creativeDirections.find((d) => d.id === choice);
  const [issue, fail] = useState("");
  useEffect(() => {
    let cancelled = false;
    dialog.current?.close();
    set([]);
    fail("");
    async function render() {
      const im = url ? await loadImage(url) : undefined;
      const orders = imageOrders(request);
      const first = orders.find((o) => o.skill === "poster-production") ?? orders[0];
      const ratio = first?.ratio ?? "3:4";
      const [w, h] = ratio.split(":").map(Number);
      const canvas = newCanvas(
        first?.width ?? Math.round((1440 * w) / Math.max(w, h)),
        first?.height ?? Math.round((1440 * h) / Math.max(w, h)),
      );
      const title = initialTitle(request);
      const price = readOffer(request).display;
      const design = posterDesign(request, brand);
      const results: Proof[] = [];
      for (const { variant } of creativeDirections) {
        if (cancelled) return;
        const brief = { title, price, design: { ...design, variant } };
        const source = posterSample(canvas, brief, ratio, url, im);
        const { base, layout } = await posterArtwork(
          await loadImage(source),
          title,
          price ? "¥" + price : "",
          false,
          brief.design,
        );
        results.push({
          image: composite(base, layout.layers).toDataURL("image/jpeg", 0.92),
          review: layout.review!,
        });
      }
      if (!cancelled) set(results);
    }
    const timer = setTimeout(
      () =>
        void render().catch((e) => {
          if (!cancelled) fail(e.message);
        }),
      250,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [request, url, brand]);
  return (
    <section className="space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>比稿构图样张 · 本地排样，不消耗媒体积分{url ? "" : " · 色块代表示意商品"}</p>
        <div className="flex items-center gap-4">
          <button
            type="button"
            disabled={!proofs.length}
            className="underline underline-offset-4 disabled:opacity-50"
            onClick={() => {
              setIndex(
                Math.max(
                  0,
                  creativeDirections.findIndex((d) => d.id === choice),
                ),
              );
              dialog.current?.showModal();
            }}
          >
            放大看样
          </button>
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={gray} onChange={(e) => setGray(e.target.checked)} />
            灰度对照
          </label>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2" aria-busy={!proofs.length && !issue}>
        {creativeDirections.map(({ id, label }, i) => {
          const proof = proofs[i];
          return (
            <button
              key={id}
              type="button"
              aria-pressed={choice === id}
              onClick={() => onChoose(id)}
              className="rounded-lg border border-[var(--border)] p-1.5 aria-pressed:border-[var(--accent)]"
            >
              {proof && (
                <img
                  src={proof.image}
                  className={"mx-auto mb-2 max-h-48 object-contain" + (gray ? " grayscale" : "")}
                  alt={label + "样张"}
                />
              )}
              {id} · {label}
            </button>
          );
        })}
      </div>
      {issue && <p role="alert">无法排样 · {issue}</p>}
      {selected && <p className="leading-relaxed">{selected.action}</p>}
      {proofs.map(
        ({ review }, i) =>
          review.warnings.length > 0 && (
            <details key={i} className="leading-relaxed text-[var(--ink-2)]">
              <summary className="cursor-pointer">
                {creativeDirections[i].id} 案请复核 · {review.warnings[0]}
              </summary>
              {review.warnings.slice(1).map((w) => (
                <p key={w}>{w}</p>
              ))}
              <p>以上按本地样张测量，成稿将按实际底图重新检查。</p>
            </details>
          ),
      )}
      <button type="button" className="underline" onClick={() => onChoose(undefined)}>
        {choice ? "取消指定，交给模型择优" : "自动择优 · 本地预演默认 A"}
      </button>
      <dialog
        ref={dialog}
        aria-label="放大看样"
        className="m-auto max-h-[94dvh] w-[min(94vw,800px)] overflow-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-4 text-[var(--ink-1)] backdrop:bg-black/75"
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            setIndex(
              (index + (e.key === "ArrowRight" ? 1 : -1) + creativeDirections.length) %
                creativeDirections.length,
            );
          }
        }}
      >
        {enlarged && (
          <>
            <div className="mb-3 flex items-center justify-between">
              <strong className="text-sm">本地构图样张</strong>
              <button type="button" onClick={() => dialog.current?.close()} className="studio-secondary">
                关闭
              </button>
            </div>
            <img
              src={enlarged.image}
              alt={direction.label + "大图"}
              className={"mx-auto w-full max-h-[52dvh] object-contain" + (gray ? " grayscale" : "")}
            />
            <div className="my-3 grid grid-cols-3 gap-2">
              {creativeDirections.map((d, i) => (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={i === index}
                  className="min-h-10 rounded-md border border-[var(--border)] aria-pressed:border-[var(--accent)] aria-pressed:text-[var(--accent)]"
                  onClick={() => setIndex(i)}
                >
                  {d.id} · {d.label}
                </button>
              ))}
            </div>
            <div className="space-y-1 leading-relaxed" aria-live="polite">
              <p>{direction.action}</p>
              <p className="text-[var(--ink-2)]">
                {enlarged.review.placement}
                {enlarged.review.thumbnailTitlePx != null &&
                  " · 缩至 168px 宽时标题约 " + enlarged.review.thumbnailTitlePx + "px"}
              </p>
              {enlarged.review.warnings.map((message) => (
                <p className="text-[var(--warn)]" key={message}>
                  {message}
                </p>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
              <button type="button" className="studio-secondary" onClick={() => setGray(!gray)}>
                {gray ? "恢复彩色" : "查看灰度"}
              </button>
              <button
                type="button"
                className="lf-btn-primary rounded-lg px-4 py-2"
                onClick={() => {
                  onChoose(direction.id);
                  dialog.current?.close();
                }}
              >
                采用 {direction.id} 案
              </button>
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}
