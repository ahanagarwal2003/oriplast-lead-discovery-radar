import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ingestCollectorOutput, guardCollector } from "@/services/webCollectors";
import { harvestDealerLocator } from "@/services/dealerLocator";
import { withPermission } from "@/lib/routeGuard";

// POST { payload, schemaVersion? } → ingest a collector job output (JSONL/JSON/CSV).
//   or { action: "harvest", url }   → fetch a dealer locator and ingest it.
//   or { action: "toggle", active } → shut a collector on/off.
async function postHandler(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = await req.json();
    if (body.action === "toggle") {
      await prisma.webCollector.update({ where: { id }, data: { active: Boolean(body.active) } });
      return NextResponse.json({ ok: true, active: Boolean(body.active) });
    }
    // Fetch a competitor's public dealer locator and ingest it as account
    // universe. Every existing collector guard applies first — a shut-off or
    // robots-disallowed collector is refused before any request is made — and
    // the harvester asks the host's robots.txt again for the specific page.
    if (body.action === "harvest") {
      const collector = await prisma.webCollector.findUnique({ where: { id } });
      if (!collector) return NextResponse.json({ error: "Unknown collector." }, { status: 404 });

      const gate = guardCollector(collector);
      if (!gate.allowed) return NextResponse.json({ error: gate.reason }, { status: 400 });

      const url = String(body.url ?? "").trim();
      if (!url) return NextResponse.json({ error: "Provide the locator page url to harvest." }, { status: 400 });

      const harvest = await harvestDealerLocator(url, { termsReviewed: collector.termsReviewed });
      if (!harvest.ok) return NextResponse.json({ error: harvest.error, robots: harvest.robots }, { status: 400 });

      const ingested = await ingestCollectorOutput({
        collectorId: id,
        payload: JSON.stringify(harvest.items),
        schemaVersion: collector.schemaVersion,
      });
      if (!ingested.ok) return NextResponse.json({ error: ingested.error }, { status: 400 });
      return NextResponse.json({
        ...ingested,
        robots: harvest.robots,
        dealersFound: harvest.dealers.length,
        // Stated because it is usually a minority — see the harvester.
        geographyResolved: harvest.geographyResolved,
      });
    }

    if (!body.payload) return NextResponse.json({ error: "Provide a payload to ingest." }, { status: 400 });
    const result = await ingestCollectorOutput({ collectorId: id, payload: String(body.payload), schemaVersion: body.schemaVersion ? String(body.schemaVersion) : undefined });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Ingest failed" }, { status: 500 });
  }
}

export const POST = withPermission("collectors/[id]/ingest", "POST", postHandler);
