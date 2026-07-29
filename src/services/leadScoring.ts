// Deterministic lead scoring v3.
//
// The LLM extracts and classifies evidence; it never assigns the score. This
// module takes asserted facts and computes four independent dimensions, then
// applies gates, penalties and caps to reach one Overall Priority and one lead
// class. Same evidence in, same score out — no clocks, no randomness, no I/O.
//
// The failure this replaces: v2 blended "attractive company" and "buying now"
// into a single total, so a dealer catalogue page and a live tender with a BOQ
// both landed in the 90s. Here they separate — the dealer keeps a high Account
// Fit and is capped at 54 as a strategic account, because Opportunity Intent
// has nothing to stand on.

import {
  ACTIVE_EVALUATION_SIGNAL_TYPES,
  EXPLICIT_NEED_SIGNAL_TYPES,
  LISTING_ONLY_SIGNAL_TYPES,
  PRIORITY_STATES,
  PRIORITY_EXPORT_COUNTRIES,
  assessSource,
  isKnownAccountUniverseRole,
  type SourceRole,
} from "@/lib/constants";
import { engineConfig, PACKAGE_ACTIVE_STAGES, type EngineScoreInputs } from "@/lib/engines";
import { signalPack } from "@/lib/signalPacks";
import {
  ACCOUNT_FIT_WEIGHTS,
  ACTIONABILITY_WEIGHTS,
  CAP_RULES,
  CLASS_FLOORS,
  DEFAULT_POLICY,
  EVIDENCE_CONFIDENCE_WEIGHTS,
  GATE_LABELS,
  LEAD_CLASS_RANK,
  OPPORTUNITY_INTENT_WEIGHTS,
  PENALTY_RULES,
  SCORING_POLICY_VERSION,
  type AppliedCap,
  type AppliedPenalty,
  type CapCode,
  type GateCode,
  type GateResult,
  type LeadClass,
  type ScoringPolicyConfig,
} from "@/lib/scoringPolicy";

// ------------------------------------------------------------------- inputs

export type DateCertainty = "EXACT" | "APPROXIMATE" | "UNKNOWN";
export type EntityRole = "BUYER" | "SELLER" | "COMPETITOR" | "UNKNOWN";

export interface ScoringSignal {
  signalType: string;
  sourceTier: number;
  confidence: number;
  independentSignalGroup: string | null;
  status: string;
  factOrInference?: string;
  /** Claim-level citation. A signal with no URL cannot corroborate anything. */
  sourceUrl?: string | null;
  sourceRole?: SourceRole | null;
  /** The exact snippet the claim rests on. Absence means the claim is uncited. */
  claimText?: string | null;
  /** When the described EVENT happens, distinct from when it was published. */
  eventDate?: string | null;
  publishedDate?: string | null;
  dateCertainty?: DateCertainty;
  /** Signals sharing this key are copies of one origin, not corroboration. */
  syndicationGroup?: string | null;
  /** Set when a sceptical pass found this claim contradicted elsewhere. */
  contradicted?: boolean;
}

export interface LeadQualificationInputs extends Omit<EngineScoreInputs, "signals"> {
  signals: ScoringSignal[];

  entity?: {
    name?: string | null;
    role?: EntityRole;
    /** False for search pages, category listings and anonymous demand. */
    isNamedEntity?: boolean;
    certainty?: number;
  };

  route?: {
    officialPortalUrl?: string | null;
    namedPerson?: string | null;
    verifiedContact?: boolean;
    epcOrContractorRoute?: string | null;
    enquiryRoute?: string | null;
    registrationPath?: string | null;
  };

  action?: {
    text?: string | null;
    isEntitySpecific?: boolean;
    owner?: string | null;
    channel?: string | null;
    dueDate?: string | null;
    requiredDocuments?: string[];
  };

  timing?: {
    /** ISO date. Past-dated with no verified extension triggers the hard cap. */
    deadline?: string | null;
    verifiedExtension?: boolean;
    nextMilestone?: string | null;
  };

  evidence?: {
    isProductListingOnly?: boolean;
    isGenericProjectNews?: boolean;
    hasOfficialConfirmation?: boolean;
    hasProductLevelEvidence?: boolean;
    hasQuantityEvidence?: boolean;
    /** Set when details were reconstructed rather than read from a live source. */
    isReconstructed?: boolean;
  };

  /** Evaluation date. Explicit so scoring stays reproducible — never `new Date()`
   *  inside the scorer, or yesterday's score cannot be recomputed. */
  asOfDate?: string;

  policy?: ScoringPolicyConfig;
}

// ------------------------------------------------------------------ outputs

export interface SubScore {
  points: number;
  max: number;
  reason: string;
}

export interface LeadScoreResult {
  overallPriority: number;
  accountFit: number;
  opportunityIntent: number;
  actionability: number;
  evidenceConfidence: number;
  strategicAdjustment: number;
  leadClass: LeadClass;

  gates: GateResult[];
  caps: AppliedCap[];
  penalties: AppliedPenalty[];

  subScores: {
    accountFit: Record<string, SubScore>;
    opportunityIntent: Record<string, SubScore>;
    actionability: Record<string, SubScore>;
  };
  evidenceComponents: Record<string, number>;

  /** Facts a reviewer would need that the record does not have. */
  missingFields: string[];
  /** Plain-language verdict: why this is, or is not, Tier A. */
  tierAReason: string;
  /** What new evidence would raise the score, most valuable first. */
  upliftEvidence: string[];

  policyVersion: string;
  /** Raw score before caps, so a reviewer can see what the cap cost. */
  uncappedPriority: number;
  rationale: string[];
}

// ------------------------------------------------------------------ helpers

const CONSTRUCTION_STAGES = [
  "MOBILISATION", "FOUNDATION", "CIVIL_CONSTRUCTION", "SUPERSTRUCTURE",
  "OPERATIONAL_EXPANSION", "FINISHING", "TESTING_COMMISSIONING",
];
const EARLY_STAGES = [
  "LAND_ACQUIRED", "APPROVAL_PENDING", "ENVIRONMENTAL_CLEARANCE",
  "DESIGN_STAGE", "CONSULTANT_APPOINTED",
];

/** Stages where procurement is happening now and a quote can be submitted. */
const PROCUREMENT_ACTIVE_STAGES: readonly string[] = [...PACKAGE_ACTIVE_STAGES, "TENDERING"];
const CONSUMING_ACCOUNT_TYPES = ["DEALER", "DISTRIBUTOR", "CONTRACTOR", "MAINTENANCE"];
const CONSUMING_ENGINES = ["RECURRING_ACCOUNT", "EXPORT_BUYER", "SUCTION_HOSE"];

const ACTIVE_EVALUATION_SIGNALS: readonly string[] = ACTIVE_EVALUATION_SIGNAL_TYPES;
const LISTING_ONLY_SIGNALS: readonly string[] = LISTING_ONLY_SIGNAL_TYPES;

function active(signals: ScoringSignal[]): ScoringSignal[] {
  return signals.filter((s) => s.status !== "DISMISSED");
}

function tierFactor(tier: number): number {
  return tier === 1 ? 1 : tier === 2 ? 0.85 : tier === 3 ? 0.5 : 0.25;
}

function clamp(n: number, lo = 0, hi = 100): number {
  return Math.max(lo, Math.min(hi, n));
}

function has(signals: ScoringSignal[], ...types: string[]): boolean {
  return signals.some((s) => types.includes(s.signalType));
}

function today(inputs: LeadQualificationInputs): string {
  return inputs.asOfDate ?? new Date().toISOString().slice(0, 10);
}

function isPast(date: string | null | undefined, asOf: string): boolean {
  if (!date) return false;
  const d = date.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < asOf;
}

/**
 * Independent evidence groups. Signals sharing a syndication group are one
 * origin republished; signals sharing an explicit group key are one piece of
 * evidence; otherwise each signal with its own domain stands alone.
 *
 * A syndicated wire story reprinted by six outlets is one source. v2 counted it
 * as six and cleared the two-independent-signals gate on a single claim.
 */
export function countIndependentGroups(signals: ScoringSignal[]): number {
  const groups = new Set<string>();
  let singles = 0;
  for (const s of active(signals)) {
    const key = s.syndicationGroup ?? s.independentSignalGroup;
    if (key) groups.add(key);
    else singles++;
  }
  return groups.size + singles;
}

export function countTier12Signals(signals: ScoringSignal[]): number {
  return active(signals).filter((s) => s.sourceTier <= 2).length;
}

function bestTier(signals: ScoringSignal[]): number {
  return active(signals).reduce((best, s) => Math.min(best, s.sourceTier), 5);
}

function sub(points: number, max: number, reason: string): SubScore {
  return { points: Math.round(points), max, reason };
}

function sum(scores: Record<string, SubScore>): number {
  return Object.values(scores).reduce((t, s) => t + s.points, 0);
}

// -------------------------------------------------------------- Account Fit

function scoreAccountFit(inputs: LeadQualificationInputs): Record<string, SubScore> {
  const w = ACCOUNT_FIT_WEIGHTS;
  const signals = active(inputs.signals);
  const config = engineConfig(inputs.engineType);
  const out: Record<string, SubScore> = {};

  const accountType = inputs.accountProfile?.accountType;
  if (accountType && CONSUMING_ACCOUNT_TYPES.includes(accountType)) {
    out.buyerChannelTypeFit = sub(w.buyerChannelTypeFit, w.buyerChannelTypeFit, `${accountType} — business model consumes these products`);
  } else if (inputs.accountProfile) {
    out.buyerChannelTypeFit = sub(w.buyerChannelTypeFit * 0.7, w.buyerChannelTypeFit, `${accountType} account with a demand profile`);
  } else if (CONSUMING_ENGINES.includes(String(inputs.engineType))) {
    out.buyerChannelTypeFit = sub(w.buyerChannelTypeFit * 0.5, w.buyerChannelTypeFit, "Engine targets naturally-consuming businesses (profile not yet mapped)");
  } else if (inputs.projectStage !== "UNKNOWN") {
    out.buyerChannelTypeFit = sub(w.buyerChannelTypeFit * 0.4, w.buyerChannelTypeFit, "Live project consumes products at its current stage");
  } else {
    out.buyerChannelTypeFit = sub(0, w.buyerChannelTypeFit, "Buyer/channel type not established");
  }

  const bestProduct = inputs.opportunities.find((o) => o.confidence === "HIGH")
    ? "HIGH"
    : inputs.opportunities.length
      ? "MEDIUM"
      : "NONE";
  out.productPortfolioFit = sub(
    bestProduct === "HIGH" ? w.productPortfolioFit : bestProduct === "MEDIUM" ? w.productPortfolioFit * 0.7 : 0,
    w.productPortfolioFit,
    bestProduct === "NONE" ? "No Ori-Plast product opportunity identified" : `Product fit ${bestProduct} (${inputs.opportunities.length} opportunity/ies)`
  );

  const geoPool = inputs.leadType === "EXPORT" ? PRIORITY_EXPORT_COUNTRIES : PRIORITY_STATES;
  const geoHit = Boolean(inputs.geography && geoPool.some((g) => g.toLowerCase() === inputs.geography!.toLowerCase()));
  out.geographyLogisticsFit = sub(
    geoHit ? w.geographyLogisticsFit : inputs.geography ? w.geographyLogisticsFit * 0.6 : 0,
    w.geographyLogisticsFit,
    geoHit ? `Priority market: ${inputs.geography}` : inputs.geography ? `Serviceable but non-priority: ${inputs.geography}` : "Geography unknown"
  );

  const band = inputs.opportunitySizeBand;
  out.estimatedScaleVolume = sub(
    band === "HIGH" ? w.estimatedScaleVolume : band === "MEDIUM" ? w.estimatedScaleVolume * 0.6 : band === "LOW" ? w.estimatedScaleVolume * 0.27 : 0,
    w.estimatedScaleVolume,
    `Opportunity size band ${band}`
  );

  const strategicHit = inputs.opportunities.some((o) => config.strategicProducts.includes(o.productCategory) && o.confidence !== "LOW");
  out.strategicImportance = sub(
    strategicHit ? w.strategicImportance : inputs.opportunities.length ? w.strategicImportance * 0.5 : 0,
    w.strategicImportance,
    strategicHit ? "Strategic product line for this engine" : inputs.opportunities.length ? "Relevant but non-strategic product" : "No strategic relevance established"
  );

  const recurring = inputs.historical.some((h) => h.isRecurring);
  const purchasingEvidence = has(signals, "IMPORT_EVIDENCE", "DISTRIBUTOR_PRODUCT_LISTING", "COMPETITOR_BRAND_LISTING");
  out.evidenceOfPurchasing = sub(
    recurring ? w.evidenceOfPurchasing : inputs.historical.length || purchasingEvidence ? w.evidenceOfPurchasing * 0.6 : 0,
    w.evidenceOfPurchasing,
    recurring
      ? "Recurring purchase history in this category"
      : inputs.historical.length
        ? `${inputs.historical.length} past requirement(s)`
        : purchasingEvidence
          ? "Imports/stocks/distributes the relevant category"
          : "No evidence of purchasing this category"
  );

  const r = inputs.route;
  out.reachabilityRouteQuality = sub(
    r?.verifiedContact || inputs.contacts.hasEmail || inputs.contacts.hasPhone
      ? w.reachabilityRouteQuality
      : r?.namedPerson
        ? w.reachabilityRouteQuality * 0.7
        : r?.enquiryRoute
          ? w.reachabilityRouteQuality * 0.4
          : 0,
    w.reachabilityRouteQuality,
    r?.verifiedContact || inputs.contacts.hasEmail || inputs.contacts.hasPhone
      ? "Verified business contact available"
      : r?.namedPerson
        ? "Named person identified, contact unverified"
        : r?.enquiryRoute
          ? "General enquiry route only"
          : "No reachable route"
  );

  return out;
}

// ------------------------------------------------------- Opportunity Intent

function scoreOpportunityIntent(inputs: LeadQualificationInputs): Record<string, SubScore> {
  const w = OPPORTUNITY_INTENT_WEIGHTS;
  const signals = active(inputs.signals);
  const asOf = today(inputs);
  const out: Record<string, SubScore> = {};

  // A trigger only counts if it is an explicit-need signal type. Listing-type
  // signals are excluded by construction: "we sell pipes" is not a trigger.
  const triggers = signals.filter(
    (s) => (EXPLICIT_NEED_SIGNAL_TYPES as readonly string[]).includes(s.signalType) && !LISTING_ONLY_SIGNALS.includes(s.signalType)
  );
  const triggerStrength = triggers.reduce((best, s) => Math.max(best, s.confidence * tierFactor(s.sourceTier)), 0);
  out.explicitDemandTrigger = sub(
    w.explicitDemandTrigger * Math.min(1, triggerStrength),
    w.explicitDemandTrigger,
    triggers.length
      ? `${triggers.length} explicit trigger signal(s), best strength ${triggerStrength.toFixed(2)}`
      : "No explicit buying trigger — only presence in the market"
  );

  // Timing. An expired deadline with no verified extension zeroes recency
  // outright: the opportunity is over, however attractive the account.
  const expired = isPast(inputs.timing?.deadline, asOf) && !inputs.timing?.verifiedExtension;
  const window = inputs.procurementWindow;
  const windowPoints = expired
    ? 0
    : window === "IMMEDIATE"
      ? w.recencyTiming
      : window === "NEAR_TERM"
        ? w.recencyTiming * 0.8
        : window === "RECURRING"
          ? w.recencyTiming * 0.7
          : window === "MEDIUM_TERM"
            ? w.recencyTiming * 0.5
            : window === "FORWARD"
              ? w.recencyTiming * 0.25
              : window === "LONG_TERM"
                ? w.recencyTiming * 0.1
                : 0;
  out.recencyTiming = sub(
    windowPoints,
    w.recencyTiming,
    expired ? `Deadline ${inputs.timing?.deadline} has passed with no verified extension` : `Procurement window ${window}`
  );

  const stage = inputs.projectStage;
  // TENDERING counts as procurement-active, not early. In the project-lifecycle
  // sense it precedes construction, but a live tender IS the buying event — the
  // moment a bid can be submitted. Grading it "early" would penalise exactly the
  // opportunity type the engine exists to find.
  // Account-type opportunities — a distributor expanding a category, an importer
  // on a restocking cycle — have no project lifecycle at all. Scoring them zero
  // here penalises them for a dimension that does not apply, so when the stage is
  // unknown the procurement WINDOW supplies the same information: how far along
  // the buying process is. Project leads are unaffected: they carry a real stage.
  const stagePoints = (PROCUREMENT_ACTIVE_STAGES as readonly string[]).includes(stage)
    ? w.procurementStage
    : CONSTRUCTION_STAGES.includes(stage)
      ? w.procurementStage * 0.67
      : EARLY_STAGES.includes(stage)
        ? w.procurementStage * 0.33
        : stage === "ANNOUNCED"
          ? w.procurementStage * 0.13
          : window === "IMMEDIATE"
            ? w.procurementStage * 0.87
            : window === "NEAR_TERM" || window === "RECURRING"
              ? w.procurementStage * 0.67
              : 0;
  out.procurementStage = sub(
    stagePoints,
    w.procurementStage,
    stage === "UNKNOWN" && window !== "UNKNOWN" ? `No project stage; procurement window ${window} used instead` : `Project stage ${stage}`
  );

  const specMatch = inputs.opportunities.some((o) => o.confidence === "HIGH")
    ? w.productSpecificationMatch
    : inputs.opportunities.some((o) => o.confidence === "MEDIUM")
      ? w.productSpecificationMatch * 0.6
      : inputs.opportunities.length
        ? w.productSpecificationMatch * 0.2
        : 0;
  out.productSpecificationMatch = sub(
    inputs.evidence?.hasProductLevelEvidence === false ? 0 : specMatch,
    w.productSpecificationMatch,
    inputs.evidence?.hasProductLevelEvidence === false
      ? "No product-level evidence — addressable scope not separated from total project value"
      : inputs.opportunities.length
        ? "Required material/system identified"
        : "Required material/system not established"
  );

  out.quantityValueEvidence = sub(
    inputs.evidence?.hasQuantityEvidence
      ? w.quantityValueEvidence
      : inputs.opportunitySizeBand !== "UNKNOWN"
        ? w.quantityValueEvidence * 0.5
        : 0,
    w.quantityValueEvidence,
    inputs.evidence?.hasQuantityEvidence ? "Quantity/value/volume stated in source" : inputs.opportunitySizeBand !== "UNKNOWN" ? "Size band estimated, no stated quantity" : "No quantity or value evidence"
  );

  const evaluating = signals.filter((s) => ACTIVE_EVALUATION_SIGNALS.includes(s.signalType));
  const repeatImport = signals.filter((s) => s.signalType === "IMPORT_EVIDENCE").length > 1;
  out.activeSupplierEvaluation = sub(
    evaluating.length >= 2 || repeatImport
      ? w.activeSupplierEvaluation
      : evaluating.length === 1
        ? w.activeSupplierEvaluation * 0.6
        : 0,
    w.activeSupplierEvaluation,
    repeatImport
      ? "Repeated import shipments — active sourcing pattern"
      : evaluating.length
        ? `${evaluating.length} active-evaluation signal(s)`
        : "No evidence of an active RFQ, tender or supplier evaluation"
  );

  return out;
}

// ---------------------------------------------------------- Actionability

function scoreActionability(inputs: LeadQualificationInputs): Record<string, SubScore> {
  const w = ACTIONABILITY_WEIGHTS;
  const r = inputs.route;
  const a = inputs.action;
  const asOf = today(inputs);
  const out: Record<string, SubScore> = {};

  out.verifiedRouteToAct = sub(
    r?.officialPortalUrl
      ? w.verifiedRouteToAct
      : r?.verifiedContact
        ? w.verifiedRouteToAct * 0.8
        : r?.epcOrContractorRoute
          ? w.verifiedRouteToAct * 0.6
          : r?.enquiryRoute || inputs.contacts.hasEmail || inputs.contacts.hasPhone
            ? w.verifiedRouteToAct * 0.32
            : 0,
    w.verifiedRouteToAct,
    r?.officialPortalUrl
      ? "Official tender/registration portal identified"
      : r?.verifiedContact
        ? "Verified business email/phone"
        : r?.epcOrContractorRoute
          ? `Route via ${r.epcOrContractorRoute}`
          : r?.enquiryRoute || inputs.contacts.hasEmail || inputs.contacts.hasPhone
            ? "General enquiry route only"
            : "No actionable route"
  );

  const strongDm = inputs.chain.find((m) => m.personName && m.identified && m.influence === "HIGH");
  const namedDm = inputs.chain.find((m) => m.personName) ?? (r?.namedPerson ? { personName: r.namedPerson } : null);
  const roleOnly = inputs.chain.length > 0;
  out.identifiedDecisionMaker = sub(
    strongDm ? w.identifiedDecisionMaker : namedDm ? w.identifiedDecisionMaker * 0.65 : roleOnly ? w.identifiedDecisionMaker * 0.35 : 0,
    w.identifiedDecisionMaker,
    strongDm
      ? `Decision-maker identified: ${strongDm.personName}`
      : namedDm
        ? "Named person in the chain, influence unconfirmed"
        : roleOnly
          ? `${inputs.chain.length} role(s) mapped, no named person`
          : "No decision-maker, department, contractor or EPC identified"
  );

  // "Contact the company" is not an action. Only an entity-specific instruction
  // counts for full marks — the prompt rejects generic next-steps outright.
  out.clearActionWithin72h = sub(
    a?.isEntitySpecific && a.text ? w.clearActionWithin72h : a?.text ? w.clearActionWithin72h * 0.3 : 0,
    w.clearActionWithin72h,
    a?.isEntitySpecific && a.text ? "Entity-specific next action defined" : a?.text ? "Generic next action only" : "No next action defined"
  );

  out.qualificationPathKnown = sub(
    a?.requiredDocuments?.length ? w.qualificationPathKnown : r?.registrationPath ? w.qualificationPathKnown * 0.67 : 0,
    w.qualificationPathKnown,
    a?.requiredDocuments?.length
      ? `Required documents known (${a.requiredDocuments.length})`
      : r?.registrationPath
        ? "Registration/qualification path identified"
        : "Qualification path unknown"
  );

  const futureDeadline = inputs.timing?.deadline && !isPast(inputs.timing.deadline, asOf);
  out.deadlineOrMilestoneKnown = sub(
    futureDeadline ? w.deadlineOrMilestoneKnown : inputs.timing?.nextMilestone ? w.deadlineOrMilestoneKnown * 0.6 : 0,
    w.deadlineOrMilestoneKnown,
    futureDeadline ? `Deadline ${inputs.timing?.deadline}` : inputs.timing?.nextMilestone ? `Next milestone: ${inputs.timing.nextMilestone}` : "No deadline or milestone known"
  );

  out.assignedOwnerAndChannel = sub(
    a?.owner && a.channel ? w.assignedOwnerAndChannel : a?.owner ? w.assignedOwnerAndChannel * 0.6 : a?.channel ? w.assignedOwnerAndChannel * 0.4 : 0,
    w.assignedOwnerAndChannel,
    a?.owner && a.channel ? `Owner ${a.owner} via ${a.channel}` : a?.owner ? `Owner ${a.owner}, channel unset` : a?.channel ? `Channel ${a.channel}, owner unassigned` : "No sales owner or channel assigned"
  );

  return out;
}

// ------------------------------------------------------ Evidence Confidence

function scoreEvidenceConfidence(inputs: LeadQualificationInputs): { score: number; components: Record<string, number> } {
  const signals = active(inputs.signals);
  const w = EVIDENCE_CONFIDENCE_WEIGHTS;

  if (signals.length === 0) {
    return {
      score: 0,
      components: { sourceAuthority: 0, sourceIndependence: 0, claimToSourceCoverage: 0, extractionConfidence: 0, dateCertainty: 0, entityCertainty: 0, crossSourceConsistency: 0 },
    };
  }

  const tier = bestTier(signals);
  const sourceAuthority = tier === 1 ? 1 : tier === 2 ? 0.75 : tier === 3 ? 0.4 : 0.15;

  const groups = countIndependentGroups(signals);
  const sourceIndependence = groups >= 3 ? 1 : groups === 2 ? 0.8 : groups === 1 ? 0.4 : 0;

  // A claim with no snippet and no URL is an assertion, not evidence.
  const cited = signals.filter((s) => s.claimText && s.sourceUrl).length;
  const claimToSourceCoverage = cited / signals.length;

  const extractionConfidence = signals.reduce((t, s) => t + s.confidence, 0) / signals.length;

  const dateScores = signals.map((s) =>
    s.dateCertainty === "EXACT" ? 1 : s.dateCertainty === "APPROXIMATE" ? 0.6 : s.eventDate || s.publishedDate ? 0.6 : 0.15
  );
  const dateCertainty = dateScores.reduce((a, b) => a + b, 0) / dateScores.length;

  const entityCertainty = inputs.entity?.certainty ?? (inputs.entity?.isNamedEntity ? 0.8 : 0.3);

  const contradicted = signals.filter((s) => s.contradicted).length;
  const crossSourceConsistency = signals.length ? 1 - contradicted / signals.length : 0;

  const components = {
    sourceAuthority,
    sourceIndependence,
    claimToSourceCoverage,
    extractionConfidence,
    dateCertainty,
    entityCertainty,
    crossSourceConsistency,
  };

  const score =
    components.sourceAuthority * w.sourceAuthority +
    components.sourceIndependence * w.sourceIndependence +
    components.claimToSourceCoverage * w.claimToSourceCoverage +
    components.extractionConfidence * w.extractionConfidence +
    components.dateCertainty * w.dateCertainty +
    components.entityCertainty * w.entityCertainty +
    components.crossSourceConsistency * w.crossSourceConsistency;

  return { score: Math.round(score * 100) / 100, components };
}

// ------------------------------------------------------------------- gates

function evaluateGates(inputs: LeadQualificationInputs, evidenceConfidence: number): GateResult[] {
  const signals = active(inputs.signals);
  const asOf = today(inputs);
  const gate = (code: GateCode, passed: boolean, detail: string): GateResult => ({ code, passed, detail });

  const sourceAssessments = signals.map((s) => assessSource(s.sourceUrl));
  const anySearchPageOnly = signals.length > 0 && sourceAssessments.every((a) => a.isSearchOrCategoryPage);

  const namedEntity = Boolean(inputs.entity?.isNamedEntity ?? (inputs.entity?.name && inputs.entity.name.trim().length > 2));
  const triggers = signals.filter(
    (s) => (EXPLICIT_NEED_SIGNAL_TYPES as readonly string[]).includes(s.signalType) && !LISTING_ONLY_SIGNALS.includes(s.signalType)
  );
  const expired = isPast(inputs.timing?.deadline, asOf) && !inputs.timing?.verifiedExtension;
  const hasFreshness =
    !expired &&
    (inputs.procurementWindow !== "UNKNOWN" ||
      Boolean(inputs.timing?.deadline && !isPast(inputs.timing.deadline, asOf)) ||
      Boolean(inputs.timing?.nextMilestone) ||
      signals.some((s) => s.dateCertainty === "EXACT"));

  const tier12 = countTier12Signals(signals);
  const groups = countIndependentGroups(signals);
  const credibleEvidence = (tier12 >= 1 && sourceAssessments.some((a) => a.tier === 1)) || (groups >= 2 && tier12 >= 1);

  const r = inputs.route;
  const hasRoute = Boolean(
    r?.officialPortalUrl || r?.verifiedContact || r?.namedPerson || r?.epcOrContractorRoute || r?.registrationPath || inputs.contacts.hasEmail || inputs.contacts.hasPhone
  );

  const concreteAction = Boolean(inputs.action?.isEntitySpecific && inputs.action.text && (inputs.action.owner || inputs.action.dueDate));

  const disqualifiers: string[] = [];
  if (inputs.entity?.role === "COMPETITOR" || inputs.entity?.role === "SELLER") disqualifiers.push("entity is a seller/competitor, not a buyer");
  if (inputs.engineData?.["duplicateConfidence"] === "HIGH") disqualifiers.push("unresolved high-confidence duplicate");
  if (expired) disqualifiers.push("opportunity has expired");
  if (inputs.evidence?.isReconstructed) disqualifiers.push("details reconstructed rather than sourced");
  if (anySearchPageOnly) disqualifiers.push("only source is a search-results or category page");

  return [
    gate("GATE_NAMED_ENTITY", namedEntity, namedEntity ? `Named entity: ${inputs.entity?.name ?? "identified"}` : "No real buying entity — generic page or anonymous demand"),
    gate("GATE_CURRENT_TRIGGER", triggers.length > 0, triggers.length ? `${triggers.length} cited buying trigger(s)` : "No explicit current buying trigger"),
    gate("GATE_PRODUCT_FIT", inputs.opportunities.some((o) => o.confidence !== "LOW"), inputs.opportunities.some((o) => o.confidence !== "LOW") ? "Required material/system identified" : "Product fit not established beyond generic construction/water language"),
    gate("GATE_FRESHNESS", hasFreshness, hasFreshness ? "Live date, future milestone or verified recent signal" : expired ? "Opportunity expired with no verified extension" : "No live date or future milestone"),
    gate("GATE_CREDIBLE_EVIDENCE", credibleEvidence, credibleEvidence ? `${tier12} Tier-1/2 source(s) across ${groups} independent group(s)` : `Insufficient authority: ${tier12} Tier-1/2 source(s), ${groups} independent group(s)`),
    gate("GATE_COMMERCIAL_ROUTE", hasRoute, hasRoute ? "Actionable route identified" : "No portal, person, contact or partner route"),
    gate("GATE_CONCRETE_ACTION", concreteAction, concreteAction ? "Entity-specific action with owner or deadline" : "No entity-specific next action with an owner or deadline"),
    gate("GATE_NO_DISQUALIFIER", disqualifiers.length === 0 && evidenceConfidence > 0, disqualifiers.length ? `Disqualified: ${disqualifiers.join("; ")}` : "No disqualifier found"),
  ];
}

// -------------------------------------------------------------------- caps

function evaluateCaps(inputs: LeadQualificationInputs, intent: number, evidenceConfidence: number): AppliedCap[] {
  const signals = active(inputs.signals);
  const asOf = today(inputs);
  const caps: AppliedCap[] = [];
  const add = (code: CapCode, detail: string) => {
    const rule = CAP_RULES[code];
    caps.push({ code, maxScore: rule.maxScore, label: rule.label, detail });
  };

  const assessments = signals.map((s) => assessSource(s.sourceUrl));
  const listingOnly = signals.length > 0 && signals.every((s) => LISTING_ONLY_SIGNALS.includes(s.signalType));

  if (inputs.entity?.role === "COMPETITOR" || inputs.entity?.role === "SELLER") {
    add("CAP_SUSPECTED_COMPETITOR", `Entity classified as ${inputs.entity.role} — routed out of the buyer pipeline.`);
  }
  // An explicit isReconstructed verdict wins; the "no URL anywhere" test is only
  // a fallback for callers that never made the judgement. They are not the same
  // question: a tender imported from an official portal carries its reference
  // number and is entirely traceable even when the export omits a URL column,
  // whereas a web claim with no link genuinely cannot be checked.
  const untraceable =
    inputs.evidence?.isReconstructed ?? (signals.length > 0 && signals.every((s) => !s.sourceUrl));
  if (untraceable) {
    add("CAP_RECONSTRUCTED_SOURCE", "No traceable source link for the supporting claims.");
  }
  if (isPast(inputs.timing?.deadline, asOf) && !inputs.timing?.verifiedExtension) {
    add("CAP_EXPIRED_TENDER", `Deadline ${inputs.timing?.deadline} passed before ${asOf} with no verified extension or rebid.`);
  }
  if (inputs.evidence?.isProductListingOnly || listingOnly) {
    add("CAP_PRODUCT_LISTING_NO_DEMAND", "Source establishes the account but shows no current buying signal.");
  }
  if (inputs.evidence?.isGenericProjectNews) {
    add("CAP_GENERIC_PROJECT_NEWS", "Project news with no identified pipe/fitting package or addressable scope.");
  }
  if (assessments.some((a) => a.isAggregator) && !inputs.evidence?.hasOfficialConfirmation) {
    add("CAP_AGGREGATOR_UNVERIFIED", "Discovered via an aggregator; no official NIT/BOQ or owner-side confirmation found.");
  }
  if (signals.length > 0 && signals.every((s) => !s.eventDate && !s.publishedDate && s.dateCertainty !== "EXACT")) {
    add("CAP_UNKNOWN_SIGNAL_DATE", "No signal carries a usable date, so recency cannot be established.");
  }
  if (countIndependentGroups(signals) <= 1 && countTier12Signals(signals) === 0 && signals.length > 0) {
    add("CAP_SINGLE_WEAK_SOURCE", "A single Tier-3/4 source carries every claim.");
  }
  const r = inputs.route;
  if (!r?.officialPortalUrl && !r?.verifiedContact && !r?.namedPerson && !r?.epcOrContractorRoute && !r?.registrationPath && !inputs.contacts.hasEmail && !inputs.contacts.hasPhone) {
    add("CAP_NO_ACTION_ROUTE", "No entity-specific route exists for sales to act on.");
  }
  if (inputs.evidence?.hasProductLevelEvidence === false || inputs.opportunities.length === 0) {
    add("CAP_NO_PRODUCT_EVIDENCE", "No product-level evidence — Ori-Plast-addressable scope is unproven.");
  }
  if (inputs.engineData?.["duplicateConfidence"] === "HIGH") {
    add("CAP_DUPLICATE_OPPORTUNITY", "High-confidence duplicate of an existing opportunity; merge into its evidence timeline.");
  }
  if (evidenceConfidence < DEFAULT_POLICY.tierA.evidenceConfidence && intent >= DEFAULT_POLICY.tierA.opportunityIntent) {
    add("CAP_LOW_EVIDENCE_CONFIDENCE", `Evidence confidence ${evidenceConfidence.toFixed(2)} is below the Tier-A floor of ${DEFAULT_POLICY.tierA.evidenceConfidence}.`);
  }

  // Every source is a KNOWN account-universe source. Asked by ROLE rather than
  // by signal type, because the signal type is the extractor's opinion and the
  // role is the source's nature: a directory cannot establish a procurement
  // event however the page was labelled. This is the structural half of "never
  // allow target-account evidence alone to become a live Tier-A opportunity".
  //
  // "Known" is load-bearing. An UNKNOWN host is not a directory — it is a host
  // this system could not classify, and a live run showed the difference: a
  // WAPCOS tender PDF, from a Jal Shakti PSU on a .co.in domain, was graded
  // UNKNOWN and capped here as though it were a marketplace listing. Unclassified
  // sources are held down by CAP_SINGLE_WEAK_SOURCE and their Tier-4 weighting,
  // which is the proportionate answer.
  if (signals.length > 0 && signals.every((s) => isKnownAccountUniverseRole(s.sourceRole ?? assessSource(s.sourceUrl).role))) {
    const roles = [...new Set(signals.map((s) => s.sourceRole ?? assessSource(s.sourceUrl).role))];
    add(
      "CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY",
      `Every source is account-universe only (${roles.join(", ")}). These establish who the organisation is, not that it is buying.`
    );
  }

  return caps;
}

// --------------------------------------------------------------- penalties

function evaluatePenalties(inputs: LeadQualificationInputs): AppliedPenalty[] {
  const signals = active(inputs.signals);
  const asOf = today(inputs);
  const out: AppliedPenalty[] = [];
  const add = (code: keyof typeof PENALTY_RULES, detail: string) => {
    const rule = PENALTY_RULES[code];
    out.push({ code, points: rule.points, label: rule.label, detail });
  };

  const dated = signals.map((s) => s.eventDate ?? s.publishedDate).filter((d): d is string => Boolean(d));
  if (dated.length > 0) {
    // Per engine, not a flat year. A six-month-old import manifest is stale
    // intent; a six-month-old tender with an open deadline is a live
    // opportunity. Applying one horizon to all fourteen engines was exactly the
    // "identical freshness assumptions for every engine" the audit rejects.
    const { staleAfterDays, note } = signalPack(inputs.engineType).freshnessWindow;
    const newest = dated.sort().at(-1)!;
    const cutoff = new Date(new Date(asOf).getTime() - staleAfterDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    if (newest < cutoff) {
      add("PEN_STALE_SIGNAL", `Newest signal is dated ${newest}, over ${staleAfterDays} days before ${asOf}. ${note}`);
    }
  }

  const geoPool = inputs.leadType === "EXPORT" ? PRIORITY_EXPORT_COUNTRIES : PRIORITY_STATES;
  if (inputs.geography && !geoPool.some((g) => g.toLowerCase() === inputs.geography!.toLowerCase())) {
    const config = engineConfig(inputs.engineType);
    if (config.defaultGeographies.length && !config.defaultGeographies.some((g) => g.toLowerCase() === inputs.geography!.toLowerCase())) {
      add("PEN_GEOGRAPHY_MISMATCH", `${inputs.geography} is outside this engine's priority markets.`);
    }
  }

  if (signals.length >= 2 && countIndependentGroups(signals) === 1) {
    add("PEN_NO_INDEPENDENT_CORROBORATION", "All supporting signals trace to a single origin.");
  }

  const inference = signals.filter((s) => s.factOrInference === "INFERENCE").length;
  if (signals.length > 0 && inference / signals.length > 0.5) {
    add("PEN_INFERENCE_HEAVY", `${inference} of ${signals.length} signals are inference rather than stated fact.`);
  }

  return out;
}

// ------------------------------------------------------------ class + main

function classify(
  overall: number,
  intent: number,
  actionability: number,
  accountFit: number,
  evidenceConfidence: number,
  gates: GateResult[],
  policy: ScoringPolicyConfig
): LeadClass {
  const allGatesPass = gates.every((g) => g.passed);

  if (
    allGatesPass &&
    overall >= policy.tierA.overallPriority &&
    intent >= policy.tierA.opportunityIntent &&
    actionability >= policy.tierA.actionability &&
    evidenceConfidence >= policy.tierA.evidenceConfidence
  ) {
    return "TIER_A_LIVE_OPPORTUNITY";
  }

  // Tier B tolerates thinner evidence, but never a dead or disqualified record.
  const blocking = gates.filter((g) => !g.passed).map((g) => g.code);
  const hardBlock = blocking.includes("GATE_NO_DISQUALIFIER") || blocking.includes("GATE_NAMED_ENTITY") || blocking.includes("GATE_CURRENT_TRIGGER");
  if (
    !hardBlock &&
    overall >= policy.tierB.overallPriority &&
    intent >= policy.tierB.opportunityIntent &&
    actionability >= policy.tierB.actionability &&
    evidenceConfidence >= policy.tierB.evidenceConfidence
  ) {
    return "TIER_B_QUALIFIED_OPPORTUNITY";
  }

  // Attractive company, no live trigger. This is the class that stops dealer
  // pages and competitor-adjacent accounts masquerading as opportunities.
  if (accountFit >= CLASS_FLOORS.strategicAccountMinFit) return "STRATEGIC_ACCOUNT_TO_QUALIFY";
  if (intent >= CLASS_FLOORS.watchlistMinIntent) return "WATCHLIST_SIGNAL";
  if (overall > CLASS_FLOORS.rejectedMaxOverall) return "RESEARCH_ONLY";
  return "REJECTED";
}

function buildTierAReason(leadClass: LeadClass, gates: GateResult[], caps: AppliedCap[], overall: number, policy: ScoringPolicyConfig): string {
  if (leadClass === "TIER_A_LIVE_OPPORTUNITY") {
    return `Tier A: all eight gates pass and Overall Priority ${overall} clears the ${policy.tierA.overallPriority} threshold with sufficient intent, actionability and evidence confidence.`;
  }
  const failed = gates.filter((g) => !g.passed);
  const parts: string[] = [];
  if (failed.length) {
    parts.push(`${failed.length} gate(s) failed: ${failed.map((g) => GATE_LABELS[g.code]).join("; ")}`);
  }
  if (caps.length) {
    parts.push(`capped at ${Math.min(...caps.map((c) => c.maxScore))} by ${caps.map((c) => c.code).join(", ")}`);
  }
  if (!parts.length) {
    parts.push(`Overall Priority ${overall} is below the Tier-A threshold of ${policy.tierA.overallPriority}`);
  }
  return `Not Tier A — ${parts.join(". ")}.`;
}

function buildUplift(gates: GateResult[], caps: AppliedCap[]): string[] {
  const uplift: string[] = [];
  const failedCodes = new Set(gates.filter((g) => !g.passed).map((g) => g.code));

  if (failedCodes.has("GATE_CURRENT_TRIGGER")) uplift.push("Find a cited current trigger: a live tender/RFQ, an award with an open package, a vendor-registration window, or a recent shipment record.");
  if (failedCodes.has("GATE_CREDIBLE_EVIDENCE")) uplift.push("Locate the official source — the owner's or authority's own NIT/BOQ, award notice or procurement page.");
  if (failedCodes.has("GATE_PRODUCT_FIT")) uplift.push("Establish the specific material, diameter/class or system required, separating addressable pipe scope from total project value.");
  if (failedCodes.has("GATE_COMMERCIAL_ROUTE")) uplift.push("Identify a route: the tender portal, a named procurement contact, or the appointed EPC/consultant.");
  if (failedCodes.has("GATE_FRESHNESS")) uplift.push("Confirm the current procurement stage and next milestone date, or a verified extension/rebid.");
  if (failedCodes.has("GATE_NAMED_ENTITY")) uplift.push("Resolve the actual buying organisation behind this page.");
  if (failedCodes.has("GATE_CONCRETE_ACTION")) uplift.push("Define an entity-specific next action with an owner and a due date.");

  for (const cap of caps) {
    if (cap.code === "CAP_AGGREGATOR_UNVERIFIED") uplift.push("Verify the aggregator listing against the official portal to lift the aggregator cap.");
    if (cap.code === "CAP_UNKNOWN_SIGNAL_DATE") uplift.push("Establish a publication or event date for at least one supporting signal.");
    if (cap.code === "CAP_SINGLE_WEAK_SOURCE") uplift.push("Add a materially independent second source, ideally Tier 1 or 2.");
    if (cap.code === "CAP_EXPIRED_TENDER") uplift.push("Check for an official extension, rebid or a follow-on package before pursuing.");
  }
  return [...new Set(uplift)];
}

function buildMissingFields(inputs: LeadQualificationInputs): string[] {
  const missing: string[] = [];
  if (!inputs.entity?.name) missing.push("entity name");
  if (!inputs.opportunities.length) missing.push("product opportunity");
  if (inputs.procurementWindow === "UNKNOWN") missing.push("procurement window");
  if (inputs.projectStage === "UNKNOWN") missing.push("project stage");
  if (!inputs.timing?.deadline && !inputs.timing?.nextMilestone) missing.push("deadline or next milestone");
  if (!inputs.contacts.hasEmail && !inputs.contacts.hasPhone && !inputs.route?.namedPerson && !inputs.route?.officialPortalUrl) missing.push("contact route");
  if (!inputs.action?.text) missing.push("next action");
  if (!inputs.action?.owner) missing.push("sales owner");
  if (inputs.opportunitySizeBand === "UNKNOWN") missing.push("opportunity size");
  return missing;
}

/**
 * Score a lead. Pure: no database, no clock (pass `asOfDate`), no randomness.
 */
export function scoreLead(inputs: LeadQualificationInputs): LeadScoreResult {
  const policy = inputs.policy ?? DEFAULT_POLICY;
  const rationale: string[] = [];

  const accountFitScores = scoreAccountFit(inputs);
  const intentScores = scoreOpportunityIntent(inputs);
  const actionabilityScores = scoreActionability(inputs);
  const { score: evidenceConfidence, components: evidenceComponents } = scoreEvidenceConfidence(inputs);

  const accountFit = clamp(sum(accountFitScores));
  const opportunityIntent = clamp(sum(intentScores));
  const actionability = clamp(sum(actionabilityScores));

  const config = engineConfig(inputs.engineType);
  const geoPool = inputs.leadType === "EXPORT" ? PRIORITY_EXPORT_COUNTRIES : PRIORITY_STATES;
  const strategicHit = inputs.opportunities.some((o) => config.strategicProducts.includes(o.productCategory) && o.confidence !== "LOW");
  const geoHit = Boolean(inputs.geography && geoPool.some((g) => g.toLowerCase() === inputs.geography!.toLowerCase()));
  const strategicAdjustment = clamp((strategicHit ? 60 : 0) + (geoHit ? 40 : 0));

  rationale.push(`Account Fit ${accountFit}/100`);
  rationale.push(`Opportunity Intent ${opportunityIntent}/100`);
  rationale.push(`Actionability ${actionability}/100`);
  rationale.push(`Evidence Confidence ${evidenceConfidence.toFixed(2)}`);

  const weighted =
    policy.weights.accountFit * accountFit +
    policy.weights.opportunityIntent * opportunityIntent +
    policy.weights.actionability * actionability +
    policy.weights.strategicAdjustment * strategicAdjustment;

  const penalties = evaluatePenalties(inputs);
  const penaltyTotal = penalties.reduce((t, p) => t + p.points, 0);
  if (penaltyTotal) rationale.push(`Penalties -${penaltyTotal} (${penalties.map((p) => p.code).join(", ")})`);

  const uncappedPriority = Math.round(clamp(weighted - penaltyTotal));

  const gates = evaluateGates(inputs, evidenceConfidence);
  const caps = evaluateCaps(inputs, opportunityIntent, evidenceConfidence);

  const capCeiling = caps.length ? Math.min(...caps.map((c) => c.maxScore)) : 100;
  const overallPriority = Math.min(uncappedPriority, capCeiling);
  if (caps.length) {
    rationale.push(`Capped at ${capCeiling} by ${caps.map((c) => c.code).join(", ")} (uncapped ${uncappedPriority})`);
  }

  let leadClass = classify(overallPriority, opportunityIntent, actionability, accountFit, evidenceConfidence, gates, policy);

  // A cap can only ever lower the class, never raise it.
  for (const cap of caps) {
    const ceiling = CAP_RULES[cap.code].maxClass;
    if (LEAD_CLASS_RANK[leadClass] > LEAD_CLASS_RANK[ceiling]) leadClass = ceiling;
  }

  return {
    overallPriority,
    accountFit,
    opportunityIntent,
    actionability,
    evidenceConfidence,
    strategicAdjustment,
    leadClass,
    gates,
    caps,
    penalties,
    subScores: { accountFit: accountFitScores, opportunityIntent: intentScores, actionability: actionabilityScores },
    evidenceComponents,
    missingFields: buildMissingFields(inputs),
    tierAReason: buildTierAReason(leadClass, gates, caps, overallPriority, policy),
    upliftEvidence: buildUplift(gates, caps),
    policyVersion: policy.version ?? SCORING_POLICY_VERSION,
    uncappedPriority,
    rationale,
  };
}
