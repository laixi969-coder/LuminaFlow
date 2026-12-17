import { measuredApi } from "@/lib/operations/meter";
import { checkStudioOrigin, readJsonRequest } from "@/lib/api/request";
import type { ApiProviderConfig } from "@/types/studio";
import { NextResponse } from "next/server";

import { resolveProviders } from "@/lib/providers";
import { ProviderPolicyError } from "@/lib/providers/mediaAdapters";

async function handlePOST(req: Request) {
  const body = await readJsonRequest<{ apiConfig?: Partial<ApiProviderConfig> }>(req);
  if (body instanceof Response) return body;
  try {
    const { image, video, llm } = resolveProviders(body.apiConfig);
    return NextResponse.json({ image: image.isLive, video: video.isLive, llm: llm.isLive });
  } catch (error) {
    if (error instanceof ProviderPolicyError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
}

async function handleGET(req: Request) {
  const denied = checkStudioOrigin(req);
  if (denied) return denied;
  return NextResponse.json({
    llmConfigured: Boolean(process.env.LLM_API_KEY),
    imageConfigured: Boolean(process.env.IMAGE_API_KEY),
    videoConfigured: Boolean(process.env.VIDEO_API_KEY),
    comfyConfigured: Boolean(process.env.COMFYUI_BASE_URL),
  });
}

export const POST = measuredApi("/api/env-status", handlePOST);

export const GET = measuredApi("/api/env-status", handleGET);
