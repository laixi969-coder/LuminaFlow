import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import { studioImageUrl, type StudioImageKey } from "@/data/studioImages";
import type { SkillDefinition, CanvasProject } from "@/types/studio";
import { getWorkflow } from "@/lib/skills/workflow";

const starts: [string, string, StudioImageKey, string][] = [
  [
    "shop-gallery",
    "做一套商品图",
    "green-cleanser",
    "为这款商品做一套上新图。先用主图展示包装，再用场景和详情图解释核心卖点。保留包装原文。",
  ],
  [
    "reference-director",
    "融合多张参考图",
    "lighting-set",
    "保留商品外观，借鉴参考图的光影和构图，做一张 3:4 新品主视觉。",
  ],
  [
    "short-video-storyboard",
    "拍一支产品短片",
    "storyboard",
    "规划一支 15 秒竖屏产品短片，先展示使用前的问题，再演示产品，最后定格品牌。",
  ],
  [
    "revision-plan",
    "整理改稿意见",
    "edit-suite",
    "请把下面的反馈合并为修改单，列出冲突和待确认项。必须保留商品和品牌标志。\n本轮意见：",
  ],
  [
    "channel-relayout",
    "改成多平台尺寸",
    "baby-poster",
    "将定稿适配为商品方图、笔记封面和竖屏封面，沿用原文并避开平台控件。",
  ],
];
export function starterText(skill: SkillDefinition) {
  return (
    starts.find(([id]) => id === skill.id)?.[3] ||
    "请为这次项目制作" +
      getWorkflow(skill)
        .deliverables.map((d) => d.name)
        .join("、") +
      "。\n" +
      getWorkflow(skill).inputLabel +
      "："
  );
}
export function TaskStarts({
  onSelect,
  active,
  skills,
}: {
  onSelect: (s: SkillDefinition) => void;
  active?: string;
  skills: SkillDefinition[];
}) {
  return (
    <div className="grid snap-x snap-proximity auto-cols-[min(48%,13rem)] grid-flow-col gap-3 overflow-x-auto p-1 -m-1 sm:auto-cols-[31%] lg:auto-cols-auto lg:grid-cols-5 lg:gap-4">
      {starts.map(([id, title, cover]) => {
        const skill = skills.find((s) => s.id === id);
        if (!skill) return null;
        return (
          <button
            key={id}
            aria-pressed={active === id}
            onClick={() => onSelect(skill)}
            className="group flex min-w-0 snap-start flex-col gap-2.5 text-left"
          >
            <span className="relative block aspect-[1.8] w-full overflow-hidden rounded-xl bg-[var(--panel-2)]">
              <img
                className="size-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-105"
                src={studioImageUrl(cover, true)}
                alt=""
              />
              {active === id && (
                <span className="absolute right-2 top-2 grid size-7 place-items-center rounded-lg bg-[var(--accent)] text-[var(--on-accent)]">
                  <Check size={17} strokeWidth={2.5} />
                </span>
              )}
            </span>
            <span className="flex w-full items-center justify-between gap-1 text-base font-semibold group-hover:text-[var(--accent)] group-aria-pressed:text-[var(--accent)]">
              {title}
              <ArrowUpRight size={16} className="text-[var(--ink-3)] group-hover:text-[var(--accent)]" />
            </span>
            <span
              className="-mt-1.5 line-clamp-2 text-xs text-[var(--ink-3)]"
              title={getWorkflow(skill).deliverables.map(d => d.name).join(" · ")}
            >
              {getWorkflow(skill).deliverables.map(d => d.name).join(" · ")}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function SkillPreview({ skill, projects }: { skill: SkillDefinition; projects: CanvasProject[] }) {
  const outputs = getWorkflow(skill).deliverables;
  const p = projects.find(
    (p) =>
      !p.deleted &&
      p.messages.some((m) => m.skillId === skill.id) &&
      p.nodes.some(
        (n) =>
          outputs.some((o) => o.name === n.data.label) &&
          n.data.status === "done" &&
          (n.data.outputUrl || n.data.textSkillId),
      ),
  );
  const first = p?.nodes.find((n) => n.data.nodeType === "upload" && n.data.outputUrl);
  const cover = starts.find(([id]) => id === skill.id)?.[2];
  const [images, videos] = ["image", "video"].map(
    (type) => outputs.filter((d) => d.nodeType === type).length,
  );
  return (
    <section className="space-y-2 text-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <strong className="text-base font-semibold">{p ? "最近一次交付" : "交付预览"}</strong>
        <span className="text-[var(--ink-2)]">
          {images || videos
            ? "图像 " + images + " · 视频 " + videos + " · 预估 " + (images * 11 + videos * 28) + " 积分"
            : "仅文字 · 需要对话模型"}
        </span>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(first || cover) && (
          <figure className="shrink-0">
            <img
              className="h-24 w-28 rounded-lg object-cover"
              src={first?.data.outputUrl || studioImageUrl(cover!, true)}
              alt=""
            />
            <figcaption className="mt-1 text-[var(--ink-3)]">{first ? "输入参考" : "场景示意"}</figcaption>
          </figure>
        )}
        {outputs.map((o, i) => {
          const node = p?.nodes.find((n) => n.data.label === o.name && n.data.status === "done")?.data;
          return (
            <figure key={i} className="w-32 shrink-0">
              <div className="flex h-24 items-center justify-center overflow-hidden rounded-lg bg-[var(--panel-3)]">
                {node?.outputUrl ? (
                  node.outputMediaType === "video" ? (
                    <video className="size-full" controls src={node.outputUrl} />
                  ) : (
                    <img src={node.outputUrl} alt={o.name} className="size-full object-contain" />
                  )
                ) : o.aspectRatio ? (
                  <span
                    style={{ aspectRatio: o.aspectRatio.replace(":", "/") }}
                    className="grid h-14 max-w-full place-items-center border border-[var(--accent)]/60 text-[var(--accent)]"
                  >
                    {o.aspectRatio}
                  </span>
                ) : (
                  <span
                    title={node?.content || o.instruction}
                    className="line-clamp-4 px-2 text-[var(--ink-2)]"
                  >
                    {node?.content || o.instruction}
                  </span>
                )}
              </div>
              <figcaption className="mt-1 truncate">{o.name}</figcaption>
            </figure>
          );
        })}
      </div>
      {p && (
        <Link className="text-[var(--accent)]" href={"/canvas/" + p.id}>
          打开项目 · {p.name}
        </Link>
      )}
    </section>
  );
}
