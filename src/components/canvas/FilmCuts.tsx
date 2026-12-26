"use client";

import { useState } from "react";
import { halfFrame } from "@/lib/director/filmReview";

export function FilmCuts({
  url,
  seconds,
  selected,
  jump,
}: {
  url: string;
  seconds: number[];
  selected: number;
  jump: (shot: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(Math.max(1, selected));
  const [failed, setFailed] = useState(false);
  const at = seconds.slice(0, cut).reduce((sum, s) => sum + s, 0);
  return (
    <details
      className="shrink-0 text-sm"
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        if (e.currentTarget.open) {
          setCut(Math.max(1, selected));
          setFailed(false);
        }
      }}
    >
      <summary className="cursor-pointer py-1 font-medium">对照切点 · {seconds.length - 1} 处</summary>
      {open && (
        <>
          <div className="my-2 flex items-center justify-between gap-2 text-xs">
            <button className="studio-secondary" disabled={cut === 1} onClick={() => setCut(cut - 1)}>
              上一处
            </button>
            <span aria-live="polite">{at} 秒</span>
            <button
              className="studio-secondary"
              disabled={cut === seconds.length - 1}
              onClick={() => setCut(cut + 1)}
            >
              下一处
            </button>
          </div>
          {failed ? (
            <p role="alert">无法读取切点，请在成片中回看。</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {[cut - 1, cut].map((index) => (
                <button
                  key={cut + "-" + index}
                  aria-pressed={selected === index}
                  className="min-w-0 overflow-hidden rounded-lg border border-[var(--border-strong)] text-xs aria-pressed:border-[var(--accent)] aria-pressed:text-[var(--accent)]"
                  onClick={() => selected !== index && jump(index)}
                >
                  <video
                    className="pointer-events-none max-h-60 w-full bg-black object-contain opacity-0"
                    muted
                    playsInline
                    preload="auto"
                    aria-hidden="true"
                    src={url}
                    onLoadedMetadata={(e) => {
                      e.currentTarget.currentTime = at + (index === cut ? halfFrame : -halfFrame);
                    }}
                    onSeeked={(e) => {
                      e.currentTarget.style.opacity = "1";
                    }}
                    onError={() => setFailed(true)}
                  />
                  <span className="block py-2">
                    第 {index + 1} 镜 · {index === cut ? "首帧" : "末帧"}
                  </span>
                </button>
              ))}
            </div>
          )}
          {!failed && <p>点选画面定位要修改的镜头。请播放成片核对动作和声音。</p>}
        </>
      )}
    </details>
  );
}
