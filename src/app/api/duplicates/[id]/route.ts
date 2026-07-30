import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { mergeLeads } from "@/services/deduplication";
import { withPermission } from "@/lib/routeGuard";

// resolution: MERGED keeps leadB (the older lead) and merges leadA into it;
// DISMISSED marks the pair as not-a-duplicate.
async function postHandler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const candidate = await prisma.duplicateCandidate.findUniqueOrThrow({ where: { id } });

  if (body.resolution === "MERGED") {
    await mergeLeads(candidate.leadBId, candidate.leadAId);
    await prisma.duplicateCandidate.update({ where: { id }, data: { resolution: "MERGED" } });
    await prisma.approvalDecision.create({
      data: { leadId: candidate.leadBId, decision: "MERGE_APPROVE", reason: `Merged lead ${candidate.leadAId}` },
    });
  } else if (body.resolution === "DISMISSED") {
    await prisma.duplicateCandidate.update({ where: { id }, data: { resolution: "DISMISSED" } });
    await prisma.discoveredLead.update({ where: { id: candidate.leadAId }, data: { duplicateConfidence: "NONE" } });
  } else {
    return NextResponse.json({ error: "resolution must be MERGED or DISMISSED" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}

export const POST = withPermission("duplicates/[id]", "POST", postHandler);
