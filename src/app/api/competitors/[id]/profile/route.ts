import { NextResponse } from "next/server";
import { updateAccountCompetitorProfile } from "@/services/competitorMapping";
import { withPermission } from "@/lib/routeGuard";

// PATCH { competitorBrands?: string[], productsCarried?: string[] } → recompute
// and persist an account's competitor/gap profile.
async function patchHandler(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = await req.json().catch(() => ({}));
    const gap = await updateAccountCompetitorProfile(id, {
      competitorBrands: Array.isArray(body.competitorBrands) ? body.competitorBrands.map(String) : undefined,
      productsCarried: Array.isArray(body.productsCarried) ? body.productsCarried.map(String) : undefined,
    });
    return NextResponse.json({ ok: true, gap });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Update failed" }, { status: 500 });
  }
}

export const PATCH = withPermission("competitors/[id]/profile", "PATCH", patchHandler);
