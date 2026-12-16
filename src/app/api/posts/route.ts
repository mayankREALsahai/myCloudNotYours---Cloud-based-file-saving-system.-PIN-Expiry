import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/http";
import { createPost, listPosts } from "@/lib/posts";
import { parseCreate, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const posts = await listPosts();
    return NextResponse.json({ posts }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const input = parseCreate(await readJson(req));
    const result = await createPost(input);
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
