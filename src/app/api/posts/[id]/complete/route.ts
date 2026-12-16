import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/http";
import { completePost } from "@/lib/posts";

export const dynamic = "force-dynamic";

// Called after all files finish uploading.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await completePost(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
