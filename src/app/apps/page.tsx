"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StudioImage } from "@/components/StudioImage";
import { AppShell } from "@/components/shell/AppShell";
import { AI_APPS } from "@/data/apps";

const TABS = ["热门推荐", "影片制作", "影像处理", "音色处理", "文案创作"] as const;

export default function AppsMarketPage() {
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]>("热门推荐");

  const featuredApps = AI_APPS.filter((a) =>
    ["image-generate", "camera", "lighting", "character"].includes(a.slug)
  );
  const videoApps = AI_APPS.filter((a) => a.category === "影片制作");
  const imageApps = AI_APPS.filter((a) => a.category === "影像处理");

  const renderGrid = (items: typeof AI_APPS) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((app) => (
        <Link
          key={app.slug}
          href={`/apps/${app.slug}`}
          className="group flex flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-5 transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[#1e1e21]"
        >
          <div className="-mx-5 -mt-5 mb-4 aspect-[2/1] overflow-hidden bg-[var(--page)]">
            <StudioImage image={app.cover} className="h-full w-full object-cover" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-medium text-[var(--ink-1)]">{app.name}</h3>
                {app.badge && (
                  <span className="rounded bg-[var(--accent)]/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent)]">
                    {app.badge}
                  </span>
                )}
              </div>
              <span className="font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
                {app.estimatedCredits} 额度
              </span>
            </div>
            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--ink-2)]">
              {app.tagline}
            </p>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs text-[var(--ink-3)]">
            <span>{app.category}</span>
            <span className="flex items-center gap-1 transition-colors duration-150 group-hover:text-[var(--ink-1)]">
              试一试 <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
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
          <h1 className="text-[28px] font-medium leading-[1.2] tracking-[-0.015em] text-[var(--ink-1)]">
            让视觉创意变得更简单
          </h1>
          <p className="mt-1.5 text-sm text-[var(--ink-2)]">
            汇集商品、视频、穿戴与影像处理类 {AI_APPS.length} 个垂直 AI 应用，统一接入你的可灵、即梦、Fal.ai 或 ComfyUI 通道
          </p>
          <div className="mt-5 flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button
                key={t}
                onClick={() => setActiveTab(t)}
                className={`h-8 rounded-lg px-3.5 text-xs transition-colors duration-150 ${
                  activeTab === t
                    ? "bg-[var(--panel-3)] font-medium text-[var(--ink-1)]"
                    : "text-[var(--ink-3)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {activeTab === "热门推荐" && (
          <section className="space-y-4">
            <h2 className="text-sm font-medium text-[var(--ink-2)]">热门推荐</h2>
            {renderGrid(featuredApps)}
          </section>
        )}

        {(activeTab === "热门推荐" || activeTab === "影片制作") && (
          <section className="space-y-4">
            <h2 className="text-sm font-medium text-[var(--ink-2)]">
              影片制作{" "}
              <span className="font-mono text-[var(--ink-3)] tabular-nums">({videoApps.length})</span>
            </h2>
            {renderGrid(videoApps)}
          </section>
        )}

        {(activeTab === "热门推荐" || activeTab === "影像处理") && (
          <section className="space-y-4">
            <h2 className="text-sm font-medium text-[var(--ink-2)]">
              影像处理{" "}
              <span className="font-mono text-[var(--ink-3)] tabular-nums">({imageApps.length})</span>
            </h2>
            {renderGrid(imageApps)}
          </section>
        )}

        {(activeTab === "热门推荐" || activeTab === "音色处理" || activeTab === "文案创作") && (
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {(activeTab === "热门推荐" || activeTab === "音色处理") && (
              <div className="flex h-36 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--panel-2)] p-5 text-center">
                <div className="text-sm font-medium text-[var(--ink-1)]">音色处理</div>
                <p className="mt-1 text-xs text-[var(--ink-3)]">
                  此分类独立应用即将上线；当前可在「对口型」与画布「音频节点」中使用多音色口播能力
                </p>
              </div>
            )}
            {(activeTab === "热门推荐" || activeTab === "文案创作") && (
              <div className="flex h-36 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--panel-2)] p-5 text-center">
                <div className="text-sm font-medium text-[var(--ink-1)]">文案创作</div>
                <p className="mt-1 text-xs text-[var(--ink-3)]">
                  此分类独立应用即将上线；当前可在主页或画布输入 <span className="lf-kbd">/</span>{" "}
                  调用「短视频分镜脚本」「提示词润色」等技能
                </p>
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
