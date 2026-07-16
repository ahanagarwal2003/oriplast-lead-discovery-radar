// Agentic triage (copilot). For each pending review-queue item the agent
// proposes the decision a human would make, as an advisory AgentRecommendation.
// It NEVER mutates a domain row and NEVER spends enrichment credit — a human
// confirms through the existing decision endpoints. When the LLM is live it
// produces the recommendation; otherwise (mock / no key / disabled) a
// deterministic rules engine that mirrors each queue's existing gates is used.
//
// IMPORTANT: this module must never import the pipeline's enrichment spenders.
// The agent proposes; humans spend. (Enforced by a test.)

import { prisma } from "@/lib/prisma";
import { getSettingInt, getSettingBool } from "@/lib/settings";
import { isConfigured, isMocked } from "@/lib/env";
import { checkDailyLimit, AUX_LLM_ACTIONS } from "./creditControl";
import { llmAnalyzeStructured } from "./llm";
import {
  AGENT_QUEUE_ACTIONS,
  AGENT_ACTION_LABELS,
  type AgentQueue,
  type AgentAction,
} from "@/lib/constants";

export type TriageRec = { action: AgentAction; confidence: number; reasoning: string };

const RULES_CONF_CAP = 0.5; // rules are heuristics, not model judgement
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

// --------------------------------------------------------------- Rules engine
// Each mirrors the gate logic the queue's UI already shows. Confidence is
// capped so a rules-derived suggestion reads as advisory, not authoritative.

export function rulesSourceReview(f: { preScore: number; prequalified: boolean; duplicateRisk: string; processingStatus: string; minFirecrawl: number }): TriageRec {
  if (f.processingStatus === "EXTRACTED") {
    return { action: "CONVERT", confidence: RULES_CONF_CAP, reasoning: "Already extracted — ready to convert to a lead for scoring." };
  }
  if (!f.prequalified || f.processingStatus === "REJECTED") {
    return { action: "REJECT", confidence: RULES_CONF_CAP, reasoning: "Failed prequalification — no demand signal worth a Firecrawl credit." };
  }
  if (f.duplicateRisk === "HIGH") {
    return { action: "WATCHLIST", confidence: 0.4, reasoning: "High duplicate risk — resolve the duplicate before spending extraction credit." };
  }
  if (f.preScore >= f.minFirecrawl) {
    const conf = clamp01(0.3 + (f.preScore - f.minFirecrawl) / 100);
    return { action: "EXTRACT", confidence: Math.min(RULES_CONF_CAP, conf), reasoning: `Pre-score ${f.preScore} ≥ Firecrawl gate ${f.minFirecrawl} and no high dup risk — worth extracting.` };
  }
  return { action: "WATCHLIST", confidence: 0.35, reasoning: `Pre-score ${f.preScore} below the Firecrawl gate ${f.minFirecrawl} — shelve rather than spend a credit.` };
}

export function rulesDuplicate(f: { confidence: string; matchedFields: string }): TriageRec {
  if (f.confidence === "HIGH") return { action: "MERGE", confidence: RULES_CONF_CAP, reasoning: `High-confidence match on ${f.matchedFields} — merge into the existing lead.` };
  if (f.confidence === "MEDIUM") return { action: "MERGE", confidence: 0.35, reasoning: `Medium-confidence match on ${f.matchedFields} — likely the same account, but review before merging.` };
  return { action: "DISMISS", confidence: 0.4, reasoning: `Only a low-confidence overlap (${f.matchedFields}) — probably distinct accounts.` };
}

export function rulesEnrichment(f: {
  score: number; clayStatus: string; independentSignalGroups: number; hasProductFit: boolean;
  procurementWindow: string; duplicateConfidence: string; decisionMakers: number;
  minClay: number; minApollo: number; clayUsable: boolean;
}): TriageRec {
  const preconditionsOk = f.independentSignalGroups >= 2 && f.hasProductFit && f.procurementWindow !== "UNKNOWN" && f.duplicateConfidence !== "HIGH";
  const clayEligible = f.score >= f.minClay && f.clayStatus === "NOT_RUN";
  const apolloEligible = f.score >= f.minApollo && (!f.clayUsable || f.clayStatus !== "NOT_RUN") && f.decisionMakers < 2;
  if (preconditionsOk && clayEligible) {
    return { action: "ENRICH_CLAY", confidence: RULES_CONF_CAP, reasoning: `Score ${f.score} ≥ Clay gate ${f.minClay}, preconditions met (≥2 signals, product fit, window known, no dup) — recommend Clay. Human approves the credit.` };
  }
  if (preconditionsOk && apolloEligible) {
    return { action: "ENRICH_APOLLO", confidence: 0.4, reasoning: `Score ${f.score} ≥ Apollo gate ${f.minApollo}, Clay already ran and <2 decision-makers found — recommend Apollo. Human approves the credit.` };
  }
  const why = !preconditionsOk ? "preconditions not met (needs ≥2 signals, product fit, known window, no confirmed dup)" : `score ${f.score} below enrichment gates`;
  return { action: "SKIP_ENRICH", confidence: 0.4, reasoning: `Skip — ${why}. Spending a credit here is not justified.` };
}

export function rulesContact(f: { personaCategory: string; hasEmail: boolean; hasPhone: boolean; title: string | null }): TriageRec {
  if (f.personaCategory !== "OTHER" && (f.hasEmail || f.hasPhone)) {
    return { action: "KEEP", confidence: RULES_CONF_CAP, reasoning: `Relevant persona (${f.personaCategory})${f.title ? ` — ${f.title}` : ""} with a usable contact channel.` };
  }
  return { action: "REJECT", confidence: 0.4, reasoning: f.personaCategory === "OTHER" ? "Not a target persona for outreach." : "No usable email or phone — cannot act on this contact." };
}

export function rulesLeadDecision(f: { score: number }): TriageRec {
  if (f.score >= 75) return { action: "APPROVE", confidence: RULES_CONF_CAP, reasoning: `Score ${f.score} is Hot — approve for outreach / export.` };
  if (f.score >= 60) return { action: "QUALIFY", confidence: 0.45, reasoning: `Score ${f.score} qualifies — mark qualified and shepherd toward approval.` };
  if (f.score >= 45) return { action: "WATCHLIST", confidence: 0.4, reasoning: `Score ${f.score} is a watchlist candidate — revisit when a stronger signal appears.` };
  return { action: "REJECT", confidence: 0.4, reasoning: `Score ${f.score} is below the qualification floor — reject.` };
}

// -------------------------------------------------------------- LLM path
const TRIAGE_SYSTEM = `You are a sales-operations triage assistant for Ori-Plast Limited, an Indian pipes & fittings manufacturer. A human reviews a queue of items and takes one action per item. Given the facts for one item, recommend the single best action from the allowed list, a confidence in [0,1], and one or two sentences of plain-English reasoning a salesperson can act on. Be conservative: when the facts are weak or ambiguous, prefer the safer action (watchlist/skip/dismiss) and a lower confidence. Never invent facts not present in the input. You are advising only — a human confirms every action.`;

// Anthropic structured-output rejects minimum/maximum on number types, so the
// range is enforced by validateRecommendation's clamp01, not the schema.
const numField = { type: "number" } as const;
const strField = { type: "string" } as const;

function triageSchema(queue: AgentQueue): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      action: { type: "string", enum: [...AGENT_QUEUE_ACTIONS[queue]] },
      confidence: numField,
      reasoning: strField,
    },
    required: ["action", "confidence", "reasoning"],
    additionalProperties: false,
  };
}

function buildTriageContent(queue: AgentQueue, facts: Record<string, unknown>, baseline: TriageRec): string {
  const allowed = AGENT_QUEUE_ACTIONS[queue].map((a) => `${a} (${AGENT_ACTION_LABELS[a]})`).join(", ");
  return [
    `## Queue: ${queue}`,
    `Allowed actions: ${allowed}`,
    `## Facts`,
    ...Object.entries(facts).map(([k, v]) => `- ${k}: ${JSON.stringify(v)}`),
    `## Rules baseline (a deterministic gate check, for reference)`,
    `- suggested: ${baseline.action} — ${baseline.reasoning}`,
    `Choose the best action. Agree with the baseline unless the facts justify a different call.`,
  ].join("\n");
}

// Re-validate the LLM output against the queue's allowed actions (defense in
// depth beyond the schema). Returns null if unusable → caller keeps the rules rec.
export function validateRecommendation(queue: AgentQueue, raw: unknown): TriageRec | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const action = o.action;
  if (typeof action !== "string" || !(AGENT_QUEUE_ACTIONS[queue] as readonly string[]).includes(action)) return null;
  const confidence = typeof o.confidence === "number" ? clamp01(o.confidence) : 0.5;
  const reasoning = typeof o.reasoning === "string" && o.reasoning.trim() ? o.reasoning.slice(0, 600) : AGENT_ACTION_LABELS[action as AgentAction];
  return { action: action as AgentAction, confidence, reasoning };
}

// --------------------------------------------------------------- Persistence
async function upsertRecommendation(queue: AgentQueue, targetId: string, rec: TriageRec, facts: Record<string, unknown>, source: "RULES" | "LLM") {
  const data = {
    action: rec.action,
    confidence: rec.confidence,
    reasoning: rec.reasoning,
    evidence: JSON.stringify(facts).slice(0, 4000),
    source,
    status: "PENDING",
    humanAction: null,
    resolvedAt: null,
  };
  await prisma.agentRecommendation.upsert({
    where: { queue_targetId: { queue, targetId } },
    create: { queue, targetId, ...data },
    update: data,
  });
}

// ------------------------------------------------------------- Item loaders
type Item = { targetId: string; facts: Record<string, unknown>; rec: TriageRec };

async function loadQueue(queue: AgentQueue, limit: number): Promise<Item[]> {
  if (queue === "SOURCE_REVIEW") {
    const minFirecrawl = await getSettingInt("minScoreForFirecrawl");
    const rows = await prisma.rawSearchResult.findMany({
      where: { processingStatus: { in: ["NEW", "EXTRACTED"] } },
      orderBy: { preScore: "desc" },
      take: limit,
      select: { id: true, title: true, preScore: true, prequalified: true, duplicateRisk: true, processingStatus: true },
    });
    return rows.map((r) => {
      const facts = { title: r.title, preScore: r.preScore, prequalified: r.prequalified, duplicateRisk: r.duplicateRisk, processingStatus: r.processingStatus };
      return { targetId: r.id, facts, rec: rulesSourceReview({ ...r, minFirecrawl }) };
    });
  }
  if (queue === "DUPLICATE") {
    const rows = await prisma.duplicateCandidate.findMany({
      where: { resolution: "PENDING" },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { id: true, confidence: true, matchedFields: true },
    });
    return rows.map((r) => {
      const facts = { confidence: r.confidence, matchedFields: r.matchedFields };
      return { targetId: r.id, facts, rec: rulesDuplicate({ confidence: r.confidence, matchedFields: r.matchedFields ?? "" }) };
    });
  }
  if (queue === "ENRICHMENT") {
    const [minClay, minApollo] = await Promise.all([getSettingInt("minScoreForClay"), getSettingInt("minScoreForApollo")]);
    const clayUsable = isConfigured("CLAY") && !isMocked("CLAY");
    const rows = await prisma.discoveredLead.findMany({
      where: { status: { in: ["NEEDS_ENRICHMENT", "ENRICHMENT_IN_PROGRESS", "QUALIFIED", "NEEDS_VERIFICATION"] }, enrichmentPriority: { not: "DO_NOT_ENRICH" }, enrichmentStatus: { not: "ENRICHED" } },
      orderBy: { score: "desc" },
      take: limit,
      include: { productOpportunities: { where: { confidence: { in: ["HIGH", "MEDIUM"] } }, take: 1 }, contacts: true },
    });
    return rows.map((l) => {
      const decisionMakers = l.contacts.filter((c) => (clayUsable || c.sourceTool !== "CLAY") && c.personaCategory !== "OTHER").length;
      const facts = { score: l.score, clayStatus: l.clayStatus, apolloStatus: l.apolloStatus, independentSignalGroups: l.independentSignalGroups, hasProductFit: l.productOpportunities.length > 0, procurementWindow: l.procurementWindow, duplicateConfidence: l.duplicateConfidence, decisionMakers };
      return { targetId: l.id, facts, rec: rulesEnrichment({ ...facts, minClay, minApollo, clayUsable } as Parameters<typeof rulesEnrichment>[0]) };
    });
  }
  if (queue === "CONTACT") {
    const rows = await prisma.contact.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { id: true, personaCategory: true, email: true, phone: true, title: true },
    });
    return rows.map((c) => {
      const facts = { personaCategory: c.personaCategory, hasEmail: !!c.email, hasPhone: !!c.phone, title: c.title };
      return { targetId: c.id, facts, rec: rulesContact({ personaCategory: c.personaCategory, hasEmail: !!c.email, hasPhone: !!c.phone, title: c.title }) };
    });
  }
  // LEAD_DECISION
  const rows = await prisma.discoveredLead.findMany({
    where: { status: { in: ["QUALIFIED", "NEEDS_VERIFICATION"] } },
    orderBy: { score: "desc" },
    take: limit,
    select: { id: true, score: true, priorityBand: true, status: true },
  });
  return rows.map((l) => {
    const facts = { score: l.score, priorityBand: l.priorityBand, status: l.status };
    return { targetId: l.id, facts, rec: rulesLeadDecision({ score: l.score }) };
  });
}

// --------------------------------------------------------------- Orchestrator
export type TriageOutcome =
  | { ok: false; error: string }
  | { ok: true; queue: AgentQueue; processed: number; llmUsed: number; rulesUsed: number };

export async function runTriage(queue: AgentQueue, limit = 25): Promise<TriageOutcome> {
  if (!(await getSettingBool("agentTriageEnabled"))) {
    return { ok: false, error: "Agent triage is disabled — enable it in Settings (Approvals)." };
  }
  const items = await loadQueue(queue, limit);
  const llmLive = isConfigured("LLM") && !isMocked("LLM");
  let llmUsed = 0;
  let rulesUsed = 0;

  for (const item of items) {
    let rec = item.rec;
    let source: "RULES" | "LLM" = "RULES";
    if (llmLive && (await checkDailyLimit("LLM", { excludeActions: AUX_LLM_ACTIONS })).allowed) {
      const r = await llmAnalyzeStructured({
        systemPrompt: TRIAGE_SYSTEM,
        userContent: buildTriageContent(queue, item.facts, item.rec),
        schema: triageSchema(queue),
        action: `triage_${queue.toLowerCase()}`,
        requestSummary: `${queue} ${item.targetId}`,
        maxTokens: 512,
      });
      if (r.ok) {
        const v = validateRecommendation(queue, r.data);
        if (v) {
          rec = v;
          source = "LLM";
        }
      }
    }
    if (source === "LLM") llmUsed++;
    else rulesUsed++;
    await upsertRecommendation(queue, item.targetId, rec, item.facts, source);
  }

  return { ok: true, queue, processed: items.length, llmUsed, rulesUsed };
}

// Mark a recommendation resolved after the human confirms or overrides it.
export async function resolveRecommendation(id: string, humanAction: string, overridden: boolean) {
  return prisma.agentRecommendation.update({
    where: { id },
    data: { status: overridden ? "OVERRIDDEN" : "ACCEPTED", humanAction, resolvedAt: new Date() },
  });
}
