"use client";
import { projectTitle } from "@/lib/director/delivery";

import { useState, type FormEvent } from "react";
import { useStudioStore } from "@/store/useStudioStore";
import type { CanvasProject, StudioNode } from "@/types/studio";
import { reviewBatch, revisionGraph } from "@/lib/production";
import { X } from "lucide-react";

type Tab = "交付检查" | "修改意见" | "参考链接";

function findIssues(project: CanvasProject) {
  const byId = new Map(project.nodes.map((node) => [node.id, node]));
  return project.nodes.flatMap(({ id, data }) => {
    let reason: string;
    if (data.status === "error") {
      reason = data.outputNote || "上次运行失败，请查看节点并重试。";
    } else if (data.nodeType === "upload" && !data.outputUrl) {
      reason = "参考素材尚未上传。";
    } else if (
      ["image", "video", "image-editor"].includes(data.nodeType) &&
      !data.outputUrl
    ) {
      const parents = project.edges
        .filter((edge) => edge.target === id)
        .map((edge) => byId.get(edge.source)?.data);
      if (
        parents.some(
          (p) =>
            p &&
            ["image", "video", "image-editor", "upload"].includes(p.nodeType) &&
            !p.outputUrl,
        )
      ) {
        reason = "上游素材尚未就绪，请先完成参考图或关键帧。";
      } else if (
        !data.prompt?.trim() &&
        !parents.some(
          (p) => p?.content?.trim() || p?.prompt?.trim() || p?.outputUrl,
        )
      ) {
        reason = "请补充制作说明或连接一个简报节点。";
      } else {
        reason =
          data.status === "running"
            ? "制作中，完成后可加入交付文件。"
            : "尚未生成可交付的媒体。";
      }
    } else {
      return [];
    }
    return [{ id, label: data.label, reason }];
  });
}

function webLink(raw: string) {
  try {
    const url = new URL(raw);
    return ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

export function CanvasReview({
  project,initialTarget="",
  onClose,
  onLocate,
  onDraft,
  onGraphChange,
}: {
  project: CanvasProject;initialTarget?:string;
  onClose: () => void;
  onLocate: (id: string) => void;
  onDraft: (instruction: string) => void;
  onGraphChange: () => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTarget ? "修改意见" : "交付检查");
  const [targetId, setTargetId] = useState(initialTarget);
  const [ids, select] = useState<string[]>([]);
  const [decision, decide] = useState("");
  const batch = reviewBatch(project, ids);
  const instructions = batch.conflicts.length ? decision : batch.comments.join("\n");
  const [suggestion,suggest]=useState(false);
  const [comment, setComment] = useState("");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const { addNodeToProject, setProjectGraph, updateNodeData } =
    useStudioStore.getState();
  const issues = findIssues(project);
  const notes = project.nodes.filter((n) => n.data.reviewState);
  const links = project.nodes.filter((n) => n.data.referenceLink);
  const subjects = project.nodes.filter(
    (n) => !n.data.reviewState && !n.data.referenceLink,
  );
  const related = (node: StudioNode) => {
    const edge = node.data.reviewState
      ? project.edges.find((e) => e.target === node.id)
      : project.edges.find((e) => e.source === node.id);
    return subjects.find(
      (n) => n.id === (node.data.reviewState ? edge?.source : edge?.target),
    );
  };
  const target = subjects.find((n) => n.id === targetId);
  function addCard(event: FormEvent) {
    event.preventDefault();
    const isNote = tab === "修改意见";
    const link = isNote ? "" : webLink(url.trim());
    if (!isNote && !link) {
      setError("请输入完整的 http 或 https 参考地址。");
      return;
    }
    const content = isNote
      ? comment.trim()
      : [title.trim(), link, comment.trim()].filter(Boolean).join("\n");
    if (!content) return;
    onGraphChange();
    const node = addNodeToProject(
      project.id,
      "text",
      target
        ? {
            x: target.position.x + (isNote ? 330 : -330),
            y:
              target.position.y +
              75 +
              (isNote ? notes : links).filter(
                (n) => related(n)?.id === target.id,
              ).length *
                155,
          }
        : undefined,
      {
        label: isNote
          ? "修改意见 · " + content.slice(0, 20)
          : title.trim() || new URL(link).hostname,
        content,
        status: "done",
        ...(isNote
          ? { reviewState: "open" as const,reviewPriority:suggestion?"suggestion" as const:"blocking" as const,reviewEdition:project.director?.edition??1 }
          : { referenceLink: link }),
      },
    );
    if (target) {
      const latest = useStudioStore
        .getState()
        .projects.find((p) => p.id === project.id)!;
      const source = isNote ? target.id : node.id;
      const end = isNote ? node.id : target.id;
      setProjectGraph(project.id, latest.nodes, [
        ...latest.edges,
        { id: "reference-" + source + "-" + end, source, target: end },
      ]);
    }
    setComment("");
    setUrl("");
    setTitle("");
    setError("");
  }
  function changeTab(next: Tab) {
    setTab(next);
    setComment("");
    setUrl("");
    setTitle("");
    setError("");
  }
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="画布检查与修改意见"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
        className="h-full w-full max-w-lg space-y-5 overflow-y-auto border-l border-[var(--border)] bg-[var(--bg)] p-5 text-[var(--ink-1)] sm:p-7"
      >
        <header className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[var(--ink-3)]">{projectTitle(project)}</p>
            <h2 className="mt-1 text-xl font-semibold">画布检查</h2>
          </div>
          <button
            className="studio-secondary"
            aria-label="关闭画布检查"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>
        <div className="flex flex-wrap gap-2">
          {(["交付检查", "修改意见", "参考链接"] as const).map((t) => (
            <button
              key={t}
              className="studio-secondary"
              aria-pressed={tab === t}
              onClick={() => changeTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === "交付检查" ? (
          <div className="space-y-2">
            <p className="text-sm text-[var(--ink-2)]">
              已检查 {subjects.length} 个制作节点，{issues.length} 项待处理。
            </p>
            {issues.map((issue) => (
              <div
                key={issue.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] p-3"
              >
                <div>
                  <strong className="block text-sm">{issue.label}</strong>
                  <span className="text-xs text-[var(--ink-2)]">
                    {issue.reason}
                  </span>
                </div>
                <button
                  className="studio-secondary shrink-0"
                  onClick={() => onLocate(issue.id)}
                >
                  定位节点
                </button>
              </div>
            ))}
          </div>
        ) : (
          <>
            <form className="skill-author space-y-3" onSubmit={addCard}>
              <label>
                关联节点
                <select
                  className="studio-field"
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                >
                  <option value="">整个画布</option>
                  {subjects.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.data.label}
                    </option>
                  ))}
                </select>
              </label>
              {tab === "参考链接" && (
                <>
                  <label>
                    参考名称
                    <input
                      className="studio-field"
                      maxLength={120}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </label>
                  <label>
                    参考网址
                    <input
                      type="url"
                      required
                      maxLength={2048}
                      className="studio-field"
                      placeholder="https://"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                    />
                  </label>
                </>
              )}
              <label>
                {tab === "修改意见" ? "修改内容" : "借鉴之处"}
                <textarea
                  className="studio-field"
                  rows={3}
                  maxLength={1400}
                  required={tab === "修改意见"}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                />
              </label>
              {error && (
                <p role="alert" className="text-xs text-[var(--down)]">
                  {error}
                </p>
              )}
              <button
                className="lf-btn-primary rounded-lg px-3 py-2 text-sm"
                disabled={tab === "修改意见" ? !comment.trim() : !url.trim()}
              >
                {tab === "修改意见" ? "保存意见" : "加入参考"}
              </button>
            </form>
            {tab==="修改意见"&&<label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={suggestion} onChange={e=>suggest(e.target.checked)}/>普通建议，保留记录但允许验收</label>}
            {tab === "修改意见" && ids.length > 0 && (
              <section className="space-y-2 text-xs">
                <strong>
                  合并后 {batch.comments.length} 条 · {batch.target?.data.label || "跨稿件"}
                </strong>
                <p className="whitespace-pre-line">{batch.comments.join("\n")}</p>
                {!!batch.conflicts.length && (
                  <label className="block text-[var(--warn)]">
                    可能冲突 · {batch.conflicts.join("、")}，请写下裁定后的全部要求
                    <textarea
                      className="studio-field"
                      value={decision}
                      onChange={(e) => decide(e.target.value)}
                    />
                  </label>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    className="studio-secondary"
                    disabled={
                      !batch.target?.data.outputUrl ||
                      batch.target.data.outputMediaType === "video" ||
                      !instructions.trim()
                    }
                    onClick={() => {
                      const graph = revisionGraph(project, ids, instructions);
                      onGraphChange();
                      setProjectGraph(project.id, graph.nodes, graph.edges);
                      onLocate(graph.version.id);
                    }}
                  >
                    建立修订稿 · 暂不生成
                  </button>
                  <button
                    className="studio-secondary"
                    onClick={() =>
                      onDraft(
                        "请按稿件合并意见，标出冲突，暂不自动生成。\n" +
                          batch.notes
                            .map((n) => (related(n)?.data.label || "全局") + " · " + n.data.content)
                            .join("\n"),
                      )
                    }
                  >
                    交给助手整理
                  </button>
                </div>
                <p>选择同一张图的意见可创建修订节点。新稿通过后，在「作品」中采纳并解决意见。</p>
              </section>
            )}
            {(tab === "修改意见" ? notes : links)
              .slice()
              .reverse()
              .map((node) => {
                const subject = related(node);
                const note = Boolean(node.data.reviewState);
                const link = webLink(node.data.referenceLink || "");
                return (
                  <article
                    key={node.id}
                    className="space-y-2 rounded-lg border border-[var(--border)] p-3"
                  >
                    <div className="flex justify-between gap-2 text-xs text-[var(--ink-3)]">
                      <label className="flex items-center gap-2">
                        {node.data.reviewState === "open" && (
                          <input
                            type="checkbox"
                            aria-label={"合并意见 " + node.data.content}
                            checked={ids.includes(node.id)}
                            onChange={(e) => {
                              select(
                                e.target.checked ? [...ids, node.id] : ids.filter((id) => id !== node.id),
                              );
                              decide("");
                            }}
                          />
                        )}
                        {subject?.data.label || "整个画布"}
                      </label>
                      {note && (
                        <span>
                          {node.data.reviewEdition && "V"+node.data.reviewEdition+" · "}
                          {node.data.reviewState === "open"
                            ? node.data.reviewPriority==="suggestion"?"建议":"待处理"
                            : "已解决"}
                        </span>
                      )}
                    </div>
                    {!note && link && (
                      <a
                        className="block text-sm font-medium text-[var(--accent)] underline"
                        href={link}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        {node.data.label}
                      </a>
                    )}
                    <p className="whitespace-pre-line break-words text-sm">
                      {note
                        ? node.data.content
                        : node.data.content
                            ?.split("\n")
                            .filter(
                              (v) =>
                                v !== node.data.label &&
                                v !== node.data.referenceLink,
                            )
                            .join("\n")}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        className="studio-secondary"
                        onClick={() => onLocate(subject?.id || node.id)}
                      >
                        定位节点
                      </button>
                      <button
                        className="studio-secondary"
                        onClick={() =>
                          onDraft(
                            [
                              subject && "@[" + subject.data.label + "]",
                              node.data.content,
                            ]
                              .filter(Boolean)
                              .join(" "),
                          )
                        }
                      >
                        带入画布对话
                      </button>
                      {note && (
                        <button
                          className="studio-secondary"
                          onClick={() => {
                            onGraphChange();
                            select(ids.filter((id) => id !== node.id));
                            decide("");
                            updateNodeData(project.id, node.id, {
                              reviewState:
                                node.data.reviewState === "open"
                                  ? "resolved"
                                  : "open",
                            });
                          }}
                        >
                          {node.data.reviewState === "open"
                            ? "标为已解决"
                            : "重新打开"}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
          </>
        )}
      </section>
    </div>
  );
}
