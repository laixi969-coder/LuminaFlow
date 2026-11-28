"use client";

import React, { useState } from "react";
import { Image as ImageIcon, Package, Search, X } from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";
import { TEMPLATES } from "@/data/templates";

export interface PickedMedia {
  name: string;
  url?: string;
  description?: string;
  sourceType: "product" | "asset" | "template";
}

interface MediaPickerModalProps {
  open: boolean;
  initialTab?: "products" | "assets" | "templates";
  allowTemplates?: boolean;
  onClose: () => void;
  onSelect: (media: PickedMedia) => void;
}

function makeProductFallbackPreview(title: string, subtitle: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#12151c"/><stop offset="100%" stop-color="#222a3a"/></linearGradient></defs>
    <rect width="512" height="512" fill="url(#g)"/>
    <rect x="40" y="40" width="432" height="432" rx="24" fill="none" stroke="rgba(229,160,59,0.28)" stroke-width="2"/>
    <text x="64" y="230" fill="#eef0f6" font-family="sans-serif" font-size="28" font-weight="600">${title.slice(0, 14)}</text>
    <text x="64" y="275" fill="#b4bac8" font-family="sans-serif" font-size="16">${subtitle.slice(0, 26)}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function MediaPickerModal({
  open,
  initialTab = "products",
  allowTemplates = false,
  onClose,
  onSelect,
}: MediaPickerModalProps) {
  const { products, assets } = useStudioStore();
  const [tab, setTab] = useState<"products" | "assets" | "templates">(initialTab);
  const [query, setQuery] = useState("");

  if (!open) return null;

  const activeProducts = products.filter(
    (p) =>
      !p.deleted &&
      (!query.trim() ||
        p.name.toLowerCase().includes(query.toLowerCase()) ||
        p.sellingPoints.toLowerCase().includes(query.toLowerCase()))
  );
  const activeAssets = assets.filter(
    (a) => !a.deleted && (!query.trim() || a.name.toLowerCase().includes(query.toLowerCase()))
  );
  const filteredTemplates = TEMPLATES.filter(
    (t) =>
      !query.trim() ||
      t.name.toLowerCase().includes(query.toLowerCase()) ||
      t.industry.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)]">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <h2 className="text-sm font-medium text-[var(--ink-1)]">从商品 / 素材库选择参考</h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--page)] px-5 py-2.5">
          <div className="flex gap-1">
            <button
              onClick={() => setTab("products")}
              className={`h-8 rounded-lg px-3 text-xs font-medium ${
                tab === "products" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
              }`}
            >
              商品档案 ({activeProducts.length})
            </button>
            <button
              onClick={() => setTab("assets")}
              className={`h-8 rounded-lg px-3 text-xs font-medium ${
                tab === "assets" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
              }`}
            >
              素材库 ({activeAssets.length})
            </button>
            {allowTemplates && (
              <button
                onClick={() => setTab("templates")}
                className={`h-8 rounded-lg px-3 text-xs font-medium ${
                  tab === "templates" ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                }`}
              >
                爆款模板 ({filteredTemplates.length})
              </button>
            )}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索名称"
              className="h-8 w-44 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] pl-8 pr-3 text-xs text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {tab === "products" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {activeProducts.length === 0 ? (
                <div className="col-span-2 py-12 text-center text-xs text-[var(--ink-3)]">
                  暂无商品，请先在「工作台 → 商品」新建商品档案
                </div>
              ) : (
                activeProducts.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      onSelect({
                        name: p.name,
                        url: p.imageUrl || makeProductFallbackPreview(p.name, p.sellingPoints),
                        description: `${p.name}（${p.category}）：${p.sellingPoints}`,
                        sourceType: "product",
                      });
                      onClose();
                    }}
                    className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-3 text-left transition-colors hover:border-[var(--accent)]"
                  >
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="h-14 w-14 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--ink-3)]">
                        <Package className="h-5 w-5" strokeWidth={1.5} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-[var(--ink-1)]">{p.name}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-[var(--ink-3)]">
                        {p.category} · {p.spu}
                      </div>
                      <div className="mt-1 line-clamp-1 text-[11px] text-[var(--ink-2)]">
                        {p.sellingPoints}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}

          {tab === "assets" && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {activeAssets.length === 0 ? (
                <div className="col-span-3 py-12 text-center text-xs text-[var(--ink-3)]">
                  素材库暂无已保存图片/视频，生成后的成片会自动入库或可在工作台直接上传
                </div>
              ) : (
                activeAssets.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => {
                      onSelect({
                        name: a.name,
                        url: a.url,
                        description: a.source,
                        sourceType: "asset",
                      });
                      onClose();
                    }}
                    className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--panel-2)] text-left transition-colors hover:border-[var(--accent)]"
                  >
                    {a.type === "video" ? (
                      <video src={a.url} className="h-28 w-full bg-black object-cover" />
                    ) : (
                      <img src={a.url} alt={a.name} className="h-28 w-full object-cover" />
                    )}
                    <div className="p-2.5">
                      <div className="truncate text-xs font-medium text-[var(--ink-1)]">{a.name}</div>
                      <div className="truncate text-[11px] text-[var(--ink-3)]">{a.source}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}

          {tab === "templates" && allowTemplates && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {filteredTemplates.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    onSelect({
                      name: t.name,
                      url: makeProductFallbackPreview(t.name, t.description),
                      description: `${t.name}：${t.description}`,
                      sourceType: "template",
                    });
                    onClose();
                  }}
                  className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--panel-2)] text-left transition-colors hover:border-[var(--accent)]"
                >
                  <div
                    className="flex h-24 items-end p-2.5"
                    style={{ background: t.accentGradient }}
                  >
                    <span className="rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white">
                      {t.format}
                    </span>
                  </div>
                  <div className="p-2.5">
                    <div className="truncate text-xs font-medium text-[var(--ink-1)]">{t.name}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--ink-3)]">
                      <ImageIcon className="h-3 w-3" />
                      <span>{t.industry}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
