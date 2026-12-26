"use client";
import { projectTitle } from "@/lib/director/delivery";
import {Delivery} from "./Delivery";
import { activity } from "@/lib/operations/activity";
import { useStudioStore } from "@/store/useStudioStore";
import { useState } from "react";
import { Download, X } from "lucide-react";
import type { CanvasProject, StudioNode } from "@/types/studio";
import {
  loadImage,
  newCanvas,
  renderBase,
  type ArtLayer,
} from "@/lib/artwork/layout";
import { artSource } from "./ArtworkEditor";
import { exportArtwork, type ArtPage } from "@/lib/artwork/export";
import { preparePrintPage, type PrintPage } from "@/lib/artwork/print";
import { PrintProof } from "./PrintProof";
import { downloadLocal } from "@/lib/download";

function wrapText(
  text: string,
  width: number,
  context: CanvasRenderingContext2D,
) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const char of paragraph) {
      if (line && context.measureText(line + char).width > width) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
    lines.push(line);
  }
  return lines;
}
function textPages(n: StudioNode, print: boolean): ArtPage[] {
  // Preserve the existing line breaks. Draw at 3x for a 300 ppi A4 landscape proof.
  const base = print ? newCanvas(3600, 2025) : newCanvas(1200, 675),
    ctx = base.getContext("2d")!;
  ctx.fillStyle = print ? "#ffffff" : "#161b24";
  ctx.fillRect(0, 0, base.width, base.height);
  ctx.font = "600 21.6px sans-serif";
  const lines = wrapText(
    n.data.content || n.data.prompt || n.data.label,
    1040,
    ctx,
  );
  const pages: ArtPage[] = [];
  for (let start = 0; start < lines.length; start += 17) {
    const title: ArtLayer = {
      id: "title",
      kind: "text",
      text: n.data.label,
      width: 0.88,
      height: 0.058,
      x: 0.06,
      y: 0.07,
      color: print ? "#704108" : "#e5a03b",
    };
    const body: ArtLayer = {
      ...title,
      id: "body",
      text: lines.slice(start, start + 17).join("\n"),
      height: 0.032,
      y: 0.19,
      color: print ? "#161b24" : "#eef0f6",
    };
    pages.push({ name: n.data.label, base, layers: [title, body] });
  }
  return pages;
}
export function ProjectFiles(props:{project:CanvasProject;onClose:()=>void}){
  const [custom,setCustom]=useState(false);
  if(props.project.director&&!custom)return <Delivery {...props} choose={()=>setCustom(true)}/>;
  return <ProjectPages {...props} />;
}
function ProjectPages({
  project,
  onClose,
}: {
  project: CanvasProject;
  onClose: () => void;
}) {
  const activeTeamId = useStudioStore((s) => s.activeTeamId);
  const team = project.teamId ?? activeTeamId;
  const files = project.nodes.filter(
    (n) =>
      n.data.outputUrl ||
      (n.data.nodeType === "text" && n.data.content) ||
      (n.data.nodeType === "script" &&
        (n.data.content || n.data.shots?.length)),
  );
  const pages = files.filter((n) => n.data.outputMediaType !== "video");
  const [ids, setIds] = useState<string[]>(() =>
    pages.filter(n=>!project.director || project.director.steps.some(s=>s.id===n.id && s.deliver)).slice(0,24).map(n=>n.id),
  );
  const [format, setFormat] = useState("pptx"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [proof, setProof] = useState<PrintPage[]>();
  async function run() {
    setBusy(true);
    setError("");
    try {
      const choose = ids.map((id) => {
        const page = pages.find((p) => p.id === id);
        if (!page) throw Error("所选节点已改变，请重新选择后导出");
        return page;
      });
      if (!choose.length || choose.length > 24)
        throw new Error("每次请选择 1 至 24 个节点");
      const output: ArtPage[] = [];
      const print: PrintPage[] = [];
      const fullSize = format === "pdf" || (format === "psd" && choose.length === 1);
      for (const n of choose) {
        if (n.data.outputUrl) {
          const { source, layout } = artSource(project, n);
          if (n.data.artwork && source === n && ["pptx", "psd"].includes(format))
            throw Error(n.data.label + " 的底图已更换或缺失，无法保留可编辑图层。请恢复底图或导出 PDF 校样。");
          const im = await loadImage(source.data.outputUrl!);
          const page = {
            name: n.data.label,
            base: renderBase(im, layout, fullSize ? 4096 : format === "gif" ? 640 : 1200),
            layers: layout.layers,
          };
          if (format === "pdf") print.push(await preparePrintPage(page, { image: im, layout }));
          else output.push(page);
        } else {
          const shots = n.data.shots
            ?.map((s) =>
              [s.shot, s.duration, s.visual, s.camera, s.voiceover]
                .filter(Boolean)
                .join(" / "),
            )
            .join("\n");
          const text = textPages({
            ...n,
            data: { ...n.data, content: [n.data.content, shots].filter(Boolean).join("\n") },
          }, format === "pdf");
          if (format === "pdf") {
            for (const page of text) print.push(await preparePrintPage(page));
          } else output.push(...text);
        }
      }
      if (format === "pdf") return setProof(print);
      await exportArtwork(format, projectTitle(project), output);
      activity("export", format, project.id, team);
    } catch (e) {
      setError(e instanceof Error ? e.message : "交付文件生成失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="项目交付文件"
    >
      <section className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-5">
        <header className="flex justify-between">
          <div>
            <h2 className="text-lg font-medium">项目交付文件</h2>
            <p className="mt-1 text-xs text-[var(--ink-3)]">
              按勾选顺序导出。文字与图形在演示文稿中可继续编辑。
            </p>
          </div>
          <button aria-label="关闭交付文件" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="my-4 space-y-1 overflow-y-auto">
          {files.map((n) => (
            <div
              key={n.id}
              className="flex items-center gap-3 border-b border-[var(--border)] py-2 text-sm"
            >
              {n.data.outputMediaType === "video" ? (
                <a
                  href={n.data.outputUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="studio-secondary"
                >
                  打开视频文件
                </a>
              ) : (
                <input
                  aria-label={"选择 " + n.data.label}
                  type="checkbox"
                  disabled={busy}
                  checked={ids.includes(n.id)}
                  onChange={(e) =>
                    setIds(
                      e.target.checked
                        ? [...ids, n.id]
                        : ids.filter((id) => id !== n.id),
                    )
                  }
                />
              )}
              <span className="flex-1">{n.data.label}</span>
              {ids.includes(n.id) && (
                <span className="font-mono text-xs text-[var(--ink-3)]">
                  {ids.indexOf(n.id) + 1}
                </span>
              )}
              {!n.data.outputUrl && (
                <button
                  className="studio-secondary"
                  title="下载文本"
                  onClick={() => {
                    downloadLocal(
                      [
                        n.data.content,
                        ...(n.data.shots || []).map((s) =>
                          [
                            s.shot,
                            s.duration,
                            s.visual,
                            s.camera,
                            s.voiceover,
                          ].join(" / "),
                        ),
                      ]
                        .filter(Boolean)
                        .join("\n"),
                      n.data.label + ".txt",
                      "text/plain;charset=utf-8",
                    );
                    activity("export", "txt", project.id, team);
                  }}
                >
                  <Download size={13} />
                </button>
              )}
            </div>
          ))}
          {!files.length && (
            <p className="text-sm text-[var(--ink-3)]">
              添加文字或运行媒体节点后，交付文件会出现在这里。
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-[var(--down)]">
            {error}
          </p>
        )}
        {format === "psd" && ids.length > 1 && (
          <p className="mb-3 text-xs text-[var(--ink-2)]">
            分组 PSD 使用首页画幅，长边最多 1200 px。需保留单张大图尺寸时，请从图片编辑台导出。
          </p>
        )}
        <footer className="flex flex-wrap items-center gap-2">
          <button
            className="studio-secondary"
            disabled={busy}
            onClick={() =>
              setIds(ids.length ? [] : pages.filter(n=>!project.director || project.director.steps.some(s=>s.id===n.id && s.deliver)).slice(0,24).map(n=>n.id))
            }
          >
            {ids.length ? "清空选择" : "选择前 24 项"}
          </button>
          <select
            aria-label="项目交付格式"
            disabled={busy}
            className="studio-field ml-auto !w-auto"
            value={format}
            onChange={(e) => setFormat(e.target.value)}
          >
            <option value="pptx">演示文稿 PPTX</option>
            <option value="html">HTML 画册</option>
            <option value="prototype">HTML 页面原型</option>
            <option value="pdf">打印校样 PDF</option>
            <option value="gif">GIF 轮播</option>
            <option value="psd">PSD 图层组</option>
          </select>
          <button
            className="lf-btn-primary rounded-lg px-3 py-2 text-sm"
            disabled={busy || !ids.length}
            onClick={run}
          >
            {busy ? "正在生成…" : format === "pdf" ? "预检 PDF" : "导出所选"}
          </button>
        </footer>
      </section>
      {proof && (
        <PrintProof
          pages={proof}
          name={projectTitle(project)}
          close={() => setProof(undefined)}
          downloaded={() => activity("export", "pdf", project.id, team)}
        />
      )}
    </div>
  );
}
