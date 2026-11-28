"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { AI_APPS } from "@/data/apps";

const TABS = ["全部应用", "影片制作", "影像处理", "音色处理", "文案创作"] as const;

export default function AppsMarketPage() {
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]>("全部应用");

  const videoApps = AI_APPS.filter((a) => a.category === "影片制作");
  const imageApps = AI_APPS.filter((a) => a.category === "影像处理");

  const renderGrid = (items: typeof AI_APPS) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((app) => (
        <Link
          key={app.slug}
          href={`/apps/${app.slug}`}
          className="group flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#19191b] p-5 transition-colors duration-150 hover:border-white/[0.16] hover:bg-[#1e1e21]"
        >
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[#ededed]">{app.name}</h3>
              <span className="font-mono text-[11px] text-[#85858b] tabular-nums">
                {app.estimatedCredits} 额度
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#a1a1a6]">{app.tagline}</p>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs text-[#85858b]">
            <span>{app.category}</span>
            <span className="flex items-center gap-1 transition-colors duration-150 group-hover:text-[#ededed]">
              打开 <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </span>
          </div>
        </Link>
      ))}
    </div>
  );

  return (
    <AppShell>
      <div className="mx-auto max-w-[1360px] space-y-8 px-6 py-8 lg:px-8">
        <div>
          <h1 className="text-[28px] font-medium leading-[1.2] tracking-[-0.015em] text-[#ededed]">
            垂直视觉应用市场
          </h1>
          <p className="mt-1.5 text-sm text-[#a1a1a6]">
            {AI_APPS.length} 个独立视觉工具，统一接入你在 API 配置中选定的可灵、即梦、Fal.ai 或 ComfyUI 通道
          </p>
          <div className="mt-5 flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button
                key={t}
                onClick={() => setActiveTab(t)}
                className={`h-8 rounded-lg px-3.5 text-xs transition-colors duration-150 ${
                  activeTab === t
                    ? "bg-[#232325] font-medium text-[#ededed]"
                    : "text-[#85858b] hover:bg-[#19191b] hover:text-[#ededed]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {(activeTab === "全部应用" || activeTab === "影片制作") && (
          <section className="space-y-4">
            <h2 className="text-sm font-medium text-[#a1a1a6]">
              影片制作 <span className="font-mono text-[#85858b] tabular-nums">({videoApps.length})</span>
            </h2>
            {renderGrid(videoApps)}
          </section>
        )}

        {(activeTab === "全部应用" || activeTab === "影像处理") && (
          <section className="space-y-4">
            <h2 className="text-sm font-medium text-[#a1a1a6]">
              影像处理 <span className="font-mono text-[#85858b] tabular-nums">({imageApps.length})</span>
            </h2>
            {renderGrid(imageApps)}
          </section>
        )}

        {(activeTab === "音色处理" || activeTab === "文案创作") && (
          <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.08] bg-[#19191b] text-center">
            <div className="text-sm font-medium text-[#ededed]">{activeTab}模块扩展位已就绪</div>
            <p className="mt-1 text-xs text-[#85858b]">
              可在 <code className="font-mono text-[#a1a1a6]">src/data/apps.ts</code> 中直接注册新应用条目
            </p>
          </div>
        )}
      </div>
    </AppShell>
  );
}
