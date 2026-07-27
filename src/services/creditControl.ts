// Credit guardrails: daily counters per tool (derived from ConnectorLog),
// minimum-score gates, and the manual-approval flag. Enrichment tools can
// never run unless these checks pass — this is the spec's core credit rule.

import { prisma } from "@/lib/prisma";
import { getSettingInt } from "@/lib/settings";
import type { ConnectorTool } from "@/lib/constants";
import { reserveCredit, consumeReservation, releaseReservation, reservationUsage } from "./creditReservation";

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export async function usedToday(tool: ConnectorTool, excludeActions?: string[]): Promise<number> {
  // Mock calls cost nothing and never count against daily credit budgets.
  return prisma.connectorLog.count({
    where: {
      tool,
      success: true,
      mock: false,
      createdAt: { gte: startOfToday() },
      ...(excludeActions?.length ? { action: { notIn: excludeActions } } : {}),
    },
  });
}

// Count today's non-mock calls for a tool across one or more actions. Used to
// give auxiliary LLM calls (prequal, query-gen, lead review) their own daily
// budgets, independent of the deep analyze call (all log under tool "LLM" but
// with different actions).
export async function usedTodayByActions(tool: ConnectorTool, actions: string[]): Promise<number> {
  return prisma.connectorLog.count({
    where: { tool, action: { in: actions }, success: true, mock: false, createdAt: { gte: startOfToday() } },
  });
}

export function usedTodayByAction(tool: ConnectorTool, action: string): Promise<number> {
  return usedTodayByActions(tool, [action]);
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

/**
 * Reserve a daily credit atomically.
 *
 * Prefer this over checkDailyLimit for anything that spends money.
 * checkDailyLimit is a read-only pre-flight check: it tells you whether a call
 * would be allowed right now, but two callers can pass it simultaneously and
 * both spend. Reservation makes the decision itself a write, so the cap holds
 * under concurrency. Release the reservation if the call fails.
 */
export async function reserveDailyCredit(
  tool: ConnectorTool,
  opts?: { action?: string; subjectId?: string | null }
): Promise<{ allowed: true; reservationId: string } | { allowed: false; reason: string }> {
  const limit = await dailyLimit(tool);
  if (limit === null) return { allowed: true, reservationId: "" }; // not daily-capped
  const result = await reserveCredit({ tool, action: opts?.action, limit, subjectId: opts?.subjectId });
  if (!result.ok) return { allowed: false, reason: result.error };
  return { allowed: true, reservationId: result.reservationId };
}

/** Commit a reservation at its real cost, or return it to the pool. */
export async function settleCredit(reservationId: string, spent: boolean, actualUnits?: number): Promise<void> {
  if (!reservationId) return;
  if (spent) await consumeReservation(reservationId, actualUnits);
  else await releaseReservation(reservationId);
}

export async function checkDailyLimit(tool: ConnectorTool, opts?: { excludeActions?: string[] }): Promise<GateResult> {
  const limit = await dailyLimit(tool);
  if (limit === null) return { allowed: true };
  if (limit <= 0) {
    return { allowed: false, reason: `${tool} daily limit is 0 (manual-only). Raise it in Settings to enable.` };
  }
  // Count reservations as well as completed calls: an in-flight reservation is
  // committed spend that has not landed in ConnectorLog yet, and ignoring it
  // would let this check wave through a call the cap has already allocated.
  const [logged, reserved] = await Promise.all([usedToday(tool, opts?.excludeActions), reservationUsage(tool)]);
  const used = Math.max(logged, reserved);
  if (used >= limit) {
    return { allowed: false, reason: `${tool} daily limit reached (${used}/${limit}). Try again tomorrow or raise the limit in Settings.` };
  }
  return { allowed: true };
}

// Auxiliary discovery-time LLM calls (prequalification prefilter, query
// generation) each get their OWN daily budget so they can never consume the
// deep-analyze allowance, and are excluded from the analyze/triage LLM cap via
// AUX_LLM_ACTIONS. Each is counted by its distinct ConnectorLog action.
export const PREQUAL_ACTION = "prequalify_result";
export const QUERY_GEN_ACTION = "generate_query_variants";
// Lead-review passes (Phase 3): triangulation, export-distributor, final audit.
// They share one daily budget and one enable flag.
export const TRIANGULATION_ACTION = "review_triangulation";
export const EXPORT_REVIEW_ACTION = "review_export_distributor";
export const FINAL_AUDIT_ACTION = "review_final_audit";
/// Semantic tie-break during official-source recovery: are these two records
/// describing the same procurement event? Shares the lead-review budget because
/// it runs at the same point in the funnel and on the same small candidate set.
export const EVENT_MATCH_ACTION = "match_event_identity";
export const LEAD_REVIEW_ACTIONS = [TRIANGULATION_ACTION, EXPORT_REVIEW_ACTION, FINAL_AUDIT_ACTION, EVENT_MATCH_ACTION];
export const AUX_LLM_ACTIONS = [PREQUAL_ACTION, QUERY_GEN_ACTION, ...LEAD_REVIEW_ACTIONS];

async function checkAuxLlmLimit(actions: string[], settingKey: string, label: string): Promise<GateResult> {
  const limit = await getSettingInt(settingKey);
  if (limit <= 0) {
    return { allowed: false, reason: `${label} daily limit is 0 (disabled). Raise ${settingKey} in Settings to enable.` };
  }
  const used = await usedTodayByActions("LLM", actions);
  if (used >= limit) {
    return { allowed: false, reason: `${label} daily limit reached (${used}/${limit}).` };
  }
  return { allowed: true };
}

export function checkPrequalLimit(): Promise<GateResult> {
  return checkAuxLlmLimit([PREQUAL_ACTION], "maxPrequalLlmCallsPerDay", "LLM prequalification");
}

export function checkQueryGenLimit(): Promise<GateResult> {
  return checkAuxLlmLimit([QUERY_GEN_ACTION], "maxQueryGenLlmCallsPerDay", "LLM query generation");
}

export function checkLeadReviewLimit(): Promise<GateResult> {
  return checkAuxLlmLimit(LEAD_REVIEW_ACTIONS, "maxLeadReviewLlmCallsPerDay", "LLM lead review");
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
  // Human approval is UNCONDITIONAL: no Clay/Apollo credit is ever spent without
  // an explicit ENRICH_APPROVE decision. There is deliberately no off-switch.
  if (lead.approvals.length === 0) failures.push("Human enrichment approval (ENRICH_APPROVE) not recorded.");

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
  const cap = await campaignCap(campaignId, tool);
  if (cap === null) return { allowed: true };
  if (cap <= 0) return { allowed: false, reason: `${tool} budget for this campaign is 0.` };
  // Count in-flight reservations as well as landed calls, for the same reason
  // checkDailyLimit does: a reservation is committed spend that has not reached
  // ConnectorLog yet.
  const [logged, reserved] = await Promise.all([
    campaignUsage(campaignId, tool),
    reservationUsage(tool, { scope: "CAMPAIGN", scopeKey: campaignId }),
  ]);
  const used = Math.max(logged, reserved);
  if (used >= cap) return { allowed: false, reason: `${tool} campaign budget reached (${used}/${cap}).` };
  return { allowed: true, remaining: cap - used };
}

async function campaignCap(campaignId: string, tool: ConnectorTool): Promise<number | null> {
  const campaign = await prisma.discoveryCampaign.findUnique({ where: { id: campaignId }, select: { creditBudget: true } });
  const budget = parseBudget(campaign?.creditBudget ?? null);
  const key = CAMPAIGN_BUDGET_KEYS[tool];
  if (!key || budget[key] == null) return null;
  return budget[key];
}

/**
 * Reserve one unit of a CAMPAIGN budget atomically.
 *
 * Tavily and Firecrawl are capped per campaign rather than per day, and until
 * now that cap was only ever read-checked — two concurrent runs of the same
 * campaign both saw budget remaining and both spent it. Same defect as the
 * daily cap had, same fix.
 */
export async function reserveCampaignCredit(
  campaignId: string,
  tool: ConnectorTool,
  opts?: { action?: string; subjectId?: string | null; runId?: string | null; idempotencyKey?: string | null; estimatedUnits?: number }
): Promise<{ allowed: true; reservationId: string; remaining: number } | { allowed: false; reason: string }> {
  const cap = await campaignCap(campaignId, tool);
  if (cap === null) return { allowed: true, reservationId: "", remaining: Number.MAX_SAFE_INTEGER }; // no campaign cap set
  const result = await reserveCredit({
    tool,
    action: opts?.action,
    limit: cap,
    scope: "CAMPAIGN",
    scopeKey: campaignId,
    subjectId: opts?.subjectId,
    campaignId,
    runId: opts?.runId,
    idempotencyKey: opts?.idempotencyKey,
    estimatedUnits: opts?.estimatedUnits,
  });
  if (!result.ok) return { allowed: false, reason: result.error };
  return { allowed: true, reservationId: result.reservationId, remaining: result.remaining };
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
