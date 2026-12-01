import { NextResponse } from "next/server";

import { resolveProviders } from "@/lib/providers";

export async function POST(req: Request) {
  const { apiConfig } = await req.json();
  const { image, video } = resolveProviders(apiConfig);
  return NextResponse.json({ image: image.isLive, video: video.isLive });
}

export async function GET() {
  return NextResponse.json({
    llmConfigured: Boolean(process.env.LLM_API_KEY),
    imageConfigured: Boolean(process.env.IMAGE_API_KEY),
    videoConfigured: Boolean(process.env.VIDEO_API_KEY),
    comfyConfigured: Boolean(process.env.COMFYUI_BASE_URL),
  });
}
