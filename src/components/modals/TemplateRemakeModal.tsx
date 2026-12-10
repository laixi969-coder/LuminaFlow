"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Loader2, Play, Upload, Workflow, X } from "lucide-react";
import { StudioImage } from "@/components/StudioImage";
import { MediaPickerModal } from "./MediaPickerModal";
import { useStudioStore } from "@/store/useStudioStore";
import type { CatalogTemplate } from "@/data/templates";
import originals from "@/data/templateCoverPrompts.json";
import {
  prepareRemake,
  remakeInputs,
  templateDirection,
} from "@/lib/remake/recipe";
import { checkRemakeChannels, runRemake } from "@/lib/remake/run";
import { downloadRemakeProof } from "@/lib/remake/proof";
import {
  readReferenceFile,
  styleImageTypes,
} from "@/lib/skills/referenceStyle";

interface Props {
  template: CatalogTemplate | null;
  onClose: () => void;
  initialProduct?: string | null;
  initialHeadline?: string;
  initialSelling?: string;
}

export function TemplateRemakeModal({ template, onClose, ...initial }: Props) {
  return template ? (
    <RemakeForm
      key={template.id}
      template={template}
      onClose={onClose}
      {...initial}
    />
  ) : null;
}

function RemakeForm({
  template,
  onClose,
  initialProduct,
  initialHeadline,
  initialSelling,
}: Props & { template: CatalogTemplate }) {
  const router = useRouter();
  const store = useStudioStore();
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const [product, setProduct] = useState({
    name: initialProduct ? "我的商品" : "",
    url: initialProduct || "",
  });
  const [headline, setHeadline] = useState(
    initialHeadline || template.defaultHeadline || "",
  );
  const [selling, setSelling] = useState(
    initialSelling || template.defaultSellingPoint || "",
  );
  const [direction, setDirection] = useState(templateDirection(template));
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const brand = store.brandKits.find((b) => b.id === store.activeBrandKitId);
  const brief = {
    productName: product.name,
    productImage: product.url,
    headline,
    sellingPoint: selling,
    direction,
    brand,
  };
  const plan = prepareRemake(template, brief);
  const media = plan.nodes.filter((n) =>
    ["image", "video", "video-compose"].includes(n.data.nodeType),
  );
  const images = media.filter((n) => n.data.nodeType === "image").length;
  const videos = media.filter((n) => n.data.nodeType === "video").length;
  const original = originals[template.cover as keyof typeof originals];

  async function act(mode: "live" | "canvas" | "proof") {
    if (lock.current) return;
    lock.current = true;
    setBusy(mode);
    setError("");
    try {
      if (mode === "proof") {
        setPreview(await downloadRemakeProof(template, brief, store.activeTeamId));
        return;
      }
      if (mode === "live")
        await checkRemakeChannels(plan.nodes, store.apiConfig);
      const proj = store.createProjectFromTemplate(plan);
      if (mode === "live") void runRemake(proj.id);
      onClose();
      router.push("/canvas/" + proj.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "制作失败");
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  if (store.apiModalOpen) return null;
  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-[2px]">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="remake-title"
          className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)]"
        >
          <header className="relative grid shrink-0 grid-cols-[1fr_36%] overflow-hidden border-b border-[var(--border)] bg-[var(--panel-2)]">
            <div className="p-4 sm:p-6">
              <div className="mb-2 text-xs text-[var(--ink-2)]">
                {template.industry} · {template.format}
              </div>
              <h2 id="remake-title" className="text-lg font-medium">
                {template.name}
              </h2>
            </div>
            <StudioImage
              image={template.cover}
              sizes="320px"
              eager
              className="h-28 w-full object-cover"
            />
            <button
              aria-label="关闭模板预览"
              disabled={!!busy}
              onClick={onClose}
              className="absolute right-3 top-3 rounded-md bg-black/65 p-2 text-white"
            >
              <X size={16} />
            </button>
          </header>
          <div className="grid min-h-0 gap-5 overflow-y-auto p-4 sm:p-6 md:grid-cols-2">
            <fieldset disabled={!!busy} className="min-w-0 space-y-3 text-sm">
              <legend className="mb-2 font-medium">商品与文案</legend>
              {product.url && (
                <img
                  src={product.url}
                  alt={product.name}
                  className="h-24 w-full rounded-lg object-contain bg-[var(--page)]"
                />
              )}
              <p className="text-xs text-[var(--ink-2)]">
                {product.name || "当前使用封面示例商品"}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  className="studio-secondary"
                  onClick={() => input.current?.click()}
                >
                  <Upload size={14} />
                  上传商品图
                </button>
                <button
                  className="studio-secondary"
                  onClick={() => setPicker(true)}
                >
                  从商品 / 素材选择
                </button>
                {product.url && (
                  <button
                    className="studio-secondary"
                    onClick={() => setProduct({ name: "", url: "" })}
                  >
                    用示例商品
                  </button>
                )}
              </div>
              <input
                hidden
                ref={input}
                type="file"
                accept={styleImageTypes.join(",")}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setBusy("upload");
                  setError("");
                  try {
                    setProduct({
                      name: file.name,
                      url: await readReferenceFile(file),
                    });
                  } catch {
                    setError("请选择可读取的 JPG、PNG 或 WebP 商品图。");
                  } finally {
                    setBusy("");
                  }
                }}
              />
              <label className="block">
                主标题文案
                <input
                  className="studio-field mt-1"
                  value={headline}
                  maxLength={120}
                  onChange={(e) => setHeadline(e.target.value)}
                />
              </label>
              <label className="block">
                核心卖点
                <input
                  className="studio-field mt-1"
                  value={selling}
                  maxLength={240}
                  onChange={(e) => setSelling(e.target.value)}
                />
              </label>
              <label className="block">
                本次视觉提示词
                <textarea
                  rows={5}
                  className="studio-field mt-1"
                  value={direction}
                  maxLength={1600}
                  onChange={(e) => setDirection(e.target.value)}
                />
              </label>
              <details className="rounded-lg border border-[var(--border)] p-3 text-xs">
                <summary className="cursor-pointer">查看封面原始提示词</summary>
                <p
                  lang="en"
                  className="mt-2 select-text leading-relaxed text-[var(--ink-2)]"
                >
                  {original}
                </p>
              </details>
            </fieldset>
            <section className="min-w-0 space-y-2">
              <h3 className="text-sm font-medium">制作流程</h3>
              <p className="text-xs leading-relaxed text-[var(--ink-2)]">
                {images} 张{videos ? "首帧" : "成图"}
                {videos
                  ? " · " +
                    videos +
                    " 段视频 · " +
                    (
                      plan.nodes.find((n) => n.data.nodeType === "script")?.data
                        .shots || []
                    ).reduce((sum, s) => sum + parseInt(s.duration), 0) +
                    " 秒"
                  : ""}{" "}
                · {media[0].data.aspectRatio}
              </p>
              {plan.nodes.map((node, i) => {
                const data = node.data;
                const { prompt, parents } = remakeInputs(
                  node,
                  plan.nodes,
                  plan.edges,
                );
                return (
                  <details
                    key={node.id}
                    className="rounded-lg border border-[var(--border)] bg-[var(--panel-2)] p-3 text-xs"
                  >
                    <summary className="cursor-pointer font-medium">
                      {i + 1}. {data.label}
                    </summary>
                    {parents.length > 0 && (
                      <p className="mt-2 text-[var(--ink-3)]">
                        输入 · {parents.map((p) => p.data.label).join("、")}
                      </p>
                    )}
                    <p className="mt-2 whitespace-pre-line break-words leading-relaxed text-[var(--ink-2)]">
                      {data.nodeType === "upload"
                        ? product.name || "模板示例商品图"
                        : data.nodeType === "script"
                          ? data.shots
                              ?.map((s) =>
                                [
                                  s.shot,
                                  s.duration,
                                  s.visual,
                                  s.camera,
                                  s.voiceover,
                                ].join(" · "),
                              )
                              .join("\n")
                          : prompt}
                    </p>
                  </details>
                );
              })}
              {preview &&
                (videos ? (
                  <video
                    src={preview}
                    controls
                    className="max-h-60 w-full rounded-lg"
                  />
                ) : (
                  <img
                    src={preview}
                    alt="本地排版样张"
                    className="max-h-60 w-full object-contain"
                  />
                ))}
            </section>
          </div>
          <footer className="space-y-3 border-t border-[var(--border)] p-4">
            {error && (
              <div role="alert" className="text-sm text-[var(--warn)]">
                {error}{" "}
                {error.includes("API 配置") && (
                  <button
                    className="underline"
                    onClick={() => {
                      setError("");
                      store.setApiModalOpen(true);
                    }}
                  >
                    打开 API 配置
                  </button>
                )}
              </div>
            )}
            <p className="text-xs text-[var(--ink-2)]">
              模型生成预计消耗 {images * 11 + videos * 28} 积分。本地
              {videos
                ? "分镜样片使用商品静帧、镜头移动和字幕"
                : "样张使用商品原图排版"}
              。运行同款将调用已配置的{videos ? "图像和视频" : "图像"}
              模型，结果保存到画布与素材库。
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                disabled={!!busy}
                className="lf-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs"
                onClick={() => act("live")}
              >
                <Play size={14} />
                立即做同款
              </button>
              <button
                disabled={!!busy}
                className="studio-secondary"
                onClick={() => act("canvas")}
              >
                <Workflow size={14} />
                载入节点画布
              </button>
              <button
                disabled={!!busy}
                className="studio-secondary"
                onClick={() => act("proof")}
              >
                {busy === "proof" ? (
                  <Loader2 className="animate-spin" size={14} />
                ) : (
                  <Download size={14} />
                )}
                导出本地{videos ? "分镜 MP4" : "样张 PNG"}
              </button>
            </div>
          </footer>
        </div>
      </div>
      <MediaPickerModal
        open={picker}
        onClose={() => setPicker(false)}
        imagesOnly
        onSelect={(p) => {
          if (p.url) {
            setProduct({ name: p.name, url: p.url });
            setError("");
          } else setError("这个商品还没有图片，请上传商品图。");
        }}
      />
    </>
  );
}
