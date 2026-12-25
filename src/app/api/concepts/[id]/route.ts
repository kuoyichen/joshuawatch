import { NextRequest, NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { deleteConcept, getConcept, saveConcept } from "@/lib/store";

const REQUIRED = ["subject", "topic", "title", "content"] as const;

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/concepts/[id]">) {
  const { id } = await ctx.params;
  const c = await getConcept(id);
  if (!c) return NextResponse.json({ error: "找不到這個觀念" }, { status: 404 });

  const body = (await req.json()) as Record<string, unknown>;
  const updated = { ...c };
  for (const key of REQUIRED) {
    const value = body[key];
    if (typeof value !== "string") continue;
    if (!value.trim()) return NextResponse.json({ error: "科目、章節、名稱和內容不能空白" }, { status: 400 });
    updated[key] = value.trim();
  }
  if (typeof body.note === "string") updated.note = body.note.trim();
  await saveConcept(updated);
  return NextResponse.json({ concept: updated });
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/concepts/[id]">) {
  const { id } = await ctx.params;
  const c = await getConcept(id);
  if (!c) return NextResponse.json({ error: "找不到這個觀念" }, { status: 404 });
  await deleteConcept(id);
  try {
    await del(c.imageUrl);
  } catch (err) {
    console.error("刪除圖片失敗", err);
  }
  return NextResponse.json({ ok: true });
}
