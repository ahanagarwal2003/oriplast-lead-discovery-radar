import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { DECISION_CHAIN_ROLES } from "@/lib/constants";
import { rescoreLead } from "@/services/pipeline";
import { recomputeEvidenceSummary } from "@/services/llmInference";
import { withPermission } from "@/lib/routeGuard";

// Add a decision-chain member manually; rescores the lead (Actionability moves).
async function postHandler(req: Request, { params }: { params: Promise<{ leadId: string }> }) {
  const { leadId } = await params;
  try {
    const body = await req.json();
    const role = String(body.role ?? "");
    if (!(DECISION_CHAIN_ROLES as readonly string[]).includes(role)) {
      return NextResponse.json({ error: `role must be one of ${DECISION_CHAIN_ROLES.join(", ")}` }, { status: 400 });
    }
    const orgName = body.orgName ? String(body.orgName).slice(0, 160) : null;
    const personName = body.personName ? String(body.personName).slice(0, 120) : null;
    if (!orgName && !personName) {
      return NextResponse.json({ error: "orgName or personName is required" }, { status: 400 });
    }
    await prisma.discoveredLead.findUniqueOrThrow({ where: { id: leadId } });
    const member = await prisma.decisionChainMember.create({
      data: {
        leadId,
        role,
        orgName,
        personName,
        title: body.title ? String(body.title).slice(0, 120) : null,
        influence: ["HIGH", "MEDIUM", "LOW"].includes(body.influence) ? body.influence : "MEDIUM",
        identified: Boolean(personName),
        extractedBy: "MANUAL",
      },
    });
    const rescored = await rescoreLead(leadId);
    return NextResponse.json({ memberId: member.id, score: rescored.total, band: rescored.band });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

// Remove a manually-added member (id in body); LLM/RULES rows are managed by re-analysis.
async function deleteHandler(req: Request, { params }: { params: Promise<{ leadId: string }> }) {
  const { leadId } = await params;
  try {
    const body = await req.json();
    const member = await prisma.decisionChainMember.findUniqueOrThrow({ where: { id: String(body.memberId) } });
    if (member.leadId !== leadId) return NextResponse.json({ error: "Member does not belong to this lead" }, { status: 400 });
    await prisma.decisionChainMember.delete({ where: { id: member.id } });
    await recomputeEvidenceSummary(leadId);
    const rescored = await rescoreLead(leadId);
    return NextResponse.json({ score: rescored.total, band: rescored.band });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export const POST = withPermission("decision-chain/[leadId]", "POST", postHandler);

export const DELETE = withPermission("decision-chain/[leadId]", "DELETE", deleteHandler);
