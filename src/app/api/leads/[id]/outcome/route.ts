import { NextResponse } from "next/server";
import { recordOutcome, isOutcomeStage } from "@/services/outcomes";

// POST { stage, reason?, note?, orderValue?, grossMarginPct? }
// Records one sales-outcome transition for a lead.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = await req.json();
    const stage = String(body.stage ?? "");
    if (!isOutcomeStage(stage)) {
      return NextResponse.json({ error: `Unknown outcome stage '${stage}'.` }, { status: 400 });
    }

    const result = await recordOutcome({
      leadId: id,
      stage,
      reason: body.reason ? String(body.reason) : null,
      note: body.note ? String(body.note) : null,
      orderValue: typeof body.orderValue === "number" ? body.orderValue : null,
      grossMarginPct: typeof body.grossMarginPct === "number" ? body.grossMarginPct : null,
      recordedBy: body.recordedBy ? String(body.recordedBy) : "USER",
    });

    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed to record outcome" }, { status: 500 });
  }
}
