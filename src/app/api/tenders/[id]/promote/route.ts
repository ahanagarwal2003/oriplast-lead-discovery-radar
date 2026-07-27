import { NextResponse } from "next/server";
import { promoteTenderToLead } from "@/services/tenderPromotion";
import { withPermission } from "@/lib/routeGuard";

async function postHandler(_req: Request, { params }: { params: Promise<{ id: string }> }) {

  const { id } = await params;
  const result = await promoteTenderToLead(id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}

export const POST = withPermission("tenders/[id]/promote", "POST", postHandler);
