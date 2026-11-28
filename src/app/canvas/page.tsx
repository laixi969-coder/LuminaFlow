"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useStudioStore } from "@/store/useStudioStore";

export default function CanvasIndexRedirect() {
  const router = useRouter();
  const { projects, createProject } = useStudioStore();

  useEffect(() => {
    const first = projects.find((p) => !p.deleted);
    if (first) {
      router.replace(`/canvas/${first.id}`);
    } else {
      const p = createProject("My First Project");
      router.replace(`/canvas/${p.id}`);
    }
  }, [projects, createProject, router]);

  return (
    <div className="flex h-screen items-center justify-center bg-[#111111] text-xs text-[#898989]">
      正在打开画布...
    </div>
  );
}
