"use client";

import React, { useMemo, useState } from "react";
import { Plus, Search, ShieldCheck, Trash2, X } from "lucide-react";
import { SKILL_CATEGORIES } from "@/data/skills";
import { useStudioStore } from "@/store/useStudioStore";
import type { SkillCategory, SkillDefinition } from "@/types/studio";

interface SkillMarketplaceModalProps {
  onSelectSkill?: (skill: SkillDefinition) => void;
}

export function SkillMarketplaceModal({ onSelectSkill }: SkillMarketplaceModalProps) {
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
      <div className="flex h-[84vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#141415]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-baseline gap-3">
            <h2 className="text-base font-medium text-[#ededed]">技能目录</h2>
            <span className="font-mono text-xs text-[#85858b] tabular-nums">
              {allSkills.length} 项 · 官方与自定义
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#85858b]"
                strokeWidth={1.5}
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索技能"
                className="h-9 w-52 rounded-lg border border-white/[0.08] bg-[#19191b] pl-9 pr-3 text-xs text-[#ededed] placeholder-[#85858b] outline-none focus:border-[#3b82f6]"
              />
            </div>
            <button
              onClick={() => setCreating(!creating)}
              className="flex h-9 items-center gap-1.5 rounded-lg bg-[#ededed] px-3.5 text-xs font-medium text-[#111112] transition-colors duration-150 hover:bg-white"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              <span>{creating ? "返回目录" : "新建技能"}</span>
            </button>
            <button
              onClick={() => setSkillModalOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#85858b] transition-colors duration-150 hover:bg-[#232325] hover:text-[#ededed]"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {creating ? (
          <form onSubmit={handleCreate} className="flex-1 space-y-4 overflow-y-auto p-6">
            <div className="text-sm font-medium text-[#ededed]">新建自定义 Skill</div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs text-[#a1a1a6]">技能名称</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="小红书 3:4 极简封面规范"
                  className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-sm text-[#ededed] outline-none focus:border-[#3b82f6]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-[#a1a1a6]">分类</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SkillCategory)}
                  className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-sm text-[#ededed] outline-none focus:border-[#3b82f6]"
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
              <span className="text-xs text-[#a1a1a6]">用途说明</span>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="简要描述该技能解决的视觉或编排问题"
                className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-sm text-[#ededed] outline-none focus:border-[#3b82f6]"
              />
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs text-[#a1a1a6]">正向触发条件</span>
                <input
                  value={positiveTrigger}
                  onChange={(e) => setPositiveTrigger(e.target.value)}
                  placeholder="何时启用此技能"
                  className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs text-[#ededed] outline-none focus:border-[#3b82f6]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-[#a1a1a6]">负向排除边界</span>
                <input
                  value={negativeTrigger}
                  onChange={(e) => setNegativeTrigger(e.target.value)}
                  placeholder="何时不应启用"
                  className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs text-[#ededed] outline-none focus:border-[#3b82f6]"
                />
              </label>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs text-[#a1a1a6]">算力 / 质量护栏（可选）</span>
              <input
                value={costGuardrail}
                onChange={(e) => setCostGuardrail(e.target.value)}
                placeholder="先打样确认构图，再执行高清渲染"
                className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#19191b] px-3 text-xs text-[#ededed] outline-none focus:border-[#3b82f6]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-[#a1a1a6]">执行指令（System Instruction）</span>
              <textarea
                required
                rows={6}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder="写明构图、布光、分镜结构与输出规范"
                className="w-full rounded-lg border border-white/[0.08] bg-[#19191b] p-3 text-sm text-[#ededed] outline-none focus:border-[#3b82f6]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="h-9 rounded-lg border border-white/[0.08] bg-[#19191b] px-4 text-xs text-[#a1a1a6] hover:text-[#ededed]"
              >
                取消
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#ededed] px-5 text-xs font-medium text-[#111112] hover:bg-white"
              >
                保存技能
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.08] bg-[#0f0f10] px-6 py-2">
              {SKILL_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCat(cat)}
                  className={`h-8 shrink-0 rounded-lg px-3 text-xs transition-colors duration-150 ${
                    activeCat === cat
                      ? "bg-[#232325] font-medium text-[#ededed]"
                      : "text-[#85858b] hover:text-[#ededed]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-6 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((sk) => (
                <div
                  key={sk.id}
                  className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#19191b] p-4 transition-colors duration-150 hover:border-white/[0.16]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-medium text-[#ededed]">{sk.name}</h3>
                      <div className="flex items-center gap-1.5">
                        {sk.source === "custom" && (
                          <button
                            onClick={() => deleteCustomSkill(sk.id)}
                            title="删除"
                            className="rounded p-1 text-[#85858b] hover:text-[#e5484d]"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setSelectedSkillId(sk.id);
                            onSelectSkill?.(sk);
                            setSkillModalOpen(false);
                          }}
                          className="h-7 rounded-md bg-[#232325] px-2.5 text-xs text-[#ededed] transition-colors duration-150 hover:bg-[#ededed] hover:text-[#111112]"
                        >
                          调用
                        </button>
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center gap-2 font-mono text-[11px] text-[#85858b] tabular-nums">
                      <span>{sk.source === "custom" ? "自定义" : "内置"}</span>
                      <span>·</span>
                      <span>{sk.category}</span>
                      <span>·</span>
                      <span>{sk.usageCount} 次</span>
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-[#a1a1a6]">
                      {sk.description}
                    </p>
                  </div>

                  {(sk.negativeTrigger || sk.costGuardrail) && (
                    <div className="mt-3 space-y-1 border-t border-white/[0.06] pt-2.5 text-[11px] text-[#85858b]">
                      {sk.negativeTrigger && <div>边界：{sk.negativeTrigger}</div>}
                      {sk.costGuardrail && (
                        <div className="flex items-start gap-1.5 text-[#4cc38a]">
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
