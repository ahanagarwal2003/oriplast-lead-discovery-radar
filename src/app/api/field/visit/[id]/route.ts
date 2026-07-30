import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { FIELD_VISIT_OUTCOMES } from "@/lib/constants";
import { withPermission } from "@/lib/routeGuard";

// PATCH { outcome, outcomeNotes?, followUpDate? } → record a field-visit outcome.
async function patchHandler(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = await req.json();
    const outcome = String(body.outcome ?? "");
    if (!(FIELD_VISIT_OUTCOMES as readonly string[]).includes(outcome)) {
      return NextResponse.json({ error: `Unknown outcome '${outcome}'.` }, { status: 400 });
    }
    await prisma.fieldVisit.update({
      where: { id },
      data: {
        outcome,
        outcomeNotes: body.outcomeNotes ? String(body.outcomeNotes) : undefined,
        followUpDate: body.followUpDate ? new Date(String(body.followUpDate)) : undefined,
        visitedAt: outcome === "PLANNED" ? null : new Date(),
      },
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Update failed" }, { status: 500 });
  }
}

export const PATCH = withPermission("field/visit/[id]", "PATCH", patchHandler);
