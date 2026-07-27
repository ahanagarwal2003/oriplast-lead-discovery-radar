import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recomputeEvidenceSummary } from "@/services/llmInference";
import { rescoreLead } from "@/services/pipeline";
import { withPermission } from "@/lib/routeGuard";

const EVIDENCE_ACTIONS = ["VERIFIED", "DISMISSED", "ACTIVE"];

// Verify/dismiss/restore an evidence signal → recompute counters → rescore.
async function patchHandler(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = await req.json();
    const status = String(body.status ?? "");
    if (!EVIDENCE_ACTIONS.includes(status)) {
      return NextResponse.json({ error: `status must be one of ${EVIDENCE_ACTIONS.join(", ")}` }, { status: 400 });
    }
    const signal = await prisma.evidenceSignal.update({ where: { id }, data: { status } });
    await recomputeEvidenceSummary(signal.leadId);
    const rescored = await rescoreLead(signal.leadId);
    return NextResponse.json({ id: signal.id, status: signal.status, score: rescored.total, band: rescored.band });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export const PATCH = withPermission("evidence/[id]", "PATCH", patchHandler);
