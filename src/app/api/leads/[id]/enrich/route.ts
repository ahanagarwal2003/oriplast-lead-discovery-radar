import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { enrichWithClay, enrichWithApollo, enrichWithNimble } from "@/services/pipeline";
import { actingUser } from "@/lib/session";
import { withPermission } from "@/lib/routeGuard";

// Enrichment always goes through here — an explicit user action per tool per
// lead (the Enrichment Approval Queue's Approve button). Records the approval.
async function postHandler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // This route both SPENDS credit and writes the ENRICH_APPROVE record that
  // authorises the spend, so it must be restricted to the role allowed to
  // approve it. Anything less lets a reader approve their own enrichment.

  const { id } = await params;
  const body = await req.json();
  const tool = body.tool as string;

  if (!["CLAY", "APOLLO", "NIMBLE"].includes(tool)) {
    return NextResponse.json({ error: "tool must be CLAY, APOLLO or NIMBLE" }, { status: 400 });
  }

  await prisma.approvalDecision.create({
    data: { leadId: id, decision: "ENRICH_APPROVE", reason: `${await actingUser()} approved ${tool} enrichment` },
  });

  try {
    const result =
      tool === "CLAY" ? await enrichWithClay(id) : tool === "APOLLO" ? await enrichWithApollo(id) : await enrichWithNimble(id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: "notConfigured" in result && result.notConfigured ? 424 : 400 });
    }
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Enrichment failed" }, { status: 500 });
  }
}

export const POST = withPermission("leads/[id]/enrich", "POST", postHandler);
