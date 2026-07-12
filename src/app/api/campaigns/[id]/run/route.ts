import { NextResponse } from "next/server";
import { runCampaign } from "@/services/pipeline";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const result = await runCampaign(id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error, notConfigured: result.notConfigured }, { status: result.notConfigured ? 424 : 502 });
    }
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Campaign run failed" }, { status: 500 });
  }
}
