import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateAllMessages } from "@/services/pipeline";
import { withPermission } from "@/lib/routeGuard";

const DECISION_TO_STATUS: Record<string, string> = {
  APPROVE: "APPROVED_FOR_OUTREACH",
  REJECT: "REJECTED",
  WATCHLIST: "WATCHLIST",
  QUALIFY: "QUALIFIED",
};

async function postHandler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const decision = body.decision as string;
  if (!DECISION_TO_STATUS[decision]) {
    return NextResponse.json({ error: "decision must be APPROVE, REJECT, WATCHLIST or QUALIFY" }, { status: 400 });
  }

  const lead = await prisma.discoveredLead.update({
    where: { id },
    data: {
      status: DECISION_TO_STATUS[decision],
      nextAction:
        decision === "APPROVE" ? "Export to Lead Command Center" : decision === "WATCHLIST" ? "Revisit later" : decision === "QUALIFY" ? "Approve for outreach" : "None",
    },
  });
  await prisma.approvalDecision.create({
    data: { leadId: id, decision, reason: body.reason ?? null },
  });

  // Approved leads get copy-ready message drafts generated automatically.
  if (decision === "APPROVE") {
    try {
      await generateAllMessages(id);
    } catch (e) {
      console.error("Message generation failed", e);
    }
  }
  return NextResponse.json(lead);
}

export const POST = withPermission("leads/[id]/decision", "POST", postHandler);
