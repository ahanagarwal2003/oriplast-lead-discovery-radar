import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withPermission } from "@/lib/routeGuard";

// Removes a lead from the enrichment queue without rejecting it.
async function postHandler(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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

export const POST = withPermission("leads/[id]/skip-enrichment", "POST", postHandler);
