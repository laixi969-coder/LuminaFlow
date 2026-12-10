"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Download,
  ExternalLink,
  FolderOpen,
  ScanSearch,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { StudioImage } from "@/components/StudioImage";
import { StyleProfileEditor } from "@/components/skills/StyleProfileEditor";
import { studioImageUrl, type StudioImageKey } from "@/data/studioImages";
import { downloadLocal } from "@/lib/download";
import { skillFile } from "@/lib/skills/workflow";
import { fillStyleRules, readStyleRules, styleSubjectInstruction, type StyleRules } from "@/lib/skills/styleProfile";
import { useStudioStore } from "@/store/useStudioStore";
import { operationHeaders } from "@/lib/operations/activity";
import {
  analyzeReferences,
  createReferenceSkill,
  maxStyleReferences,
  readReferenceFile,
  styleImageTypes,
  visionThumbnail,
  type ReferenceAnalysis,
} from "@/lib/skills/referenceStyle";

const collectors = [
  {
    name: "审美图采集助手",
    description:
      "从 Pinterest、小红书、花瓣下载图片或视频。下载的图片可在下方导入。",
    url: "https://chromewebstore.google.com/detail/%F0%9F%8C%9F-%E5%AE%A1%E7%BE%8E%E5%9B%BE%E9%87%87%E9%9B%86%E5%8A%A9%E6%89%8B/jfmmomadahejgfcdkiimajcchjkmkhal",
  },
  {
    name: "Lovart Clipper",
    description:
      "将小红书等站点的图片保存到 Lovart 灵感库。在 LuminaFlow 使用时，请导入图片文件。",
    url: "https://chromewebstore.google.com/detail/lovart-clipper-collect-we/bkaheknlfjbmlnmlkmdjkcnfklnjbgeg",
  },
];

const sampleReferences: { image: StudioImageKey; name: string }[] = [
  { image: "coast-sunglasses", name: "海岸墨镜" },
  { image: "ice-oral-care", name: "冰蓝薄荷" },
  { image: "green-cleanser", name: "晨光洁面" },
];

function InspirationStudio() {
  const router = useRouter();
  const { assets, addAsset, addCustomSkill, apiConfig, setApiModalOpen } =
    useStudioStore();
  const library = assets.filter(
    (a) => !a.deleted && (a.type === "image" || a.type === "character"),
  );
  const [ids, setIds] = useState<string[]>([]);
  const selected = ids.flatMap((id) => library.filter((a) => a.id === id));
  const [analysis, setAnalysis] = useState<ReferenceAnalysis | null>(null);
  const [instructions, setInstructions] = useState(styleSubjectInstruction);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<"import" | "analyze" | "vision" | null>(
    null,
  );
  const [error, setError] = useState("");
  const [visionModel, setVisionModel] = useState("");
  const upload = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const current =
    analysis &&
    selected.length === analysis.samples.length &&
    selected.every(
      (a, i) =>
        a.id === analysis.samples[i].reference.id &&
        a.url === analysis.samples[i].reference.url,
    )
      ? analysis
      : null;

  function changeSelection(next: string[]) {
    if (next.length > maxStyleReferences) {
      setError("本次最多比较 4 张图片。可先取消一张再添加。");
      return;
    }
    setIds(next);
    setAnalysis(null);
    setInstructions(styleSubjectInstruction);
    setVisionModel("");
    setError("");
  }

  async function importFiles(files: File[]) {
    if (!files.length || busy) return;
    if (files.length + selected.length > maxStyleReferences) {
      setError("本次最多比较 4 张图片，请减少选择数量。");
      return;
    }
    setBusy("import");
    setError("");
    try {
      const imported = await Promise.all(
        files.map(async (file) => {
          try {
            return { name: file.name, url: await readReferenceFile(file) };
          } catch {
            throw new Error(
              "无法导入「" +
                file.name +
                "」，请选择可读取的 JPG、PNG 或 WebP 图片。",
            );
          }
        }),
      );
      const stored = imported.map((img) =>
        addAsset({ ...img, type: "image", source: "灵感参考 · 本地导入" }),
      );
      changeSelection([
        ...selected.map((a) => a.id),
        ...stored.map((a) => a.id),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "导入失败");
    } finally {
      setBusy(null);
    }
  }

  async function analyze() {
    if (!selected.length || busy) return;
    setBusy("analyze");
    setError("");
    try {
      const report = await analyzeReferences(selected);
      setAnalysis(report);
      setVisionModel("");
      setName(
        selected[0].name.replace(/\.[^.]+$/, "").slice(0, 65) + " · 视觉风格",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "未能分析这些图片");
    } finally {
      setBusy(null);
    }
  }

  async function refine() {
    if (!current || busy) return;
    const request = new AbortController();
    controller.current = request;
    setBusy("vision");
    setError("");
    try {
      const images = await Promise.all(selected.map(visionThumbnail));
      const { llmApiKey, llmBaseUrl, llmModel } = apiConfig;
      const response = await fetch("/api/reference-style", {
        method: "POST",
        headers: operationHeaders(useStudioStore.getState().activeTeamId),
        body: JSON.stringify({
          images,
          apiConfig: { llmApiKey, llmBaseUrl, llmModel },
        }),
        signal: request.signal,
      });
      const data = await response.json();
      if (!response.ok || !data.styleRules)
        throw new Error(data.error || "视觉分析暂不可用");
      updateRules(fillStyleRules(current.profile, readStyleRules(data.styleRules)));
      setVisionModel(data.model);
    } catch (e) {
      if (!request.signal.aborted)
        setError(e instanceof Error ? e.message : "视觉分析失败");
    } finally {
      if (!request.signal.aborted) setBusy(null);
    }
  }

  function updateRules(rules: StyleRules) {
    setAnalysis((report) => report && ({
      ...report, profile: { ...report.profile, rules },
    }));
  }

  function save(asFile = false) {
    if (!current || !name.trim() || busy) return;
    const draft = createReferenceSkill(name, instructions, current);
    if (asFile) downloadLocal(skillFile(draft), "style.json");
    else router.push("/skills?skill=" + encodeURIComponent(addCustomSkill(draft).id));
  }

  return (
    <div className="mx-auto max-w-[1240px] space-y-5 px-4 py-6 sm:px-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            灵感采集与风格 Skill
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-2)]">
            从参考图里提取视觉规则，下次换个主题也能沿用。
          </p>
        </div>
        <Link href="/workspace?tab=assets" className="studio-secondary">
          <FolderOpen size={15} />
          素材库
        </Link>
      </header>
      <section
        className="lf-surface rounded-xl px-4 py-4 sm:px-5"
        aria-label="网页采集插件"
      >
        <h2 className="mb-3 text-sm font-semibold">网页采集插件</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {collectors.map((tool) => (
            <a
              key={tool.name}
              href={tool.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-start gap-3 rounded-lg border border-[var(--border)] bg-[var(--page)] px-3 py-3 hover:border-[var(--accent)]"
              aria-label={tool.name + " · Chrome 应用商店"}
            >
              <span className="min-w-0 flex-1">
                <strong className="text-sm font-medium text-[var(--ink-1)] group-hover:text-[var(--accent)]">
                  {tool.name}
                </strong>
                <span className="mt-1 block text-xs leading-relaxed text-[var(--ink-2)]">
                  {tool.description}
                </span>
              </span>
              <ExternalLink
                size={15}
                className="mt-0.5 shrink-0 text-[var(--ink-3)]"
              />
            </a>
          ))}
        </div>
      </section>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)]">
        <section className="lf-surface space-y-4 rounded-xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">参考图</h2>
            <button
              className="studio-secondary"
              disabled={!!busy}
              onClick={() => upload.current?.click()}
            >
              <Upload size={15} />
              导入参考图
            </button>
          </div>
          <input
            ref={upload}
            hidden
            type="file"
            multiple
            accept={styleImageTypes.join(",")}
            aria-label="导入本地参考图片"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void importFiles(files);
            }}
          />
          <p className="text-xs leading-relaxed text-[var(--ink-2)]">
            选择 1 至 4 张。多张图片等权采样，第一张决定建议画幅。
          </p>
          {library.length ? (
            <div className="grid max-h-[365px] grid-cols-3 gap-2 overflow-y-auto">
              {library.map((asset) => {
                const index = selected.findIndex((a) => a.id === asset.id);
                return (
                  <button
                    key={asset.id}
                    type="button"
                    disabled={!!busy}
                    aria-pressed={index >= 0}
                    aria-label={asset.name}
                    onClick={() =>
                      changeSelection(
                        index >= 0
                          ? selected
                              .filter((a) => a.id !== asset.id)
                              .map((a) => a.id)
                          : [...selected.map((a) => a.id), asset.id],
                      )
                    }
                    className={
                      "relative overflow-hidden rounded-lg border text-left " +
                      (index >= 0
                        ? "border-[var(--accent)]"
                        : "border-[var(--border)]")
                    }
                  >
                    <img
                      src={asset.url}
                      alt=""
                      loading="lazy"
                      className="aspect-[4/3] w-full bg-[var(--page)] object-cover"
                    />
                    {index >= 0 && (
                      <span className="absolute right-1 top-1 flex items-center rounded bg-[var(--accent)] px-1 text-[10px] font-semibold text-black">
                        <Check size={10} />
                        {index + 1}
                      </span>
                    )}
                    <span className="block truncate px-2 py-1.5 text-xs">
                      {asset.name}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border border-[var(--border)] p-3">
              <div className="grid grid-cols-3 gap-2">
                {sampleReferences.map(({ image, name }) => (
                  <figure key={image}>
                    <StudioImage image={image} sizes="150px" className="aspect-[4/3] w-full rounded-md object-cover" />
                    <figcaption className="mt-1.5 text-xs text-[var(--ink-2)]">{name}</figcaption>
                  </figure>
                ))}
              </div>
              <button
                type="button"
                className="studio-secondary"
                disabled={!!busy}
                onClick={() => {
                  const examples = sampleReferences.map(({ image, name }) =>
                    addAsset({ name, url: studioImageUrl(image), type: "image", source: "灵感参考 · 内置示例" }),
                  );
                  changeSelection(examples.map((asset) => asset.id));
                }}
              >
                使用这 3 张示例图
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--ink-3)]" role="status">
              已选 {selected.length} / {maxStyleReferences}
            </span>
            <button
              onClick={analyze}
              disabled={!selected.length || !!busy || !!current}
              className="lf-btn-primary inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm"
            >
              <ScanSearch size={15} />
              {busy === "analyze" ? "正在分析…" : "分析参考图"}
            </button>
          </div>
        </section>

        <section
          className="lf-surface space-y-4 rounded-xl p-4 sm:p-5"
          aria-label="风格分析"
        >
          <h2 className="text-lg font-semibold">风格分析</h2>
          {current ? (
            <>
              <div>
                <h3 className="mb-2 text-xs text-[var(--ink-2)]">参考色板</h3>
                <div className="flex flex-wrap gap-2">
                  {current.profile.measurements.colors.map(({ hex, percent }) => (
                    <span
                      key={hex}
                      className="inline-flex items-center gap-1.5 font-mono text-xs"
                    >
                      <span
                        aria-hidden="true"
                        className="h-5 w-5 rounded border border-[var(--border-strong)]"
                        style={{ backgroundColor: hex }}
                      />
                      {hex} · {percent}%
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-xs text-[var(--ink-3)]">
                  占比按各参考图的可见像素等权估算，最多显示五种颜色。
                </p>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {current.samples.map((s) => (
                  <div
                    key={s.reference.id}
                    className="flex items-center gap-2 py-2 text-xs"
                  >
                    <img
                      src={s.reference.url}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded object-cover"
                    />
                    <div className="min-w-0">
                      <strong className="block truncate font-medium">
                        {s.reference.name}
                      </strong>
                      <span className="text-[var(--ink-2)]">
                        {s.width} × {s.height} · {s.tone} · {s.contrast} ·{" "}
                        {s.chroma} · {s.emphasis}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <details className="rounded-lg border border-[var(--border)] p-3 text-xs text-[var(--ink-2)]">
                <summary className="cursor-pointer font-medium text-[var(--ink-1)]">
                  用视觉模型细化字体、构图和材质
                </summary>
                <p className="my-2 leading-relaxed">
                  所选参考图的缩略图会发送给 API
                  配置中的对话模型。模型需要支持图片输入。
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    className="studio-secondary"
                    disabled={!!busy || !!visionModel}
                    onClick={refine}
                  >
                    {busy === "vision" ? "分析中…" : "用视觉模型分析"}
                  </button>
                  <button
                    className="studio-secondary"
                    onClick={() => setApiModalOpen(true)}
                  >
                    配置 API
                  </button>
                </div>
                {visionModel && (
                  <p className="mt-2" role="status">
                    {visionModel} 的分析已加入风格规则。
                  </p>
                )}
              </details>
              <StyleProfileEditor profile={current.profile} onChange={updateRules} disabled={!!busy} />
              <label className="block text-sm">
                补充制作要求
                <textarea
                  className="studio-field mt-1.5" rows={2} maxLength={12000}
                  value={instructions} onChange={(e) => setInstructions(e.target.value)}
                />
              </label>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save();
                }}
                className="space-y-3 border-t border-[var(--border)] pt-4"
              >
                <label className="block text-sm">
                  Skill 名称
                  <input
                    required
                    maxLength={100}
                    className="studio-field mt-1.5"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={!name.trim() || !!busy}
                    className="lf-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm"
                  >
                    保存风格 Skill
                    <ArrowRight size={15} />
                  </button>
                  <button type="button" className="studio-secondary"
                    disabled={!name.trim() || !!busy} onClick={() => save(true)}>
                    <Download size={15} /> 导出 style.json
                  </button>
                </div>
              </form>
            </>
          ) : (
            <p className="text-sm leading-relaxed text-[var(--ink-2)]">
              选图并分析后，这里会显示实测配色、明暗对比和细节分布。编辑这些规则后即可保存为
              Skill。
            </p>
          )}
        </section>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-[var(--down)]/40 bg-[var(--bg)] p-3 text-sm text-[var(--down)]"
        >
          {error}
        </p>
      )}
    </div>
  );
}

export default function InspirationPage() {
  return (
    <AppShell>
      <InspirationStudio />
    </AppShell>
  );
}
