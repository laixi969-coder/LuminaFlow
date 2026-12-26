"use client";

import type { EditAction } from "./Works";
import { operationHeaders } from "@/lib/operations/activity";
import { visionThumbnail } from "@/lib/skills/referenceStyle";
import { box, detector, readDetections, splitLayers, type Detection } from "@/lib/artwork/extract";
import { activity } from "@/lib/operations/activity";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Pencil,
  Redo2,
  RotateCw,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";
import type { CanvasProject, StudioNode } from "@/types/studio";
import {
  composite,
  loadImage,
  newArtwork,
  renderBase,
  sourceStamp,
  type Artwork,
  type ArtLayer,
  type PosterReview,
  type Point,
} from "@/lib/artwork/layout";
import { ProductVersions } from "./ProductVersions";
import { exportArtwork } from "@/lib/artwork/export";
import { preparePrintPage, type PrintPage } from "@/lib/artwork/print";
import { PrintProof } from "./PrintProof";
import { measureCanvasRegion, measureTextLayerReadability } from "@/lib/artwork/spaceMeasure";
import { auditArtwork } from "@/lib/artwork/poster";

export function artSource(project: CanvasProject, node: StudioNode) {
  const stored = node.data.artwork,
    source = stored && project.nodes.find((n) => n.id === stored.sourceId);
  if (
    stored &&
    source?.data.outputUrl &&
    sourceStamp(source.data.outputUrl) === stored.sourceStamp
  )
    return { source, layout: stored.layout };
  return { source: node, layout: newArtwork() };
}
const labelOf = (l: ArtLayer) =>
  l.kind === "logo" ? "品牌标志" : l.region?l.text.slice(0,18):l.kind === "text"
    ? l.text.slice(0, 20) || "文字"
    : l.kind === "rect"
      ? "矩形"
      : l.kind === "ellipse"
        ? "椭圆"
        : "画笔";
const bound = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));
type Mark = Point & { note: string; object?: string };
export function ArtworkEditor({
  project,
  node,
  onClose,
  showVersions,initialAction="edit",
}: {
  project: CanvasProject;
  node: StudioNode;
  onClose: () => void;
  initialAction?:EditAction;
  showVersions: (ids: string[]) => void;
}) {
  const activeTeamId = useStudioStore((s) => s.activeTeamId);
  const resolved = useMemo(() => artSource(project, node), [project, node]);
  const [layout, setLayout] = useState<Artwork>(() =>
    initialAction === "background" ? { ...resolved.layout, removeCorner: true } : resolved.layout,
  );
  const [detections, setDetections] = useState<Detection[]>([]);
  const [scan, setScan] = useState(false);
  const anchor = useRef<Point | null>(null);
  const defaultText =
    initialAction === "type" ? resolved.layout.layers.find((l) => l.kind === "text" && !l.hidden) : undefined;
  const [selected, setSelected] = useState<string | null>(defaultText?.id || null);
  const [tool, setTool] = useState<"move" | "mark" | "draw" | "type" | "split">(
    defaultText
      ? "move"
      : initialAction === "edit" || initialAction === "background"
        ? "move"
        : initialAction,
  );
  const [marks, setMarks] = useState<Mark[]>([]);
  const [im, setIm] = useState<HTMLImageElement | null>(null);
  const [err, setErr] = useState("");
  const [versions, setVersions] = useState(false);
  const [viewMode, setViewMode] = useState<"color" | "gray" | "thumb">("color");
  const [quality, setQuality] = useState<PosterReview | undefined>(layout.review);
  const [exporting, setExporting] = useState(false);
  const [format, setFormat] = useState("png");
  const [proof, setProof] = useState<PrintPage[]>();
  const [undo, setUndo] = useState<Artwork[]>([]),
    [redo, setRedo] = useState<Artwork[]>([]);
  const drawing = useRef<{ start: Point; layer: string; old: Artwork } | null>(
    null,
  );
  const display = useRef<HTMLCanvasElement>(null);
  const selectedLayer = layout.layers.find((l) => l.id === selected);
  const src = resolved.source.data.outputUrl || "";
  useEffect(() => {
    let active = true;
    setIm(null);
    setErr("");
    loadImage(src)
      .then((i) => {
        if (active) setIm(i);
      })
      .catch((e) => {
        if (active) setErr(e.message);
      });
    return () => {
      active = false;
    };
  }, [src]);
  const base = useMemo(
    () => (im ? renderBase(im, layout) : null),
    [
      im,
      layout.ratio,
      layout.zoom,
      layout.panX,
      layout.panY,
      layout.turns,
      layout.flipX,
      layout.flipY,
      layout.light,
      layout.saturation,
      layout.removeCorner,
      layout.frame,
    ],
  );
  useEffect(() => {
    if (!base || !display.current) return;
    const view = display.current;
    view.width = base.width;
    view.height = base.height;
    view.getContext("2d")!.drawImage(composite(base, layout.layers), 0, 0);
  }, [base, layout.layers]);
  const textAudit = useMemo(() => {
    if (!base || !selectedLayer || selectedLayer.kind !== "text" || selectedLayer.hidden) return null;
    return measureTextLayerReadability(base, layout.layers, selectedLayer.id);
  }, [base, layout.layers, selectedLayer]);
  useEffect(() => {
    setQuality(undefined);
    if (!base || !layout.layers.some(l => l.kind === "text" && !l.hidden)) return;
    const timer = window.setTimeout(() => setQuality(auditArtwork(base, layout.layers, "编辑稿")), 180);
    return () => window.clearTimeout(timer);
  }, [base, layout.layers]);
  useEffect(() => {
    setDetections([]);
  }, [base]);
  async function recognize() {
    if (!base || scan) return;
    setErr("");
    setScan(true);
    try {
      const store = useStudioStore.getState();
      const referenceImage = await visionThumbnail({ url: base.toDataURL() });
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: operationHeaders(project.teamId || activeTeamId, project.id),
        body: JSON.stringify({
          skill: detector,
          referenceImage,
          apiConfig: store.apiConfig,
          prompt:
            tool === "mark"
              ? "按每个点识别所在对象并返回对应边框。坐标使用千分制：" +
                marks.map((m) => [Math.round(m.x * 1000), Math.round(m.y * 1000)].join(",")).join("；")
              : tool === "type"
                ? "逐行识别文字及其边框。"
                : "识别互不遮挡的独立物体和文字区域。",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "识别失败");
      if (data.providerMode !== "live") throw Error("自动识别需要支持图片的对话模型。也可以手动画框提取。");
      const found = readDetections(data.plannedNodes[1].content).filter(
        (d) => tool !== "type" || d.kind === "text",
      );
      if (!found.length) throw Error("没有可靠的识别结果。请在图上拖动绘制选区。");
      if (tool === "mark") {
        setMarks((items) =>
          items.map((p) => ({
            ...p,
            object: found.find(
              (d) => p.x >= d.x && p.y >= d.y && p.x <= d.x + d.width && p.y <= d.y + d.height,
            )?.label,
          })),
        );
      } else setDetections(found);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "识别失败");
    } finally {
      setScan(false);
    }
  }
  function applySelection(erase = false) {
    if (
      !detections.length ||
      detections.some((d) => d.width < 0.005 || d.height < 0.005 || !d.label.trim())
    ) {
      setErr("请核对选区和文字");
      return;
    }
    const layers = splitLayers(detections).filter((l) => !erase || l.kind === "repair");
    patch({ layers: [...layers, ...layout.layers] });
    setSelected(erase ? null : layers.at(-1)!.id);
    setTool("move");
    setDetections([]);
    setErr("");
  }
  function record(previous: Artwork) {
    setUndo((items) => [...items.slice(-24), previous]);
    setRedo([]);
  }
  function update(next: Artwork) {
    record(layout);
    setLayout(next);
  }
  function patch(part: Partial<Artwork>) {
    update({ ...layout, ...part });
  }
  function editLayer(id: string, part: Partial<ArtLayer>) {
    patch({
      layers: layout.layers.map((l) => (l.id === id ? { ...l, ...part } : l)),
    });
  }
  function add(kind: ArtLayer["kind"]) {
    const layer: ArtLayer = {
      id: crypto.randomUUID(),
      kind,
      x: 0.12,
      y: 0.15,
      width: kind === "text" ? 0.72 : 0.32,
      height: kind === "text" ? 0.06 : 0.18,
      color: kind === "text" ? "#ffffff" : "#e5a03b",
      text: kind === "text" ? "标题" : "",
    };
    patch({ layers: [...layout.layers, layer] });
    setSelected(layer.id);
    setTool("move");
  }
  function getPoint(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const bounds = e.currentTarget.getBoundingClientRect();
    return {
      x: bound((e.clientX - bounds.left) / bounds.width, 0, 1),
      y: bound((e.clientY - bounds.top) / bounds.height, 0, 1),
    };
  }
  function endSelection(e: React.PointerEvent<HTMLCanvasElement>) {
    if (anchor.current && base && tool === "type") {
      const r = box(anchor.current, getPoint(e));
      const sampled = measureCanvasRegion(base, r);
      const color = sampled?.recommendedInk ?? "#111111";
      setDetections((items) => items.map((item) => ({ ...item, ...r, color })));
    }
    anchor.current = null;
    drawing.current = null;
  }
  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    if (scan || viewMode === "thumb") return;
    const p = getPoint(e);
    if (tool === "type" || tool === "split") {
      e.currentTarget.setPointerCapture(e.pointerId);
      anchor.current = p;
      setDetections([
        {
          ...p,
          width: 0,
          height: 0,
          label: tool === "type" ? "" : "主体",
          color: "#111111",
          kind: tool === "type" ? "text" : "object",
        },
      ]);
      return;
    }
    if (tool === "mark") {
      if (marks.length < 10) setMarks([...marks, { ...p, note: "" }]);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "draw") {
      const l: ArtLayer = {
        id: crypto.randomUUID(),
        kind: "path",
        x: 0,
        y: 0,
        width: 1,
        height: 0.007,
        color: "#e5a03b",
        text: "",
        points: [p],
      };
      record(layout);
      setLayout({ ...layout, layers: [...layout.layers, l] });
      setSelected(l.id);
      drawing.current = { start: p, layer: l.id, old: layout };
      return;
    }
    const hit = [...layout.layers]
      .reverse()
      .find(
        (l) =>
          !l.hidden &&
          l.kind !== "path" && l.kind!=="repair" &&
          p.x >= l.x &&
          p.x <= l.x + l.width &&
          p.y >= l.y &&
          p.y <=
            l.y +
              l.height *
                (l.kind === "text" ? l.text.split("\n").length * 1.2 : 1),
      );
    const layer = hit || selectedLayer;
    if (layer) {
      setSelected(layer.id);
      drawing.current = { start: p, layer: layer.id, old: layout };
      record(layout);
    }
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (anchor.current) {
      const r = box(anchor.current, getPoint(e));
      setDetections((prev) => prev.map((d) => ({ ...d, ...r })));
      return;
    }
    const d = drawing.current;
    if (!d) return;
    const p = getPoint(e);
    if (tool === "draw")
      setLayout((prev) => ({
        ...prev,
        layers: prev.layers.map((l) =>
          l.id === d.layer
            ? { ...l, points: [...(l.points || []), p].slice(0, 3000) }
            : l,
        ),
      }));
    else {
      const old = d.old.layers.find((l) => l.id === d.layer);
      if (old)
        setLayout((prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.id === d.layer
              ? {
                  ...l,
                  x: bound(old.x + p.x - d.start.x, -0.9, 0.99),
                  y: bound(old.y + p.y - d.start.y, -0.9, 0.99),
                }
              : l,
          ),
        }));
    }
  }
  function save(annotate = false) {
    if (
      !base ||
      (annotate && (!marks.length || marks.some((m) => !m.note.trim())))
    )
      return;
    try {
      const s = useStudioStore.getState(),
        p = s.projects.find((p) => p.id === project.id && !p.deleted);
      if (!p || !p.nodes.some((n) => n.id === node.id))
        throw new Error("原节点已移除");
      const output = im ? renderBase(im, layout, 4096) : base;
      const review = auditArtwork(output, layout.layers, "编辑稿");
      const url = composite(output, layout.layers).toDataURL("image/png");
      const version: StudioNode = {
        id: crypto.randomUUID(),
        type: "studioNode",
        position: {
          x: node.position.x + 390,
          y: Math.max(
            node.position.y,
            ...p.nodes
              .filter(
                (n) =>
                  n.position.x > node.position.x + 200 &&
                  n.position.x < node.position.x + 550,
              )
              .map((n) => n.position.y + 430),
          ),
        },
        data: {
          nodeType: "upload",
          label: node.data.label + " · 编辑版",
          outputUrl: url,
          outputMediaType: "image",
          status: "done",
          artwork: {
            sourceId: resolved.source.id,
            sourceStamp: sourceStamp(src),
            layout: { ...layout, review },
          },
        },
      };
      const nodes = [...p.nodes, version];
      const edges = [
        ...p.edges,
        {
          id: crypto.randomUUID(),
          source: node.id,
          target: version.id,
          animated: true,
        },
      ];
      if (annotate) {
        const edit: StudioNode = {
          id: crypto.randomUUID(),
          type: "studioNode",
          position: { x: version.position.x + 390, y: version.position.y },
          data: {
            nodeType: "image-editor",
            label: "按标记修改",
            status: "idle",
            prompt: marks
              .map(
                (m, i) =>
                  i +
                  1 +
                  ". 以图像左上角为原点，横向 " +
                  Math.round(m.x * 100) +
                  "%，纵向 " +
                  Math.round(m.y * 100) +
                  "% · " +
                  (m.object ? m.object + " · " : "") +
                  m.note.trim(),
              )
              .join("\n"),
          },
        };
        nodes.push(edit);
        edges.push({
          id: crypto.randomUUID(),
          source: version.id,
          target: edit.id,
          animated: true,
        });
      }
      s.setProjectGraph(p.id, nodes, edges);
      s.pushToast(
        annotate ? "已建立带位置说明的编辑节点" : "编辑版已存到画布",
        "success",
      );
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存失败");
    }
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2"
      role="dialog"
      aria-modal="true"
      aria-label="图像编辑台"
    >
      <section className="flex max-h-[96dvh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg)]">
        <header className="flex items-center justify-between border-b border-[var(--border)] p-4">
          <div>
            <h2 className="text-lg font-semibold">图像编辑台</h2>
            <p className="text-xs text-[var(--ink-3)]">{node.data.label}</p>
          </div>
          <button
            aria-label="关闭图像编辑台"
            className="studio-secondary"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>
        <div className="grid min-h-0 grid-cols-1 overflow-auto lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="flex min-h-48 flex-col items-center justify-center gap-3 bg-[var(--page)] p-3 lg:sticky lg:top-0 lg:self-start">
            {base ? (
              <div
                className="relative w-fit max-w-full"
                style={{ lineHeight: 0 }}
              >
                <canvas
                  ref={display}
                  aria-label="编辑预览"
                  className={
                    viewMode === "thumb"
                      ? "block max-h-[260px] w-[168px] max-w-full rounded border border-[var(--border)] object-contain shadow-sm"
                      : "block max-h-[58vh] max-w-full touch-none"
                  }
                  style={{
                    cursor: viewMode === "thumb" ? "default" : tool === "move" ? "move" : "crosshair",
                    filter: viewMode === "gray" ? "grayscale(1)" : undefined,
                  }}
                  onPointerDown={start}
                  onPointerMove={move}
                  onPointerUp={endSelection}
                  onPointerCancel={() => {
                    anchor.current = null;
                    drawing.current = null;
                  }}
                />
                {detections.map((d, i) => (
                  <span
                    key={i}
                    className="pointer-events-none absolute border-2 border-amber-400 text-xs"
                    style={{
                      top: d.y * 100 + "%",
                      left: d.x * 100 + "%",
                      width: d.width * 100 + "%",
                      height: d.height * 100 + "%",
                    }}
                  >
                    <span className="bg-amber-400 px-1 text-black">{i + 1}</span>
                  </span>
                ))}
                {marks.map((m, i) => (
                  <span
                    key={i}
                    className="pointer-events-none absolute grid h-5 w-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[var(--accent)] text-meta font-semibold text-black"
                    style={{ left: m.x * 100 + "%", top: m.y * 100 + "%" }}
                  >
                    {i + 1}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--ink-3)]">
                {err || "读取图像中…"}
              </p>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              <button
                className="studio-secondary"
                disabled={!undo.length}
                aria-label="撤销编辑"
                onClick={() => {
                  setRedo([...redo, layout]);
                  setLayout(undo.at(-1)!);
                  setUndo(undo.slice(0, -1));
                }}
              >
                <Undo2 size={14} />
              </button>
              <button
                className="studio-secondary"
                disabled={!redo.length}
                aria-label="重做编辑"
                onClick={() => {
                  setUndo([...undo, layout]);
                  setLayout(redo.at(-1)!);
                  setRedo(redo.slice(0, -1));
                }}
              >
                <Redo2 size={14} />
              </button>
              {(["move", "draw", "mark","type","split"] as const).map((m, i) => (
                <button
                  key={m}
                  className="studio-secondary"
                  aria-pressed={tool === m}
                  onClick={() => {setTool(m);setDetections([]);setErr("");if(viewMode==="thumb")setViewMode("color")}}
                >
                  {["移动图层", "画笔", "标记修改","改文字","拆分图层"][i]}
                </button>
              ))}
              <span className="mx-1 self-center text-xs text-[var(--ink-3)]">|</span>
              {(["color", "gray", "thumb"] as const).map((mode, i) => (
                <button
                  key={mode}
                  className="studio-secondary"
                  aria-pressed={viewMode === mode}
                  onClick={() => setViewMode(mode)}
                >
                  {["彩色原图", "灰度检视", "缩略图"][i]}
                </button>
              ))}
            </div>
            {viewMode !== "color" && (
              <p className="text-xs text-[var(--ink-2)]">
                {viewMode === "gray"
                  ? "灰度验收：核对视觉最重区域是否落在核心重点，导出仍保持原色。"
                  : "信息流缩略验收（168px）：核对一眼识别度与标题清晰度，切换回原图继续编辑。"}
              </p>
            )}
          </div>
          <aside className="skill-author space-y-3 p-4">
            {quality && (
              <div className="space-y-1 rounded border border-[var(--border)] p-2 text-xs" aria-live="polite">
                <strong>原图、灰度与缩略图检查</strong>
                <p>检查字框与重叠 · 最低 P10 对比度 {quality.minContrast == null ? "待复核" : quality.minContrast + "∶1"}</p>
                <p>缩到 168px 宽时，标题约 {quality.thumbnailTitlePx}px</p>
                {quality.warnings.map(message => <p key={message} className="text-[var(--down)]">{message}</p>)}
                <p className="text-[var(--ink-2)]">请切换预览，复核包装、文字和主体遮挡。</p>
              </div>
            )}
            {(tool === "type" || tool === "split" || tool === "mark") && (
              <fieldset disabled={scan} className="space-y-2 text-xs">
                <h3 className="text-sm font-semibold">
                  {tool === "type" ? "改底图文字" : tool === "split" ? "提取底图元素" : "识别标记对象"}
                </h3>
                <p>
                  {tool === "mark"
                    ? "先点图再识别，核对下方对象与指令。"
                    : "拖动框选，或用视觉模型定位。重新画框可替换选区。边缘插值修补适合纯色背景，复杂纹理请核对预览。"}
                </p>
                <button
                  className="studio-secondary"
                  disabled={!base || (tool === "mark" && !marks.length)}
                  onClick={recognize}
                >
                  {scan ? "正在识别…" : "AI 识别 · 发送底图缩略图"}
                </button>
                {detections.map((d, i) => (
                  <div key={i} className="flex items-center gap-1">
                    {i + 1}
                    <input
                      className="studio-field min-w-0"
                      value={d.label}
                      aria-label={"选区 " + (i + 1)}
                      placeholder="输入替换文字"
                      maxLength={200}
                      onChange={(e) =>
                        setDetections((items) =>
                          items.map((item, j) => (i === j ? { ...item, label: e.target.value } : item)),
                        )
                      }
                    />
                    {d.kind === "text" && (
                      <input
                        type="color"
                        className="w-8"
                        aria-label="替换文字颜色"
                        value={d.color}
                        onChange={(e) =>
                          setDetections((items) =>
                            items.map((item, j) => (i === j ? { ...item, color: e.target.value } : item)),
                          )
                        }
                      />
                    )}
                    <button
                      onClick={() => setDetections((items) => items.filter((_, j) => i !== j))}
                      aria-label="移除选区"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
                {!!detections.length && (
                  <div className="flex gap-2">
                    <button className="studio-secondary" onClick={() => applySelection()}>
                      提取并预览
                    </button>
                    {tool === "split" && (
                      <button className="studio-secondary" onClick={() => applySelection(true)}>
                        消除选区
                      </button>
                    )}
                  </div>
                )}
              </fieldset>
            )}
            {selectedLayer?.kind === "cutout" && (
              <button
                className="studio-secondary"
                aria-pressed={!!selectedLayer.keyBackground}
                onClick={() => editLayer(selectedLayer.id, { keyBackground: !selectedLayer.keyBackground })}
              >
                提取层去纯色底
              </button>
            )}
            <label>
              画幅
              <select
                aria-label="画幅"
                className="studio-field"
                value={layout.ratio}
                onChange={(e) => patch({ ratio: e.target.value })}
              >
                {["原图", "1:1", "3:4", "4:3", "9:16", "16:9"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-1.5">
              <button
                className="studio-secondary"
                onClick={() => patch({ turns: (layout.turns + 1) % 4 })}
              >
                <RotateCw size={13} />
                旋转
              </button>
              <button
                className="studio-secondary"
                aria-pressed={layout.flipX}
                onClick={() => patch({ flipX: !layout.flipX })}
              >
                左右翻转
              </button>
              <button
                className="studio-secondary"
                aria-pressed={layout.flipY}
                onClick={() => patch({ flipY: !layout.flipY })}
              >
                上下翻转
              </button>
            </div>
            {(
              [
                ["zoom", "裁剪放大", 1, 3, 0.05],
                ["panX", "横向取景", -1, 1, 0.02],
                ["panY", "纵向取景", -1, 1, 0.02],
                ["light", "亮度", 50, 150, 1],
                ["saturation", "饱和度", 0, 160, 1],
              ] as const
            ).map(([key, label, min, max, step]) => (
              <label
                className="!flex items-center justify-between gap-2"
                key={key}
              >
                {label}
                <input
                  aria-label={label}
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={layout[key]}
                  onChange={(e) => patch({ [key]: Number(e.target.value) })}
                />
              </label>
            ))}
            <button
              className="studio-secondary"
              aria-pressed={layout.removeCorner}
              onClick={() => patch({ removeCorner: !layout.removeCorner })}
            >
              左上角取色去底
            </button>
            <div className="border-t border-[var(--border)] pt-3">
              <h3 className="mb-2 text-sm">图层</h3>
              <div className="flex flex-wrap gap-1.5">
                <button
                  className="studio-secondary"
                  onClick={() => add("text")}
                >
                  <Type size={13} />
                  文字
                </button>
                <button
                  className="studio-secondary"
                  onClick={() => add("rect")}
                >
                  矩形
                </button>
                <button
                  className="studio-secondary"
                  onClick={() => add("ellipse")}
                >
                  椭圆
                </button>
              </div>
            </div>
            {layout.layers.map((l) => (
              <div className="flex gap-1" key={l.id}>
                <button
                  className="studio-secondary flex-1"
                  aria-pressed={l.id === selected}
                  onClick={() => {
                    setSelected(l.id);
                    setTool("move");
                  }}
                >
                  {labelOf(l)}
                </button>
                <button
                  className="studio-secondary"
                  aria-label="切换图层可见"
                  onClick={() => editLayer(l.id, { hidden: !l.hidden })}
                >
                  {l.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </div>
            ))}
            {selectedLayer && (
              <div className="space-y-2">
                {selectedLayer.kind === "text" && (
                  <>
                    <label>
                      文字内容
                      <textarea
                        className="studio-field"
                        maxLength={500}
                        value={selectedLayer.text}
                        onChange={(e) =>
                          editLayer(selectedLayer.id, { text: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      字体
                      <input className="studio-field" placeholder="系统无衬线" maxLength={100}
                        value={selectedLayer.fontFamily || ""}
                        onChange={e => editLayer(selectedLayer.id, { fontFamily: e.target.value })} />
                    </label>
                    <label>
                      字重
                      <select className="studio-field" value={selectedLayer.weight ?? 600}
                        onChange={e => editLayer(selectedLayer.id, { weight: Number(e.target.value) })}>
                        {[300, 400, 500, 600, 700, 800, 900].map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </label>
                    {textAudit && base && (
                      <div className="space-y-1 rounded border border-[var(--border)] bg-[var(--page)] p-2 text-xs">
                        {textAudit.outOfBounds ? (
                          <p className="text-[var(--down)]">文字层已移出画布，请调回画面内。</p>
                        ) : (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[var(--ink-2)]">实图字区 P10 对比度</span>
                              <span
                                className={
                                  textAudit.readable === false
                                    ? "font-medium text-[var(--down)]"
                                    : "font-medium text-[var(--ink)]"
                                }
                              >
                                {textAudit.p10Contrast?.ink !== undefined
                                  ? `${textAudit.p10Contrast.ink.toFixed(2)}∶1`
                                  : "待复核"}
                              </span>
                            </div>
                            {textAudit.p10Contrast && (
                              <p className="text-[var(--ink-3)]">
                                白字 {textAudit.p10Contrast.white.toFixed(2)}∶1 · 黑字{" "}
                                {textAudit.p10Contrast.black.toFixed(2)}∶1
                              </p>
                            )}
                            {textAudit.recommendedInk &&
                              selectedLayer.color.toLowerCase() !== textAudit.recommendedInk &&
                              (textAudit.readable === false ||
                                (textAudit.p10Contrast?.ink ?? 0) <
                                  Math.max(
                                    textAudit.p10Contrast?.white ?? 0,
                                    textAudit.p10Contrast?.black ?? 0,
                                  ) -
                                    1.2) && (
                                <button
                                  type="button"
                                  className="studio-secondary !py-1 !text-xs"
                                  onClick={() =>
                                    editLayer(selectedLayer.id, {
                                      color: textAudit.recommendedInk!,
                                    })
                                  }
                                >
                                  改用推荐字色（
                                  {textAudit.recommendedInk === "#ffffff" ? "白字" : "黑字"}）
                                </button>
                              )}
                            {textAudit.hasTransparency && (
                              <p className="text-[var(--accent)]">
                                字区含透明像素（{Math.round(textAudit.transparentRatio * 100)}%），请在最终落底上复核对比。
                              </p>
                            )}
                            {textAudit.blockedBy.length > 0 && (
                              <p className="text-[var(--down)]">与其他可见文字层存在重叠，请拉开间距。</p>
                            )}
                            {textAudit.clamped && (
                              <p className="text-[var(--accent)]">文字框部分超出画布边线。</p>
                            )}
                            {textAudit.maxFontSize &&
                              Math.round(selectedLayer.height * base.height) >
                                textAudit.maxFontSize.horizontal && (
                                <p className="text-[var(--accent)]">
                                  当前字号（约 {Math.round(selectedLayer.height * base.height)}px）高于字框估算上限（
                                  {textAudit.maxFontSize.horizontal}px），建议换行或加宽字框
                                  {textAudit.maxFontSize.hasNonFullWidth ? "（含混排字符，按实际字体复核）" : ""}。
                                </p>
                              )}
                          </>
                        )}
                      </div>
                    )}
                  </>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    aria-label="图层颜色"
                    type="color"
                    value={selectedLayer.color}
                    onChange={(e) =>
                      editLayer(selectedLayer.id, { color: e.target.value })
                    }
                  />
                  <button
                    className="studio-secondary"
                    onClick={() =>
                      patch({
                        layers: [
                          ...layout.layers.filter((l) => l.id !== selected),
                          selectedLayer,
                        ],
                      })
                    }
                  >
                    置顶
                  </button>
                  <button
                    className="studio-secondary"
                    onClick={() => {
                      patch({
                        layers: layout.layers.filter((l) => l.id !== selected),
                      });
                      setSelected(null);
                    }}
                  >
                    移除图层
                  </button>
                </div>
                <label>
                  图层高度
                  <input
                    className="ml-2"
                    aria-label="图层高度"
                    type="range"
                    min=".005"
                    max=".8"
                    step=".005"
                    value={selectedLayer.height}
                    onChange={(e) =>
                      editLayer(selectedLayer.id, {
                        height: Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  图层宽度
                  <input
                    className="ml-2"
                    aria-label="图层宽度"
                    type="range"
                    min=".05"
                    max="1"
                    step=".01"
                    value={selectedLayer.width}
                    onChange={(e) =>
                      editLayer(selectedLayer.id, {
                        width: Number(e.target.value),
                      })
                    }
                  />
                </label>
              </div>
            )}
            {(tool === "mark" || marks.length > 0) && (
              <div className="space-y-2">
                <p className="text-xs text-[var(--ink-2)]">
                  点图定位，逐点填写修改要求。{marks.length}/10
                </p>
                {marks.map((m, i) => (
                  <div className="flex gap-1" key={i}>
                    {m.object&&<span>{m.object}</span>}<input
                      className="studio-field"
                      aria-label={"标记 " + (i + 1)}
                      maxLength={300}
                      placeholder={"标记 " + (i + 1) + " 的修改说明"}
                      value={m.note}
                      onChange={(e) =>
                        setMarks(
                          marks.map((a, j) =>
                            i === j ? { ...a, note: e.target.value } : a,
                          ),
                        )
                      }
                    />
                    <button
                      aria-label="移除标记"
                      onClick={() => setMarks(marks.filter((_, j) => j !== i))}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
                <button
                  className="studio-secondary"
                  disabled={
                    !base || !marks.length || marks.some((m) => !m.note.trim())
                  }
                  onClick={() => save(true)}
                >
                  <Pencil size={13} />
                  建立标记修改节点
                </button>
              </div>
            )}
          </aside>
        </div>
        {err && (
          <p role="alert" className="px-4 text-sm text-[var(--down)]">
            {err}
          </p>
        )}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] p-3">
          {node.data.artwork && resolved.source === node && (
            <p className="w-full text-xs text-[var(--warn)]">
              原底图已更换或缺失，当前使用合成图。导出时仅新加的图层可编辑。
            </p>
          )}
          <button className="studio-secondary" disabled={!base || exporting || scan || !!detections.length} onClick={() => setVersions(true)}>
            同版换品
          </button>
          <select
            aria-label="导出格式"
            className="studio-field !w-auto"
            value={format}
            onChange={(e) => setFormat(e.target.value)}
          >
            {["png", "jpeg", "svg", "psd", "pptx", "html", "pdf"].map((f) => (
              <option key={f} value={f}>
                {f === "pdf" ? "打印校样 PDF" : f.toUpperCase()}
              </option>
            ))}
          </select>
          <button
            className="studio-secondary"
            disabled={!base || exporting || scan || !!detections.length}
            onClick={async () => {
              if (!base) return;
              setExporting(true);
              setErr("");
              try {
                const output = im ? renderBase(im, layout, 4096) : base;
                const { warnings } = auditArtwork(output, layout.layers, "编辑稿");
                if (warnings.length && !window.confirm([...warnings, "已人工复核，继续导出？"].join("\n"))) return;
                const page = { base: output, layers: layout.layers, name: node.data.label };
                if (format === "pdf") {
                  setProof([await preparePrintPage(page, im ? { image: im, layout } : undefined)]);
                  return;
                }
                await exportArtwork(format, node.data.label, [page]);
                activity("export", format, project.id, project.teamId ?? activeTeamId);
              } catch (e) {
                setErr(e instanceof Error ? e.message : "导出失败");
              } finally {
                setExporting(false);
              }
            }}
          >
            <Download size={14} />
            {format === "pdf" ? "预检 PDF" : "导出文件"}
          </button>
          <button
            className="lf-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm"
            disabled={!base || scan || !!detections.length}
            title={detections.length?"先提取并预览选区，或移除选区":undefined}
            onClick={() => save()}
          >
            <ImagePlus size={15} />
            另存到画布
          </button>
        </footer>
        {proof && (
          <PrintProof
            pages={proof}
            name={node.data.label}
            close={() => setProof(undefined)}
            downloaded={() => activity("export", "pdf", project.id, project.teamId ?? activeTeamId)}
          />
        )}
      </section>
      {versions && base && (
        <ProductVersions projectId={project.id} template={layout} ratio={base.width + ":" + base.height}
          showVersions={showVersions} close={() => setVersions(false)} />
      )}
    </div>
  );
}
