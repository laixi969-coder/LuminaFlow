"use client";
import { useEffect, useState } from "react";
import type { BrandKit } from "@/types/studio";
import { initialTitle, type DirectorPlan } from "@/lib/director/plan";
import { posterDesign, readOffer } from "@/lib/director/commerce";
import { imageOrders } from "@/lib/director/brief";
import { composite, loadImage, newCanvas } from "@/lib/artwork/layout";
import { posterArtwork } from "@/lib/artwork/poster";

const themes = [
  ["A", "商品识别", "product"],
  ["B", "情绪场景", "emotion"],
  ["C", "品牌识别", "brand"],
] as const;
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
  const [proofs, set] = useState<string[]>([]);
  const [issue, fail] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function render() {
      const im = url && (await loadImage(url));
      const [w, h] = (imageOrders(request)[0]?.ratio ?? "3:4").split(":").map(Number);
      const canvas = newCanvas(
        Math.round((900 * w) / Math.max(w, h)),
        Math.round((900 * h) / Math.max(w, h)),
      );
      const ctx = canvas.getContext("2d")!;
      const { width, height } = canvas;
      const price = readOffer(request).display;
      const design = posterDesign(request, brand);
      const results: string[] = [];
      for (const [, , variant] of themes) {
        if (cancelled) return;
        ctx.fillStyle =
          variant === "emotion"
            ? "#302729"
            : variant === "brand"
              ? brand?.primaryColor || "#dbded6"
              : "#f0eee8";
        ctx.fillRect(0, 0, width, height);
        const x = variant === "brand" && w >= h ? width * 0.7 : width * 0.5;
        const y = h > w ? height * (variant === "emotion" ? 0.35 : 0.64) : height * 0.5;
        if (im) {
          const k =
            Math.min(width / im.naturalWidth, height / im.naturalHeight) *
            (variant === "product" ? 0.78 : 0.61);
          ctx.drawImage(
            im,
            x - (im.naturalWidth * k) / 2,
            y - (im.naturalHeight * k) / 2,
            im.naturalWidth * k,
            im.naturalHeight * k,
          );
        } else {
          ctx.fillStyle = variant === "emotion" ? "#c59777" : "#6d796b";
          const unit = Math.min(width, height);
          ctx.beginPath();
          ctx.roundRect(x - unit * 0.135, y - unit * 0.25, unit * 0.27, unit * 0.5, unit * 0.035);
          ctx.fill();
        }
        const { base, layout } = await posterArtwork(
          await loadImage(canvas.toDataURL()),
          initialTitle(request),
          price ? "¥" + price : "",
          false,
          { ...design, variant },
        );
        results.push(composite(base, layout.layers).toDataURL("image/jpeg", 0.86));
      }
      if (!cancelled) {
        set(results);
        fail("");
      }
    }
    const timer = setTimeout(
      () =>
        void render().catch((e) => {
          if (!cancelled) {
            fail(e.message);
            set([]);
          }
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
      <p>比稿构图样张 · 本地排样，不消耗媒体积分{url ? "" : " · 色块代表示意商品"}</p>
      <div className="grid grid-cols-3 gap-2">
        {themes.map(([id, label], i) => (
          <button
            key={id}
            type="button"
            aria-pressed={choice === id}
            onClick={() => onChoose(id)}
            className="rounded-lg border border-[var(--border)] p-1.5 aria-pressed:border-[var(--accent)]"
          >
            {proofs[i] && (
              <img src={proofs[i]} className="mx-auto mb-2 max-h-44 object-contain" alt={label + "样张"} />
            )}
            {id} · {label}
          </button>
        ))}
      </div>
      {issue && <p role="alert">无法排样 · {issue}</p>}
      <button type="button" className="underline" onClick={() => onChoose(undefined)}>
        {choice ? "取消指定，交给模型择优" : "自动择优 · 本地预演默认 A"}
      </button>
    </section>
  );
}
