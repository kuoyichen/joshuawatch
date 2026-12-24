import { NextRequest, NextResponse } from "next/server";
import { getQuestion } from "@/lib/store";
import { serveImage } from "@/lib/serve-image";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/questions/[id]/image">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
  return serveImage(q);
}
