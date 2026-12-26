"use client";

import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import { artworkPdf, printLayout, proofPpi, type Paper, type PrintPage } from "@/lib/artwork/print";
import { saveBlob } from "@/lib/download";

const mm = (v: number) => Number(v.toFixed(1));

export function PrintProof({
  pages,
  name,
  close,
  downloaded,
}: {
  pages: PrintPage[];
  name: string;
  close: () => void;
  downloaded: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [paper, setPaper] = useState<Paper>("A4");
  const [margin, setMargin] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const settings = { paper, margin };
  const sheets = pages.map((page) => printLayout(page, settings));
  const low = sheets.filter((s) => s.sourcePpi < proofPpi).length;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  async function download() {
    setBusy(true);
    setError("");
    try {
      const file = await artworkPdf(pages, settings);
      if (!dialog.current?.open) return;
      saveBlob(file, name + ".pdf");
      downloaded();
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "PDF 生成失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label="PDF 印前预检"
      onCancel={close}
      className="m-auto max-h-[90dvh] w-[min(95vw,580px)] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] p-0 text-sm text-[var(--ink-1)] backdrop:bg-black/70"
    >
      <div className="flex max-h-[89dvh] flex-col gap-3 p-4 sm:gap-4 sm:p-5">
        <header className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">PDF 印前预检 · {pages.length} 页</h2>
          <button aria-label="关闭印前预检" onClick={close}>
            <X size={18} />
          </button>
        </header>
        <fieldset disabled={busy} className="flex flex-wrap gap-3">
          <label className="min-w-32 flex-1">
            纸张
            <select
              className="studio-field mt-1"
              value={paper}
              onChange={(e) => setPaper(e.target.value as Paper)}
            >
              <option value="A4">A4</option>
              <option value="A3">A3</option>
              <option value="native">按画面像素 · {proofPpi} ppi</option>
            </select>
          </label>
          <label className="w-28">
            最小边距
            <select
              className="studio-field mt-1"
              disabled={paper === "native"}
              value={paper === "native" ? 0 : margin}
              onChange={(e) => setMargin(Number(e.target.value))}
            >
              {[0, 5, 10, 15].map((n) => (
                <option value={n} key={n}>
                  {n} mm
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        <p className="text-xs leading-5 text-[var(--ink-2)]">
          逐页匹配横竖向，整图居中。透明区铺白，文字随图合成。RGB 校样不含出血和 CMYK 分色。
        </p>
        <ol className="min-h-16 divide-y divide-[var(--border)] overflow-y-auto">
          {sheets.map((s, i) => (
            <li key={i} className="flex items-center gap-3 py-2 sm:py-3">
              <div className="grid size-20 shrink-0 place-items-center bg-[var(--panel-2)]">
                <div
                  className="relative bg-white shadow"
                  style={{ width: (72 * s.w) / Math.max(s.w, s.h), height: (72 * s.h) / Math.max(s.w, s.h) }}
                >
                  <img
                    className="absolute"
                    src={pages[i].thumbnail}
                    alt=""
                    style={{
                      left: (100 * s.x) / s.w + "%",
                      top: (100 * s.y) / s.h + "%",
                      width: (100 * s.imageW) / s.w + "%",
                      height: (100 * s.imageH) / s.h + "%",
                    }}
                  />
                </div>
              </div>
              <div className="min-w-0 space-y-1 text-xs text-[var(--ink-2)]">
                <p className="break-words text-sm font-medium text-[var(--ink-1)]">
                  {i + 1} · {pages[i].name}
                </p>
                <p>
                  纸张 {mm(s.w)} × {mm(s.h)} mm · 画面 {mm(s.imageW)} × {mm(s.imageH)} mm
                </p>
                <p className={s.sourcePpi < proofPpi ? "text-[var(--warn)]" : ""}>
                  {pages[i].width} × {pages[i].height} px · {Math.round(s.ppi)} ppi
                  {s.sourcePpi < s.ppi && " · 放大后底图约 " + Math.round(s.sourcePpi) + " ppi"}
                </p>
              </div>
            </li>
          ))}
        </ol>
        {!!low && (
          <p role="status" className="text-xs leading-5 text-[var(--warn)]">
            {low} 页低于 {proofPpi} ppi 参考值。近看可能模糊，可减小印刷尺寸或换用更高清的底图。
          </p>
        )}
        {error && (
          <p role="alert" className="text-[var(--down)]">
            {error}
          </p>
        )}
        <button
          disabled={busy}
          className="lf-btn-primary flex min-h-11 items-center justify-center gap-2 rounded-lg"
          onClick={download}
        >
          <Download size={16} />
          {busy ? "正在生成…" : "下载 PDF"}
        </button>
      </div>
    </dialog>
  );
}
