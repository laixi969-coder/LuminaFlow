"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Clock, Search } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { StudioImage } from "@/components/StudioImage";
import { TUTORIALS } from "@/data/tutorials";

const CATEGORIES = ["全部", "实战案例", "提示词工程", "电商视觉", "短视频导演"] as const;

export default function LearnPage() {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("全部");
  const [query, setQuery] = useState("");

  const featured = TUTORIALS.find((t) => t.featured) || TUTORIALS[0];

  const filtered = useMemo(() => {
    return TUTORIALS.filter((t) => {
      if (category !== "全部" && t.category !== category) return false;
      if (
        query.trim() &&
        !t.title.toLowerCase().includes(query.toLowerCase()) &&
        !t.subtitle.toLowerCase().includes(query.toLowerCase()) &&
        !t.tags.some((tag) => tag.toLowerCase().includes(query.toLowerCase()))
      ) {
        return false;
      }
      return true;
    });
  }, [category, query]);

  return (
    <AppShell>
      <div className="mx-auto max-w-[1360px] space-y-10 px-6 py-8 lg:px-8">
        {/* Featured Hero */}
        <section className="grid overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] md:grid-cols-[1.1fr_1fr]">
          <div className="relative h-44 md:order-last md:h-auto" style={{ background: featured.accentGradient }}>
            <StudioImage image={featured.cover} sizes="(min-width: 768px) 48vw, 100vw" eager className="absolute inset-0 h-full w-full object-cover object-[65%_center]" />
          </div>
          <div className="my-auto space-y-4 p-6 sm:p-8">
            <div className="inline-flex items-center gap-2 rounded-md bg-black/45 px-2.5 py-1 text-xs text-white/90">
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>精选实战 · {featured.category}</span>
              <span>·</span>
              <span className="font-mono tabular-nums">{featured.readMinutes} 分钟</span>
            </div>
            <h1 className="text-2xl font-medium leading-tight tracking-tight text-white sm:text-3xl">
              {featured.title}
            </h1>
            <p className="text-sm leading-relaxed text-white/80">{featured.subtitle}</p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={`/learn/${featured.id}`}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-xs font-medium text-[var(--on-accent)] transition-colors hover:bg-white"
              >
                <span>立即学习</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Link>
              <div className="flex flex-wrap gap-1.5">
                {featured.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md bg-black/35 px-2.5 py-1 text-[11px] text-white/85"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Learning Plaza */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-medium text-[var(--ink-1)]">学习广场</h2>
              <p className="mt-1 text-xs text-[var(--ink-3)]">
                覆盖 3C、美妆、服饰实战全流程与提示词工程方法论，支持一键将教程工作流载入画布复现
              </p>
            </div>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]"
                strokeWidth={1.5}
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索教程或标签"
                className="h-9 w-56 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] pl-9 pr-3 text-xs text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`h-8 rounded-lg px-3.5 text-xs transition-colors ${
                  category === cat
                    ? "bg-[var(--panel-3)] font-medium text-[var(--ink-1)]"
                    : "text-[var(--ink-3)] hover:bg-[var(--panel-2)] hover:text-[var(--ink-1)]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--ink-3)]">
              未找到匹配的教程内容
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((tut) => (
                <Link
                  key={tut.id}
                  href={`/learn/${tut.id}`}
                  className="group flex flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--panel-2)] transition-colors duration-150 hover:border-[var(--border-strong)]"
                >
                  <div
                    className="lf-image-cover flex aspect-[2/1] flex-col justify-between p-4"
                    style={{ background: tut.accentGradient }}
                  >
                    <StudioImage image={tut.cover} className="lf-cover-photo" />
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="rounded bg-black/50 px-2 py-0.5 text-white/90">
                        {tut.category}
                      </span>
                      <span className="rounded bg-black/50 px-2 py-0.5 font-mono text-white/80">
                        {tut.level}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-[11px] text-white/80 tabular-nums">
                      <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>{tut.readMinutes} 分钟阅读 · {tut.steps.length} 个实操步骤</span>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <h3 className="line-clamp-2 text-sm font-medium leading-snug text-[var(--ink-1)] group-hover:text-white">
                        {tut.title}
                      </h3>
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--ink-2)]">
                        {tut.subtitle}
                      </p>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs text-[var(--ink-3)]">
                      <span className="truncate">{tut.tags.slice(0, 2).join(" · ")}</span>
                      <span className="shrink-0 transition-colors group-hover:text-[var(--ink-1)]">
                        开始学习 →
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
