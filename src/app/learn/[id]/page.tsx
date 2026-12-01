"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Check, Clock, Copy, LayoutGrid, Workflow } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { StudioImage } from "@/components/StudioImage";
import { TUTORIALS } from "@/data/tutorials";
import { TEMPLATES } from "@/data/templates";
import { useStudioStore } from "@/store/useStudioStore";

export default function TutorialDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { createProjectFromTemplate } = useStudioStore();
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const tutorial = TUTORIALS.find((t) => t.id === params?.id);
  const linkedTemplate = tutorial?.workflowTemplateId
    ? TEMPLATES.find((tpl) => tpl.id === tutorial.workflowTemplateId)
    : null;

  if (!tutorial) {
    return (
      <AppShell>
        <div className="flex h-full flex-col items-center justify-center py-24">
          <p className="text-sm text-[var(--ink-3)]">未找到该教程</p>
          <Link href="/learn" className="mt-3 text-xs text-[var(--accent)] hover:underline">
            返回学习中心
          </Link>
        </div>
      </AppShell>
    );
  }

  const handleCopyPrompt = (text: string, idx: number) => {
    navigator.clipboard?.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1600);
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl space-y-8 px-6 py-8 lg:px-8">
        <Link
          href="/learn"
          className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-3)] hover:text-[var(--ink-1)]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          <span>返回学习中心</span>
        </Link>

        {/* Header Banner */}
        <header className="grid overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] md:grid-cols-[1.2fr_1fr]">
          <div className="relative h-44 md:order-last md:h-auto" style={{ background: tutorial.accentGradient }}>
            <StudioImage image={tutorial.cover} sizes="(min-width: 768px) 390px, 100vw" eager className="absolute inset-0 h-full w-full object-cover object-[65%_center]" />
          </div>
          <div className="my-auto p-5 sm:p-7">
            <div className="flex flex-wrap items-center gap-2 text-xs text-white/85">
              <span className="rounded bg-black/50 px-2.5 py-0.5">{tutorial.category}</span>
              <span className="rounded bg-black/50 px-2.5 py-0.5">{tutorial.level}</span>
              <span className="flex items-center gap-1 rounded bg-black/50 px-2.5 py-0.5 font-mono tabular-nums">
                <Clock className="h-3.5 w-3.5" /> {tutorial.readMinutes} 分钟
              </span>
            </div>
            <h1 className="mt-4 text-2xl font-medium leading-snug text-white">{tutorial.title}</h1>
            <p className="mt-2.5 text-sm leading-relaxed text-white/80">{tutorial.summary}</p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              {linkedTemplate && (
                <button
                  onClick={() => {
                    const proj = createProjectFromTemplate(linkedTemplate);
                    router.push(`/canvas/${proj.id}`);
                  }}
                  className="flex h-9 items-center gap-1.5 rounded-lg lf-btn-primary px-4 text-xs"
                >
                  <Workflow className="h-4 w-4" strokeWidth={1.5} />
                  <span>一键在画布中复现此工作流</span>
                </button>
              )}
              {tutorial.relatedAppSlug && (
                <Link
                  href={`/apps/${tutorial.relatedAppSlug}`}
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-black/35 px-4 text-xs font-medium text-white hover:bg-black/55"
                >
                  <LayoutGrid className="h-4 w-4" strokeWidth={1.5} />
                  <span>打开对应垂直应用</span>
                </Link>
              )}
            </div>
          </div>
        </header>

        {/* Steps */}
        <div className="space-y-4">
          <h2 className="text-base font-medium text-[var(--ink-1)]">分步实操 SOP</h2>
          {tutorial.steps.map((step, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-5"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--panel-3)] font-mono text-xs text-[var(--ink-1)]">
                  0{idx + 1}
                </span>
                <div className="min-w-0 flex-1 space-y-2.5">
                  <h3 className="text-sm font-medium text-[var(--ink-1)]">{step.title}</h3>
                  <p className="text-xs leading-relaxed text-[var(--ink-2)]">{step.detail}</p>
                  {step.promptExample && (
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                      <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--ink-3)]">
                        <span>可直接复用的提示词示例</span>
                        <button
                          onClick={() => handleCopyPrompt(step.promptExample!, idx)}
                          className="flex items-center gap-1 text-[var(--ink-1)] hover:text-[var(--accent)]"
                        >
                          {copiedIdx === idx ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[var(--up)]" /> 已复制
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> 复制
                            </>
                          )}
                        </button>
                      </div>
                      <p className="font-mono text-xs leading-relaxed text-[var(--ink-1)]">
                        {step.promptExample}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
