import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Removes a lead from the enrichment queue without rejecting it.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lead = await prisma.discoveredLead.update({
    where: { id },
    data: { enrichmentPriority: "DO_NOT_ENRICH", nextAction: "Review without enrichment" },
  });
  await prisma.approvalDecision.create({
    data: { leadId: id, decision: "ENRICH_SKIP", reason: "User skipped enrichment" },
  });
  return NextResponse.json(lead);
}
