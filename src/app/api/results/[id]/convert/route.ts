import { NextRequest, NextResponse } from "next/server";
import { convertToLead } from "@/services/pipeline";
import { withPermission } from "@/lib/routeGuard";

async function postHandler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  try {
    const result = await convertToLead(id, { companyName: body.companyName });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Conversion failed" }, { status: 500 });
  }
}

export const POST = withPermission("results/[id]/convert", "POST", postHandler);
