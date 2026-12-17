"use client";

import React, { useMemo } from "react";
import { renderProof } from "@/lib/artwork/typeProof";
import { downloadLocal } from "@/lib/download";

export function TypeProof({ content }: { content: string }) {
  const proof = useMemo(() => {
    try {
      // Measure in the same browser and weight used for the editable SVG.
      const ctx = document.createElement("canvas").getContext("2d");
      if (!ctx) throw Error("当前浏览器无法检查文字宽度");
      return renderProof(content, (text, size) => {
        ctx.font = `600 ${size}px sans-serif`;
        return ctx.measureText(text).width;
      });
    } catch (e) {
      return { error: e instanceof Error ? e.message : "请检查图层数据" };
    }
  }, [content]);
  if ("error" in proof)
    return (
      <p role="alert" className="text-sm text-[var(--down)]">
        {proof.error}。可直接编辑上方数据。
      </p>
    );
  const svg = proof.svg;
  return (
    <div className="nodrag space-y-2">
      <img
        src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)}
        alt="文字层校样"
        className="max-h-44 w-full object-contain"
      />
      {proof.faint.length > 0 && (
        <p role="status" className="text-sm text-[var(--accent)]">
          第 {proof.faint.join("、")} 层与底色的对比度低于
          4.5∶1，请在投放尺寸复核。
        </p>
      )}
      <p className="text-xs text-[var(--ink-2)]">
        请核对原文、价格和字色。换设备后字宽可能变化。
      </p>
      <button
        type="button"
        className="studio-secondary"
        onClick={() => downloadLocal(svg, "文字校样.svg", "image/svg+xml")}
      >
        导出可编辑 SVG
      </button>
    </div>
  );
}
