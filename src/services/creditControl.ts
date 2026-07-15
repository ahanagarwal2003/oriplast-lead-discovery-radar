// Credit guardrails: daily counters per tool (derived from ConnectorLog),
// minimum-score gates, and the manual-approval flag. Enrichment tools can
// never run unless these checks pass — this is the spec's core credit rule.

import { prisma } from "@/lib/prisma";
import { getSettingInt, getSettingBool } from "@/lib/settings";
import type { ConnectorTool } from "@/lib/constants";

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export async function usedToday(tool: ConnectorTool): Promise<number> {
  // Mock calls cost nothing and never count against daily credit budgets.
  return prisma.connectorLog.count({
    where: { tool, success: true, mock: false, createdAt: { gte: startOfToday() } },
  });
}

const DAILY_LIMIT_KEYS: Partial<Record<ConnectorTool, string>> = {
  LLM: "maxLlmCallsPerDay",
  CLAY: "maxClayEnrichmentsPerDay",
  APOLLO: "maxApolloEnrichmentsPerDay",
  NIMBLE: "maxNimbleEnrichmentsPerDay",
};

export async function dailyLimit(tool: ConnectorTool): Promise<number | null> {
  const key = DAILY_LIMIT_KEYS[tool];
  if (!key) return null; // Tavily/Firecrawl are capped per campaign, not per day
  return getSettingInt(key);
}

export type GateResult = { allowed: true } | { allowed: false; reason: string };

export async function checkDailyLimit(tool: ConnectorTool): Promise<GateResult> {
  const limit = await dailyLimit(tool);
  if (limit === null) return { allowed: true };
  if (limit <= 0) {
    return { allowed: false, reason: `${tool} daily limit is 0 (manual-only). Raise it in Settings to enable.` };
  }
  const used = await usedToday(tool);
  if (used >= limit) {
    return { allowed: false, reason: `${tool} daily limit reached (${used}/${limit}). Try again tomorrow or raise the limit in Settings.` };
  }
  return { allowed: true };
}

export async function checkScoreGate(tool: ConnectorTool, score: number): Promise<GateResult> {
  const key =
    tool === "FIRECRAWL" ? "minScoreForFirecrawl" : tool === "CLAY" ? "minScoreForClay" : tool === "APOLLO" ? "minScoreForApollo" : null;
  if (!key) return { allowed: true };
  const min = await getSettingInt(key);
  if (score < min) {
    return { allowed: false, reason: `Score ${score} is below the ${tool} minimum of ${min}.` };
  }
  return { allowed: true };
}

export async function manualApprovalRequired(): Promise<boolean> {
  return getSettingBool("manualApprovalRequired");
}

// Spec preconditions before ANY Clay/Apollo credit is spent, on top of the
// score gate and the daily limit: evidence, product fit, timing, dedup,
// human approval. Returns every failing gate so the UI can show a checklist.
export async function checkEnrichmentPreconditions(leadId: string, tool: "CLAY" | "APOLLO"): Promise<GateResult & { failures?: string[] }> {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({
    where: { id: leadId },
    include: {
      productOpportunities: { where: { confidence: { in: ["HIGH", "MEDIUM"] } }, take: 1 },
      approvals: { where: { decision: "ENRICH_APPROVE" }, take: 1 },
      company: true,
    },
  });

  const failures: string[] = [];
  if (lead.independentSignalGroups < 2) failures.push(`Only ${lead.independentSignalGroups} independent evidence signal(s) — need 2.`);
  if (lead.productOpportunities.length === 0) failures.push("No confirmed product fit (HIGH/MEDIUM product opportunity).");
  if (lead.procurementWindow === "UNKNOWN") failures.push("Procurement window unknown.");
  if (lead.duplicateConfidence === "HIGH") failures.push("Unresolved high-confidence duplicate.");
  if (lead.status === "REJECTED") failures.push("Lead is rejected.");
  if (!lead.company?.name) failures.push(`No company name — ${tool} needs one.`);
  if (await manualApprovalRequired()) {
    if (lead.approvals.length === 0) failures.push("Human enrichment approval (ENRICH_APPROVE) not recorded.");
  }

  if (failures.length) {
    return { allowed: false, reason: `Enrichment preconditions failed: ${failures.join(" ")}`, failures };
  }
  return { allowed: true };
}

// Per-campaign credit budgets (v3, Phase 2). A campaign's creditBudget JSON caps
// spend per tool for work attributable to that campaign — on top of the global
// daily caps and score gates. Attribution mirrors campaignMetrics.ts.
const CAMPAIGN_BUDGET_KEYS: Partial<Record<ConnectorTool, string>> = {
  TAVILY: "tavily",
  FIRECRAWL: "firecrawl",
  CLAY: "clay",
  APOLLO: "apollo",
  NIMBLE: "nimble",
  LLM: "llm",
};

function parseBudget(json: string | null): Record<string, number> {
  if (!json) return {};
  try {
    const obj = JSON.parse(json) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj)) if (typeof v === "number") out[k] = v;
    return out;
  } catch {
    return {};
  }
}

async function campaignUsage(campaignId: string, tool: ConnectorTool): Promise<number> {
  const leadWhere = { rawResult: { run: { campaignId } } };
  switch (tool) {
    case "TAVILY":
      return prisma.rawSearchResult.count({ where: { run: { campaignId } } });
    case "FIRECRAWL":
      return prisma.sourcePage.count({ where: { status: "EXTRACTED", rawResult: { run: { campaignId } } } });
    case "CLAY":
    case "APOLLO":
    case "NIMBLE":
      return prisma.enrichmentRun.count({ where: { tool, success: true, lead: leadWhere } });
    default:
      return 0;
  }
}

export async function checkCampaignBudget(campaignId: string, tool: ConnectorTool): Promise<GateResult & { remaining?: number }> {
  const campaign = await prisma.discoveryCampaign.findUnique({ where: { id: campaignId }, select: { creditBudget: true } });
  const budget = parseBudget(campaign?.creditBudget ?? null);
  const key = CAMPAIGN_BUDGET_KEYS[tool];
  if (!key || budget[key] == null) return { allowed: true };
  const cap = budget[key];
  if (cap <= 0) return { allowed: false, reason: `${tool} budget for this campaign is 0.` };
  const used = await campaignUsage(campaignId, tool);
  if (used >= cap) return { allowed: false, reason: `${tool} campaign budget reached (${used}/${cap}).` };
  return { allowed: true, remaining: cap - used };
}

export async function creditUsageSummary() {
  const since = startOfToday();
  const logs = await prisma.connectorLog.groupBy({
    by: ["tool"],
    where: { success: true, createdAt: { gte: since } },
    _count: { _all: true },
    _sum: { creditCost: true },
  });
  const byTool: Record<string, { calls: number; creditCost: number }> = {};
  for (const l of logs) {
    byTool[l.tool] = { calls: l._count._all, creditCost: l._sum.creditCost ?? 0 };
  }
  return byTool;
}

// Cumulative real (non-mock) Claude LLM spend logged by THIS app, in USD.
// This is an estimate from token usage per call — it reflects only calls made
// through this app, not your whole Anthropic Console account. For the
// authoritative account balance see console.anthropic.com → Usage / Billing.
export async function llmSpendTotals() {
  const real = { tool: "LLM" as const, success: true, mock: false };
  const [all, today] = await Promise.all([
    prisma.connectorLog.aggregate({ where: real, _sum: { creditCost: true }, _count: { _all: true } }),
    prisma.connectorLog.aggregate({ where: { ...real, createdAt: { gte: startOfToday() } }, _sum: { creditCost: true }, _count: { _all: true } }),
  ]);
  return {
    allTimeCost: all._sum.creditCost ?? 0,
    allTimeCalls: all._count._all,
    todayCost: today._sum.creditCost ?? 0,
    todayCalls: today._count._all,
  };
}
