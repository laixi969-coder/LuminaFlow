"use client";
import { useEffect, useState } from "react";
import type { StudioNode } from "@/types/studio";
import { packageDetail } from "@/lib/director/quality";

type Detail = Awaited<ReturnType<typeof packageDetail>>;

// Decode the selected pair only when requested. This uses the same local
// pixels as SKU review and never submits a model request.
export function PackageProof({ original, outputs }: { original: string; outputs: StudioNode[] }) {
  const [open, setOpen] = useState(false);
  const [id, select] = useState("");
  const proof = outputs.find((n) => n.id === id) ?? outputs[0];
  const [pair, setPair] = useState<Detail[]>();
  const [error, fail] = useState("");
  const layout = proof?.data.artwork?.layout;
  const url = proof?.data.outputUrl;
  useEffect(() => {
    if (!open || !url) return;
    let disposed = false;
    setPair(undefined);
    fail("");
    Promise.all([packageDetail(original), packageDetail(url, layout?.frame ?? layout?.replacementFrame)])
      .then((images) => {
        if (!disposed) setPair(images);
      })
      .catch((e) => {
        if (!disposed) fail(e.message);
      });
    return () => {
      disposed = true;
    };
  }, [open, original, layout, url]);
  if (!url) return null;
  return (
    <details className="min-w-0" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">商品原图与成稿对照</summary>
      {outputs.length > 1 && (
        <select
          className="studio-field mt-2"
          aria-label="切换对照稿"
          value={proof.id}
          onChange={(e) => {
            setPair(undefined);
            select(e.target.value);
          }}
        >
          {outputs.map((n) => (
            <option key={n.id} value={n.id}>
              {n.data.label} · {n.data.aspectRatio}
            </option>
          ))}
        </select>
      )}
      <p className="my-2 text-[var(--ink-2)]">
        先看全图，再核对轮廓、标志、规格和颜色。两图分别取前景，背景复杂时展示上中下三处纹理，请对照全图确认位置。
      </p>
      {error ? (
        <p role="alert">{error}</p>
      ) : !pair ? (
        <p role="status">正在读取两张图片…</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {pair.map(({ image, evidence }, i) => {
            const name = i ? "本版成稿" : "商品原图";
            return (
              <figure key={name} className="space-y-1">
                <figcaption>{name}</figcaption>
                <img
                  className="h-32 w-full object-contain bg-[var(--panel-2)]"
                  src={i ? url : original}
                  alt={name}
                />
                <img className="w-full" src={image} alt={name + "局部"} />
                <p className="text-[var(--ink-2)]">{evidence}</p>
              </figure>
            );
          })}
        </div>
      )}
    </details>
  );
}
