import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { EVENT_PHASES } from "@/lib/constants";
import { withPermission } from "@/lib/routeGuard";

// POST { name, location?, sector?, phase?, owner? } → create an event campaign.
async function postHandler(req: Request) {
  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "Event name is required." }, { status: 400 });
    const phase = String(body.phase ?? "PRE");
    if (!(EVENT_PHASES as readonly string[]).includes(phase)) return NextResponse.json({ error: `Unknown phase '${phase}'.` }, { status: 400 });

    const event = await prisma.eventCampaign.create({
      data: {
        name,
        location: body.location ? String(body.location) : null,
        sector: body.sector ? String(body.sector) : null,
        phase,
        owner: body.owner ? String(body.owner) : null,
      },
    });
    return NextResponse.json({ ok: true, eventId: event.id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Create failed" }, { status: 500 });
  }
}

export const POST = withPermission("events/create", "POST", postHandler);
