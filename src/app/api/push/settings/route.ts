import { NextRequest, NextResponse } from "next/server";
import { AVAILABLE_HOURS, getReminderHours, setReminderHours } from "@/lib/reminder-times";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ hours: await getReminderHours(), available: AVAILABLE_HOURS });
}

export async function PUT(req: NextRequest) {
  const { hours } = (await req.json()) as { hours?: unknown };
  await setReminderHours(Array.isArray(hours) ? hours : []);
  return NextResponse.json({ hours: await getReminderHours() });
}
