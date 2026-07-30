import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withPermission } from "@/lib/routeGuard";

const TRIGGER_STATUSES = ["NEW", "REVIEWED", "ACTIONED", "DISMISSED"];

async function patchHandler(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = await req.json();
    const status = String(body.status ?? "");
    if (!TRIGGER_STATUSES.includes(status)) {
      return NextResponse.json({ error: `status must be one of ${TRIGGER_STATUSES.join(", ")}` }, { status: 400 });
    }
    const trigger = await prisma.triggerEvent.update({ where: { id }, data: { status } });
    return NextResponse.json({ id: trigger.id, status: trigger.status });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export const PATCH = withPermission("triggers/[id]", "PATCH", patchHandler);
