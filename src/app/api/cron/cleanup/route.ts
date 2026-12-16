import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/http";
import { cleanupExpired } from "@/lib/posts";

export const dynamic = "force-dynamic";

// Called daily by Vercel Cron. Vercel sends "Authorization: Bearer $CRON_SECRET".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  try {
    const removed = await cleanupExpired();
    return NextResponse.json({ removed });
  } catch (e) {
    return errorResponse(e);
  }
}
