"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Workflow, X } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { TEMPLATE_INDUSTRIES, TEMPLATES } from "@/data/templates";
import { useStudioStore } from "@/store/useStudioStore";
import type { WorkflowTemplate } from "@/types/studio";

export default function TemplatesPage() {
  const router = useRouter();
  const { createProjectFromTemplate } = useStudioStore();

  const [mediaType, setMediaType] = useState<"all" | "image" | "video">("all");
  const [format, setFormat] = useState<string>("全部");
  const [industry, setIndustry] = useState<string>("精选");
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<WorkflowTemplate | null>(null);

  const filtered = useMemo(() => {
    return TEMPLATES.filter((t) => {
      if (mediaType !== "all" && t.mediaType !== mediaType) return false;
      if (format !== "全部" && t.format !== format) return false;
      if (industry !== "精选" && t.industry !== industry) return false;
      if (
        query.trim() &&
        !t.name.toLowerCase().includes(query.toLowerCase()) &&
        !t.description.toLowerCase().includes(query.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [mediaType, format, industry, query]);

  const handleUseTemplate = (tpl: WorkflowTemplate) => {
    const proj = createProjectFromTemplate(tpl);
    router.push(`/canvas/${proj.id}`);
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-[1360px] space-y-6 px-6 py-8 lg:px-8">
        <div>
          <h1 className="text-[28px] font-medium leading-[1.2] tracking-[-0.015em] text-[#ededed]">
            工作流模板库
          </h1>
          <p className="mt-1.5 text-sm text-[#a1a1a6]">
            内置多节点画布拓扑，点击载入画布后替换商品参考图即可直接复用整套分镜与布光链路
          </p>
        </div>

        {/* Filters */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#0f0f10] p-0.5">
                {[
                  { id: "all", label: "全部" },
                  { id: "image", label: "图片" },
                  { id: "video", label: "视频" },
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMediaType(m.id as typeof mediaType)}
                    className={`h-7 rounded-md px-3 text-xs font-medium transition-colors duration-150 ${
                      mediaType === m.id ? "bg-[#232325] text-[#ededed]" : "text-[#85858b]"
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
                  className={`h-8 rounded-lg px-3 text-xs transition-colors duration-150 ${
                    format === f
                      ? "bg-[#232325] font-medium text-[#ededed]"
                      : "text-[#85858b] hover:bg-[#19191b] hover:text-[#ededed]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#85858b]"
                strokeWidth={1.5}
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索模板"
                className="h-8 w-52 rounded-lg border border-white/[0.08] bg-[#19191b] pl-9 pr-3 text-xs text-[#ededed] placeholder-[#85858b] outline-none focus:border-[#3b82f6]"
              />
            </div>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            {TEMPLATE_INDUSTRIES.map((ind) => (
              <button
                key={ind}
                onClick={() => setIndustry(ind)}
                className={`h-7 shrink-0 rounded-md px-3 text-xs transition-colors duration-150 ${
                  industry === ind
                    ? "bg-[#ededed] font-medium text-[#111112]"
                    : "text-[#85858b] hover:bg-[#19191b] hover:text-[#ededed]"
                }`}
              >
                {ind}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((tpl) => (
            <div
              key={tpl.id}
              onClick={() => setPreview(tpl)}
              className="group cursor-pointer overflow-hidden rounded-xl border border-white/[0.08] bg-[#19191b] transition-colors duration-150 hover:border-white/[0.18]"
            >
              <div
                className="relative flex h-44 flex-col justify-between p-4"
                style={{ background: tpl.accentGradient }}
              >
                <div className="flex items-center justify-between">
                  <span className="rounded bg-black/55 px-2 py-0.5 text-[11px] text-[#ededed]">
                    {tpl.format}
                  </span>
                  <span className="font-mono text-[11px] text-white/80 tabular-nums">
                    {tpl.nodes.length} 节点
                  </span>
                </div>
                <div className="flex items-end justify-between">
                  <span className="text-xs text-white/85">{tpl.industry}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleUseTemplate(tpl);
                    }}
                    className="h-8 rounded-lg bg-[#ededed] px-3 text-xs font-medium text-[#111112] hover:bg-white"
                  >
                    载入画布
                  </button>
                </div>
              </div>
              <div className="p-4">
                <h3 className="truncate text-sm font-medium text-[#ededed]">{tpl.name}</h3>
                <p className="mt-1 line-clamp-2 text-xs text-[#85858b]">{tpl.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Preview Modal */}
      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/[0.1] bg-[#141415]">
            <div
              className="relative flex h-44 items-end justify-between p-5"
              style={{ background: preview.accentGradient }}
            >
              <button
                onClick={() => setPreview(null)}
                className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg bg-black/55 text-[#ededed]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
              <div>
                <span className="rounded bg-black/55 px-2 py-0.5 text-[11px] text-[#ededed]">
                  {preview.industry} · {preview.format}
                </span>
                <h2 className="mt-2 text-lg font-medium text-white">{preview.name}</h2>
              </div>
            </div>
            <div className="space-y-4 p-5">
              <p className="text-xs leading-relaxed text-[#a1a1a6]">{preview.description}</p>
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#ededed]">
                  <Workflow className="h-4 w-4 text-[#85858b]" strokeWidth={1.5} />
                  <span>节点拓扑</span>
                </div>
                <div className="space-y-1.5">
                  {preview.nodes.map((n, idx) => (
                    <div
                      key={n.id}
                      className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#19191b] px-3 py-2 text-xs"
                    >
                      <span className="text-[#ededed]">
                        <span className="mr-2 font-mono text-[#85858b]">0{idx + 1}</span>
                        {n.data.label}
                      </span>
                      <span className="font-mono text-[11px] text-[#85858b]">
                        {n.data.nodeType}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setPreview(null)}
                  className="h-9 rounded-lg border border-white/[0.08] bg-[#19191b] px-4 text-xs text-[#a1a1a6]"
                >
                  取消
                </button>
                <button
                  onClick={() => handleUseTemplate(preview)}
                  className="h-9 rounded-lg bg-[#ededed] px-5 text-xs font-medium text-[#111112] hover:bg-white"
                >
                  导入画布使用
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
