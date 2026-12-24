import { NextResponse } from "next/server";
import { get } from "@vercel/blob";
import { BLOB_ACCESS } from "./blob";

/** 透過伺服器讀取照片，private Blob store 也能顯示。 */
export async function serveImage(item: { imageUrl: string; imageAccess?: "public" | "private" }) {
  if ((item.imageAccess ?? BLOB_ACCESS) === "public") return NextResponse.redirect(item.imageUrl);

  const result = await get(item.imageUrl, { access: "private" });
  if (!result) return NextResponse.json({ error: "找不到圖片" }, { status: 404 });
  return new NextResponse(result.stream, {
    headers: {
      "Content-Type": result.blob.contentType ?? "image/jpeg",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
