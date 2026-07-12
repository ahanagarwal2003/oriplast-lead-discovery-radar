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
