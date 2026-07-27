import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ingestCollectorOutput } from "@/services/webCollectors";
import { withPermission } from "@/lib/routeGuard";

// POST { payload, schemaVersion? } → ingest a collector job output (JSONL/JSON/CSV).
//   or { action: "toggle", active } → shut a collector on/off.
async function postHandler(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = await req.json();
    if (body.action === "toggle") {
      await prisma.webCollector.update({ where: { id }, data: { active: Boolean(body.active) } });
      return NextResponse.json({ ok: true, active: Boolean(body.active) });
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
