import { NextResponse } from "next/server";
import { trainLogisticModel, assessTrainingReadiness } from "@/services/regression";

// POST { assessOnly? } → assess training readiness, and (unless assessOnly) train
// a logistic model. Training is REFUSED unless the labelled-data gate passes.
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    if (body.assessOnly) {
      const readiness = await assessTrainingReadiness();
      return NextResponse.json({ ok: true, readiness });
    }
    const result = await trainLogisticModel();
    if (!result.ok) return NextResponse.json({ error: `Training refused: ${result.reasons.join(" ")}`, reasons: result.reasons }, { status: 400 });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Train failed" }, { status: 500 });
  }
}
