import { NextRequest, NextResponse } from "next/server";
import { get } from "@vercel/blob";
import { getQuestion } from "@/lib/store";
import { BLOB_ACCESS } from "@/lib/blob";

// 透過伺服器讀取錯題圖片，private Blob store 也能顯示。
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/questions/[id]/image">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });

  const access = q.imageAccess ?? BLOB_ACCESS;
  if (access === "public") return NextResponse.redirect(q.imageUrl);

  const result = await get(q.imageUrl, { access: "private" });
  if (!result) return NextResponse.json({ error: "找不到圖片" }, { status: 404 });
  return new NextResponse(result.stream, {
    headers: {
      "Content-Type": result.blob.contentType ?? "image/jpeg",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
