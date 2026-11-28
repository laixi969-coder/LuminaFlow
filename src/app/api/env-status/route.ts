import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    llmConfigured: Boolean(process.env.LUMINA_LLM_API_KEY),
    imageConfigured: Boolean(process.env.LUMINA_IMAGE_API_KEY),
    videoConfigured: Boolean(process.env.LUMINA_VIDEO_API_KEY),
    comfyConfigured: Boolean(process.env.LUMINA_COMFY_BASE_URL),
  });
}
