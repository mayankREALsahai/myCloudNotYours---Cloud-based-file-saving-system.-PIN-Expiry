import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/http";
import { getReadyPostRow, requireAuth, viewPost } from "@/lib/posts";
import { parseAuth, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

// Checks the PIN and returns the locked content plus a 2-hour token.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const row = await getReadyPostRow(id);
    await requireAuth(row, parseAuth(await readJson(req)));
    return NextResponse.json(await viewPost(row), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
