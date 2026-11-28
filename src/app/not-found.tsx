import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--page)] px-6 text-center text-[var(--ink-1)]">
      <div className="lf-surface max-w-md rounded-2xl p-8">
        <div className="font-mono text-xs tracking-wider text-[var(--accent)]">404 · NOT FOUND</div>
        <h1 className="mt-3 text-xl font-medium text-[var(--ink-1)]">找不到对应的创作页面</h1>
        <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">
          该画布项目或应用路径可能已被移除或移动，你可以返回主页重新开启创作，或前往应用市场浏览全部工具。
        </p>
        <div className="mt-6 flex items-center justify-center gap-2.5">
          <Link
            href="/"
            className="lf-btn-primary inline-flex h-9 items-center rounded-lg px-4 text-xs"
          >
            返回工作主页
          </Link>
          <Link
            href="/apps"
            className="inline-flex h-9 items-center rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-4 text-xs text-[var(--ink-1)] hover:border-[var(--border-strong)]"
          >
            浏览应用市场
          </Link>
        </div>
      </div>
    </div>
  );
}
