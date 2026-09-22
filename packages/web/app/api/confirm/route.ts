import { NextRequest, NextResponse } from "next/server";
import { answerConfirmation } from "@/lib/confirmRegistry";
import type { ConfirmRequestBody } from "@/lib/protocol";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let body: ConfirmRequestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.confirmId || typeof body.approved !== "boolean") {
    return NextResponse.json({ error: "confirmId and approved are required" }, { status: 400 });
  }

  const ok = answerConfirmation(body.confirmId, body.approved);
  if (!ok) {
    return NextResponse.json({ error: "Unknown or already-answered confirmId" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
