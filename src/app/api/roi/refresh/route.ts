import { NextResponse } from "next/server";
import { recomputeAllCampaignMetrics } from "@/services/campaignMetrics";

// POST → recompute today's CampaignMetric snapshot for every campaign.
export async function POST() {
  try {
    const count = await recomputeAllCampaignMetrics();
    return NextResponse.json({ ok: true, campaigns: count });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Refresh failed" }, { status: 500 });
  }
}
