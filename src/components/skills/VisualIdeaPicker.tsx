"use client";

import React, { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { matchVisualIdea, selectedVisualIdea, VISUAL_IDEAS, withVisualIdea } from "@/data/visualCraft";
import { visualIdeaUrl } from "@/data/visualIdeaArt";

const ideas = VISUAL_IDEAS.map(idea => ({
  ...idea,
  src: visualIdeaUrl(idea.code),
}));
const groups = [...new Set(ideas.map(idea => idea.group))];

export function VisualIdeaPicker({ brief, value, onChange, constraints, maxLength = Infinity }: {
  brief: string;
  value: string;
  onChange: (value: string) => void;
  constraints: string;
  maxLength?: number;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const selected = selectedVisualIdea(value);
  const match = matchVisualIdea(brief, constraints);
  const conflict = selected && selected.code !== match?.code;
  const undo = selected ? withVisualIdea(value) : value;
  const choices = open ? ideas.map(idea => {
    const pressed = selected?.code === idea.code;
    const next = pressed ? undo : withVisualIdea(value, idea.name);
    const blocked = matchVisualIdea(withVisualIdea(brief, idea.name), constraints)?.code !== idea.code;
    return { idea, pressed, next, blocked, tooLong: next.length > maxLength };
  }) : [];

  return (
    <section aria-label="视觉创意手法" className="min-w-0 border-y border-[var(--border)] py-1 text-sm">
      <div className="flex items-center gap-2">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
          className="flex min-h-10 min-w-0 flex-1 flex-wrap items-center gap-x-2 rounded-md py-1 text-left hover:text-[var(--accent)]">
          <strong>视觉创意</strong>
          <span className="text-xs text-[var(--ink-2)]">
            {selected ? "已指定 · " + selected.name : match ? "自动匹配 · " + match.name : `${groups.length} 类 · ${ideas.length} 种手法`}
          </span>
          <ChevronDown size={15} aria-hidden="true" className={open ? "ml-auto rotate-180" : "ml-auto"} />
        </button>
        {selected && (
          <button type="button" disabled={undo.length > maxLength} onClick={() => onChange(undo)}
            className="min-h-10 shrink-0 rounded-md px-1 text-xs text-[var(--accent)] hover:underline disabled:opacity-50">
            撤销指定
          </button>
        )}
      </div>
      <div aria-live="polite" className="text-xs leading-relaxed">
        {conflict && <p className="pb-2 text-[var(--down)]">指定手法与当前要求冲突，未采用。</p>}
        {match && (
          <div className="flex items-start gap-2.5 pb-2 text-[var(--ink-2)]">
            <img src={ideas.find(idea => idea.code === match.code)?.src} alt="" width={60} height={40} className="shrink-0 rounded" />
            <div>
              <p>{conflict && <strong>{match.name} · </strong>}{match.usage}</p>
              {open && <p className="mt-1 text-[var(--ink-3)]">复查 · {match.check}</p>}
            </div>
          </div>
        )}
      </div>
      <div id={id} hidden={!open} className="pb-3 pt-1">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] gap-3">
          {open && groups.map(group => (
            <fieldset key={group} className="min-w-0">
              <legend className="mb-1 text-xs text-[var(--ink-2)]">{group}</legend>
              <div className="flex flex-wrap gap-1.5">
                {choices.filter(({ idea }) => idea.group === group).map(({ idea, pressed, next, blocked, tooLong }) => (
                  <button type="button" key={idea.code} aria-pressed={pressed} disabled={blocked || tooLong}
                    title={tooLong ? "超出字数上限" : blocked ? "与当前要求冲突" : idea.usage}
                    onClick={() => onChange(next)}
                    className="flex min-h-10 items-center gap-1.5 rounded-md border border-[var(--border-strong)] px-2 text-xs enabled:hover:border-[var(--accent)] disabled:opacity-45 aria-pressed:border-[var(--accent)] aria-pressed:bg-[var(--accent-soft)]">
                    <img src={idea.src} alt="" width={36} height={24} className="shrink-0 rounded-sm" />
                    {idea.name}
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        {choices.some(c => c.blocked) && <p className="mt-2 text-xs text-[var(--ink-3)]">与当前要求冲突的手法已停用。</p>}
        {choices.some(c => c.tooLong) && <p className="mt-2 text-xs text-[var(--down)]">加入手法后会超过 {maxLength} 字，请先精简需求。</p>}
      </div>
    </section>
  );
}
