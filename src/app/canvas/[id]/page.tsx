"use client";

import React from "react";
import { useParams } from "next/navigation";
import { ReactFlowProvider } from "@xyflow/react";
import { AppShell } from "@/components/shell/AppShell";
import { CanvasEditor } from "@/components/canvas/CanvasEditor";

export default function CanvasPage() {
  const params = useParams<{ id: string }>();
  const projectId = params?.id || "proj-starter";

  return (
    <AppShell hideSidebar fullBleed>
      <ReactFlowProvider>
        <CanvasEditor projectId={projectId} />
      </ReactFlowProvider>
    </AppShell>
  );
}
