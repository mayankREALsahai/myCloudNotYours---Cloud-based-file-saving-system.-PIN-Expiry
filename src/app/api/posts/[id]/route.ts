import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/http";
import { getPostRow, removePost, requireAuth, updatePost, viewPost } from "@/lib/posts";
import { parseAuth, parseEdit, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// Edit title/text. Locked posts need the PIN or a valid token.
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const body = await readJson(req);
    const row = await getPostRow(id);
    await requireAuth(row, parseAuth(body));
    await updatePost(row, parseEdit(body));
    const updated = await getPostRow(id);
    return NextResponse.json(await viewPost(updated));
  } catch (e) {
    return errorResponse(e);
  }
}

// Delete a post and its files. Locked posts need the PIN or a valid token.
export async function DELETE(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const body = await readJson(req);
    const row = await getPostRow(id);
    await requireAuth(row, parseAuth(body));
    await removePost(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
