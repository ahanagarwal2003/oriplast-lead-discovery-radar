import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { COLLECTOR_TYPES, ROBOTS_STATUSES } from "@/lib/constants";
import { withPermission } from "@/lib/routeGuard";

// POST { name, collectorType, domain?, robotsStatus?, loginRequired?, termsReviewed?, rateLimitPerMin? }
async function postHandler(req: Request) {
  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const collectorType = String(body.collectorType ?? "");
    if (!name) return NextResponse.json({ error: "Collector name is required." }, { status: 400 });
    if (!(COLLECTOR_TYPES as readonly string[]).includes(collectorType)) return NextResponse.json({ error: `Unknown collector type '${collectorType}'.` }, { status: 400 });
    const robotsStatus = String(body.robotsStatus ?? "UNKNOWN");
    if (!(ROBOTS_STATUSES as readonly string[]).includes(robotsStatus)) return NextResponse.json({ error: `Unknown robots status '${robotsStatus}'.` }, { status: 400 });

    const collector = await prisma.webCollector.create({
      data: {
        name,
        collectorType,
        domain: body.domain ? String(body.domain) : null,
        robotsStatus,
        loginRequired: Boolean(body.loginRequired),
        termsReviewed: Boolean(body.termsReviewed),
        rateLimitPerMin: body.rateLimitPerMin ? Number(body.rateLimitPerMin) : 30,
      },
    });
    return NextResponse.json({ ok: true, collectorId: collector.id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Create failed" }, { status: 500 });
  }
}

export const POST = withPermission("collectors/create", "POST", postHandler);
