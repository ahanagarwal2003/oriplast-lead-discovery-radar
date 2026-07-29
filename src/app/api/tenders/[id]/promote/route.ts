import { NextResponse } from "next/server";
import { promoteTenderToLead } from "@/services/tenderPromotion";
import { withPermission } from "@/lib/routeGuard";

// POST { owner } → promote a tender notice into a scored lead.
//
// `owner` is required. On a tender it is worth about two points — the closing
// date already carries GATE_CONCRETE_ACTION, which needs an owner OR a deadline.
// It is required because most opportunities have no deadline, and because a lead
// nobody owns is not actionable whatever it scores. Filling it in from the
// session would satisfy that without anyone having accepted the work.
async function postHandler(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const owner = typeof body?.owner === "string" ? body.owner.trim() : "";

  if (!owner) {
    return NextResponse.json(
      { error: "owner is required — name the salesperson who will work this tender before promoting it." },
      { status: 400 }
    );
  }

  const result = await promoteTenderToLead(id, { owner });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}

export const POST = withPermission("tenders/[id]/promote", "POST", postHandler);
