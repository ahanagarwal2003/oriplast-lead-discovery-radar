import { NextResponse } from "next/server";
import { promoteTenderToLead } from "@/services/tenderPromotion";
import { requirePermission } from "@/lib/session";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requirePermission("lead:review");
  if (denied) return denied;

  const { id } = await params;
  const result = await promoteTenderToLead(id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
