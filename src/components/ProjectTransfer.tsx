"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Upload } from "lucide-react";
import { exportFeedback, exportHandoff, type SharedProject } from "@/lib/handoff";
import { downloadLocal } from "@/lib/download";
import { useStudioStore } from "@/store/useStudioStore";
import { flushStudioStorage } from "@/store/studioStorage";
import type { TeamWorkflow } from "@/lib/teamWorkflow";

function message(error: unknown) {
  return error instanceof Error && !(error instanceof SyntaxError)
    ? error.message
    : "文件格式无效，请重新选择";
}
async function read(file: File) {
  if (file.size > 200 * 1024 * 1024) throw Error("交接文件超过 200 MB");
  return JSON.parse(await file.text());
}

export function ImportProject() {
  const ref = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function importFile(file: File) {
    setBusy(true);
    const { importProjectJson, pushToast } = useStudioStore.getState();
    try {
      const project = importProjectJson(await read(file));
      try {
        await flushStudioStorage();
      } catch {
        pushToast("已在内存打开项目，保存失败。请保留交接包并清理存储空间。", "error");
      }
      router.push("/canvas/" + project.id);
    } catch (error) {
      pushToast(message(error), "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <input
        hidden
        type="file"
        accept=".json,application/json"
        ref={ref}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void importFile(file);
        }}
      />
      <button type="button" disabled={busy} className="studio-secondary" onClick={() => ref.current?.click()}>
        <Upload size={14} />
        {busy ? "正在打开…" : "导入交接包或画布 JSON"}
      </button>
    </>
  );
}

export function SharePanel({ project }: { project: SharedProject }) {
  const ref = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const brand = useStudioStore((s) => s.brandKits.find((b) => b.id === project.brandKitId));
  async function exportFile(notes = false) {
    setBusy(true);
    setNotice("");
    try {
      const data = notes ? exportFeedback(project, name) : await exportHandoff(project, brand);
      const suffix = notes ? ".feedback.json" : ".luminaflow.json";
      downloadLocal(JSON.stringify(data), project.name.slice(0, 64) + suffix);
      setNotice(
        notes ? "已导出新增意见，请交给原项目负责人。" : "已发起下载。对方可在工作台的「项目」中导入。",
      );
    } catch (error) {
      setNotice(message(error));
    } finally {
      setBusy(false);
    }
  }
  async function receive(file: File) {
    setBusy(true);
    try {
      const data = await read(file);
      const added = useStudioStore.getState().applyFeedback(project.id, data);
      await flushStudioStorage();
      setNotice(added ? "已添加 " + added + " 条意见，请打开「画布检查」处理。" : "所有意见均已合并。");
    } catch (error) {
      setNotice(message(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="跨设备交接"
      className="fixed right-3 top-16 z-40 max-h-[75dvh] w-[min(21rem,94vw)] space-y-3 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-4 text-xs leading-5 shadow-2xl"
    >
      <h3 className="text-sm font-medium">跨设备交接与审稿</h3>
      <p className="text-[var(--ink-2)]">
        交接包包含本项目的素材、品牌、简报、对话、意见与历史版本。请仅交给可信成员。导入后独立保存，原工作区的任务不会迁移。
      </p>
      <button
        disabled={busy}
        onClick={() => exportFile()}
        className="lf-btn-primary flex min-h-10 w-full items-center justify-center gap-2 rounded-lg"
      >
        <Download size={14} />
        {busy ? "正在处理…" : "导出项目交接包"}
      </button>
      {project.reviewCopy && (
        <div className="space-y-2 border-t border-[var(--border)] pt-3">
          <p>请用「画布检查」添加意见。修改作品后需要重新交接。</p>
          <input
            aria-label="审稿人姓名"
            className="w-full rounded border border-[var(--border)] p-2"
            maxLength={40}
            placeholder="审稿人姓名"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button className="studio-secondary" disabled={busy} onClick={() => exportFile(true)}>
            导出本轮意见
          </button>
        </div>
      )}
      <p className="text-[var(--ink-2)]">可合并多位审稿人对同一版作品的意见。重复导入会自动跳过。</p>
      <input
        hidden
        type="file"
        ref={ref}
        accept=".json,application/json"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void receive(file);
        }}
      />
      <button className="studio-secondary" disabled={busy} onClick={() => ref.current?.click()}>
        合并审稿意见
      </button>
      <button
        className="ml-2 underline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(location.href);
            setNotice("已复制。链接仅供本机当前浏览器打开。");
          } catch {
            setNotice("请复制浏览器地址栏中的本机链接。");
          }
        }}
      >
        复制本机链接
      </button>
      <p className="break-words text-[var(--accent)]" role="status">
        {notice}
      </p>
    </section>
  );
}

export function WorkflowDialog({ template, close }: { template: TeamWorkflow; close: () => void }) {
  const { products, brandKits, createProjectFromTemplate, activeBrandKitId } = useStudioStore();
  const [request, setRequest] = useState(template.recipe?.brief ?? "");
  const [sku, setSku] = useState("");
  const [live, setLive] = useState(false);
  const [brandId, setBrand] = useState(template.brandKitId ?? activeBrandKitId ?? "");
  const [error, setError] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const field = "mt-1 block w-full rounded-md border border-[var(--border)] bg-[var(--panel-2)] p-2";
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label="复用工作流"
      className="m-auto max-h-[90dvh] w-[min(94vw,480px)] space-y-4 overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] p-5 text-sm text-[var(--ink-1)] backdrop:bg-black/70"
    >
      <h3 className="text-base font-medium">复用工作流 · {template.name}</h3>
      <p className="text-xs leading-5 text-[var(--ink-2)]">
        为新商品建立独立画布。请核对本轮要求与品牌。旧成品、定稿锁定及修改意见不会带入。创建时不调用模型。
      </p>
      <label className="block">
        本次商品
        <select className={field} value={sku} onChange={(e) => setSku(e.target.value)}>
          <option value="">手填简报</option>
          {products
            .filter((p) => !p.deleted)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.sku}
              </option>
            ))}
        </select>
      </label>
      <label className="block">
        品牌套件
        <select className={field} value={brandId} onChange={(e) => setBrand(e.target.value)}>
          <option value="">不关联品牌</option>
          {brandKits.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        制作要求
        <textarea
          className={field}
          rows={4}
          value={request}
          maxLength={1800}
          placeholder="商品、标题、金额与交付要求"
          onChange={(e) => setRequest(e.target.value)}
        />
      </label>
      {template.recipe && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
          建立正式制作计划（默认本地预演）
        </label>
      )}
      {error && (
        <p role="alert" className="text-[var(--accent)]">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button className="studio-secondary" onClick={close}>
          取消
        </button>
        <button
          className="lf-btn-primary rounded-lg px-3"
          onClick={() => {
            try {
              const product = products.find((p) => p.id === sku && !p.deleted);
              const brief = product && template.recipe ? "给" + product.name + "做" + request : request;
              const project = createProjectFromTemplate(template, {
                product,
                request: brief,
                live,
                brand: brandKits.find((b) => b.id === brandId),
              });
              close();
              router.push("/canvas/" + project.id);
            } catch (error) {
              setError(message(error));
            }
          }}
        >
          创建新项目
        </button>
      </div>
    </dialog>
  );
}
