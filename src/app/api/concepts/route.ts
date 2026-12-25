import { NextRequest, NextResponse } from "next/server";
import { normalizeFigures, recognizeConcept } from "@/lib/recognize";
import { listConcepts, saveConcept } from "@/lib/store";
import { putImage } from "@/lib/blob";
import { readUpload } from "@/lib/upload";
import type { Concept } from "@/lib/types";

export const maxDuration = 120;

export async function GET() {
  try {
    return NextResponse.json({ concepts: await listConcepts() });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "讀取失敗" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const subject = String(form.get("subject") ?? "").trim();
  const note = String(form.get("note") ?? "").trim();
  const upload = await readUpload(form.get("image"));
  if ("error" in upload) return NextResponse.json({ error: upload.error }, { status: upload.status });
  const { bytes, base64, mediaType, ext } = upload;
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  try {
    // 帶入已有的章節名稱，同一章的觀念才會排在一起
    const topics = [...new Set((await listConcepts()).map((c) => c.topic))];
    const [blob, rec] = await Promise.all([
      putImage(`concepts/${createdAt.slice(0, 10)}/${id}.${ext}`, bytes, mediaType),
      recognizeConcept(base64, mediaType, { subject, topics }),
    ]);
    const concept: Concept = {
      id,
      createdAt,
      imageUrl: blob.url,
      imageAccess: blob.access,
      subject: subject || rec.subject,
      topic: rec.topic,
      title: rec.title,
      content: rec.content,
      figures: normalizeFigures(rec.figures).map(({ label, box }) => ({ label, box })),
      note,
    };
    await saveConcept(concept);
    return NextResponse.json({ concept }, { status: 201 });
  } catch (err) {
    console.error("建立觀念失敗", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "建立觀念失敗" }, { status: 500 });
  }
}
