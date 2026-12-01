"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Sparkles, Workflow } from "lucide-react";
import { StudioImage } from "@/components/StudioImage";
import { AppShell } from "@/components/shell/AppShell";
import { TemplateRemakeModal } from "@/components/modals/TemplateRemakeModal";
import { TEMPLATE_INDUSTRIES, TEMPLATES, type CatalogTemplate } from "@/data/templates";
import { useStudioStore } from "@/store/useStudioStore";

export default function TemplatesPage() {
  const router = useRouter();
  const { createProjectFromTemplate } = useStudioStore();

  const [mediaType, setMediaType] = useState<"all" | "image" | "video">("all");
  const [format, setFormat] = useState<string>("全部");
  const [industry, setIndustry] = useState<string>("精选");
  const [query, setQuery] = useState("");
  const [activeTemplate, setActiveTemplate] = useState<CatalogTemplate | null>(null);

  const filtered = useMemo(() => {
    return TEMPLATES.filter((t) => {
      if (mediaType !== "all" && t.mediaType !== mediaType) return false;
      if (format !== "全部" && t.format !== format) return false;
      if (industry !== "精选" && t.industry !== industry) return false;
      if (
        query.trim() &&
        !t.name.toLowerCase().includes(query.toLowerCase()) &&
        !t.description.toLowerCase().includes(query.toLowerCase()) &&
        !t.industry.toLowerCase().includes(query.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [mediaType, format, industry, query]);

  const handleUseCanvas = (tpl: CatalogTemplate) => {
    const proj = createProjectFromTemplate(tpl);
    router.push(`/canvas/${proj.id}`);
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-[1360px] space-y-6 px-6 py-8 lg:px-8">
        {/* Hero Banner */}
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--panel-2)] p-6">
          <div>
            <h1 className="text-[26px] font-medium leading-[1.2] tracking-[-0.015em] text-[var(--ink-1)]">
              一键爆款 · 海量电商设计与视频创意模板库
            </h1>
            <p className="mt-1.5 text-sm text-[var(--ink-2)]">
              覆盖 {TEMPLATE_INDUSTRIES.length - 1} 大电商核心类目、{TEMPLATES.length}{" "}
              套多节点工作流模板；上传你的商品即可直接做同款或载入画布深度精修
            </p>
          </div>
          <button
            onClick={() => setActiveTemplate(TEMPLATES[0])}
            className="flex h-9 items-center gap-1.5 rounded-lg lf-btn-primary px-4 text-xs"
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>试一试做同款</span>
          </button>
        </div>

        {/* Filters */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--page)] p-0.5">
                {[
                  { id: "all", label: "全部" },
                  { id: "image", label: "图片" },
                  { id: "video", label: "视频" },
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMediaType(m.id as typeof mediaType)}
                    className={`h-7 rounded-md px-3 text-xs font-medium transition-colors ${
                      mediaType === m.id ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {["全部", "电商套图", "创意海报", "产品主图视频", "爆款视频"].map((f) => (
                <button
                  key={f}
                  onClick={() => setFormat(f)}
                  className={`h-8 rounded-lg px-3 text-xs transition-colors ${
                    format === f
                      ? "bg-[var(--panel-3)] font-medium text-[var(--ink-1)]"
                      : "text-[var(--ink-3)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]"
                strokeWidth={1.5}
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索模板或类目"
                className="h-8 w-52 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] pl-9 pr-3 text-xs text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            {TEMPLATE_INDUSTRIES.map((ind) => (
              <button
                key={ind}
                onClick={() => setIndustry(ind)}
                className={`h-7 shrink-0 rounded-md px-3 text-xs transition-colors ${
                  industry === ind
                    ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]"
                    : "text-[var(--ink-3)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
                }`}
              >
                {ind}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        {filtered.length === 0 ? (
          <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--ink-3)]">
            当前筛选条件下暂无模板
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {filtered.map((tpl) => (
              <div
                key={tpl.id}
                onClick={() => setActiveTemplate(tpl)}
                className="group cursor-pointer overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--panel-2)] transition-colors hover:border-[var(--border-strong)]"
              >
                <div
                  className="lf-image-cover flex aspect-[16/10] flex-col justify-between p-4"
                  style={{ background: tpl.accentGradient }}
                >
                  <StudioImage image={tpl.cover} className="lf-cover-photo" />
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-black/55 px-2 py-0.5 text-[11px] text-[var(--ink-1)]">
                      {tpl.format}
                    </span>
                    <span className="rounded bg-black/55 px-2 py-0.5 font-mono text-[11px] text-white/90 tabular-nums">
                      {tpl.nodes.length} 节点
                    </span>
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <span className="text-xs text-white/85">{tpl.industry}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleUseCanvas(tpl);
                        }}
                        title="直接载入节点画布"
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/55 text-white hover:bg-black/80"
                      >
                        <Workflow className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveTemplate(tpl);
                        }}
                        className="h-8 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--on-accent)] hover:bg-white"
                      >
                        做同款
                      </button>
                    </div>
                  </div>
                </div>
                <div className="p-4">
                  <h3 className="truncate text-sm font-medium text-[var(--ink-1)]">{tpl.name}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--ink-3)]">{tpl.description}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <TemplateRemakeModal key={activeTemplate?.id} template={activeTemplate} onClose={() => setActiveTemplate(null)} />
    </AppShell>
  );
}
