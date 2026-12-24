"use client";

import { useState } from "react";
import type { Artwork } from "@/lib/artwork/layout";
import { appendVersion, previewVersion, productFields, type ProductVersion } from "@/lib/artwork/productVersions";
import { useStudioStore } from "@/store/useStudioStore";
import { flushStudioStorage } from "@/store/studioStorage";

type Draft = {
  productId: string;
  sku: string;
  title: string;
  source: string;
  replacements: Record<string, string>;
  preview?: ProductVersion;
  error?: string;
  saved?: string;
  retries: number;
};

function emptyDraft(): Draft {
  return { productId: "", sku: "", title: "", source: "", replacements: {}, retries: 0 };
}

export function ProductVersions({ projectId, template, ratio, close, showVersions }: {
  projectId: string; template: Artwork; ratio: string; close: () => void; showVersions: (ids: string[]) => void;
}) {
  const products = useStudioStore(s => s.products).filter(p => !p.deleted);
  const labels = template.layers.filter(l => l.kind === "text" && !l.hidden);
  const [layerId, setLayerId] = useState(labels.find(l => l.role === "title")?.id || labels[0]?.id || "");
  const fields = productFields(template, layerId).filter(l => !l.hidden);
  const [rows, setRows] = useState(() => Array.from({ length: 3 }, emptyDraft));
  const [busy, setBusy] = useState(false);
  const [started] = useState(() => Date.now());
  const [storageError, setStorageError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const saved = rows.filter(r => r.saved).length;

  function patch(i: number, data: Partial<Draft>) {
    setRows(prev => prev.map((r, j) => i === j ? { ...r, ...data } : r));
  }
  function edit(i: number, data: Partial<Draft>) {
    const row = rows[i];
    patch(i, { ...(("productId" in data || "sku" in data) && { replacements: {} }), ...data, error: undefined, preview: undefined,
      retries: row.retries + Number(Boolean(row.preview || row.error)) });
  }
  async function upload(i: number, file: File) {
    setBusy(true);
    try {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("请选择 PNG、JPEG 或 WebP 图片");
      const source = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("图片读取失败，请重新选择"));
        reader.readAsDataURL(file);
      });
      edit(i, { source });
    } catch (error) {
      edit(i, { error: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }
  async function processRows(mode: "preview" | "save", only?: number) {
    if (busy) return;
    setBusy(true);
    try {
      for (const [i, r] of rows.entries()) {
        if (r.saved || (only !== undefined && only !== i)) continue;
        if (mode === "save" && !r.preview) continue;
        if (mode === "preview" && (r.preview || (only === undefined && !r.sku && !r.source && !r.title))) continue;
        try {
          if (rows.some((other, j) => i !== j && r.sku.trim() && other.sku.trim() === r.sku.trim()))
            throw new Error("本批 SKU 重复，请核对");
          if (mode === "preview") {
            const catalog = products.find(p => p.id === r.productId);
            const preview = await previewVersion(template, layerId, ratio, r.sku, r.title, r.source, r.replacements, catalog?.sellingPoints);
            patch(i, { preview, error: undefined });
          } else if (r.preview) {
            const warnings = r.preview.layout.review?.warnings;
            if (warnings?.length && !window.confirm([r.sku, ...warnings, "已看过风险，仍另存此款？"].join("\n"))) continue;
            const s = useStudioStore.getState();
            const p = s.projects.find(p => p.id === projectId && !p.deleted);
            if (!p) throw new Error("目标画布已移除");
            const graph = appendVersion(p, r.preview);
            s.setProjectGraph(projectId, graph.nodes, graph.edges);
            patch(i, { saved: graph.nodes[graph.nodes.length - 1].id, error: undefined });
            try {
              await flushStudioStorage();
              setStorageError("");
            } catch {
              setStorageError("新版本暂时仅在内存中。请先导出工作区备份，再清理存储空间，勿直接刷新。");
              break;
            }
            setElapsed(Math.ceil((Date.now() - started) / 1000));
          }
        } catch (error) {
          patch(i, { error: (error as Error).message || "请更换图片重试" });
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/75 p-3">
      <section role="dialog" aria-modal="true" aria-label="同版换品" className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-[var(--border)] bg-[var(--bg)]">
        <header className="space-y-2 border-b border-[var(--border)] p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">同版换品</h2>
            <button disabled={busy} className="studio-secondary" onClick={close}>返回编辑台</button>
          </div>
          <p className="text-xs text-[var(--ink-2)]">选用商品档案或手动填入 SKU 和图片。每款独立保存主体图与可编辑版本，沿用当前画幅、调色和图层位置，不调用模型。</p>
          <label className="flex items-center gap-3 text-xs">
            <span className="shrink-0">替换文字层</span>
            <select className="studio-field" value={layerId} disabled={busy || saved > 0} onChange={e => {
              setLayerId(e.target.value);
              setRows(rows.map(r => ({ ...r, replacements: {}, preview: undefined })));
            }}>
              {labels.map((l,i) => <option key={l.id} value={l.id}>{i+1} · {l.text || "空文字层"}</option>)}
            </select>
          </label>
          {!labels.length && <p role="alert" className="text-sm text-[var(--accent)]">请先返回编辑台，添加一个可见的文字层作为标题。</p>}
          {!!fields.length && <p className="text-xs text-[var(--ink-2)]">原价签与商品专属文字默认移除。填写下方对应字段后会沿用原位置。请另行核对底图内印制的文字。</p>}
        </header>
        <div className="grid flex-1 gap-3 overflow-auto p-4 md:grid-cols-3">
          {rows.map((r, i) => (
            <fieldset disabled={busy || !!r.saved || !layerId} key={i} className="min-w-0 space-y-2 rounded-xl bg-[var(--panel-2)] p-3 text-xs">
              <div className="flex items-center justify-between">
                <span>款式 {i+1}</span>
                <span>{r.saved ? "已加入画布" : r.preview ? "待另存" : "待预览"}</span>
              </div>
              <select className="studio-field" aria-label={`款式 ${i+1} 商品`} value={r.productId} onChange={e => {
                const product = products.find(p => p.id === e.target.value);
                edit(i, { productId: product?.id || "", title: product?.name || "", sku: product?.sku || "", source: product?.imageUrl || "" });
              }}>
                <option value="">手动填写或选择商品</option>
                {products.map(p => <option value={p.id} key={p.id}>{p.sku} · {p.name}</option>)}
              </select>
              <input className="studio-field" placeholder="SKU" aria-label={`款式 ${i+1} SKU`} value={r.sku}
                onChange={e => edit(i, { productId: "", sku: e.target.value })} />
              <input className="studio-field" placeholder="标题" aria-label={`款式 ${i+1} 标题`} value={r.title}
                onChange={e => edit(i, { title: e.target.value })} />
              {fields.map(l => (
                <label key={l.id} className="block break-words">
                  原文「{l.text}」
                  <input className="studio-field" placeholder={l.role === "price" ? "本款价格，留空移除" : "本款文案，留空移除"}
                    maxLength={120} value={r.replacements[l.id] || ""}
                    onChange={e => edit(i, { replacements: { ...r.replacements, [l.id]: e.target.value } })} />
                </label>
              ))}
              <div className="flex h-40 items-center justify-center overflow-hidden rounded-lg bg-[var(--page)]">
                {r.source ? <img className="h-full w-full object-contain" src={r.preview?.preview || r.source} alt={r.preview ? "版式预览" : "主体原图"} /> : "尚未选择主体图"}
              </div>
              {r.error && <p role="alert" className="text-[var(--down)]">{r.error}</p>}
              {r.preview?.layout.review?.warnings.map(message => <p key={message} className="text-[var(--down)]">{message}</p>)}
              <div className="flex flex-wrap gap-2">
                <label className="studio-secondary cursor-pointer">
                  {r.source ? "更换图片" : "补充图片"}
                  <input type="file" accept="image/jpeg,image/webp,image/png" className="sr-only" onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void upload(i, file);
                  }}/>
                </label>
                <button className="studio-secondary" onClick={() => processRows(r.preview ? "save" : "preview", i)}>
                  {r.preview ? "另存本款" : "预览本款"}
                </button>
              </div>
            </fieldset>
          ))}
        </div>
        {storageError && <p role="alert" className="px-4 text-sm text-[var(--down)]">{storageError}</p>}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] p-4 text-xs">
          <span role="status">已加入 {saved} 款 · 返工 {rows.reduce((n,r) => n+r.retries,0)} 次{elapsed > 0 && ` · 用时 ${elapsed} 秒`}</span>
          <div className="flex flex-wrap gap-2">
            {saved > 0 && <button className="studio-secondary" disabled={busy}
              onClick={() => showVersions(rows.flatMap(r => r.saved ? [r.saved] : []))}>在画布查看</button>}
            <button disabled={busy || !layerId} className="studio-secondary" onClick={() => processRows("preview")}>预览未完成款</button>
            <button disabled={busy || !rows.some(r => r.preview && !r.saved)} className="lf-btn-primary rounded-lg px-3 py-2" onClick={() => processRows("save")}>另存已预览款</button>
          </div>
        </footer>
      </section>
    </div>
  );
}
