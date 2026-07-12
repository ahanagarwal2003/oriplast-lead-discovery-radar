import { NextResponse } from "next/server";
import { generateAllMessages } from "@/services/pipeline";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const drafts = await generateAllMessages(id);
    return NextResponse.json({ count: drafts.length });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Message generation failed" }, { status: 500 });
  }
}
