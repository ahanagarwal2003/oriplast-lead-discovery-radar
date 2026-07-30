import { NextResponse } from "next/server";
import { promoteCollectorRecord } from "@/services/webCollectors";
import { withPermission } from "@/lib/routeGuard";

// POST → promote a collector record to an Account Universe Record (no enrichment).
async function postHandler(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const result = await promoteCollectorRecord(id);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Promotion failed" }, { status: 500 });
  }
}

export const POST = withPermission("collectors/record/[id]/promote", "POST", postHandler);
