import { NextResponse } from "next/server";
import { recomputePropensity, recomputeAllPropensity } from "@/services/propensity";
import { withPermission } from "@/lib/routeGuard";

// POST { companyId } → recompute one account; { all: true } → recompute all.
async function postHandler(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    if (body.all) {
      const count = await recomputeAllPropensity();
      return NextResponse.json({ ok: true, recomputed: count });
    }
    if (!body.companyId) return NextResponse.json({ error: "companyId or { all: true } required." }, { status: 400 });
    const result = await recomputePropensity(String(body.companyId));
    return NextResponse.json({ ok: true, score: result.score, probabilities: result.probabilities });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Recompute failed" }, { status: 500 });
  }
}

export const POST = withPermission("propensity/recompute", "POST", postHandler);
