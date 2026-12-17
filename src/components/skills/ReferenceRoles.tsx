"use client";
import { useRef, useState } from "react";
import { roles, type InputImage } from "@/lib/skills/references";
import { readReferenceFile } from "@/lib/skills/referenceStyle";
import { useStudioStore } from "@/store/useStudioStore";
export function ReferenceRoles({
  images,
  onChange,
  limit,
  review,
  firstDraft,
}: {
  review?: boolean;
  firstDraft?: boolean;
  images: InputImage[];
  onChange: (items: InputImage[]) => void;
  limit: number;
}) {
  const file = useRef<HTMLInputElement>(null),
    [busy, setBusy] = useState(false);
  const { assets, products, pushToast } = useStudioStore();
  const options = [
    ...products
      .filter((p) => !p.deleted && p.imageUrl)
      .map((p) => ({ name: p.name, url: p.imageUrl!, productId: p.id })),
    ...assets.filter((a) => !a.deleted && (a.type === "image" || a.type === "character")),
  ].filter((a) => !images.some((i) => i.url === a.url));
  function add(img: InputImage) {
    onChange([
      ...images,
      {
        name: img.name,
        url: img.url,
        productId: img.productId,
        role: review && (firstDraft || images.length > 0) ? "待审稿" : roles[images.length],
      },
    ]);
  }
  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <strong>参考图分工</strong>
        <span className={images.length > limit ? "text-[var(--warn)]" : "text-[var(--ink-3)]"}>
          当前上限 {limit} 张{images.length > limit ? " · 超出时不会发送" : ""}
        </span>
      </div>
      {images.map((img, i) => (
        <div key={i} className="flex items-center gap-2">
          <img src={img.url} alt="" className="size-10 rounded object-cover" />
          <span className="min-w-0 flex-1 truncate">
            图{i + 1} · {img.name}
          </span>
          <select
            className="studio-field max-w-32"
            aria-label={"图" + (i + 1) + "用途"}
            value={img.role || roles[0]}
            onChange={(e) =>
              onChange(images.map((v, j) => (i === j ? { ...v, role: roles[e.target.selectedIndex] } : v)))
            }
          >
            {roles.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <button type="button" disabled={busy} onClick={() => onChange(images.filter((_, j) => j !== i))}>
            移除
          </button>
        </div>
      ))}
      {images.length < 4 && (
        <div className="flex gap-2">
          <select
            className="studio-field min-w-0 flex-1"
            aria-label="增加参考素材"
            disabled={busy}
            value=""
            onChange={(e) => add(options[Number(e.target.value)])}
          >
            <option disabled value="">
              从商品或素材库添加
            </option>
            {options.map((o, i) => (
              <option value={i} key={i}>
                {o.name}
              </option>
            ))}
          </select>
          <input
            hidden
            ref={file}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setBusy(true);
              try {
                add({ name: f.name, url: await readReferenceFile(f) });
              } catch {
                pushToast("无法读取参考图", "error");
              } finally {
                setBusy(false);
              }
            }}
          />
          <button
            type="button"
            className="studio-secondary"
            disabled={busy}
            onClick={() => file.current?.click()}
          >
            {busy ? "读取中…" : "上传参考图"}
          </button>
        </div>
      )}
    </div>
  );
}
