import { NextRequest, NextResponse } from "next/server";
import { del } from "@vercel/blob";
import { deleteQuestion, getQuestion, saveQuestion } from "@/lib/store";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/questions/[id]">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
  return NextResponse.json({ question: q });
}

const EDITABLE = ["subject", "topic", "questionType", "questionText", "note", "mastered"] as const;

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/questions/[id]">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });

  const body = (await req.json()) as Record<string, unknown>;
  const updated = { ...q };
  for (const key of EDITABLE) {
    if (!(key in body)) continue;
    if (key === "mastered") updated.mastered = Boolean(body.mastered);
    else updated[key] = String(body[key] ?? "").trim();
  }
  if (Array.isArray(body.options)) updated.options = body.options.map(String);
  await saveQuestion(updated);
  return NextResponse.json({ question: updated });
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/questions/[id]">) {
  const { id } = await ctx.params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: "找不到這題" }, { status: 404 });
  await deleteQuestion(id);
  try {
    await del(q.imageUrl);
  } catch (err) {
    console.error("刪除圖片失敗", err);
  }
  return NextResponse.json({ ok: true });
}
