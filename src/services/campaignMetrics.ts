// Campaign performance rollup. Recomputes a CampaignMetric snapshot for a
// campaign from live data — the funnel (universe → prospects → leads →
// qualified → hot → enriched → orders), cost, and quality rates. This is the
// plumbing the Campaign ROI / Source Quality dashboards read (Phase 9).
//
// Attribution:
//   • Accounts  → Company.originCampaignId
//   • Leads     → DiscoveredLead.rawResult.run.campaignId (the v2 discovery path)
//   • Enrich $  → EnrichmentRun.creditCost for those leads
// Discovery/Firecrawl/LLM spend is not yet attributable per-campaign (ConnectorLog
// has no campaign link); creditCost here reflects enrichment spend only.

import { prisma } from "@/lib/prisma";

const QUALIFIED_BANDS = ["QUALIFIED_NURTURE", "HOT", "IMMEDIATE_HOT"];
const HOT_BANDS = ["HOT", "IMMEDIATE_HOT"];

export interface CampaignFunnel {
  universeRecords: number;
  prospects: number;
  leads: number;
  qualified: number;
  hot: number;
  enriched: number;
  orders: number;
  creditCost: number;
  duplicateRate: number;
  falsePositiveRate: number;
}

// Live funnel numbers for a campaign — no persistence (used for display + snapshot).
export async function computeCampaignFunnel(campaignId: string): Promise<CampaignFunnel> {
  const leadWhere = { rawResult: { run: { campaignId } } };

  const [universeRecords, prospects, leads, qualified, hot, enriched, rejected, dupes, enrichRuns] = await Promise.all([
    prisma.company.count({ where: { originCampaignId: campaignId, lifecycleStage: "UNIVERSE_RECORD" } }),
    prisma.company.count({ where: { originCampaignId: campaignId, lifecycleStage: { in: ["TARGET_ACCOUNT", "RESEARCHING", "PROSPECT"] } } }),
    prisma.discoveredLead.count({ where: leadWhere }),
    prisma.discoveredLead.count({ where: { ...leadWhere, priorityBand: { in: QUALIFIED_BANDS } } }),
    prisma.discoveredLead.count({ where: { ...leadWhere, priorityBand: { in: HOT_BANDS } } }),
    prisma.discoveredLead.count({ where: { ...leadWhere, OR: [{ clayStatus: "ENRICHED" }, { apolloStatus: "ENRICHED" }] } }),
    prisma.discoveredLead.count({ where: { ...leadWhere, status: "REJECTED" } }),
    prisma.discoveredLead.count({ where: { ...leadWhere, duplicateConfidence: { not: "NONE" } } }),
    prisma.enrichmentRun.findMany({ where: { success: true, lead: leadWhere }, select: { creditCost: true } }),
  ]);

  const creditCost = enrichRuns.reduce((sum, r) => sum + (r.creditCost ?? 0), 0);
  const orders = 0; // no order-label source yet (populated once sales history lands)

  return {
    universeRecords,
    prospects,
    leads,
    qualified,
    hot,
    enriched,
    orders,
    creditCost,
    duplicateRate: leads ? Math.round((dupes / leads) * 100) / 100 : 0,
    falsePositiveRate: leads ? Math.round((rejected / leads) * 100) / 100 : 0,
  };
}

// UTC day key without relying on locale.
function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

// Recompute and upsert today's CampaignMetric snapshot for a campaign.
export async function recomputeCampaignMetrics(campaignId: string) {
  const funnel = await computeCampaignFunnel(campaignId);
  const snapshotDate = todayKey();
  await prisma.campaignMetric.upsert({
    where: { campaignId_snapshotDate: { campaignId, snapshotDate } },
    update: { ...funnel, computedAt: new Date() },
    create: { campaignId, snapshotDate, ...funnel },
  });
  return funnel;
}

// Refresh snapshots for every campaign (nightly / on-demand from the ROI page).
export async function recomputeAllCampaignMetrics(): Promise<number> {
  const campaigns = await prisma.discoveryCampaign.findMany({ select: { id: true } });
  for (const c of campaigns) await recomputeCampaignMetrics(c.id);
  return campaigns.length;
}
