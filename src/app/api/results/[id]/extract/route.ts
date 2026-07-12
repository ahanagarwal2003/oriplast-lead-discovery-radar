import { NextResponse } from "next/server";
import { extractSource } from "@/services/pipeline";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const result = await extractSource(id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: "notConfigured" in result && result.notConfigured ? 424 : 400 });
    }
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Extraction failed" }, { status: 500 });
  }
}
