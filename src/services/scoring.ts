// Demand-signal scoring v2. The LLM (or the rules fallback) asserts facts as
// persisted rows — EvidenceSignal, DecisionChainMember, ProductOpportunity,
// HistoricalRequirement, AccountDemandProfile — and this module computes the
// score deterministically from those rows. Re-runnable, auditable, testable.
//
//   A. Need Likelihood          /35  (explicit requirement 15, past evidence 10, business model 10)
//   B. Procurement Timing       /25  (spec ladder: immediate 25 … announcement 3)
//   C. Commercial Attractiveness /20 (size 10, repeat 5, strategic fit 5)
//   D. Actionability            /20  (DM 8, contact 5, chain 5, reliable source 2)
//   + engine modifier, clamped ±8 and unable to push a weak lead Hot.

import {
  EXPLICIT_NEED_SIGNAL_TYPES,
  PRIORITY_STATES,
  PRIORITY_EXPORT_COUNTRIES,
  priorityBandForScore,
  type EnrichmentPriority,
  type PriorityBand,
} from "@/lib/constants";
import { engineConfig, PACKAGE_ACTIVE_STAGES, type EngineScoreInputs } from "@/lib/engines";

export type { EngineScoreInputs } from "@/lib/engines";

export interface ScoreSubcomponent {
  points: number;
  max: number;
  reason: string;
}

export interface ScoreBreakdownV2 {
  total: number;
  needLikelihood: number; // /35
  procurementTiming: number; // /25
  commercialAttractiveness: number; // /20
  actionability: number; // /20
  engineModifier: number; // clamped ±8
  engineModifierRationale: string[];
  subcomponents: Record<string, ScoreSubcomponent>;
  // Advisory /10 readout (spec Part 18-E). NOT added to `total` — evidence
  // quality is already enforced by the tier-factor multipliers, the actionability
  // reliable-source sub-score and the Hot gates. Surfaced for transparency.
  evidenceQuality: ScoreSubcomponent & { factCount: number; inferenceCount: number };
  confidence: number;
  rationale: string[];
}

// Advisory evidence-quality readout: 2 independent signals (4) + a Tier-1/2
// source (3) + consistent, reasonably-confident evidence (3). Computed from the
// same signal rows as scoring; never added to the total.
function evidenceQualityReadout(signals: SignalInput[]): ScoreBreakdownV2["evidenceQuality"] {
  const groups = countIndependentGroups(signals);
  const tier12 = countTier12Signals(signals);
  const meanConf = signals.length ? signals.reduce((s, x) => s + x.confidence, 0) / signals.length : 0;
  const indepPts = groups >= 2 ? 4 : groups === 1 ? 2 : 0;
  const tierPts = tier12 >= 1 ? 3 : 0;
  const consistencyPts = signals.length >= 2 && meanConf >= 0.6 ? 3 : signals.length >= 1 ? 1 : 0;
  const factCount = signals.filter((s) => s.factOrInference === "FACT").length;
  const inferenceCount = signals.length - factCount;
  return {
    points: indepPts + tierPts + consistencyPts,
    max: 10,
    reason: `${groups} independent group(s), ${tier12} Tier-1/2 source(s), mean confidence ${meanConf.toFixed(2)}; ${factCount} fact / ${inferenceCount} inference signal(s)`,
    factCount,
    inferenceCount,
  };
}

const CONSTRUCTION_STAGES = ["MOBILISATION", "FOUNDATION", "CIVIL_CONSTRUCTION", "SUPERSTRUCTURE", "OPERATIONAL_EXPANSION", "FINISHING", "TESTING_COMMISSIONING"];
const EARLY_STAGES = ["LAND_ACQUIRED", "APPROVAL_PENDING", "ENVIRONMENTAL_CLEARANCE", "DESIGN_STAGE", "CONSULTANT_APPOINTED", "TENDERING"];
const CONSUMING_ACCOUNT_TYPES = ["DEALER", "DISTRIBUTOR", "CONTRACTOR", "MAINTENANCE"];
const CONSUMING_ENGINES = ["RECURRING_ACCOUNT", "EXPORT_BUYER", "SUCTION_HOSE"];

type SignalInput = EngineScoreInputs["signals"][number];

function activeSignals(inputs: EngineScoreInputs): SignalInput[] {
  return inputs.signals.filter((s) => s.status !== "DISMISSED");
}

// Independence: signals sharing a non-null group key are one piece of evidence;
// a null group means the signal stands alone.
export function countIndependentGroups(signals: { independentSignalGroup: string | null; status?: string }[]): number {
  const groups = new Set<string>();
  let singles = 0;
  for (const s of signals) {
    if (s.status === "DISMISSED") continue;
    if (s.independentSignalGroup) groups.add(s.independentSignalGroup);
    else singles++;
  }
  return groups.size + singles;
}

export function countTier12Signals(signals: { sourceTier: number; status?: string }[]): number {
  return signals.filter((s) => s.status !== "DISMISSED" && s.sourceTier <= 2).length;
}

function tierFactor(tier: number): number {
  return tier <= 2 ? 1 : tier === 3 ? 0.8 : 0.5;
}

export function scoreLeadV2(inputs: EngineScoreInputs): ScoreBreakdownV2 {
  const subs: Record<string, ScoreSubcomponent> = {};
  const rationale: string[] = [];
  const signals = activeSignals(inputs);

  // ---- A. Need Likelihood /35
  const explicitCandidates = signals.filter((s) => (EXPLICIT_NEED_SIGNAL_TYPES as string[]).includes(s.signalType));
  const explicitStrength = explicitCandidates.reduce((best, s) => Math.max(best, s.confidence * tierFactor(s.sourceTier)), 0);
  const explicitRequirement = Math.round(15 * Math.min(1, explicitStrength));
  subs.explicitRequirement = {
    points: explicitRequirement,
    max: 15,
    reason: explicitCandidates.length
      ? `${explicitCandidates.length} explicit-need signal(s), best strength ${explicitStrength.toFixed(2)}`
      : "No explicit product/project requirement signal",
  };

  const hasRecurringHistory = inputs.historical.some((h) => h.isRecurring);
  const pastEvidence = hasRecurringHistory ? 10 : inputs.historical.length > 0 ? 6 : 0;
  subs.pastEvidence = {
    points: pastEvidence,
    max: 10,
    reason: hasRecurringHistory
      ? "Recurring historical requirement"
      : inputs.historical.length
        ? `${inputs.historical.length} past requirement(s), non-recurring`
        : "No historical requirement evidence",
  };

  let businessModel = 0;
  let businessModelReason = "Business model relationship to Ori-Plast products unclear";
  const accountType = inputs.accountProfile?.accountType;
  if (accountType && CONSUMING_ACCOUNT_TYPES.includes(accountType)) {
    businessModel = 10;
    businessModelReason = `${accountType} account — business model consumes these products`;
  } else if (inputs.accountProfile) {
    businessModel = 7;
    businessModelReason = `${accountType} account with demand profile`;
  } else if (CONSUMING_ENGINES.includes(inputs.engineType)) {
    businessModel = 6;
    businessModelReason = "Engine targets naturally-consuming businesses (profile not yet mapped)";
  } else if (inputs.projectStage !== "UNKNOWN") {
    businessModel = 5;
    businessModelReason = "Live project consumes products at its current stage";
  }
  subs.businessModel = { points: businessModel, max: 10, reason: businessModelReason };

  const needLikelihood = explicitRequirement + pastEvidence + businessModel;
  rationale.push(`Need likelihood ${needLikelihood}/35`);

  // ---- B. Procurement Timing /25 (spec ladder)
  let procurementTiming = 0;
  let timingReason = "No stage or window evidence";
  const stage = inputs.projectStage;
  const window = inputs.procurementWindow;
  if (window === "IMMEDIATE") {
    procurementTiming = 25;
    timingReason = "Immediate installation/procurement window (0–30 days)";
  } else if ((PACKAGE_ACTIVE_STAGES as string[]).includes(stage) || window === "NEAR_TERM") {
    procurementTiming = 20;
    timingReason = "Contractor/MEP/roofing package active or near-term window";
  } else if (window === "RECURRING") {
    procurementTiming = 20;
    timingReason = "Recurring buyer — always-on procurement";
  } else if (CONSTRUCTION_STAGES.includes(stage) || window === "MEDIUM_TERM") {
    procurementTiming = 15;
    timingReason = "Construction or expansion active (3–6 month window)";
  } else if (EARLY_STAGES.includes(stage) || window === "FORWARD") {
    procurementTiming = 8;
    timingReason = "Approval/design stage (6–12 month pipeline)";
  } else if (stage === "ANNOUNCED" || window === "LONG_TERM") {
    procurementTiming = 3;
    timingReason = "Announcement only (12+ months out)";
  }
  subs.procurementTiming = { points: procurementTiming, max: 25, reason: timingReason };
  rationale.push(`Procurement timing ${procurementTiming}/25 — ${timingReason}`);

  // ---- C. Commercial Attractiveness /20
  const sizePoints = inputs.opportunitySizeBand === "HIGH" ? 10 : inputs.opportunitySizeBand === "MEDIUM" ? 6 : inputs.opportunitySizeBand === "LOW" ? 3 : 0;
  subs.opportunitySize = { points: sizePoints, max: 10, reason: `Opportunity size band ${inputs.opportunitySizeBand}` };

  const repeatPotential = inputs.accountProfile?.repeatPotential;
  const repeatPoints = repeatPotential === "HIGH" ? 5 : repeatPotential === "MEDIUM" ? 3 : hasRecurringHistory ? 3 : repeatPotential === "LOW" ? 1 : 0;
  subs.repeatPotential = { points: repeatPoints, max: 5, reason: repeatPotential ? `Repeat potential ${repeatPotential}` : hasRecurringHistory ? "Recurring history implies repeat purchases" : "Repeat potential unknown" };

  const config = engineConfig(inputs.engineType);
  const strategicHit = inputs.opportunities.some((o) => config.strategicProducts.includes(o.productCategory) && o.confidence !== "LOW");
  const geoPool = inputs.leadType === "EXPORT" ? PRIORITY_EXPORT_COUNTRIES : PRIORITY_STATES;
  const geoHit = Boolean(inputs.geography && geoPool.some((g) => g.toLowerCase() === inputs.geography!.toLowerCase()));
  const strategicPoints = (strategicHit ? 3 : 0) + (geoHit ? 2 : 0);
  subs.strategicFit = {
    points: strategicPoints,
    max: 5,
    reason: [strategicHit ? "strategic product match" : "no strategic product match", geoHit ? "priority geography" : "non-priority geography"].join(", "),
  };

  const commercialAttractiveness = sizePoints + repeatPoints + strategicPoints;
  rationale.push(`Commercial attractiveness ${commercialAttractiveness}/20`);

  // ---- D. Actionability /20
  const namedMembers = inputs.chain.filter((m) => m.personName);
  const strongDm = namedMembers.find((m) => m.identified && m.influence === "HIGH");
  const dmPoints = strongDm ? 8 : namedMembers.length > 0 ? 5 : 0;
  subs.decisionMaker = {
    points: dmPoints,
    max: 8,
    reason: strongDm ? `Decision-maker identified: ${strongDm.personName}` : namedMembers.length ? "Named person in chain (influence unconfirmed)" : "No named decision-maker",
  };

  const contactPoints = inputs.contacts.hasEmail || inputs.contacts.hasPhone ? 5 : 0;
  subs.directContact = { points: contactPoints, max: 5, reason: contactPoints ? "Email/phone available" : "No direct contact details" };

  const distinctRoles = new Set(inputs.chain.map((m) => m.role)).size;
  const chainPoints = distinctRoles >= 3 ? 5 : distinctRoles === 2 ? 3 : distinctRoles === 1 ? 1 : 0;
  subs.chainMapped = { points: chainPoints, max: 5, reason: `${distinctRoles} decision-chain role(s) mapped` };

  const bestTier = signals.reduce((best, s) => Math.min(best, s.sourceTier), 5);
  const sourcePoints = bestTier <= 2 ? 2 : bestTier === 3 ? 1 : 0;
  subs.reliableSource = { points: sourcePoints, max: 2, reason: bestTier <= 4 ? `Best source tier ${bestTier}` : "No evidence signals" };

  const actionability = dmPoints + contactPoints + chainPoints + sourcePoints;
  rationale.push(`Actionability ${actionability}/20`);

  // ---- Engine modifier (clamped; cannot manufacture a Hot lead)
  const base = needLikelihood + procurementTiming + commercialAttractiveness + actionability;
  const rawModifier = config.scoringModifier(inputs);
  let engineModifier = Math.max(-8, Math.min(8, Math.round(rawModifier.delta)));
  if (base < 70 && engineModifier > 0 && base + engineModifier > 74) {
    engineModifier = 74 - base;
    rawModifier.reasons.push("Positive modifier capped — weak base score cannot reach Hot via modifier");
  }
  const total = Math.max(0, Math.min(100, base + engineModifier));
  if (engineModifier !== 0) rationale.push(`Engine modifier ${engineModifier > 0 ? "+" : ""}${engineModifier} (${rawModifier.reasons.join("; ")})`);

  // Confidence: mean of active-signal confidences, floored low when evidence is thin.
  const confidence = signals.length
    ? Math.round((signals.reduce((sum, s) => sum + s.confidence, 0) / signals.length) * 100) / 100
    : 0.3;

  return {
    total,
    needLikelihood,
    procurementTiming,
    commercialAttractiveness,
    actionability,
    engineModifier,
    engineModifierRationale: rawModifier.reasons,
    subcomponents: subs,
    evidenceQuality: evidenceQualityReadout(signals),
    confidence,
    rationale,
  };
}

// ---------------------------------------------------------------- Hot gates
// A Hot/Immediate-Hot band must be earned with evidence: ≥2 independent signal
// groups, ≥1 Tier-1/2 source, confirmed product fit, a known window, no
// confirmed duplicate. Otherwise the band demotes to Qualified/Nurture.
export function enforceHotGates(
  band: PriorityBand,
  inputs: EngineScoreInputs
): { band: PriorityBand; demotions: string[] } {
  if (band !== "IMMEDIATE_HOT" && band !== "HOT") return { band, demotions: [] };

  const demotions: string[] = [];
  const signals = activeSignals(inputs);
  if (countIndependentGroups(signals) < 2) demotions.push("Fewer than 2 independent evidence signals");
  if (countTier12Signals(signals) < 1) demotions.push("No Tier 1/2 source");
  if (!inputs.opportunities.some((o) => o.confidence === "HIGH" || o.confidence === "MEDIUM")) demotions.push("No confirmed product fit");
  if (inputs.procurementWindow === "UNKNOWN") demotions.push("Procurement window unknown");
  // duplicateConfidence rides in via engineData to keep EngineScoreInputs lean
  if (inputs.engineData?.["duplicateConfidence"] === "HIGH") demotions.push("Unresolved high-confidence duplicate");

  if (demotions.length === 0) return { band, demotions };
  return { band: "QUALIFIED_NURTURE", demotions };
}

export function bandForScore(total: number, inputs: EngineScoreInputs): { band: PriorityBand; demotions: string[] } {
  return enforceHotGates(priorityBandForScore(total), inputs);
}

// ------------------------------------------------- Enrichment recommendation
// Deterministic recomputation; the LLM's suggestion is advisory only.
export function enrichmentPriorityFor(params: {
  score: number;
  independentSignalGroups: number;
  productFitConfirmed: boolean;
  windowKnown: boolean;
  duplicateRisk: string;
  hasWebsiteOrDomain: boolean;
  hasDecisionMakerContact: boolean;
}): { priority: EnrichmentPriority; reason: string } {
  if (params.duplicateRisk === "MEDIUM" || params.duplicateRisk === "HIGH") {
    return { priority: "MANUAL_REVIEW", reason: "Duplicate risk is medium/high — resolve before spending credits." };
  }
  if (!params.productFitConfirmed) {
    return { priority: "DO_NOT_ENRICH", reason: "No confirmed Ori-Plast product fit." };
  }
  if (!params.hasWebsiteOrDomain) {
    return { priority: "DO_NOT_ENRICH", reason: "No website/domain available for enrichment tools." };
  }
  if (params.score < 75) {
    return { priority: "DO_NOT_ENRICH", reason: `Score ${params.score} is below the enrichment threshold (75).` };
  }
  if (params.independentSignalGroups < 2 || !params.windowKnown) {
    return {
      priority: "MANUAL_REVIEW",
      reason: params.independentSignalGroups < 2 ? "Needs a second independent evidence signal before credits." : "Procurement window unknown — verify timing before credits.",
    };
  }
  if (params.score >= 85 && !params.hasDecisionMakerContact) {
    return { priority: "ENRICH_NOW", reason: `Score ${params.score} with no decision-maker contact — highest-value enrichment target.` };
  }
  return { priority: "ENRICH_LATER", reason: `Score ${params.score} qualifies for enrichment when credits allow.` };
}
