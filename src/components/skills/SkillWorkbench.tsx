"use client";

import React, { useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Bookmark,
  Check,
  Download,
  FilePlus2,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Pencil,
  Search,
  Upload,
  X,
} from "lucide-react";
import { SKILL_CATEGORIES } from "@/data/skills";
import {
  designConstraints,
  getWorkflow,
  ideaSkills,
  nextDesignSkills,
  previewLayout,
  readSkillFile,
  searchSkills,
  skillExample,
  skillExamples,
  skillFile,
  skillInstructions,
  type CustomSkillInput,
} from "@/lib/skills/workflow";
import { SkillPreview } from "./TaskStarts";
import { ReferenceRoles } from "./ReferenceRoles";
import { VisualIdeaPicker } from "./VisualIdeaPicker";
import { layoutFamilies } from "@/data/visualLayout";
import { visualLayout } from "@/data/designReviewSkills";
import { referenceLimit, type InputImage } from "@/lib/skills/references";
import { StyleProfileEditor } from "./StyleProfileEditor";
import { readStyleRules, styleSubjectInstruction } from "@/lib/skills/styleProfile";
import { useStudioStore } from "@/store/useStudioStore";
import type { SkillCategory, SkillDefinition } from "@/types/studio";

import { downloadLocal } from "@/lib/download";

const categories = SKILL_CATEGORIES.filter(
  (c) => c !== "热门推荐" && c !== "发现",
);
const mediumNames = {
  image: "图像",
  video: "视频",
  text: "文字",
  script: "分镜",
};
const field = "studio-field";
const secondary = "studio-secondary";
type Scope = "全部" | "已收藏" | "我的技能";

function SkillAuthor({
  initial,
  editId,
  onFinish,
  onCancel,
}: {
  initial: CustomSkillInput;
  editId?: string;
  onFinish: (id: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const { addCustomSkill, updateCustomSkill } = useStudioStore();
  return (
    <form
      className="skill-author space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.name.trim() || (!draft.styleProfile && !draft.systemPrompt.trim())) return;
        const updated = {
          ...draft,
          name: draft.name.trim(),
          description: draft.description.trim() || draft.name.trim(),
          positiveTrigger: draft.positiveTrigger.trim() || "按简报手动调用",
          ...(draft.styleProfile && {
            systemPrompt: draft.systemPrompt.trim() || styleSubjectInstruction,
            styleProfile: { ...draft.styleProfile, rules: readStyleRules(draft.styleProfile.rules) },
          }),
        };
        if (editId) {
          updateCustomSkill(editId, updated);
          onFinish(editId);
        } else onFinish(addCustomSkill(updated).id);
      }}
    >
      <div className="flex justify-between">
        <h2 className="text-xl font-semibold">
          {editId ? "编辑我的技能" : "新建我的技能"}
        </h2>
        <button type="button" aria-label="取消编辑" onClick={onCancel}>
          <X size={18} />
        </button>
      </div>
      <label>
        名称
        <input
          className={field}
          required
          maxLength={100}
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </label>
      <label>
        分类
        <select
          className={field}
          value={draft.category}
          onChange={(e) =>
            setDraft({ ...draft, category: e.target.value as SkillCategory })
          }
        >
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        用途
        <input
          className={field}
          value={draft.description}
          maxLength={2000}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
      </label>
      <label>
        适用条件
        <input
          className={field}
          value={draft.positiveTrigger}
          maxLength={1500}
          onChange={(e) =>
            setDraft({ ...draft, positiveTrigger: e.target.value })
          }
        />
      </label>
      {draft.styleProfile && (
        <StyleProfileEditor profile={draft.styleProfile} onChange={(rules) =>
          setDraft({ ...draft, styleProfile: { ...draft.styleProfile!, rules } })
        } />
      )}
      <label>
        {draft.styleProfile ? "补充制作要求" : "制作指令"}
        <textarea
          rows={6}
          required={!draft.styleProfile}
          maxLength={draft.styleProfile ? 12000 : 60000}
          className={field}
          value={draft.systemPrompt}
          onChange={(e) => setDraft({ ...draft, systemPrompt: e.target.value })}
        />
      </label>
      {draft.workflow && (
        <details className="space-y-3 rounded-lg border border-[var(--border)] p-3">
          <summary>编辑步骤与交付物</summary>
          <label>
            制作步骤（每行一步）
            <textarea
              className={field}
              rows={3}
              value={draft.workflow.steps.join("\n")}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  workflow: {
                    ...draft.workflow!,
                    steps: e.target.value.split("\n"),
                  },
                })
              }
            />
          </label>
          {draft.workflow.deliverables.map((item, i) => (
            <label key={i}>
              {item.name}
              <textarea
                className={field}
                rows={2}
                value={item.instruction}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    workflow: {
                      ...draft.workflow!,
                      deliverables: draft.workflow!.deliverables.map(
                        (d, index) =>
                          index === i
                            ? { ...d, instruction: e.target.value }
                            : d,
                      ),
                    },
                  })
                }
              />
            </label>
          ))}
          <label>
            验收要求（每行一项）
            <textarea
              className={field}
              value={draft.workflow.checks.join("\n")}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  workflow: {
                    ...draft.workflow!,
                    checks: e.target.value.split("\n"),
                  },
                })
              }
            />
          </label>
        </details>
      )}
      {!draft.workflow && (
        <label>
          交付类型
          <select
            className={field}
            value={
              draft.recommendedNodeTypes.includes("video")
                ? "video"
                : draft.recommendedNodeTypes.includes("image")
                  ? "image"
                  : "text"
            }
            onChange={(e) =>
              setDraft({
                ...draft,
                recommendedNodeTypes:
                  e.target.value === "video"
                    ? ["text", "image", "video"]
                    : e.target.value === "image"
                      ? ["text", "image"]
                      : ["text"],
              })
            }
          >
            <option value="text">文字</option>
            <option value="image">文字与图像</option>
            <option value="video">文字、关键帧与视频</option>
          </select>
        </label>
      )}
      <div className="flex gap-2">
        <button className="lf-btn-primary rounded-lg px-4 py-2">
          保存技能
        </button>
        <button type="button" className={secondary} onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  );
}

function RunBrief({
  skill,
  projectId,
}: {
  skill: SkillDefinition;
  projectId?: string;
}) {
  const router = useRouter();
  const {
    projects,
    assets,
    brandKits,
    activeBrandKitId,
    designPreference,
    launchSkill,
    pushToast,
  } = useStudioStore();
  const existing = projects.find((p) => p.id === projectId && !p.deleted);
  const inputId = useSearchParams().get("input");
  const input = existing?.nodes.find(n => n.id === inputId && nextDesignSkills(n).some(next => next.id === skill.id));
  const [subject, setSubject] = useState(input && existing ? existing.name.slice(0,160) : "");
  const [details, setDetails] = useState(input?.data.content || "");
  const [brandId, setBrandId] = useState(
    existing?.brandKitId || activeBrandKitId || "",
  );
  const examples = skillExamples(skill, assets);
  const [references, setReferences] = useState<InputImage[]>(() => {
    const ref = skillExample(skill, assets);
    return ref ? [ref] : [];
  });
  const api = useStudioStore((s) => s.apiConfig);
  const workflow = getWorkflow(skill);
  const limit =
    skill.responseMode === "visual-text"
      ? 4
      : workflow.deliverables.some((d) => d.nodeType === "image")
        ? referenceLimit(api.imageProtocol, api.imageModel)
        : 1;
  const busy = references.length > limit || details.length > 3500;
  const brand = brandKits.find(b => b.id === brandId);
  const preview = skill.id === visualLayout.id && previewLayout([subject, details].join("\n"), brand, designPreference);
  return (
    <form
      className="skill-author space-y-3 border-t border-[var(--border-strong)] pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!subject.trim() || !details.trim() || busy) return;
        try {
          const id = launchSkill(
            skill,
            {
              subject,
              details,
              reference: references[0] ?? null, references,
              brand,
            },
            projectId,
          );
          router.push("/canvas/" + id);
        } catch (err) {
          pushToast(
            err instanceof Error ? err.message : "未能创建画布",
            "error",
          );
        }
      }}
    >
      <h3 className="text-lg font-semibold">制作简报</h3>
      {input && (
        <p className="text-sm text-[var(--ink-2)]">
          已带入「{input.data.label}」的文字。请核对后补充本次要求，图片需另选。
          {details.length > 3500 && "请精简至 3500 字以内。"}
        </p>
      )}
      {examples.length > 0 && (
        <div>
          <p className="mb-2 text-xs text-[var(--ink-2)]">
            {skill.styleProfile ? "风格来源图 · 供对照" : "这项 Skill 的参考图 · 点击切换本次示例"}
          </p>
          <div className="flex flex-wrap gap-2">
            {examples.map(a => skill.styleProfile ? (
              <img key={a.id} src={a.url} alt={a.name} title={a.name} className="h-11 w-14 rounded-md object-cover"/>
            ) : <button key={a.id} type="button" title={a.name} aria-label={"使用风格参考图 " + a.name}
              aria-pressed={references[0]?.url === a.url} onClick={() => setReferences([{name:a.name,url:a.url}])}
              className={"overflow-hidden rounded-md border-2 " + (references[0]?.url === a.url ? "border-[var(--accent)]" : "border-transparent")}>
              <img src={a.url} alt="" className="h-11 w-14 object-cover"/>
            </button>)}
          </div>
        </div>
      )}
      <label>
        项目主题
        <input
          className={field}
          value={subject}
          required
          maxLength={160}
          placeholder="例如，山野茶铺冬季限定礼盒"
          onChange={(e) => setSubject(e.target.value)}
        />
      </label>
      <label>
        {workflow.inputLabel}
        <textarea
          required
          rows={2}
          maxLength={3500}
          value={details}
          placeholder={workflow.inputHint}
          className={field}
          onChange={(e) => setDetails(e.target.value)}
        />
      </label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label>
          品牌套件
          <select
            className={field}
            value={brandId}
            onChange={(e) => setBrandId(e.target.value)}
          >
            <option value="">通用</option>
            {brandKits.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {ideaSkills.has(skill.id) && (
        <VisualIdeaPicker
          brief={[subject, details].join("\n")} value={details} onChange={setDetails}
          constraints={designConstraints(brand, designPreference)} maxLength={3500}
        />
      )}
      {skill.id === visualLayout.id && (
        <section aria-label="排版手法预演" className="space-y-2 border-l-2 border-[var(--accent)] pl-3 text-sm leading-relaxed">
          <h4 className="font-semibold">排版手法预演</h4>
          <p aria-live="polite" className="whitespace-pre-line text-[var(--ink-2)]">
            {preview || "按文字描述和品牌要求匹配。可试「茶礼海报重心失衡，不用线条，给三种方向」。"}
          </p>
          <details>
            <summary className="cursor-pointer text-[var(--accent)]">
              {layoutFamilies.length} 类问题 · {layoutFamilies.flatMap(f => f.methods).length} 种手法
            </summary>
            {layoutFamilies.map(f => (
              <div key={f.problem} className="mt-2">
                <strong>{f.problem}</strong>
                <p className="text-[var(--ink-2)]">{f.methods.map(m => m.name).join("、")}</p>
              </div>
            ))}
          </details>
        </section>
      )}
      <ReferenceRoles
        review={skill.responseMode === "visual-text"}
        firstDraft={skill.id === visualLayout.id}
        images={references}
        onChange={setReferences}
        limit={limit}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          disabled={!subject.trim() || !details.trim() || busy}
          className="lf-btn-primary ml-auto inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm"
        >
          {existing ? "加入当前画布" : "创建工作流画布"}
          <ArrowRight size={15} />
        </button>
      </div>
    </form>
  );
}

export function SkillWorkbench() {
  const params = useSearchParams();
  const router = useRouter();
  const state = useStudioStore();
  const all = state.getAllSkills();
  const projectId = params.get("project") || undefined;
  const sourceProject = state.projects.find(
    (p) => p.id === params.get("from") && !p.deleted,
  );
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("全部");
  const [category, setCategory] = useState("");
  const [medium, setMedium] = useState("");
  const [selected, setSelected] = useState(
    params.get("skill") || "promo-system",
  );
  const baseSkill = all.find(s=>s.id===params.get("base")&&sourceProject?.messages.some(m=>m.skillId===s.id));
  const initialDraft = (): CustomSkillInput => {
    if(baseSkill&&sourceProject){
      const {id,source,usageCount,exampleAssetIds,...original}=baseSkill;
      const brand=state.brandKits.find(b=>b.id===sourceProject.brandKitId);
      const rules=brand?.rules?.map(r=>r.text)??[];
      return {...original,name:(brand?.name||sourceProject.name)+" · "+baseSkill.name,
        systemPrompt:[original.systemPrompt,...rules.map(rule=>"已确认制作要求 · "+rule)].join("\n").slice(0,60000)};
    }
    return {
    name: sourceProject ? sourceProject.name + " · 工作方法" : "",
    category: "通用创作",
    description: "",
    positiveTrigger: "",
    systemPrompt: sourceProject
      ? [
          ...sourceProject.messages
            .filter((m) => m.role === "assistant")
            .slice(-2)
            .map((m) => m.content.slice(0, 1000)),
          ...sourceProject.nodes
            .filter((n) => n.data.nodeType !== "upload")
            .slice(0, 10)
            .map((n) => "交付 " + n.data.label),
        ]
          .join("\n")
          .slice(0, 6000)
      : "",
    recommendedNodeTypes: sourceProject?.nodes.some(
      (n) => n.data.nodeType === "video",
    )
      ? ["text", "image", "video"]
      : ["text", "image"],
  };
  };
  const [author, setAuthor] = useState<{
    draft: CustomSkillInput;
    editId?: string;
  } | null>(() => (params.has("from") ? { draft: initialDraft() } : null));
  const [error, setError] = useState("");
  const importer = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const revealDetail = () => {
    if (window.matchMedia("(max-width: 1279px)").matches) {
      requestAnimationFrame(() =>
        detailRef.current?.scrollIntoView({ block: "start" }),
      );
    }
  };
  const filtered = searchSkills(all, query)
    .filter(
      (s) =>
        (!category || s.category === category) &&
        (!medium ||
          getWorkflow(s).deliverables.some((d) => d.nodeType === medium)) &&
        (scope === "全部" ||
          (scope === "已收藏"
            ? state.favoriteSkillIds.includes(s.id)
            : s.source === "custom")),
    )
    .sort((a, b) => Number(Boolean(b.workflow)) - Number(Boolean(a.workflow)));
  const selectedSkill = filtered.find((s) => s.id === selected) || filtered[0];
  const workflow = selectedSkill && getWorkflow(selectedSkill);
  const showSkill = (id: string) => {
    setSelected(id);
    setAuthor(null);
    setQuery("");
    setCategory("");
    setMedium("");
    setScope("我的技能");
    setError("");
  };
  async function importFile(f?: File) {
    if (!f) return;
    try {
      if (f.size > 131072) throw new Error("技能文件上限为 128 KB");
      const draft = readSkillFile(await f.text(), f.name);
      setAuthor({ draft });
      setError("");
      revealDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : "读取失败");
    }
  }
  const detail = (
    <div className="space-y-5">
      {selectedSkill && workflow && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-xl font-semibold sm:text-2xl">{selectedSkill.name}</h2>
              <p className="mt-1 text-xs text-[var(--ink-3)]">{selectedSkill.category}</p>
            </div>
            <div className="flex gap-1">
              <button
                className={secondary}
                title="收藏技能"
                aria-label="收藏技能"
                aria-pressed={state.favoriteSkillIds.includes(selectedSkill.id)}
                onClick={() => state.toggleFavoriteSkill(selectedSkill.id)}
              >
                <Bookmark
                  size={15}
                  fill={
                    state.favoriteSkillIds.includes(selectedSkill.id)
                      ? "currentColor"
                      : "none"
                  }
                />
              </button>
              <button
                className={secondary}
                title="导出技能 JSON"
                aria-label="导出技能 JSON"
                onClick={() =>
                  downloadLocal(
                    skillFile(selectedSkill),
                    selectedSkill.name + ".json",
                  )
                }
              >
                <Download size={15} />
              </button>
              <button
                className={secondary}
                title={
                  selectedSkill.source === "custom" ? "编辑技能" : "复制并编辑"
                }
                aria-label={
                  selectedSkill.source === "custom" ? "编辑技能" : "复制并编辑"
                }
                onClick={() =>
                  setAuthor({
                    draft: {
                      ...selectedSkill,
                      name:
                        selectedSkill.name +
                        (selectedSkill.source === "custom" ? "" : " · 自用"),
                    },
                    editId:
                      selectedSkill.source === "custom"
                        ? selectedSkill.id
                        : undefined,
                  })
                }
              >
                <Pencil size={15} />
              </button>
            </div>
          </div>
          {selectedSkill.responseMode === "visual-text" && (
            <p className="text-sm text-[var(--ink-2)]">{selectedSkill.description}</p>
          )}
          <SkillPreview skill={selectedSkill} projects={state.projects} />
          <div>
            <h3 className="mb-2 text-base font-semibold">
              制作步骤
            </h3>
            <ol className="lf-reading list-decimal space-y-2 pl-5 text-[var(--ink-2)] marker:text-[var(--ink-3)]">
              {workflow.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </div>
          <div>
            <h3 className="mb-2 text-base font-semibold">
              交付物
            </h3>
            <div className="divide-y divide-[var(--border)]">
              {workflow.deliverables.map((d, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-2 py-2 text-sm"
                  title={d.instruction}
                >
                  <span>{d.name}</span>
                  <span className="shrink-0 font-mono text-xs text-[var(--ink-3)]">
                    {mediumNames[d.nodeType]} {d.aspectRatio}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-2 text-sm text-[var(--ink-2)]">
            {workflow.checks.map((c, i) => (
              <p key={i} className="flex gap-2">
                <Check size={13} className="mt-0.5 shrink-0 text-[var(--up)]" />
                {c}
              </p>
            ))}
          </div>
          {selectedSkill.styleProfile && (
            <details className="rounded-lg border border-[var(--border)] p-3 text-sm">
              <summary className="cursor-pointer">生成时使用的风格规则</summary>
              <p className="mt-2 whitespace-pre-line leading-relaxed text-[var(--ink-2)]">
                {skillInstructions(selectedSkill)}
              </p>
            </details>
          )}
          <RunBrief
            key={[selectedSkill.id, projectId, params.get("input")].join(":")}
            skill={selectedSkill}
            projectId={projectId}
          />
        </>
      )}
    </div>
  );
  return (
    <div className="mx-auto max-w-[1440px] space-y-5 p-4 md:p-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold sm:text-page">技能工作台</h1>
          <p className="mt-1.5 text-base text-[var(--ink-2)]">
            选择制作方法，查看交付物，再把简报带到画布。
          </p>
        </div>
        <div className="flex gap-2">
          <button
            className={secondary}
            onClick={() => importer.current?.click()}
          >
            <Upload size={14} />
            导入技能
          </button>
          <button
            className="lf-btn-primary inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm"
            onClick={() => {
              setAuthor({ draft: initialDraft() });
              setError("");
              revealDetail();
            }}
          >
            <FilePlus2 size={15} />
            新建技能
          </button>
        </div>
      </header>
      <input
        ref={importer}
        type="file"
        accept=".json,.md,application/json,text/markdown"
        hidden
        onChange={(e) => {
          void importFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && (
        <p role="alert" className="text-[var(--down)]">
          {error}
        </p>
      )}
      {projectId && (
        <button
          className={secondary}
          onClick={() => router.push("/canvas/" + projectId)}
        >
          <FolderOpen size={14} />
          返回当前画布
        </button>
      )}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(21rem,0.82fr)_minmax(0,1.18fr)]">
        <section className="min-w-0 xl:sticky xl:top-6">
          <div className="flex flex-wrap gap-2">
            {(["全部", "已收藏", "我的技能"] as const).map((s) => (
              <button
                key={s}
                aria-pressed={scope === s}
                className={secondary}
                onClick={() => {
                  setScope(s);
                  setAuthor(null);
                }}
              >
                {s}
              </button>
            ))}
          </div>
          <label className="relative mt-3 block">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)]"
            />
            <input
              aria-label="搜索技能或交付物"
              className={field + " !pl-9"}
              value={query}
              placeholder="搜索技能或交付物"
              onChange={(e) => {
                setQuery(e.target.value);
                setAuthor(null);
              }}
            />
          </label>
          <div className="mt-2 flex gap-2">
            <select
              aria-label="技能分类"
              className={field}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">所有分类</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="交付类型"
              className={field}
              value={medium}
              onChange={(e) => setMedium(e.target.value)}
            >
              <option value="">所有交付类型</option>
              {Object.entries(mediumNames).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="my-3 text-xs tabular-nums text-[var(--ink-3)]">
            {filtered.length} 项技能
          </div>
          <div className="max-h-[42dvh] space-y-1 overflow-y-auto px-1 py-1 xl:max-h-[max(16rem,calc(100dvh-19rem))]">
            {filtered.map((s) => (
              <button
                key={s.id}
                aria-pressed={selectedSkill?.id === s.id}
                className="skill-row"
                onClick={() => {
                  setSelected(s.id);
                  setAuthor(null);
                  revealDetail();
                }}
              >
                <Layers
                  size={15}
                  className="mt-1 shrink-0 text-[var(--ink-3)]"
                />
                <span className="min-w-0 flex-1">
                  <strong className="block break-words text-base font-medium">
                    {s.name}
                  </strong>
                  <span className="mt-1 block truncate text-meta text-[var(--ink-3)]">
                    {getWorkflow(s)
                      .deliverables.map((d) => d.name)
                      .join(" · ")}
                  </span>
                </span>
                {state.favoriteSkillIds.includes(s.id) && (
                  <Bookmark size={13} className="text-[var(--accent)]" />
                )}
              </button>
            ))}
            {!filtered.length && (
              <p className="p-3 text-sm text-[var(--ink-3)]">
                没有符合条件的技能。
              </p>
            )}
          </div>
        </section>
        <section
          ref={detailRef}
          className="lf-surface min-w-0 scroll-mt-4 rounded-xl p-4 md:p-6"
        >
          {author ? (
            <SkillAuthor
              key={
                author.editId ||
                author.draft.name + "-" + author.draft.systemPrompt
              }
              initial={author.draft}
              editId={author.editId}
              onFinish={showSkill}
              onCancel={() => setAuthor(null)}
            />
          ) : selectedSkill ? (
            detail
          ) : (
            <p className="text-sm text-[var(--ink-3)]">
              调整筛选条件以查看制作方法。
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
