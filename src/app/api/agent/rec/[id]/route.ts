import { NextRequest, NextResponse } from "next/server";
import { resolveRecommendation } from "@/services/agentTriage";
import { withPermission } from "@/lib/routeGuard";

// Mark a recommendation resolved once the human confirms (ACCEPTED) or takes a
// different action (OVERRIDDEN). This only records what the human did — the
// actual domain mutation already happened through the existing decision route.
async function patchHandler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const humanAction = typeof body.humanAction === "string" ? body.humanAction : "UNKNOWN";
  const overridden = body.overridden === true;
  try {
    const rec = await resolveRecommendation(id, humanAction, overridden);
    return NextResponse.json(rec);
  } catch {
    return NextResponse.json({ error: "Recommendation not found" }, { status: 404 });
  }
}

export const PATCH = withPermission("agent/rec/[id]", "PATCH", patchHandler);
