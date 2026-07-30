import { NextResponse } from "next/server";
import { reanalyzeLead } from "@/services/pipeline";
import { withPermission } from "@/lib/routeGuard";

async function postHandler(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const result = await reanalyzeLead(id);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export const POST = withPermission("leads/[id]/analyze", "POST", postHandler);
