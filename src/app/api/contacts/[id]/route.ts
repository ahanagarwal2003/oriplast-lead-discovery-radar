import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withPermission } from "@/lib/routeGuard";
import { rescoreLead } from "@/services/pipeline";

async function patchHandler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  if (!["KEPT", "REJECTED", "PENDING"].includes(body.status)) {
    return NextResponse.json({ error: "status must be KEPT, REJECTED or PENDING" }, { status: 400 });
  }
  const contact = await prisma.contact.update({ where: { id }, data: { status: body.status } });

  // Rejecting a contact removes the route it provided; keeping one confirms it.
  // Scoring reads only non-REJECTED contacts, so leaving the score alone here
  // would have left a lead claiming a reachable route a reviewer had just
  // struck out.
  const rescored = contact.leadId
    ? await rescoreLead(contact.leadId, { reason: `Contact ${contact.name} marked ${body.status}` })
    : null;

  return NextResponse.json({ ...contact, score: rescored?.total, leadClass: rescored?.leadClass });
}

export const PATCH = withPermission("contacts/[id]", "PATCH", patchHandler);
