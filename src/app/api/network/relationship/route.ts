import { NextResponse } from "next/server";
import { addRelationship } from "@/services/referralNetwork";
import { withPermission } from "@/lib/routeGuard";

// POST { fromCompanyId, toCompanyId, relationType, strength?, sourceEvidence? }
async function postHandler(req: Request) {
  try {
    const body = await req.json();
    const result = await addRelationship({
      fromCompanyId: String(body.fromCompanyId ?? ""),
      toCompanyId: String(body.toCompanyId ?? ""),
      relationType: String(body.relationType ?? ""),
      strength: body.strength ? String(body.strength) : undefined,
      sourceEvidence: body.sourceEvidence ? String(body.sourceEvidence) : undefined,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}

export const POST = withPermission("network/relationship", "POST", postHandler);
