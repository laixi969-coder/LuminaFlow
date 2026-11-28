"use client";

import React from "react";
import Link from "next/link";
import { Bell, CheckCheck, Trash2, X } from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";

export function NotificationsPopover() {
  const {
    notificationsOpen,
    setNotificationsOpen,
    notifications,
    markAllNotificationsRead,
    clearNotifications,
  } = useStudioStore();

  if (!notificationsOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-sm flex-col border-l border-[var(--border)] bg-[var(--bg)]">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
            <h2 className="text-sm font-medium text-[var(--ink-1)]">消息中心</h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={markAllNotificationsRead}
              title="全部标为已读"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
            >
              <CheckCheck className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              onClick={clearNotifications}
              title="清空消息"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--down)]"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              onClick={() => setNotificationsOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--panel-3)] hover:text-[var(--ink-1)]"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
          {notifications.length === 0 ? (
            <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--ink-3)]">
              暂无新消息
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`rounded-xl border p-3.5 transition-colors ${
                  n.read
                    ? "border-[var(--border)] bg-[var(--panel-2)]/70"
                    : "border-[var(--accent)]/30 bg-[var(--panel-2)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-1)]">
                    {!n.read && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />}
                    {n.title}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--ink-3)] tabular-nums">
                    {new Date(n.createdAt).toLocaleTimeString()}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-2)]">{n.body}</p>
                {n.linkHref && (
                  <Link
                    href={n.linkHref}
                    onClick={() => setNotificationsOpen(false)}
                    className="mt-2 inline-block text-[11px] text-[var(--accent)] hover:underline"
                  >
                    查看详情 →
                  </Link>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
