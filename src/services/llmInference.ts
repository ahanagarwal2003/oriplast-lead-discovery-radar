// LLM inference domain layer: one structured-output call per lead produces a
// full LeadAnalysis document (evidence signals, stage, window, decision chain,
// product opportunities, why-now, estimates). The LLM asserts facts; this file
// validates them against constants, persists them as typed rows, and provides
// a deterministic rules fallback so the pipeline works without an API key.

import { prisma } from "@/lib/prisma";
import { getSettingInt } from "@/lib/settings";
import { isConfigured } from "@/lib/env";
import {
  LEAD_ENGINE_TYPES,
  PROJECT_STAGES,
  PROCUREMENT_WINDOWS,
  SIGNAL_TYPES,
  DECISION_CHAIN_ROLES,
  ROUTE_TO_MARKET_VALUES,
  ENRICHMENT_PRIORITIES,
  ACCOUNT_TYPES,
  DEMAND_FREQUENCIES,
  OPPORTUNITY_SIZE_BANDS,
  PRODUCT_CATEGORIES,
  RELEVANCE_LEVELS,
  CATALOGUE_BY_PRODUCT,
  STAGE_KEYWORD_RULES,
  STAGE_TO_WINDOW,
  sourceTierForUrl,
  type LeadEngineType,
  type ProjectStage,
  type ProcurementWindow,
  type RouteToMarket,
  type EnrichmentPriority,
} from "@/lib/constants";
import { engineConfig, isLeadEngineType } from "@/lib/engines";
import { llmAnalyzeStructured } from "./llm";
import { checkDailyLimit } from "./creditControl";
import { matchProducts } from "./productMatching";
import { normalizeDomain } from "./deduplication";

// ------------------------------------------------------------------- Types

export interface AnalysisEvidenceSignal {
  signalType: string;
  title: string;
  description: string | null;
  sourceDateText: string | null;
  whatItProves: string | null;
  productRelevance: string;
  stageRelevance: string;
  timingRelevance: string;
  companyRelevance: string;
  confidence: number;
  independentGroupKey: string | null;
}

export interface LeadAnalysis {
  engineClassification: { primary: string; secondary: string[]; confidence: number; rationale: string };
  companyProfile: { name: string | null; likelyDomain: string | null; buyerType: string | null; geographyGuess: string | null };
  evidenceSignals: AnalysisEvidenceSignal[];
  projectStage: { stage: ProjectStage; confidence: number; rationale: string };
  procurementWindow: { window: ProcurementWindow; confidence: number; startEstimate: string | null; endEstimate: string | null; rationale: string };
  whyNow: string;
  decisionChain: { role: string; orgName: string | null; personName: string | null; title: string | null; influence: string; identified: boolean }[];
  productOpportunities: {
    productCategory: string;
    subcategory: string | null;
    estQuantityText: string | null;
    estValueBand: string;
    timing: string | null;
    technicalRequirements: string | null;
    competitorBrand: string | null;
    conversionOpportunity: boolean;
    confidence: string;
  }[];
  opportunityEstimate: { sizeBand: string; valueText: string | null; rationale: string | null };
  accountProfile: null | { accountType: string; demandFrequency: string; productBreadth: string[]; repeatPotential: string; rationale: string | null };
  historicalRequirements: { description: string; productCategory: string | null; sourceDateText: string | null; isRecurring: boolean }[];
  triggerEvents: { triggerType: string; title: string; eventDateText: string | null }[];
  engineData: Record<string, unknown> | null;
  routeToMarket: RouteToMarket;
  nextAction: string;
  overallConfidence: number;
  enrichmentRecommendation: { priority: EnrichmentPriority; reason: string };
}

export interface AnalysisInput {
  engineType: string;
  leadType: string;
  geography: string;
  title: string;
  snippet: string | null;
  url: string;
  pageText: string | null;
  contacts: { emails: string[]; phones: string[] };
  preScore: number;
}

// ------------------------------------------------------------- JSON schema

const str = { type: "string" } as const;
const strN = { type: ["string", "null"] } as const;
const bool = { type: "boolean" } as const;
// NB: Anthropic structured-output rejects minimum/maximum on number types
// (400 invalid_request_error). Range is enforced downstream by clamp01 in
// validateAnalysis, so the schema declares the type only.
const num01 = { type: "number" } as const;
const en = (values: readonly string[]) => ({ type: "string", enum: [...values] });
const enN = (values: readonly string[]) => ({ type: ["string", "null"], enum: [...values, null] });
const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const arr = (items: unknown, maxItems: number) => ({ type: "array", items, maxItems });

export const LEAD_ANALYSIS_SCHEMA = obj({
  engineClassification: obj({
    primary: en(LEAD_ENGINE_TYPES),
    secondary: arr(en(LEAD_ENGINE_TYPES), 3),
    confidence: num01,
    rationale: str,
  }),
  companyProfile: obj({ name: strN, likelyDomain: strN, buyerType: strN, geographyGuess: strN }),
  evidenceSignals: arr(
    obj({
      signalType: en(SIGNAL_TYPES),
      title: str,
      description: strN,
      sourceDateText: strN,
      whatItProves: strN,
      productRelevance: en(RELEVANCE_LEVELS),
      stageRelevance: en(RELEVANCE_LEVELS),
      timingRelevance: en(RELEVANCE_LEVELS),
      companyRelevance: en(RELEVANCE_LEVELS),
      confidence: num01,
      independentGroupKey: strN,
    }),
    12
  ),
  projectStage: obj({ stage: en(PROJECT_STAGES), confidence: num01, rationale: str }),
  procurementWindow: obj({
    window: en(PROCUREMENT_WINDOWS),
    confidence: num01,
    startEstimate: strN,
    endEstimate: strN,
    rationale: str,
  }),
  whyNow: str,
  decisionChain: arr(
    obj({
      role: en(DECISION_CHAIN_ROLES),
      orgName: strN,
      personName: strN,
      title: strN,
      influence: en(["HIGH", "MEDIUM", "LOW"]),
      identified: bool,
    }),
    8
  ),
  productOpportunities: arr(
    obj({
      productCategory: en(PRODUCT_CATEGORIES),
      subcategory: strN,
      estQuantityText: strN,
      estValueBand: en(OPPORTUNITY_SIZE_BANDS),
      timing: enN(PROCUREMENT_WINDOWS),
      technicalRequirements: strN,
      competitorBrand: strN,
      conversionOpportunity: bool,
      confidence: en(["HIGH", "MEDIUM", "LOW"]),
    }),
    8
  ),
  opportunityEstimate: obj({ sizeBand: en(OPPORTUNITY_SIZE_BANDS), valueText: strN, rationale: strN }),
  accountProfile: {
    anyOf: [
      { type: "null" },
      obj({
        accountType: en(ACCOUNT_TYPES),
        demandFrequency: en(DEMAND_FREQUENCIES),
        productBreadth: arr(en(PRODUCT_CATEGORIES), 10),
        repeatPotential: en(["HIGH", "MEDIUM", "LOW", "UNKNOWN"]),
        rationale: strN,
      }),
    ],
  },
  historicalRequirements: arr(
    obj({ description: str, productCategory: enN(PRODUCT_CATEGORIES), sourceDateText: strN, isRecurring: bool }),
    6
  ),
  triggerEvents: arr(obj({ triggerType: en(SIGNAL_TYPES), title: str, eventDateText: strN }), 6),
  // JSON-encoded object string; keeps the schema strict while allowing
  // engine-specific keys (roofAreaSqm, saplingCount, pipelineLengthKm, …).
  engineDataJson: strN,
  routeToMarket: en(ROUTE_TO_MARKET_VALUES),
  nextAction: str,
  overallConfidence: num01,
  enrichmentRecommendation: obj({ priority: en(ENRICHMENT_PRIORITIES), reason: str }),
});

// ------------------------------------------------------------------ Prompts

const SYSTEM_PROMPT = `You are a senior market-intelligence analyst for Ori-Plast Limited, an Indian manufacturer of PVC/uPVC/CPVC/HDPE pipes and fittings, PVCO (O-PVC) pressure pipes, SWR drainage, water tanks, suction/garden hose, sprinkler and borewell pipes, NFT hydroponic channels, plant/sapling guards, siphonic roof drainage systems, solvent cement, and PTMT/CP bath fittings.

You analyze one web source about a potential lead and produce a structured assessment. Hard rules:
- NEVER invent facts. Every evidence signal must be traceable to the provided text. A keyword mention is NOT evidence of demand.
- "UNKNOWN" is a valid and often correct answer for stage, window, and size. Do not guess optimistic values.
- Never invent contact names, emails or phone numbers. Only report people/organizations actually named in the text.
- evidenceSignals sharing the same underlying event or announcement must share the same independentGroupKey. Signals from this single source usually share one group key unless the page itself cites clearly separate events.
- whyNow must explain in 1-3 sentences why this company/project is likely to need Ori-Plast products now or soon — or state plainly that no timing evidence exists.
- Government-only tenders with no private contractor/EPC route are weak leads: say so in whyNow and keep confidence low.
- engineDataJson is a JSON object string for engine-specific facts when stated in the text (e.g. {"roofAreaSqm":25000} or {"saplingCount":50000,"brushCutterRelevance":true} or {"pipelineLengthKm":40,"diameterRangeMm":"200-400","pressureClass":"PN10","competingMaterial":"DI"} or {"farmAreaSqm":5000,"growingMethod":"NFT"}). Use null when nothing concrete is stated.
- enrichmentRecommendation is advisory: recommend spending paid enrichment credits only when identity, product fit and timing are all reasonably established.`;

function buildUserContent(input: AnalysisInput): string {
  const config = engineConfig(input.engineType);
  const parts = [
    `## Campaign context`,
    `Lead engine: ${config.type} — ${config.label}`,
    `Engine briefing: ${config.briefing}`,
    `Lead type: ${input.leadType}. Target geography: ${input.geography}.`,
    ``,
    `## Source`,
    `Title: ${input.title}`,
    `URL: ${input.url}`,
    input.snippet ? `Search snippet: ${input.snippet}` : "",
    input.contacts.emails.length || input.contacts.phones.length
      ? `Contacts found on page: emails=[${input.contacts.emails.join(", ")}] phones=[${input.contacts.phones.join(", ")}]`
      : "",
    ``,
    `## Extracted page text`,
    (input.pageText ?? "(no page extraction available — snippet only)").slice(0, 12000),
  ];
  return parts.filter(Boolean).join("\n");
}

// --------------------------------------------------------------- Validation

function clamp01(n: unknown, fallback = 0.5): number {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.max(0, Math.min(1, v));
}

function inList(value: unknown, list: readonly string[]): value is string {
  return typeof value === "string" && list.includes(value);
}

function optStr(value: unknown, max = 1000): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

// Re-validate the (schema-guaranteed) document against constants; drop invalid
// items instead of failing the whole analysis.
export function validateAnalysis(raw: unknown): LeadAnalysis {
  const r = (raw ?? {}) as Record<string, unknown>;

  const ec = (r.engineClassification ?? {}) as Record<string, unknown>;
  const engineClassification = {
    primary: inList(ec.primary, LEAD_ENGINE_TYPES) ? ec.primary : "DOMESTIC_PROJECT",
    secondary: (Array.isArray(ec.secondary) ? ec.secondary : []).filter((s): s is LeadEngineType => inList(s, LEAD_ENGINE_TYPES)).slice(0, 3),
    confidence: clamp01(ec.confidence),
    rationale: optStr(ec.rationale) ?? "",
  };

  const cp = (r.companyProfile ?? {}) as Record<string, unknown>;
  const companyProfile = {
    name: optStr(cp.name, 160),
    likelyDomain: optStr(cp.likelyDomain, 200),
    buyerType: optStr(cp.buyerType, 120),
    geographyGuess: optStr(cp.geographyGuess, 120),
  };

  const evidenceSignals: AnalysisEvidenceSignal[] = (Array.isArray(r.evidenceSignals) ? r.evidenceSignals : [])
    .map((s) => s as Record<string, unknown>)
    .filter((s) => inList(s.signalType, SIGNAL_TYPES) && optStr(s.title))
    .slice(0, 12)
    .map((s) => ({
      signalType: s.signalType as string,
      title: optStr(s.title, 300)!,
      description: optStr(s.description),
      sourceDateText: optStr(s.sourceDateText, 100),
      whatItProves: optStr(s.whatItProves, 400),
      productRelevance: inList(s.productRelevance, RELEVANCE_LEVELS) ? s.productRelevance : "NONE",
      stageRelevance: inList(s.stageRelevance, RELEVANCE_LEVELS) ? s.stageRelevance : "NONE",
      timingRelevance: inList(s.timingRelevance, RELEVANCE_LEVELS) ? s.timingRelevance : "NONE",
      companyRelevance: inList(s.companyRelevance, RELEVANCE_LEVELS) ? s.companyRelevance : "NONE",
      confidence: clamp01(s.confidence),
      independentGroupKey: optStr(s.independentGroupKey, 120),
    }));

  const ps = (r.projectStage ?? {}) as Record<string, unknown>;
  const projectStage = {
    stage: (inList(ps.stage, PROJECT_STAGES) ? ps.stage : "UNKNOWN") as ProjectStage,
    confidence: clamp01(ps.confidence, 0),
    rationale: optStr(ps.rationale) ?? "",
  };

  const pw = (r.procurementWindow ?? {}) as Record<string, unknown>;
  const procurementWindow = {
    window: (inList(pw.window, PROCUREMENT_WINDOWS) ? pw.window : "UNKNOWN") as ProcurementWindow,
    confidence: clamp01(pw.confidence, 0),
    startEstimate: optStr(pw.startEstimate, 100),
    endEstimate: optStr(pw.endEstimate, 100),
    rationale: optStr(pw.rationale) ?? "",
  };

  const decisionChain = (Array.isArray(r.decisionChain) ? r.decisionChain : [])
    .map((m) => m as Record<string, unknown>)
    .filter((m) => inList(m.role, DECISION_CHAIN_ROLES) && (optStr(m.orgName) || optStr(m.personName)))
    .slice(0, 8)
    .map((m) => ({
      role: m.role as string,
      orgName: optStr(m.orgName, 160),
      personName: optStr(m.personName, 120),
      title: optStr(m.title, 120),
      influence: inList(m.influence, ["HIGH", "MEDIUM", "LOW"]) ? m.influence : "MEDIUM",
      identified: m.identified === true,
    }));

  const productOpportunities = (Array.isArray(r.productOpportunities) ? r.productOpportunities : [])
    .map((o) => o as Record<string, unknown>)
    .filter((o) => inList(o.productCategory, PRODUCT_CATEGORIES))
    .slice(0, 8)
    .map((o) => ({
      productCategory: o.productCategory as string,
      subcategory: optStr(o.subcategory, 120),
      estQuantityText: optStr(o.estQuantityText, 200),
      estValueBand: inList(o.estValueBand, OPPORTUNITY_SIZE_BANDS) ? o.estValueBand : "UNKNOWN",
      timing: inList(o.timing, PROCUREMENT_WINDOWS) ? o.timing : null,
      technicalRequirements: optStr(o.technicalRequirements, 400),
      competitorBrand: optStr(o.competitorBrand, 120),
      conversionOpportunity: o.conversionOpportunity === true,
      confidence: inList(o.confidence, ["HIGH", "MEDIUM", "LOW"]) ? o.confidence : "MEDIUM",
    }));

  const oe = (r.opportunityEstimate ?? {}) as Record<string, unknown>;
  const opportunityEstimate = {
    sizeBand: inList(oe.sizeBand, OPPORTUNITY_SIZE_BANDS) ? oe.sizeBand : "UNKNOWN",
    valueText: optStr(oe.valueText, 200),
    rationale: optStr(oe.rationale, 400),
  };

  let accountProfile: LeadAnalysis["accountProfile"] = null;
  if (r.accountProfile && typeof r.accountProfile === "object") {
    const ap = r.accountProfile as Record<string, unknown>;
    if (inList(ap.accountType, ACCOUNT_TYPES)) {
      accountProfile = {
        accountType: ap.accountType,
        demandFrequency: inList(ap.demandFrequency, DEMAND_FREQUENCIES) ? ap.demandFrequency : "UNKNOWN",
        productBreadth: (Array.isArray(ap.productBreadth) ? ap.productBreadth : []).filter((p): p is string => inList(p, PRODUCT_CATEGORIES)).slice(0, 10),
        repeatPotential: inList(ap.repeatPotential, ["HIGH", "MEDIUM", "LOW", "UNKNOWN"]) ? ap.repeatPotential : "UNKNOWN",
        rationale: optStr(ap.rationale, 400),
      };
    }
  }

  const historicalRequirements = (Array.isArray(r.historicalRequirements) ? r.historicalRequirements : [])
    .map((h) => h as Record<string, unknown>)
    .filter((h) => optStr(h.description))
    .slice(0, 6)
    .map((h) => ({
      description: optStr(h.description, 400)!,
      productCategory: inList(h.productCategory, PRODUCT_CATEGORIES) ? h.productCategory : null,
      sourceDateText: optStr(h.sourceDateText, 100),
      isRecurring: h.isRecurring === true,
    }));

  const triggerEvents = (Array.isArray(r.triggerEvents) ? r.triggerEvents : [])
    .map((t) => t as Record<string, unknown>)
    .filter((t) => inList(t.triggerType, SIGNAL_TYPES) && optStr(t.title))
    .slice(0, 6)
    .map((t) => ({ triggerType: t.triggerType as string, title: optStr(t.title, 300)!, eventDateText: optStr(t.eventDateText, 100) }));

  let engineData: Record<string, unknown> | null = null;
  const engineDataJson = optStr(r.engineDataJson, 2000);
  if (engineDataJson) {
    try {
      const parsed = JSON.parse(engineDataJson);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) engineData = parsed as Record<string, unknown>;
    } catch {
      // ignore malformed engine data
    }
  }

  const er = (r.enrichmentRecommendation ?? {}) as Record<string, unknown>;

  return {
    engineClassification,
    companyProfile,
    evidenceSignals,
    projectStage,
    procurementWindow,
    whyNow: optStr(r.whyNow, 600) ?? "No timing evidence found in this source.",
    decisionChain,
    productOpportunities,
    opportunityEstimate,
    accountProfile,
    historicalRequirements,
    triggerEvents,
    engineData,
    routeToMarket: (inList(r.routeToMarket, ROUTE_TO_MARKET_VALUES) ? r.routeToMarket : "UNKNOWN") as RouteToMarket,
    nextAction: optStr(r.nextAction, 300) ?? "Review and verify",
    overallConfidence: clamp01(r.overallConfidence),
    enrichmentRecommendation: {
      priority: (inList(er.priority, ENRICHMENT_PRIORITIES) ? er.priority : "MANUAL_REVIEW") as EnrichmentPriority,
      reason: optStr(er.reason, 300) ?? "LLM did not give a usable recommendation.",
    },
  };
}

// ------------------------------------------------------------ Rules fallback

// Deterministic keyword-based analysis in the same shape as the LLM output.
// Conservative by construction: all signals share one independence group (the
// source domain), confidence ≤ 0.5 — so a rules-only lead cannot reach Hot.
export function analyzeWithRules(input: AnalysisInput): LeadAnalysis {
  const text = [input.title, input.snippet, input.pageText].filter(Boolean).join("\n");
  const lower = text.toLowerCase();
  const domain = normalizeDomain(input.url);

  const stageRule = STAGE_KEYWORD_RULES.find((rule) => rule.keywords.some((k) => lower.includes(k)));
  const stage: ProjectStage = stageRule?.stage ?? "UNKNOWN";

  // Window inference beyond project stages:
  // - distributor/dealer/importer language → recurring restocking demand
  // - engine-specific activity language (planting season, farm build-out,
  //   commissioning, roofing) → the window that activity implies
  const RECURRING_HINTS = ["distributor", "importer", "wholesaler", "dealer", "stockist", "trading company", "reseller"];
  const ENGINE_WINDOW_HINTS: Record<string, { window: ProcurementWindow; keywords: string[] }> = {
    PLANT_GUARD: { window: "NEAR_TERM", keywords: ["replantation", "replanting", "planting", "sapling"] },
    HYDROPONICS: { window: "NEAR_TERM", keywords: ["expansion", "new farm", "doubles", "greenhouse construction", "capacity"] },
    TANKS: { window: "IMMEDIATE", keywords: ["commissioning", "handover", "occupancy"] },
    SIPHONIC_DRAINAGE: { window: "IMMEDIATE", keywords: ["roofing package", "roof installation", "roofing contract"] },
  };
  const recurringHit = RECURRING_HINTS.some((k) => lower.includes(k));
  const engineHint = ENGINE_WINDOW_HINTS[input.engineType];
  const engineHintHit = Boolean(engineHint && engineHint.keywords.some((k) => lower.includes(k)));
  const window: ProcurementWindow = engineHintHit
    ? engineHint!.window
    : !stageRule && recurringHit
      ? "RECURRING"
      : STAGE_TO_WINDOW[stage];

  // Engine-flavoured activity signal so engine scoring modifiers have
  // something to see at the free pre-score stage.
  const ENGINE_SIGNAL_HINTS: Record<string, { type: string; keywords: string[] }> = {
    HYDROPONICS: { type: "HYDROPONIC_EXPANSION", keywords: ["hydroponic", "nft", "greenhouse", "polyhouse"] },
    PLANT_GUARD: { type: "PLANTATION_ACTIVITY", keywords: ["replantation", "replanting", "planting", "sapling", "plantation"] },
    SUCTION_HOSE: { type: "PUMP_IRRIGATION_ACTIVITY", keywords: ["pump", "hose", "borewell", "dewatering", "irrigation"] },
    SIPHONIC_DRAINAGE: { type: "ROOFING_PROGRESS", keywords: ["roofing", "roof area", "peb", "rainwater"] },
    PVCO: { type: "WATER_INFRASTRUCTURE_PROJECT", keywords: ["pipeline", "pumping main", "rising main", "water supply", "transmission"] },
    EXPORT_BUYER: { type: "IMPORT_EVIDENCE", keywords: ["importer", "imports from", "importing"] },
  };
  const signalHint = ENGINE_SIGNAL_HINTS[input.engineType];
  const signalHintHit = Boolean(signalHint && signalHint.keywords.some((k) => lower.includes(k)));

  const pm = matchProducts(input.leadType, text, input.geography);

  const signals: AnalysisEvidenceSignal[] = [];
  if (stageRule) {
    signals.push({
      signalType: stage === "MAIN_CONTRACTOR_APPOINTED" ? "CONTRACTOR_AWARD" : stage === "CONSULTANT_APPOINTED" ? "CONSULTANT_APPOINTMENT" : stage === "ANNOUNCED" ? "PROJECT_ANNOUNCEMENT" : "CONSTRUCTION_PROGRESS",
      title: `Stage keywords matched: ${PROJECT_STAGES.includes(stage) ? stage : "UNKNOWN"}`,
      description: `Matched keyword rule for stage ${stage}`,
      sourceDateText: null,
      whatItProves: "Text contains stage-indicative language (keyword rule, not verified).",
      productRelevance: "LOW",
      stageRelevance: "MEDIUM",
      timingRelevance: "MEDIUM",
      companyRelevance: "LOW",
      confidence: 0.4,
      independentGroupKey: domain,
    });
  }
  if (signalHintHit && signalHint) {
    signals.push({
      signalType: signalHint.type,
      title: `Engine activity keywords matched (${signalHint.type})`,
      description: `Text contains ${input.engineType} activity language (keyword rule)`,
      sourceDateText: null,
      whatItProves: "Engine-relevant activity language present (keyword rule, not verified).",
      productRelevance: "MEDIUM",
      stageRelevance: "LOW",
      timingRelevance: "MEDIUM",
      companyRelevance: "LOW",
      confidence: 0.45,
      independentGroupKey: domain,
    });
  }
  if (pm.confidence !== "LOW") {
    signals.push({
      signalType: input.leadType === "EXPORT" ? "DISTRIBUTOR_PRODUCT_LISTING" : "PRODUCT_REQUIREMENT",
      title: `Product-fit keywords: ${pm.products.slice(0, 3).join(", ")}`,
      description: pm.reasons.join("; "),
      sourceDateText: null,
      whatItProves: "Text mentions product categories Ori-Plast supplies (keyword rule).",
      productRelevance: pm.confidence === "HIGH" ? "HIGH" : "MEDIUM",
      stageRelevance: "NONE",
      timingRelevance: "NONE",
      companyRelevance: "LOW",
      confidence: 0.5,
      independentGroupKey: domain,
    });
  }

  const config = engineConfig(input.engineType);
  return {
    engineClassification: { primary: config.type, secondary: [], confidence: 0.4, rationale: "Campaign engine (rules fallback — no LLM analysis)" },
    companyProfile: { name: null, likelyDomain: null, buyerType: pm.buyerType ?? null, geographyGuess: input.geography },
    evidenceSignals: signals,
    projectStage: { stage, confidence: stageRule ? 0.4 : 0, rationale: stageRule ? `Keyword rule for ${stage}` : "No stage keywords found" },
    procurementWindow: {
      window,
      confidence: stageRule || recurringHit || engineHintHit ? 0.3 : 0,
      startEstimate: null,
      endEstimate: null,
      rationale: engineHintHit
        ? `${input.engineType} activity language implies a ${engineHint!.window} window (rules mapping)`
        : recurringHit && !stageRule
          ? "Distributor/dealer language implies recurring restocking (rules mapping)"
          : `Derived from stage ${stage} (rules mapping)`,
    },
    whyNow: stageRule
      ? `Keyword rules suggest this ${input.leadType === "EXPORT" ? "company" : "project"} is at the ${stage.replaceAll("_", " ").toLowerCase()} stage; verify with LLM analysis or manual review.`
      : "No demand-timing evidence found by keyword rules — needs verification.",
    decisionChain: [],
    productOpportunities: pm.products.slice(0, 6).map((p) => ({
      productCategory: p,
      subcategory: null,
      estQuantityText: null,
      estValueBand: "UNKNOWN",
      timing: null,
      technicalRequirements: null,
      competitorBrand: null,
      conversionOpportunity: false,
      confidence: pm.confidence === "HIGH" ? "MEDIUM" : "LOW",
    })),
    opportunityEstimate: { sizeBand: "UNKNOWN", valueText: null, rationale: "Rules fallback cannot size the opportunity" },
    accountProfile: null,
    historicalRequirements: [],
    triggerEvents: [],
    engineData: null,
    routeToMarket: "UNKNOWN",
    nextAction: "Run LLM analysis or verify manually",
    overallConfidence: 0.35,
    enrichmentRecommendation: { priority: "MANUAL_REVIEW", reason: "Rules-only analysis — verify before spending credits." },
  };
}

// ----------------------------------------------------------- Orchestration

export type AnalysisOutcome = { analysis: LeadAnalysis; llmStatus: "ANALYZED" | "RULES_ONLY" | "FAILED" | "SKIPPED"; llmError?: string };

// Run the LLM analysis when gates allow; otherwise (or on failure) fall back
// to rules. Gates: LLM configured, page text present, daily budget, pre-score.
export async function analyzeLeadSource(input: AnalysisInput): Promise<AnalysisOutcome> {
  if (!isConfigured("LLM")) {
    return { analysis: analyzeWithRules(input), llmStatus: "RULES_ONLY", llmError: "LLM not configured" };
  }
  if (!input.pageText) {
    return { analysis: analyzeWithRules(input), llmStatus: "SKIPPED", llmError: "No extracted page text — LLM never runs on snippets" };
  }
  const minScore = await getSettingInt("minScoreForLlm");
  if (input.preScore < minScore) {
    return { analysis: analyzeWithRules(input), llmStatus: "SKIPPED", llmError: `Pre-score ${input.preScore} below LLM minimum ${minScore}` };
  }
  const budget = await checkDailyLimit("LLM");
  if (!budget.allowed) {
    return { analysis: analyzeWithRules(input), llmStatus: "SKIPPED", llmError: budget.reason };
  }

  const result = await llmAnalyzeStructured({
    systemPrompt: SYSTEM_PROMPT,
    userContent: buildUserContent(input),
    schema: LEAD_ANALYSIS_SCHEMA as unknown as Record<string, unknown>,
    action: "analyze_lead",
    requestSummary: `${input.engineType} | ${input.title.slice(0, 120)}`,
  });

  if (!result.ok) {
    return { analysis: analyzeWithRules(input), llmStatus: "FAILED", llmError: result.error };
  }
  return { analysis: validateAnalysis(result.data), llmStatus: "ANALYZED" };
}

// ------------------------------------------------------------- Persistence

// Recompute the denormalized evidence counters on the lead.
export async function recomputeEvidenceSummary(leadId: string) {
  const signals = await prisma.evidenceSignal.findMany({
    where: { leadId, status: { not: "DISMISSED" } },
    select: { independentSignalGroup: true, sourceTier: true },
  });
  const groups = new Set<string>();
  let singles = 0;
  for (const s of signals) {
    if (s.independentSignalGroup) groups.add(s.independentSignalGroup);
    else singles++;
  }
  await prisma.discoveredLead.update({
    where: { id: leadId },
    data: {
      evidenceCount: signals.length,
      independentSignalGroups: groups.size + singles,
      tier12SignalCount: signals.filter((s) => s.sourceTier <= 2).length,
    },
  });
}

// Persist a LeadAnalysis onto an existing lead. Idempotent: prior LLM/RULES
// rows are replaced; MANUAL rows are always kept.
export async function applyAnalysis(leadId: string, analysis: LeadAnalysis, source: "LLM" | "RULES") {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({
    where: { id: leadId },
    include: { rawResult: true },
  });
  const sourceUrl = lead.rawResult?.url ?? (lead.sourceUrls ? (JSON.parse(lead.sourceUrls)[0] as string) : null);
  const sourceDomain = sourceUrl ? normalizeDomain(sourceUrl) : null;
  const tierInfo = sourceTierForUrl(sourceUrl);

  const nonManual = { leadId, extractedBy: { not: "MANUAL" } };
  await prisma.$transaction([
    prisma.evidenceSignal.deleteMany({ where: nonManual }),
    prisma.decisionChainMember.deleteMany({ where: nonManual }),
    prisma.productOpportunity.deleteMany({ where: nonManual }),
    prisma.historicalRequirement.deleteMany({ where: nonManual }),
    prisma.triggerEvent.deleteMany({ where: { leadId } }),
  ]);

  await prisma.evidenceSignal.createMany({
    data: analysis.evidenceSignals.map((s) => ({
      leadId,
      signalType: s.signalType,
      title: s.title,
      description: s.description,
      sourceUrl,
      sourceDomain,
      sourceDate: s.sourceDateText,
      sourceTier: tierInfo.tier,
      reliabilityScore: Math.round(tierInfo.baseReliability * (0.5 + s.confidence / 2)),
      whatItProves: s.whatItProves,
      productRelevance: s.productRelevance,
      stageRelevance: s.stageRelevance,
      timingRelevance: s.timingRelevance,
      companyRelevance: s.companyRelevance,
      confidence: s.confidence,
      independentSignalGroup: s.independentGroupKey ?? sourceDomain,
      extractedBy: source,
    })),
  });

  await prisma.decisionChainMember.createMany({
    data: analysis.decisionChain.map((m) => ({
      leadId,
      role: m.role,
      orgName: m.orgName,
      personName: m.personName,
      title: m.title,
      influence: m.influence,
      identified: m.identified,
      extractedBy: source,
    })),
  });

  await prisma.productOpportunity.createMany({
    data: analysis.productOpportunities.map((o) => ({
      leadId,
      productCategory: o.productCategory,
      subcategory: o.subcategory,
      estQuantityText: o.estQuantityText,
      estValueBand: o.estValueBand,
      timing: o.timing,
      technicalRequirements: o.technicalRequirements,
      catalogueName: CATALOGUE_BY_PRODUCT[o.productCategory] ?? null,
      competitorBrand: o.competitorBrand,
      conversionOpportunity: o.conversionOpportunity,
      extractedBy: source,
      confidence: o.confidence,
    })),
  });

  await prisma.historicalRequirement.createMany({
    data: analysis.historicalRequirements.map((h) => ({
      leadId,
      description: h.description,
      productCategory: h.productCategory,
      sourceUrl,
      sourceDate: h.sourceDateText,
      isRecurring: h.isRecurring,
      extractedBy: source,
    })),
  });

  const primaryEngine = analysis.engineClassification.confidence >= 0.6 && isLeadEngineType(analysis.engineClassification.primary)
    ? analysis.engineClassification.primary
    : lead.engineType;

  await prisma.triggerEvent.createMany({
    data: analysis.triggerEvents.map((t) => ({
      leadId,
      companyId: lead.companyId,
      engineType: primaryEngine,
      triggerType: t.triggerType,
      title: t.title,
      sourceUrl,
      eventDate: t.eventDateText,
    })),
  });

  // Pilot opportunities: product engines win through trials/samples/demos.
  // Propose one automatically when a strategic-product opportunity is confirmed.
  const PILOT_ENGINES: Record<string, string> = {
    HYDROPONICS: "NFT channel pilot + sample kit",
    PLANT_GUARD: "Plant-guard trial quantity (500–1,000 units)",
    SUCTION_HOSE: "Trial order — one size-mix bundle",
    TANKS: "Sample tank + dealer scheme pitch",
    SIPHONIC_DRAINAGE: "Technical presentation + demo design for one roof",
    PVCO: "Technical presentation + trial specification section",
  };
  const pilotType = PILOT_ENGINES[primaryEngine];
  if (pilotType) {
    const config = engineConfig(primaryEngine);
    const strategicConfirmed = analysis.productOpportunities.some(
      (o) => config.strategicProducts.includes(o.productCategory) && o.confidence !== "LOW"
    );
    const existing = await prisma.pilotOpportunity.count({ where: { leadId } });
    if (strategicConfirmed && existing === 0) {
      await prisma.pilotOpportunity.create({
        data: {
          leadId,
          engineType: primaryEngine,
          pilotType,
          description: `Auto-proposed from ${source} analysis: strategic product fit confirmed (${analysis.productOpportunities
            .filter((o) => config.strategicProducts.includes(o.productCategory))
            .map((o) => o.productCategory)
            .join(", ")})`,
        },
      });
    }
  }

  if (analysis.accountProfile) {
    await prisma.accountDemandProfile.upsert({
      where: { leadId },
      update: {
        accountType: analysis.accountProfile.accountType,
        demandFrequency: analysis.accountProfile.demandFrequency,
        productBreadth: JSON.stringify(analysis.accountProfile.productBreadth),
        repeatPotential: analysis.accountProfile.repeatPotential,
        rationale: analysis.accountProfile.rationale,
      },
      create: {
        leadId,
        accountType: analysis.accountProfile.accountType,
        demandFrequency: analysis.accountProfile.demandFrequency,
        productBreadth: JSON.stringify(analysis.accountProfile.productBreadth),
        repeatPotential: analysis.accountProfile.repeatPotential,
        rationale: analysis.accountProfile.rationale,
      },
    });
  }

  if (analysis.projectStage.stage !== lead.projectStage) {
    await prisma.projectStageHistory.create({
      data: {
        leadId,
        stage: analysis.projectStage.stage,
        previousStage: lead.projectStage,
        source,
        confidence: analysis.projectStage.confidence,
        note: analysis.projectStage.rationale.slice(0, 500),
      },
    });
  }

  const engineTypes = Array.from(new Set([primaryEngine, ...analysis.engineClassification.secondary]));
  const productFit = Array.from(new Set(analysis.productOpportunities.map((o) => o.productCategory)));
  const catalogues = Array.from(new Set(analysis.productOpportunities.map((o) => CATALOGUE_BY_PRODUCT[o.productCategory]).filter(Boolean))).slice(0, 3);

  await prisma.discoveredLead.update({
    where: { id: leadId },
    data: {
      engineType: primaryEngine,
      engineTypes: JSON.stringify(engineTypes),
      engineData: analysis.engineData ? JSON.stringify(analysis.engineData) : lead.engineData,
      projectStage: analysis.projectStage.stage,
      stageConfidence: analysis.projectStage.confidence,
      procurementWindow: analysis.procurementWindow.window,
      windowConfidence: analysis.procurementWindow.confidence,
      windowStartEstimate: analysis.procurementWindow.startEstimate,
      windowEndEstimate: analysis.procurementWindow.endEstimate,
      windowRationale: analysis.procurementWindow.rationale.slice(0, 500),
      whyNow: analysis.whyNow,
      routeToMarket: analysis.routeToMarket,
      overallConfidence: analysis.overallConfidence,
      opportunitySizeBand: analysis.opportunityEstimate.sizeBand,
      opportunityValueText: analysis.opportunityEstimate.valueText,
      opportunityRationale: analysis.opportunityEstimate.rationale,
      buyerType: analysis.companyProfile.buyerType ?? lead.buyerType,
      productFit: JSON.stringify(productFit),
      suggestedCatalogues: JSON.stringify(catalogues),
    },
  });

  await recomputeEvidenceSummary(leadId);
}
