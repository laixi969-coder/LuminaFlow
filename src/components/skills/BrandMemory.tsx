"use client";
import Link from "next/link";
import { useState } from "react";
import { useStudioStore } from "@/store/useStudioStore";
import { suggestRules } from "@/lib/production";

export function BrandMemory() {
  const state = useStudioStore();
  const [brandId, setBrand] = useState("");
  const [draft, setDraft] = useState("");
  const kit = state.brandKits.find((b) => b.id === (brandId || state.activeBrandKitId)) || state.brandKits[0];
  if (!kit) return <Link href="/workspace?tab=brand-kits">创建品牌套件以保存专属规则</Link>;
  const repeated = suggestRules(state.projects, kit);
  const rules = kit.rules || [];
  const used = state.projects.filter((p) => !p.deleted && p.brandKitId === kit.id);
  const recurring = state
    .getAllSkills()
    .flatMap((s) => {
      const projects = used.filter((p) => p.messages.some((m) => m.skillId === s.id));
      return projects.length >= 2 ? [{ skill: s, projects }] : [];
    })
    .slice(0, 3);
  function save(text: string, source: string) {
    if (!text.trim() || rules.some((r) => r.text === text.trim())) return;
    state.updateBrandKit(kit.id, {
      rules: [{ id: crypto.randomUUID(), text: text.trim(), source, at: new Date().toISOString() }, ...rules],
    });
    setDraft("");
  }
  return (
    <section className="lf-surface space-y-3 rounded-xl p-5 text-xs">
      <h2 className="text-lg font-medium">品牌记忆</h2>
      <select
        aria-label="记忆归属品牌"
        className="studio-field"
        value={kit.id}
        onChange={(e) => {
          setBrand(e.target.value);
          setDraft("");
        }}
      >
        {state.brandKits.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      <p className="text-[var(--ink-2)]">
        从同品牌已解决的意见中找出重复要求。确认后用于新简报和对话，不回写旧稿。
      </p>
      {repeated.map(([text, sources]) => (
        <div key={text} className="flex items-center gap-2">
          <p className="flex-1">
            {text}
            <br />
            {sources.length} 次 · {sources.join("、")}
          </p>
          <button className="studio-secondary" onClick={() => save(text, sources.join("、"))}>
            采纳规则
          </button>
        </div>
      ))}
      <div className="flex gap-2">
        <input
          className="studio-field min-w-0 flex-1"
          placeholder="例如，包装正面不压字"
          aria-label="品牌规则"
          value={draft}
          maxLength={200}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          disabled={!draft.trim() || rules.some((r) => r.text === draft.trim())}
          className="studio-secondary"
          onClick={() => save(draft, "手动添加")}
        >
          记住
        </button>
      </div>
      {rules.map((r) => (
        <div key={r.id} className="flex items-center gap-3">
          <p className="flex-1">
            {r.text}
            <br />
            <span className="text-[var(--ink-3)]">
              {r.source} · {new Date(r.at).toLocaleDateString()}
            </span>
          </p>
          <button onClick={() => state.updateBrandKit(kit.id, { rules: rules.filter((v) => v.id !== r.id) })}>
            撤销规则
          </button>
        </div>
      ))}
      {recurring.map(({ skill, projects }) => (
        <p key={skill.id}>
          已在 {projects.length} 个项目用过「{skill.name}」。
          <Link
            href={
              "/skills?from=" + encodeURIComponent(projects[0].id) + "&base=" + encodeURIComponent(skill.id)
            }
            className="text-[var(--accent)]"
          >
            从最近项目提炼新技能 →
          </Link>
        </p>
      ))}
    </section>
  );
}
