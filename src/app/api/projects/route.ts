import { NextRequest, NextResponse } from "next/server";
import { listProjects, saveProject } from "@/lib/store";
import type { Project } from "@/lib/types";

export async function GET() {
  try {
    return NextResponse.json({ projects: await listProjects() });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "讀取失敗" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { name?: unknown };
  const name = String(body.name ?? "").trim().slice(0, 40);
  if (!name) return NextResponse.json({ error: "請輸入專案名稱" }, { status: 400 });
  const project: Project = { id: crypto.randomUUID(), name, createdAt: new Date().toISOString() };
  await saveProject(project);
  return NextResponse.json({ project }, { status: 201 });
}
