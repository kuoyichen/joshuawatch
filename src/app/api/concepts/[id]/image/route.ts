import { NextRequest, NextResponse } from "next/server";
import { getConcept } from "@/lib/store";
import { serveImage } from "@/lib/serve-image";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/concepts/[id]/image">) {
  const { id } = await ctx.params;
  const c = await getConcept(id);
  if (!c) return NextResponse.json({ error: "找不到這個觀念" }, { status: 404 });
  return serveImage(c);
}
