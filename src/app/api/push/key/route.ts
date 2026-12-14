import { NextResponse } from "next/server";
import { vapidKeys } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function GET() {
  const { publicKey } = await vapidKeys();
  return NextResponse.json({ publicKey });
}
