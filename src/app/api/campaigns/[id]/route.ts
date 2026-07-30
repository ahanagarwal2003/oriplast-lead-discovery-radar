import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { RECURRENCE_VALUES } from "@/lib/constants";
import { withPermission } from "@/lib/routeGuard";

// Parse a schedule field: "" / "none" / null clears it; a valid recurrence or
// an ISO date is stored; anything else is rejected.
function parseSchedule(body: Record<string, unknown>, data: Record<string, unknown>): string | null {
  if (body.recurrence !== undefined) {
    const r = body.recurrence === "" || body.recurrence === "NONE" ? null : String(body.recurrence);
    if (r !== null && !(RECURRENCE_VALUES as readonly string[]).includes(r)) {
      return `recurrence must be one of ${RECURRENCE_VALUES.join(", ")} or empty`;
    }
    data.recurrence = r;
  }
  for (const k of ["startDate", "endDate"] as const) {
    if (body[k] === undefined) continue;
    if (body[k] === "" || body[k] === null) {
      data[k] = null;
    } else {
      const d = new Date(String(body[k]));
      if (Number.isNaN(d.getTime())) return `${k} is not a valid date`;
      data[k] = d;
    }
  }
  return null;
}

async function patchHandler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const allowed = ["name", "geography", "productCategory", "customerType", "queryTemplate", "maxResults", "minScoreThreshold", "status", "notes"];
  const data: Record<string, unknown> = {};
  for (const k of allowed) if (body[k] !== undefined) data[k] = k === "maxResults" || k === "minScoreThreshold" ? Number(body[k]) : body[k];
  const scheduleError = parseSchedule(body, data);
  if (scheduleError) return NextResponse.json({ error: scheduleError }, { status: 400 });
  const campaign = await prisma.discoveryCampaign.update({ where: { id }, data });
  return NextResponse.json(campaign);
}

export const PATCH = withPermission("campaigns/[id]", "PATCH", patchHandler);
