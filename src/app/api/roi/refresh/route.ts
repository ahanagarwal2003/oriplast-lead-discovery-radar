import { NextResponse } from "next/server";
import { recomputeAllCampaignMetrics } from "@/services/campaignMetrics";
import { withPermission } from "@/lib/routeGuard";

// POST → recompute today's CampaignMetric snapshot for every campaign.
async function postHandler() {
  try {
    const count = await recomputeAllCampaignMetrics();
    return NextResponse.json({ ok: true, campaigns: count });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Refresh failed" }, { status: 500 });
  }
}

export const POST = withPermission("roi/refresh", "POST", postHandler);
