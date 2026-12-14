"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React, { useMemo, useState } from "react";
import { Plus, Search, ShieldCheck, Trash2, X } from "lucide-react";
import { SKILL_CATEGORIES } from "@/data/skills";
import { useStudioStore } from "@/store/useStudioStore";
import type { SkillCategory, SkillDefinition } from "@/types/studio";

interface SkillMarketplaceModalProps {
  onSelectSkill?: (skill: SkillDefinition) => void;
}

export function SkillMarketplaceModal({ onSelectSkill }: SkillMarketplaceModalProps) {
  const pathname = usePathname();
  const canvasId = pathname.match(/^\/canvas\/([^/]+)$/)?.[1];
  const {
    skillModalOpen,
    setSkillModalOpen,
    setSelectedSkillId,
    getAllSkills,
    addCustomSkill,
    deleteCustomSkill,
  } = useStudioStore();

  const [activeCat, setActiveCat] = useState<SkillCategory>("热门推荐");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<SkillCategory>("电商");
  const [description, setDescription] = useState("");
  const [positiveTrigger, setPositiveTrigger] = useState("");
  const [negativeTrigger, setNegativeTrigger] = useState("");
  const [costGuardrail, setCostGuardrail] = useState("");
  const [systemPrompt, setSystemPrompt] = useState("");

  const allSkills = getAllSkills();

  const filtered = useMemo(() => {
    return allSkills.filter((sk) => {
      const matchQuery =
        !query.trim() ||
        sk.name.toLowerCase().includes(query.toLowerCase()) ||
        sk.description.toLowerCase().includes(query.toLowerCase());
      if (!matchQuery) return false;
      if (activeCat === "热门推荐" || activeCat === "发现") return true;
      return sk.category === activeCat;
    });
  }, [allSkills, activeCat, query]);

  if (!skillModalOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !systemPrompt.trim()) return;
    addCustomSkill({
      name: name.trim(),
      category,
      description: description.trim() || "自定义团队视觉技能",
      positiveTrigger: positiveTrigger.trim() || "手动唤起或匹配目标场景时触发",
      negativeTrigger: negativeTrigger.trim() || undefined,
      costGuardrail: costGuardrail.trim() || undefined,
      systemPrompt: systemPrompt.trim(),
      recommendedNodeTypes: ["text", "image"],
    });
    setName("");
    setDescription("");
    setPositiveTrigger("");
    setNegativeTrigger("");
    setCostGuardrail("");
    setSystemPrompt("");
    setCreating(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="flex h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)]">
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-3 sm:p-5">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-base font-medium text-[var(--ink-1)]">技能目录</h2>
            <span className="font-mono text-xs text-[var(--ink-3)] tabular-nums">
              {allSkills.length} 项 · 官方与自定义
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-2 max-sm:w-full">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]"
                strokeWidth={1.5}
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索技能"
                aria-label="搜索技能"
                className="h-10 w-full rounded-lg sm:w-52 border border-[var(--border)] bg-[var(--panel-2)] pl-9 pr-3 text-xs text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            <button
              onClick={() => setCreating(!creating)}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-2 text-xs font-medium text-[var(--on-accent)] transition-colors duration-150 hover:bg-white"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              <span>{creating ? "返回目录" : "新建技能"}</span>
            </button>
            <button
              onClick={() => setSkillModalOpen(false)}
              aria-label="关闭技能目录"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--ink-3)] transition-colors duration-150 hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {creating ? (
          <form onSubmit={handleCreate} className="flex-1 space-y-4 overflow-y-auto p-6">
            <div className="text-sm font-medium text-[var(--ink-1)]">新建自定义 Skill</div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs text-[var(--ink-2)]">技能名称</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="小红书 3:4 极简封面规范"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-sm text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-[var(--ink-2)]">分类</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SkillCategory)}
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-sm text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                >
                  {SKILL_CATEGORIES.filter((c) => c !== "热门推荐" && c !== "发现").map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--ink-2)]">用途说明</span>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="简要描述该技能解决的视觉或编排问题"
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-sm text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
              />
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs text-[var(--ink-2)]">正向触发条件</span>
                <input
                  value={positiveTrigger}
                  onChange={(e) => setPositiveTrigger(e.target.value)}
                  placeholder="何时启用此技能"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-[var(--ink-2)]">负向排除边界</span>
                <input
                  value={negativeTrigger}
                  onChange={(e) => setNegativeTrigger(e.target.value)}
                  placeholder="何时不应启用"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </label>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--ink-2)]">算力 / 质量护栏（可选）</span>
              <input
                value={costGuardrail}
                onChange={(e) => setCostGuardrail(e.target.value)}
                placeholder="先打样确认构图，再执行高清渲染"
                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--ink-2)]">执行指令（System Instruction）</span>
              <textarea
                required
                rows={6}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder="写明构图、布光、分镜结构与输出规范"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] p-3 text-sm text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="h-9 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-4 text-xs text-[var(--ink-2)] hover:text-[var(--ink-1)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[var(--accent)] px-5 text-xs font-medium text-[var(--on-accent)] hover:bg-white"
              >
                保存技能
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[var(--border)] bg-[var(--page)] px-6 py-2">
              {SKILL_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCat(cat)}
                  className={`h-8 shrink-0 rounded-lg px-3 text-xs transition-colors duration-150 ${
                    activeCat === cat
                      ? "bg-[var(--panel-3)] font-medium text-[var(--ink-1)]"
                      : "text-[var(--ink-3)] hover:text-[var(--ink-1)]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-3 sm:p-6 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((sk) => (
                <div
                  key={sk.id}
                  className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 transition-colors duration-150 hover:border-[var(--border-strong)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-medium text-[var(--ink-1)]">{sk.name}</h3>
                      <div className="flex items-center gap-1.5">
                        {sk.source === "custom" && (
                          <button
                            onClick={() => deleteCustomSkill(sk.id)}
                            title="删除"
                            className="rounded p-1 text-[var(--ink-3)] hover:text-[var(--down)]"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                        )}
                        <Link className="studio-secondary" onClick={() => setSkillModalOpen(false)} href={"/skills?skill="+encodeURIComponent(sk.id)+(canvasId?"&project="+encodeURIComponent(canvasId):"")}>步骤与交付</Link>
                        <button
                          onClick={() => {
                            setSelectedSkillId(sk.id);
                            onSelectSkill?.(sk);
                            setSkillModalOpen(false);
                          }}
                          className="h-7 rounded-md bg-[var(--panel-3)] px-2.5 text-xs text-[var(--ink-1)] transition-colors duration-150 hover:bg-[var(--accent)] hover:text-[var(--on-accent)]"
                        >
                          调用
                        </button>
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center gap-2 font-mono text-meta text-[var(--ink-3)] tabular-nums">
                      <span>{sk.source === "custom" ? "自定义" : "内置"}</span>
                      <span>·</span>
                      <span>{sk.category}</span>
                      <span>·</span>
                      <span>{sk.usageCount} 次</span>
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-2)]">
                      {sk.description}
                    </p>
                  </div>

                  {(sk.negativeTrigger || sk.costGuardrail) && (
                    <div className="mt-3 space-y-1 border-t border-[var(--border)] pt-2.5 text-meta text-[var(--ink-3)]">
                      {sk.negativeTrigger && <div>边界：{sk.negativeTrigger}</div>}
                      {sk.costGuardrail && (
                        <div className="flex items-start gap-1.5 text-[var(--up)]">
                          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                          <span>{sk.costGuardrail}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
