import { NextResponse } from "next/server";
import { errorResponse, HttpError } from "@/lib/http";
import { fileForDownload, signedDownloadUrl } from "@/lib/posts";
import { checkToken } from "@/lib/pin";

export const dynamic = "force-dynamic";

// Redirects to a short-lived signed URL. Locked posts need a valid ?t= token.
export async function GET(req: Request, { params }: { params: Promise<{ fileId: string }> }) {
  try {
    const { fileId } = await params;
    const url = new URL(req.url);

    const found = await fileForDownload(fileId);
    if (!found) throw new HttpError(404, "File not found");
    const { row, post } = found;

    if (post.pin_hash) {
      const token = url.searchParams.get("t");
      if (!token || !checkToken(token, post.id, post.pin_hash)) {
        throw new HttpError(401, "Unlock this post first");
      }
    }

    const signed = await signedDownloadUrl(row.storage_path, row.file_name, url.searchParams.has("dl"));
    return NextResponse.redirect(signed, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
