"use client";
import { useState } from "react";
import { useStudioStore } from "@/store/useStudioStore";
import type { CanvasProject, StudioNode } from "@/types/studio";
import { composite, loadImage, renderBase, sourceStamp } from "@/lib/artwork/layout";

export function BulkText({ project, close }: { project: CanvasProject; close: () => void }) {
  const [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [previews, setPreviews] = useState<{ id: string; node: StudioNode; original: StudioNode["data"] }[]>(
    [],
  );
  const [omit, setOmit] = useState<string[]>([]);
  const candidates = project.nodes.filter((n) =>
    n.data.artwork?.layout.layers.some((l) => l.kind === "text" && !l.hidden && l.text),
  );
  const names = [
    ...new Set(
      candidates.flatMap((n) =>
        n.data
          .artwork!.layout.layers.filter((l) => l.kind === "text" && !l.hidden && l.text)
          .map((l) => l.text),
      ),
    ),
  ];
  const affected = candidates.filter((n) =>
    n.data.artwork!.layout.layers.some((l) => l.kind === "text" && !l.hidden && l.text === from),
  );
  const chosen = affected.filter((n) => !omit.includes(n.id));
  async function prepare() {
    setBusy(true);
    setError("");
    try {
      const prepared: typeof previews = [];
      for (const [index, n] of chosen.entries()) {
        const art = structuredClone(n.data.artwork!);
        const src = project.nodes.find((o) => o.id === art.sourceId)?.data.outputUrl;
        if (!src || sourceStamp(src) !== art.sourceStamp)
          throw Error(n.data.label + " 的底图已变化，请重新编辑。");
        for (const l of art.layout.layers) if (l.kind === "text" && !l.hidden && l.text === from) l.text = to;
        const url = composite(renderBase(await loadImage(src), art.layout), art.layout.layers).toDataURL();
        prepared.push({
          id: n.id,
          original: n.data,
          node: {
            id: crypto.randomUUID(),
            type: "studioNode",
            position: { x: 60 + 400 * index, y: Math.max(...project.nodes.map((n) => n.position.y + 500)) },
            data: {
              label: n.data.label + " · 改字",
              nodeType: "upload",
              status: "done",
              outputMediaType: "image",
              outputUrl: url,
              artwork: art,
            },
          },
        });
      }
      setPreviews(prepared);
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法创建预览");
    } finally {
      setBusy(false);
    }
  }
  function commit() {
    const store = useStudioStore.getState();
    const p = store.projects.find((o) => o.id === project.id && !o.deleted);
    if (
      !p ||
      previews.some(
        (v) =>
          p.nodes.find((n) => n.id === v.id)?.data !== v.original ||
          sourceStamp(p.nodes.find((n) => n.id === v.node.data.artwork?.sourceId)?.data.outputUrl || "") !==
            v.node.data.artwork?.sourceStamp,
      )
    ) {
      setPreviews([]);
      setError("作品已变动，请重新预览");
      return;
    }
    store.saveCanvasSnapshot(p.id, "批量改字前");
    store.setProjectGraph(
      p.id,
      [...p.nodes, ...previews.map((v) => v.node)],
      [...p.edges, ...previews.map((v) => ({ id: crypto.randomUUID(), source: v.id, target: v.node.id }))],
    );
    close();
  }
  return (
    <fieldset disabled={busy} className="mx-auto w-full max-w-4xl space-y-5 overflow-auto p-6">
      <h2 className="text-lg font-medium">跨稿件替换文字</h2>
      <p className="text-sm text-[var(--ink-2)]">
        只匹配完整的可见文字层，保留所有原稿。若文字已在底图中，请先用「改文字」提取并另存。
      </p>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="原文"
          className="studio-field max-w-xs"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setOmit([]);
            setPreviews([]);
          }}
        >
          <option value="">选择要替换的文字</option>
          {names.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <input
          className="studio-field max-w-xs"
          placeholder="替换为"
          maxLength={500}
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPreviews([]);
          }}
        />
        <button
          className="studio-secondary"
          disabled={!chosen.length || !to.trim() || to === from}
          onClick={prepare}
        >
          预览 {chosen.length} 张 · 0 积分
        </button>
        {previews.length > 0 && (
          <button className="lf-btn-primary rounded-lg px-3 text-sm" onClick={commit}>
            另存 {previews.length} 个版本
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        {affected.map((n) => {
          const preview = previews.find((v) => v.id === n.id);
          return (
            <label key={n.id} className="text-sm">
              <img
                src={preview?.node.data.outputUrl || n.data.outputUrl}
                className="mb-2 h-48 w-full object-contain"
                alt={n.data.label}
              />
              <input
                type="checkbox"
                checked={!omit.includes(n.id)}
                onChange={(e) => {
                  setOmit(e.target.checked ? omit.filter((id) => id !== n.id) : [...omit, n.id]);
                  setPreviews([]);
                }}
              />{" "}
              {n.data.label} · {preview ? "新版" : "原稿"}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
