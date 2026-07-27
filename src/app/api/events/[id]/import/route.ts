import { NextResponse } from "next/server";
import { importEventLeads, schedulePostEventFollowups } from "@/services/eventWorkflow";
import { withPermission } from "@/lib/routeGuard";

// POST { source, consentStatus, csv, owner? } → import event leads (consent-gated)
//   or { action: "followups", owner?, followUpInDays? } → schedule follow-ups.
async function postHandler(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = await req.json();
    if (body.action === "followups") {
      const scheduled = await schedulePostEventFollowups(id, { owner: body.owner ? String(body.owner) : undefined, followUpInDays: body.followUpInDays ? Number(body.followUpInDays) : undefined });
      return NextResponse.json({ ok: true, scheduled });
    }
    const result = await importEventLeads({
      eventCampaignId: id,
      source: String(body.source ?? ""),
      consentStatus: String(body.consentStatus ?? "UNKNOWN"),
      csv: body.csv ? String(body.csv) : undefined,
      owner: body.owner ? String(body.owner) : undefined,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Import failed" }, { status: 500 });
  }
}

export const POST = withPermission("events/[id]/import", "POST", postHandler);
