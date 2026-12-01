"use client";
import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { SkillWorkbench } from "@/components/skills/SkillWorkbench";

export default function SkillsPage() {
  return (
    <AppShell>
      <Suspense fallback={<p className="p-6">正在读取技能…</p>}>
        <SkillWorkbench />
      </Suspense>
    </AppShell>
  );
}
