// LLM inference domain layer: one structured-output call per lead produces a
// full LeadAnalysis document (evidence signals, stage, window, decision chain,
// product opportunities, why-now, estimates). The LLM asserts facts; this file
// validates them against constants, persists them as typed rows, and provides
// a deterministic rules fallback so the pipeline works without an API key.

import { prisma } from "@/lib/prisma";
import { getSettingInt, getSettingBool } from "@/lib/settings";
import { isConfigured, isMocked } from "@/lib/env";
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
  QUERY_VARIANT_CLASSES,
  RELEVANCE_LEVELS,
  CATALOGUE_BY_PRODUCT,
  STAGE_KEYWORD_RULES,
  STAGE_TO_WINDOW,
  type LeadEngineType,
  type ProjectStage,
  type ProcurementWindow,
  type RouteToMarket,
  type EnrichmentPriority,
} from "@/lib/constants";
import { engineConfig, isLeadEngineType } from "@/lib/engines";
import { llmAnalyzeStructured } from "./llm";
import {
  checkDailyLimit,
  checkPrequalLimit,
  checkQueryGenLimit,
  checkLeadReviewLimit,
  PREQUAL_ACTION,
  QUERY_GEN_ACTION,
  TRIANGULATION_ACTION,
  EXPORT_REVIEW_ACTION,
  FINAL_AUDIT_ACTION,
  EVENT_MATCH_ACTION,
  AUX_LLM_ACTIONS,
} from "./creditControl";
import { matchProducts } from "./productMatching";
import { normalizeDomain } from "./deduplication";
import { toEvidenceCreateInput, PRESERVED_EVIDENCE_ORIGINS, type AssertedEvidence, type EvidenceSourceContext } from "./evidenceMapper";
import type { OpportunityFingerprint } from "./opportunityFingerprint";
import type { SemanticEventVerdict } from "./officialSourceMatch";
import { mockPrequalify, mockQueryVariants, mockTriangulation, mockExportReview, mockFinalAudit, mockEventMatch } from "./mocks";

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
  factOrInference: string; // FACT (explicitly stated in source) | INFERENCE (deduced)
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
// Nullable enum. Anthropic structured-output rejects the `type: ["string","null"]`
// + `enum` form ("Enum value X does not match declared type"); the anyOf form is
// accepted. (Only used in LEAD_ANALYSIS_SCHEMA, which is sent as prompt
// documentation rather than a grammar, but kept correct for clarity.)
const enN = (values: readonly string[]) => ({ anyOf: [{ type: "string", enum: [...values] }, { type: "null" }] });
const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
// NB: Anthropic structured-output also rejects `maxItems` on arrays (400
// invalid_request_error, same class as minimum/maximum on numbers). The per-array
// caps are enforced at runtime instead — validateAnalysis / validatePrequal slice
// every list to its cap. The cap arg is kept for call-site documentation only.
const arr = (items: unknown, cap: number) => {
  void cap; // documented per-array cap; enforced at runtime by the validators, not the schema
  return { type: "array", items };
};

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
      factOrInference: en(["FACT", "INFERENCE"]),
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
- For any text field that does not apply or is unknown, return an empty string "" — never invent a value just to fill it.
- evidenceSignals sharing the same underlying event or announcement must share the same independentGroupKey. Signals from this single source usually share one group key unless the page itself cites clearly separate events.
- factOrInference: mark a signal FACT only when the claim is explicitly stated in the source text; mark it INFERENCE when you deduced it from context. When in doubt, use INFERENCE.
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
      factOrInference: inList(s.factOrInference, ["FACT", "INFERENCE"]) ? s.factOrInference : "INFERENCE",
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
      factOrInference: "INFERENCE",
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
      factOrInference: "INFERENCE",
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
      factOrInference: "INFERENCE",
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
  // Daily budget gates real spend only — mock calls cost nothing and are never
  // counted, so they must not be blocked by the cap either.
  if (!isMocked("LLM")) {
    const budget = await checkDailyLimit("LLM", { excludeActions: AUX_LLM_ACTIONS });
    if (!budget.allowed) {
      return { analysis: analyzeWithRules(input), llmStatus: "SKIPPED", llmError: budget.reason };
    }
  }

  // The lead-analysis schema is too large to compile into a structured-output
  // grammar, so this call runs in non-strict mode: the schema (with its enum
  // values) is documented in the prompt and the JSON response is validated by
  // validateAnalysis. The smaller prequal/query-gen/review calls stay strict.
  const result = await llmAnalyzeStructured({
    systemPrompt: SYSTEM_PROMPT,
    userContent: `${buildUserContent(input)}\n\n## Required output\nReturn ONLY a single JSON object — no prose, no markdown fence — conforming exactly to this JSON Schema. Use the listed enum values verbatim; use "" for text fields that do not apply and [] for empty arrays.\n${JSON.stringify(LEAD_ANALYSIS_SCHEMA)}`,
    schema: LEAD_ANALYSIS_SCHEMA as unknown as Record<string, unknown>,
    action: "analyze_lead",
    requestSummary: `${input.engineType} | ${input.title.slice(0, 120)}`,
    strict: false,
  });

  if (!result.ok) {
    return { analysis: analyzeWithRules(input), llmStatus: "FAILED", llmError: result.error };
  }
  return { analysis: validateAnalysis(result.data), llmStatus: "ANALYZED" };
}

// =====================================================================
// LLM prequalification prefilter (SEARCH_RESULT_PREFILTER)
// A cheap Claude call on a Tavily result's title+snippet (NO page body) that
// decides buyer-vs-seller / demand-vs-mention BEFORE any Firecrawl credit is
// spent. It only ever *removes* false positives the free keyword prequal let
// through (competitor/manufacturer pages, directory listicles, keyword-soup
// hits); it never rescues a keyword-rejected result. Its own daily budget keeps
// it from starving the deep analyze call. Falls back to keyword-only prequal
// when disabled, unconfigured, over budget, or on error.
// =====================================================================

export interface PrequalInput {
  engineType: string;
  leadType: string;
  geography: string;
  title: string;
  snippet: string | null;
  url: string;
}

/** Who is buying. A commercial posture — deliberately NOT where public-sector
 *  status is recorded, because being public-sector says nothing about whether
 *  there is a purchase to win. */
export const PREQUAL_ROLES = ["BUYER", "SELLER", "DIRECTORY", "UNCLEAR"] as const;

/** Who published/issues the opportunity. Independent of `role`: a PHED division
 *  floating an NIT for uPVC pipe is issuerType GOVERNMENT and role BUYER. */
export const PREQUAL_ISSUER_TYPES = ["PRIVATE", "GOVERNMENT", "PSU", "AGGREGATOR", "UNKNOWN"] as const;

/** How Ori-Plast could actually reach the purchase. */
export const PREQUAL_ROUTES = [
  "DIRECT_BID",
  "VENDOR_REGISTRATION",
  "VIA_CONTRACTOR",
  "CONSULTANT_SPEC",
  "CHANNEL",
  "NONE",
  "UNKNOWN",
] as const;

export interface PrequalVerdict {
  relevant: boolean;
  role: (typeof PREQUAL_ROLES)[number];
  issuerType: (typeof PREQUAL_ISSUER_TYPES)[number];
  addressableRoute: (typeof PREQUAL_ROUTES)[number];
  entityType: string;
  companyName: string | null;
  likelyProducts: string[];
  signalTypes: string[];
  preScore: number; // 0..100 — confidence this is a real current buying opportunity
  sourceTier: number; // 1..4
  firecrawlRecommended: boolean;
  reason: string;
  rejectionReason: string | null;
}

export const PREQUAL_SCHEMA = obj({
  relevant: bool,
  role: en([...PREQUAL_ROLES]),
  issuerType: en([...PREQUAL_ISSUER_TYPES]),
  addressableRoute: en([...PREQUAL_ROUTES]),
  entityType: en(["PROJECT", "COMPANY", "DISTRIBUTOR", "CONTRACTOR", "GOVERNMENT_BODY", "OTHER"]),
  companyName: strN,
  likelyProducts: arr(str, 8),
  signalTypes: arr(en(SIGNAL_TYPES), 6),
  preScore: num01,
  sourceTier: num01,
  firecrawlRecommended: bool,
  reason: str,
  rejectionReason: strN,
});

const PREQUAL_SYSTEM = `You are a lead-qualification prefilter for Ori-Plast Limited, an Indian MANUFACTURER of PVC/uPVC/CPVC/HDPE pipes and fittings, PVCO pressure pipes, SWR drainage, water tanks, suction/garden hose, sprinkler and borewell pipes, NFT hydroponic channels, plant/sapling guards, siphonic roof drainage and PTMT/CP bath fittings. Ori-Plast SELLS these products; it is hunting for BUYERS.

You see only a search-result title, URL and snippet — no page body. Decide whether this result is worth spending a page-extraction credit on. Hard rules:
- The ideal lead is a BUYER: a project, developer, builder, contractor, EPC/MEP consultant, distributor/importer/dealer/stockist, or institution that will BUY or STOCK these products. A distributor/dealer/importer that RESELLS pipes is a BUYER (relevant), not a seller.
- A company that MANUFACTURES or exports the same pipes/fittings is a SELLER / COMPETITOR — set role=SELLER, relevant=false. Phrases like "we manufacture", "our manufacturing facility", "manufacturer & exporter", "leading manufacturer" signal a competitor.
- Directory listicles ("top 10 manufacturers"), marketplace category pages and "manufacturer & supplier" aggregators are role=DIRECTORY, relevant=false — unless the snippet names a specific buyer with a concrete demand signal.
- A keyword mention of a product is NOT demand. Set relevant=true only when there is BOTH a plausible buyer identity AND a reason to expect a purchase: a live project, expansion, tender, new branch/warehouse, hiring, import activity, replacement, or recurring restocking.
- WHO the buyer is and WHETHER there is business are two separate questions. Record the buyer's sector in issuerType (GOVERNMENT, PSU, PRIVATE, AGGREGATOR) and judge relevance on the purchase alone.
- A government, PSU, PHED, water board, municipal, JJM/AMRUT, railway or infrastructure-authority buyer is a PRIME Ori-Plast customer, not a disqualification. Set role=BUYER, issuerType=GOVERNMENT (or PSU) and relevant=true whenever the scope covers pipes, fittings, tanks, drainage or water systems. Never set relevant=false merely because the buyer is public-sector or because no private contractor is named yet.
- addressableRoute records how Ori-Plast reaches the purchase: DIRECT_BID (bid the tender), VENDOR_REGISTRATION (enlist as an approved make first), VIA_CONTRACTOR (the package is the awarded EPC's to source), CONSULTANT_SPEC (get specified before the BOQ freezes), CHANNEL (through a dealer/distributor), NONE (no route exists), UNKNOWN (cannot tell yet). Not knowing the contractor yet is UNKNOWN or VENDOR_REGISTRATION, never NONE.
- Set relevant=false only for: product/scope irrelevant to Ori-Plast; the opportunity is expired or cancelled with no extension or rebid; Ori-Plast is ineligible and no indirect route exists; there is no real evidence of a purchase; or the page is a generic search/category listing rather than a specific opportunity.
- firecrawlRecommended=true only when relevant is true AND extracting the page is likely to yield real evidence or contacts. Be conservative: this spends a credit.
- preScore is 0-100 (your confidence this is a real, current buying opportunity). sourceTier is 1-4: 1=official project/owner/government/tender, 2=contractor/consultant/company announcement, 3=reputable business or trade media, 4=directory/aggregator/marketplace/unverified.
- When unsure, prefer relevant=false with a clear rejectionReason. Never invent facts. Give rejectionReason when relevant=false; use null otherwise.`;

function buildPrequalUserContent(input: PrequalInput): string {
  const config = engineConfig(input.engineType);
  return [
    `## Campaign context`,
    `Lead engine: ${config.type} — ${config.label}`,
    `Engine briefing: ${config.briefing}`,
    `Lead type: ${input.leadType}. Target geography: ${input.geography}.`,
    ``,
    `## Search result (title + snippet only — no page body)`,
    `Title: ${input.title}`,
    `URL: ${input.url}`,
    `Snippet: ${input.snippet ?? "(none)"}`,
  ].join("\n");
}

export function validatePrequal(raw: unknown): PrequalVerdict {
  const r = (raw ?? {}) as Record<string, unknown>;
  const clampInt = (n: unknown, min: number, max: number, fb: number) => {
    const v = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : fb;
    return Math.max(min, Math.min(max, v));
  };
  // A model (or a stored verdict) that still answers with the old GOVERNMENT
  // role is saying "public-sector buyer", which is exactly what issuerType is
  // for. Translate rather than coerce to UNCLEAR: dropping it to UNCLEAR would
  // reintroduce the deletion this change exists to stop.
  const legacyGovernment = r.role === "GOVERNMENT";
  const role = legacyGovernment ? "BUYER" : inList(r.role, [...PREQUAL_ROLES]) ? (r.role as PrequalVerdict["role"]) : "UNCLEAR";
  const issuerType = inList(r.issuerType, [...PREQUAL_ISSUER_TYPES])
    ? (r.issuerType as PrequalVerdict["issuerType"])
    : legacyGovernment || r.entityType === "GOVERNMENT_BODY"
      ? "GOVERNMENT"
      : "UNKNOWN";

  return {
    relevant: r.relevant === true,
    role,
    issuerType,
    addressableRoute: inList(r.addressableRoute, [...PREQUAL_ROUTES]) ? (r.addressableRoute as PrequalVerdict["addressableRoute"]) : "UNKNOWN",
    entityType: optStr(r.entityType, 40) ?? "OTHER",
    companyName: optStr(r.companyName, 160),
    likelyProducts: (Array.isArray(r.likelyProducts) ? r.likelyProducts : [])
      .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
      .map((p) => p.trim().slice(0, 80))
      .slice(0, 8),
    signalTypes: (Array.isArray(r.signalTypes) ? r.signalTypes : []).filter((s): s is string => inList(s, SIGNAL_TYPES)).slice(0, 6),
    preScore: clampInt(r.preScore, 0, 100, 0),
    sourceTier: clampInt(r.sourceTier, 1, 4, 4),
    firecrawlRecommended: r.firecrawlRecommended === true,
    reason: optStr(r.reason, 400) ?? "",
    rejectionReason: optStr(r.rejectionReason, 400),
  };
}

// ------------------------------------------------- Event-identity comparison

const EVENT_MATCH_SYSTEM = `You compare two records of a possible PROCUREMENT EVENT (a tender, RFQ, package or award) and decide whether they describe the SAME event.

You are not judging quality, relevance or whether the event is a good lead. Only identity.

Rules:
- The same event means the same procurement action by the same buyer for the same scope. A different package, a different year's tender by the same department, or a different district's scheme is a DIFFERENT event.
- Two records may use completely different wording for one event. Wording alone proves nothing either way.
- A shared authority name is NOT sufficient: one department floats dozens of unrelated tenders.
- If the records disagree on reference number, buyer, location or dates, they are different events.
- When the evidence does not settle it, answer sameEvent=false. A missed match costs a search; a wrong match attaches the wrong tender to a lead.
- confidence is 0-1: how certain you are of the answer you gave.`;

const EVENT_MATCH_SCHEMA = obj({ sameEvent: bool, confidence: num01, reason: str });

function describeEvent(label: string, fp: {
  issuer: string | null; title: string | null; referenceRaw: string | null;
  geography: string | null; products: string[]; publishedDate: string | null;
  closingDate: string | null; valueText: string | null;
}): string {
  return [
    `## ${label}`,
    `Issuer/buyer: ${fp.issuer ?? "(unknown)"}`,
    `Title: ${fp.title ?? "(unknown)"}`,
    `Reference: ${fp.referenceRaw ?? "(none stated)"}`,
    `Location: ${fp.geography ?? "(unknown)"}`,
    `Products/materials: ${fp.products.join(", ") || "(unknown)"}`,
    `Published: ${fp.publishedDate ?? "(unknown)"}`,
    `Closing/deadline: ${fp.closingDate ?? "(unknown)"}`,
    `Value: ${fp.valueText ?? "(unknown)"}`,
  ].join("\n");
}

/**
 * Ask Claude whether two records describe the same procurement event.
 *
 * Used only as a tie-break: the deterministic matcher decides on its own
 * whenever a reference number or two agreeing attributes are available, and a
 * CONFLICT is never sent here. Returns null when disabled, unconfigured, over
 * budget or malformed — which leaves the candidate unmatched, the safe answer.
 */
export async function compareEventIdentity(
  event: OpportunityFingerprint,
  candidate: OpportunityFingerprint
): Promise<SemanticEventVerdict | null> {
  if (!(await getSettingBool("llmLeadReviewEnabled"))) return null;
  if (!isConfigured("LLM")) return null;
  const budget = await checkLeadReviewLimit();
  if (!budget.allowed) return null;

  const userContent = [describeEvent("Record A (the lead)", event), "", describeEvent("Record B (official candidate)", candidate)].join("\n");
  const result = await llmAnalyzeStructured({
    systemPrompt: EVENT_MATCH_SYSTEM,
    userContent,
    schema: EVENT_MATCH_SCHEMA as unknown as Record<string, unknown>,
    action: EVENT_MATCH_ACTION,
    requestSummary: `event match | ${(event.title ?? "").slice(0, 60)} vs ${(candidate.title ?? "").slice(0, 60)}`,
    maxTokens: 384,
    mock: () => mockEventMatch(userContent),
  });
  if (!result.ok) return null;

  const r = (result.data ?? {}) as Record<string, unknown>;
  const confidence = typeof r.confidence === "number" && Number.isFinite(r.confidence) ? Math.max(0, Math.min(1, r.confidence)) : 0;
  return {
    sameEvent: r.sameEvent === true,
    confidence,
    reason: optStr(r.reason, 400) ?? "",
  };
}

export type PrequalOutcome =
  | { verdict: PrequalVerdict; status: "LLM" }
  | { verdict: null; status: "DISABLED" | "SKIPPED" | "FAILED"; reason: string };

// Run the LLM prefilter when gates allow. Returns verdict=null (with a reason)
// whenever it should be skipped, so the caller keeps the keyword prequal result.
export async function prequalifyResultLLM(input: PrequalInput): Promise<PrequalOutcome> {
  if (!(await getSettingBool("llmPrequalEnabled"))) {
    return { verdict: null, status: "DISABLED", reason: "LLM prequalification disabled (llmPrequalEnabled=false)." };
  }
  if (!isConfigured("LLM")) {
    return { verdict: null, status: "SKIPPED", reason: "LLM not configured — keyword prequalification only." };
  }
  const budget = await checkPrequalLimit();
  if (!budget.allowed) {
    return { verdict: null, status: "SKIPPED", reason: budget.reason };
  }
  const userContent = buildPrequalUserContent(input);
  const result = await llmAnalyzeStructured({
    systemPrompt: PREQUAL_SYSTEM,
    userContent,
    schema: PREQUAL_SCHEMA as unknown as Record<string, unknown>,
    action: PREQUAL_ACTION,
    requestSummary: `prequal ${input.engineType} | ${input.title.slice(0, 100)}`,
    maxTokens: 512,
    mock: () => mockPrequalify(userContent),
  });
  if (!result.ok) {
    return { verdict: null, status: "FAILED", reason: result.error };
  }
  return { verdict: validatePrequal(result.data), status: "LLM" };
}

// =====================================================================
// LLM query generation (QUERY_VARIANT_GENERATOR)
// Authors one demand/why-now search query per (variant class × geography) for a
// campaign, replacing the static keyword-soup templates that surface competitors
// and directory listicles. Returns null (caller keeps the engine templates) when
// disabled, unconfigured, over budget, or on error. Its own daily budget keeps
// it from starving the deep analyze call.
// =====================================================================

export interface QueryGenInput {
  engineType: string;
  leadType: string;
  geographies: string[];
  variantClasses: string[]; // the classes to author a query for
  productCategory: string;
}

export interface GeneratedQuery {
  variantClass: string;
  geography: string;
  query: string;
}

export const QUERY_GEN_SCHEMA = obj({
  variants: arr(
    obj({
      variantClass: en(QUERY_VARIANT_CLASSES),
      geography: str,
      query: str,
    }),
    60
  ),
});

const QUERY_GEN_SYSTEM = `You write web-search queries that find BUYERS of Ori-Plast products (an Indian manufacturer of PVC/uPVC/CPVC/HDPE pipes and fittings, PVCO pressure pipes, SWR drainage, tanks, hose, sprinkler/borewell pipes, hydroponic channels, plant guards, siphonic roof drainage and bath fittings).

You are given a lead engine, its briefing, a set of target geographies and a set of query "variant classes" (each is a kind of demand signal). Produce ONE strong search query for each (variant class × geography) pair. Hard rules:
- Target a DEMAND / WHY-NOW signal — a live project, tender, new warehouse/branch, hiring, expansion, brand-switch opening, import activity, replacement or recurring restocking — NOT generic product nouns. Product-keyword-soup queries ("PVC CPVC pipes supplier") return competitors and directory listicles, which are useless.
- Bias each query toward the intent of its variant class (e.g. HIRING → a buyer hiring a procurement/import manager; ANNOUNCEMENT → a newly announced project; DISTRIBUTOR_BRANDS → a distributor that carries specific competitor brands).
- Include the geography and, where natural, the current year token {year} (kept literally — it is substituted at run time). Do NOT invent a specific year.
- Avoid words that surface sellers ("manufacturer", "we manufacture", "exporter") unless the class specifically targets brand/competitor listings.
- Return exactly one query per requested (variantClass, geography) pair, echoing the geography string verbatim as given.`;

function buildQueryGenUserContent(input: QueryGenInput): string {
  const config = engineConfig(input.engineType);
  const classLines = input.variantClasses.map((c) => `- ${c}`).join("\n");
  return [
    `## Lead engine`,
    `${config.type} — ${config.label} (${input.leadType})`,
    `Briefing: ${config.briefing}`,
    `Primary product category: ${input.productCategory}`,
    ``,
    `## Target geographies`,
    input.geographies.map((g) => `- ${g}`).join("\n"),
    ``,
    `## Variant classes (produce one query per class × geography)`,
    classLines,
  ].join("\n");
}

export function validateQueryGen(raw: unknown, input: QueryGenInput): GeneratedQuery[] {
  const r = (raw ?? {}) as Record<string, unknown>;
  const geoSet = new Set(input.geographies);
  const classSet = new Set(input.variantClasses);
  const seen = new Set<string>();
  const out: GeneratedQuery[] = [];
  for (const item of Array.isArray(r.variants) ? r.variants : []) {
    const v = item as Record<string, unknown>;
    const variantClass = inList(v.variantClass, QUERY_VARIANT_CLASSES) && classSet.has(v.variantClass) ? (v.variantClass as string) : null;
    const geography = typeof v.geography === "string" && geoSet.has(v.geography) ? v.geography : null;
    const query = optStr(v.query, 300);
    if (!variantClass || !geography || !query) continue;
    const key = `${variantClass}|${geography}`;
    if (seen.has(key)) continue; // one query per (class, geography)
    seen.add(key);
    out.push({ variantClass, geography, query });
  }
  return out;
}

// Run the generator when gates allow; returns null so the caller falls back to
// deterministic engine templates.
export async function generateQueryVariantsLLM(input: QueryGenInput): Promise<GeneratedQuery[] | null> {
  if (!(await getSettingBool("llmQueryGenEnabled"))) return null;
  if (!isConfigured("LLM")) return null;
  if (input.variantClasses.length === 0 || input.geographies.length === 0) return null;
  const budget = await checkQueryGenLimit();
  if (!budget.allowed) return null;

  const result = await llmAnalyzeStructured({
    systemPrompt: QUERY_GEN_SYSTEM,
    userContent: buildQueryGenUserContent(input),
    schema: QUERY_GEN_SCHEMA as unknown as Record<string, unknown>,
    action: QUERY_GEN_ACTION,
    requestSummary: `querygen ${input.engineType} | ${input.geographies.join(",")}`,
    maxTokens: 2048,
    mock: () => mockQueryVariants(input),
  });
  if (!result.ok) return null;
  const variants = validateQueryGen(result.data, input);
  return variants.length ? variants : null;
}

// =====================================================================
// Lead-review passes (Phase 3): targeted LLM follow-ups run at conversion, on
// the already-produced analysis, that verify evidence quality before a lead is
// banded. They can (a) correct evidence independence so the Hot-gates see the
// truth, and (b) veto a Hot band or reject the lead outright.
//   1. SOURCE_TRIANGULATION_REVIEW — are the signals truly independent and about
//      one consistent company/project? Re-groups / prunes redundant signals.
//   2. EXPORT_DISTRIBUTOR_REVIEW (export only) — buyer vs seller + the spec's
//      "at least 2 of 9" distributor-evidence test.
//   3. FINAL_LEAD_QUALITY_AUDIT — a last PASS / DEMOTE / REJECT verdict.
// All share one daily budget; each degrades to a no-op when disabled / over
// budget / on error, so banding always falls back to the rules + Hot-gates.
// =====================================================================

export interface LeadReviewContext {
  engineType: string;
  leadType: string;
  companyName: string;
  geography: string;
  sourceUrl: string | null;
}

export interface LeadReviewOutcome {
  analysis: LeadAnalysis; // evidence signals possibly re-grouped / pruned
  reject: boolean; // force the lead to REJECTED
  demote: boolean; // cap the band below Hot
  reasons: string[]; // human-readable review notes (stored on the lead)
  ranLLM: boolean;
}

const TRIANGULATION_SCHEMA = obj({
  identityConsistent: bool,
  rationale: str,
  signals: arr(obj({ index: num01, keep: bool, independentGroupKey: strN }), 12),
});

const EXPORT_REVIEW_SCHEMA = obj({
  isBuyer: bool,
  distinctEvidenceCount: num01,
  evidenceTypes: arr(str, 9),
  verdict: en(["PASS", "DEMOTE", "REJECT"]),
  reason: str,
});

const FINAL_AUDIT_SCHEMA = obj({
  decision: en(["PASS", "DEMOTE", "REJECT"]),
  reason: str,
});

const TRIANGULATION_SYSTEM = `You audit the evidence behind a potential Ori-Plast lead for TRIANGULATION quality. You are given a company/project identity and a numbered list of evidence signals already extracted from ONE source. Decide:
- identityConsistent: do all signals plausibly refer to the SAME company/project (not a mix of unrelated entities, and not a contractor conflated with its client)?
- For each signal (by its index): keep=false if it is redundant with another signal (same underlying fact/event) or does not actually evidence demand; otherwise keep=true. Assign an independentGroupKey so that signals proving the SAME underlying event share one key, and genuinely independent facts get distinct keys. Two signals from the same announcement are NOT independent.
Never invent signals. Only reference the indices given. Be strict: most single-source signals are NOT independent of each other.`;

const EXPORT_REVIEW_SYSTEM = `You review an OVERSEAS export lead for Ori-Plast (an Indian pipe/fittings manufacturer seeking foreign BUYERS: importers, distributors, dealers, project suppliers). Given the company profile, products and evidence, decide:
- isBuyer: true if this is a buyer/distributor/importer/dealer/project supplier; false if it is a competitor/manufacturer of the same goods.
- distinctEvidenceCount + evidenceTypes: how many of these NINE distributor-strength evidence types are actually present — relevant products sold, relevant brands carried, importer/distributor language, warehouse/branch network, relevant project portfolio, direct import evidence, recent business activity, a clear product gap Ori-Plast can fill, a procurement contact.
- verdict: REJECT if not a buyer (a competitor/seller); DEMOTE if a buyer but fewer than 2 distinct evidence types (too thin to be a strong export lead); otherwise PASS.
Never invent evidence. Base evidenceTypes only on what is stated.`;

const FINAL_AUDIT_SYSTEM = `You are the FINAL quality gate before an Ori-Plast lead is scored and shown to sales. Given a compact lead summary, return one verdict:
- REJECT: no real requirement, wrong product fit, unidentifiable company, stale/old project, government-only with no private route, or a competitor/seller rather than a buyer.
- DEMOTE: a plausible lead but the demand/timing is weak, speculative, or unverified — it must not be presented as a Hot opportunity.
- PASS: a genuine, current, product-relevant buying opportunity.
Be conservative: when the evidence does not clearly support current demand, DEMOTE rather than PASS. Never invent facts. Give a one-sentence reason.`;

function numberedSignals(analysis: LeadAnalysis): string {
  return analysis.evidenceSignals.map((s, i) => `[${i}] (${s.signalType}) ${s.title}${s.whatItProves ? ` — proves: ${s.whatItProves}` : ""}`).join("\n") || "(no evidence signals)";
}

async function runTriangulation(analysis: LeadAnalysis, ctx: LeadReviewContext): Promise<{ analysis: LeadAnalysis; demote: boolean; reasons: string[] } | null> {
  if (analysis.evidenceSignals.length === 0) return null;
  if (!(await checkLeadReviewLimit()).allowed) return null;
  const userContent = [
    `Company/project: ${ctx.companyName}`,
    `Lead engine: ${ctx.engineType} (${ctx.leadType}). Geography: ${ctx.geography}. Source: ${ctx.sourceUrl ?? "n/a"}`,
    ``,
    `Evidence signals:`,
    numberedSignals(analysis),
  ].join("\n");
  const result = await llmAnalyzeStructured({
    systemPrompt: TRIANGULATION_SYSTEM,
    userContent,
    schema: TRIANGULATION_SCHEMA as unknown as Record<string, unknown>,
    action: TRIANGULATION_ACTION,
    requestSummary: `triangulation ${ctx.companyName.slice(0, 80)}`,
    maxTokens: 1024,
    mock: () => mockTriangulation(analysis.evidenceSignals.length),
  });
  if (!result.ok) return null;
  const r = (result.data ?? {}) as Record<string, unknown>;
  const perIndex = new Map<number, { keep: boolean; group: string | null }>();
  for (const item of Array.isArray(r.signals) ? r.signals : []) {
    const v = item as Record<string, unknown>;
    const idx = typeof v.index === "number" ? Math.round(v.index) : -1;
    if (idx < 0 || idx >= analysis.evidenceSignals.length) continue;
    perIndex.set(idx, { keep: v.keep !== false, group: optStr(v.independentGroupKey, 120) });
  }
  const kept: AnalysisEvidenceSignal[] = [];
  analysis.evidenceSignals.forEach((s, i) => {
    const verdict = perIndex.get(i);
    if (verdict && !verdict.keep) return; // pruned as redundant / non-evidential
    kept.push(verdict?.group ? { ...s, independentGroupKey: verdict.group } : s);
  });
  const reasons: string[] = [];
  const prunedCount = analysis.evidenceSignals.length - kept.length;
  if (prunedCount > 0) reasons.push(`Triangulation pruned ${prunedCount} redundant/non-evidential signal(s).`);
  const identityConsistent = r.identityConsistent !== false;
  if (!identityConsistent) reasons.push(`Triangulation flagged inconsistent company/project identity: ${optStr(r.rationale, 200) ?? "mixed entities"}`);
  return { analysis: { ...analysis, evidenceSignals: kept }, demote: !identityConsistent, reasons };
}

async function runExportReview(analysis: LeadAnalysis, ctx: LeadReviewContext): Promise<{ reject: boolean; demote: boolean; reasons: string[] } | null> {
  if (!(await checkLeadReviewLimit()).allowed) return null;
  const userContent = [
    `Company: ${ctx.companyName}. Country/geography: ${ctx.geography}.`,
    `Buyer type: ${analysis.companyProfile.buyerType ?? "unknown"}`,
    `Products indicated: ${analysis.productOpportunities.map((o) => o.productCategory).join(", ") || "none"}`,
    `Why-now: ${analysis.whyNow}`,
    ``,
    `Evidence signals:`,
    numberedSignals(analysis),
  ].join("\n");
  const result = await llmAnalyzeStructured({
    systemPrompt: EXPORT_REVIEW_SYSTEM,
    userContent,
    schema: EXPORT_REVIEW_SCHEMA as unknown as Record<string, unknown>,
    action: EXPORT_REVIEW_ACTION,
    requestSummary: `export-review ${ctx.companyName.slice(0, 80)}`,
    maxTokens: 512,
    mock: () => mockExportReview(ctx.companyName),
  });
  if (!result.ok) return null;
  const r = (result.data ?? {}) as Record<string, unknown>;
  const verdict = inList(r.verdict, ["PASS", "DEMOTE", "REJECT"]) ? r.verdict : "PASS";
  const count = typeof r.distinctEvidenceCount === "number" ? Math.round(r.distinctEvidenceCount) : 0;
  const reason = optStr(r.reason, 200) ?? "";
  if (verdict === "REJECT") return { reject: true, demote: false, reasons: [`Export review REJECT (not a buyer): ${reason}`] };
  if (verdict === "DEMOTE") return { reject: false, demote: true, reasons: [`Export review DEMOTE (${count}/9 distributor-evidence types): ${reason}`] };
  return { reject: false, demote: false, reasons: [] };
}

async function runFinalAudit(analysis: LeadAnalysis, ctx: LeadReviewContext): Promise<{ reject: boolean; demote: boolean; reasons: string[] } | null> {
  if (!(await checkLeadReviewLimit()).allowed) return null;
  const userContent = [
    `Company/project: ${ctx.companyName}`,
    `Lead engine: ${ctx.engineType} (${ctx.leadType}). Geography: ${ctx.geography}.`,
    `Why-now: ${analysis.whyNow}`,
    `Project stage: ${analysis.projectStage.stage} · Procurement window: ${analysis.procurementWindow.window}`,
    `Product fit: ${analysis.productOpportunities.map((o) => `${o.productCategory}(${o.confidence})`).join(", ") || "none"}`,
    `Evidence signals (${analysis.evidenceSignals.length}):`,
    numberedSignals(analysis),
  ].join("\n");
  const result = await llmAnalyzeStructured({
    systemPrompt: FINAL_AUDIT_SYSTEM,
    userContent,
    schema: FINAL_AUDIT_SCHEMA as unknown as Record<string, unknown>,
    action: FINAL_AUDIT_ACTION,
    requestSummary: `final-audit ${ctx.companyName.slice(0, 80)}`,
    maxTokens: 300,
    mock: () => mockFinalAudit(analysis),
  });
  if (!result.ok) return null;
  const r = (result.data ?? {}) as Record<string, unknown>;
  const decision = inList(r.decision, ["PASS", "DEMOTE", "REJECT"]) ? r.decision : "PASS";
  const reason = optStr(r.reason, 200) ?? "";
  if (decision === "REJECT") return { reject: true, demote: false, reasons: [`Final audit REJECT: ${reason}`] };
  if (decision === "DEMOTE") return { reject: false, demote: true, reasons: [`Final audit DEMOTE: ${reason}`] };
  return { reject: false, demote: false, reasons: [] };
}

// Run the review passes over an analysis. Returns the (possibly evidence-adjusted)
// analysis plus reject/demote verdicts and human-readable reasons. A no-op (all
// false, unchanged analysis) when review is disabled/unconfigured.
export async function reviewLeadAnalysis(analysis: LeadAnalysis, ctx: LeadReviewContext): Promise<LeadReviewOutcome> {
  const base: LeadReviewOutcome = { analysis, reject: false, demote: false, reasons: [], ranLLM: false };
  if (!(await getSettingBool("llmLeadReviewEnabled")) || !isConfigured("LLM")) return base;

  let current = analysis;
  const reasons: string[] = [];
  let reject = false;
  let demote = false;
  let ranLLM = false;

  const tri = await runTriangulation(current, ctx);
  if (tri) {
    current = tri.analysis;
    reasons.push(...tri.reasons);
    demote = demote || tri.demote;
    ranLLM = true;
  }

  if (ctx.leadType === "EXPORT") {
    const ex = await runExportReview(current, ctx);
    if (ex) {
      reasons.push(...ex.reasons);
      reject = reject || ex.reject;
      demote = demote || ex.demote;
      ranLLM = true;
    }
  }

  const fin = await runFinalAudit(current, ctx);
  if (fin) {
    reasons.push(...fin.reasons);
    reject = reject || fin.reject;
    demote = demote || fin.demote;
    ranLLM = true;
  }

  return { analysis: current, reject, demote, reasons, ranLLM };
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

/** Extra context an analysis needs so the rows it writes match the rows that
 *  were scored. Omitting it is safe — the defaults reproduce what the scorer
 *  derives for a lead with no Stage B findings. */
export interface ApplyAnalysisOptions {
  /** Stage B confirmed the discovery domain belongs to the named entity. */
  verifiedOfficialDomain?: boolean;
  /** ISO date the source was fetched. Explicit so a re-run reproduces the row. */
  accessedDate?: string;
  /** Evidence recovered outside the analysis document — a matched official
   *  source arrives here as a real signal rather than a boolean. */
  extraEvidence?: { evidence: AssertedEvidence; source: EvidenceSourceContext }[];
}

// Persist a LeadAnalysis onto an existing lead. Idempotent: prior LLM/RULES
// rows are replaced; MANUAL rows are always kept.
//
// Evidence goes through `evidenceMapper` and nowhere else. Writing the columns
// by hand here is what dropped claimText, eventDate, dateCertainty, sourceRole
// and six others on every conversion, so a reload scored different evidence
// from the one the reviewer was shown.
export async function applyAnalysis(
  leadId: string,
  analysis: LeadAnalysis,
  source: "LLM" | "RULES",
  opts?: ApplyAnalysisOptions
) {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({
    where: { id: leadId },
    include: { rawResult: true },
  });
  const sourceUrl = lead.rawResult?.url ?? (lead.sourceUrls ? (JSON.parse(lead.sourceUrls)[0] as string) : null);

  const evidenceContext: EvidenceSourceContext = {
    sourceUrl,
    verifiedOfficialDomain: opts?.verifiedOfficialDomain ?? lead.verifiedOfficialDomain,
    accessedDate: opts?.accessedDate ?? new Date().toISOString().slice(0, 10),
    extractedBy: source,
  };

  const evidenceRows = [
    ...analysis.evidenceSignals.map((s) => toEvidenceCreateInput(leadId, s, evidenceContext)),
    ...(opts?.extraEvidence ?? []).map((e) => toEvidenceCreateInput(leadId, e.evidence, e.source)),
  ];

  // Re-analysis rebuilds what the extractor can rebuild. It must not delete a
  // human's correction, nor a source Stage B went out and found: re-reading the
  // discovery page cannot rediscover an official notice that page never linked
  // to, so deleting RECOVERED rows here would silently undo verification.
  const rebuildable = { leadId, extractedBy: { notIn: PRESERVED_EVIDENCE_ORIGINS } };
  const nonManual = { leadId, extractedBy: { not: "MANUAL" } };
  await prisma.$transaction([
    prisma.evidenceSignal.deleteMany({ where: rebuildable }),
    prisma.decisionChainMember.deleteMany({ where: nonManual }),
    prisma.productOpportunity.deleteMany({ where: nonManual }),
    prisma.historicalRequirement.deleteMany({ where: nonManual }),
    prisma.triggerEvent.deleteMany({ where: { leadId } }),
  ]);

  await prisma.evidenceSignal.createMany({ data: evidenceRows });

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
