// Scoring policy v3 — the single source of truth for every threshold, weight,
// gate and cap in lead qualification.
//
// Why this file exists: in v2 the thresholds were scattered across scoring.ts,
// constants.ts, creditControl.ts and the engine registry, so "what makes a lead
// Hot?" had four partial answers and changing one drifted from the others. The
// prompt requires thresholds to be "configurable and validated against labelled
// data, not hard-coded across multiple files". Everything lives here; other
// modules import, never redefine.
//
// The model separates what v2 conflated:
//
//   Account Fit        — is this organisation structurally attractive?
//   Opportunity Intent — is there a credible, CURRENT buying trigger?
//   Actionability      — can sales act now, through a known route?
//   Evidence Confidence— how strongly do sources support the claims?
//   Overall Priority   — deterministic result of the above, after gates and caps
//
// A company that sells pipes may be a fine target account and still not be a
// live opportunity. Strong account fit must never conceal missing intent.

// ---------------------------------------------------------------- versioning

/**
 * Bump on ANY change to weights, thresholds, gates or caps. Stamped onto every
 * persisted score so a number can always be traced to the rules that produced
 * it, and so re-scoring under a new policy is visible rather than silent.
 *
 * v4.0.0 keeps v3's dimensions, weights and thresholds unchanged. What changed
 * is the input: evidence now persists in full, official sources are matched
 * before they count, government opportunities reach the scorer at all, and the
 * concrete-action gate applies the entity-specificity test rather than passing
 * on route type alone. Same rules, materially different — and more honest —
 * evidence, so the same lead can legitimately score differently under v4 than
 * it did under v3. The version records that.
 *
 * The audit's Phase-4 redesign (a six-dimension model with Commercial
 * Attractiveness and Timing as first-class dimensions, and explicit anchor
 * bands) is NOT in this release.
 */
export const SCORING_POLICY_VERSION = "v4.0.0";

// -------------------------------------------------------------- lead classes

export const LEAD_CLASSES = [
  "TIER_A_LIVE_OPPORTUNITY",
  "TIER_B_QUALIFIED_OPPORTUNITY",
  "STRATEGIC_ACCOUNT_TO_QUALIFY",
  "WATCHLIST_SIGNAL",
  "RESEARCH_ONLY",
  "REJECTED",
] as const;
export type LeadClass = (typeof LEAD_CLASSES)[number];

export const LEAD_CLASS_LABELS: Record<LeadClass, string> = {
  TIER_A_LIVE_OPPORTUNITY: "Tier A — Live opportunity",
  TIER_B_QUALIFIED_OPPORTUNITY: "Tier B — Qualified opportunity",
  STRATEGIC_ACCOUNT_TO_QUALIFY: "Strategic account — to qualify",
  WATCHLIST_SIGNAL: "Watchlist signal",
  RESEARCH_ONLY: "Research only",
  REJECTED: "Rejected",
};

/** Ranked worst-to-best so a cap can only ever move a lead DOWN. */
export const LEAD_CLASS_RANK: Record<LeadClass, number> = {
  REJECTED: 0,
  RESEARCH_ONLY: 1,
  WATCHLIST_SIGNAL: 2,
  STRATEGIC_ACCOUNT_TO_QUALIFY: 3,
  TIER_B_QUALIFIED_OPPORTUNITY: 4,
  TIER_A_LIVE_OPPORTUNITY: 5,
};

// ----------------------------------------------------------------- weighting

export interface DimensionWeights {
  accountFit: number;
  opportunityIntent: number;
  actionability: number;
  strategicAdjustment: number;
}

/** Intent carries the most weight: the workbooks' central failure was scoring
 *  account attractiveness as if it were demand. */
export const DIMENSION_WEIGHTS: DimensionWeights = {
  accountFit: 0.3,
  opportunityIntent: 0.4,
  actionability: 0.25,
  strategicAdjustment: 0.05,
};

/** Per-dimension sub-weights, straight from the prompt's tables. Each block
 *  sums to 100 so a dimension is always expressed on a 0–100 scale. */
export const ACCOUNT_FIT_WEIGHTS = {
  buyerChannelTypeFit: 20,
  productPortfolioFit: 20,
  geographyLogisticsFit: 10,
  estimatedScaleVolume: 15,
  strategicImportance: 10,
  evidenceOfPurchasing: 15,
  reachabilityRouteQuality: 10,
} as const;

export const OPPORTUNITY_INTENT_WEIGHTS = {
  explicitDemandTrigger: 30,
  recencyTiming: 20,
  procurementStage: 15,
  productSpecificationMatch: 15,
  quantityValueEvidence: 10,
  activeSupplierEvaluation: 10,
} as const;

export const ACTIONABILITY_WEIGHTS = {
  verifiedRouteToAct: 25,
  identifiedDecisionMaker: 20,
  clearActionWithin72h: 20,
  qualificationPathKnown: 15,
  deadlineOrMilestoneKnown: 10,
  assignedOwnerAndChannel: 10,
} as const;

/** Evidence Confidence components (0–1 each), averaged by these weights. */
export const EVIDENCE_CONFIDENCE_WEIGHTS = {
  sourceAuthority: 0.25,
  sourceIndependence: 0.2,
  claimToSourceCoverage: 0.15,
  extractionConfidence: 0.1,
  dateCertainty: 0.15,
  entityCertainty: 0.1,
  crossSourceConsistency: 0.05,
} as const;

// ---------------------------------------------------------------- thresholds

export interface TierThresholds {
  overallPriority: number;
  opportunityIntent: number;
  actionability: number;
  evidenceConfidence: number;
}

export const TIER_A_THRESHOLDS: TierThresholds = {
  overallPriority: 82,
  opportunityIntent: 75,
  actionability: 70,
  evidenceConfidence: 0.75,
};

/** Tier B is a genuine opportunity that is not yet fully proven — real intent,
 *  but thinner evidence or a less certain route. */
export const TIER_B_THRESHOLDS: TierThresholds = {
  overallPriority: 65,
  opportunityIntent: 55,
  actionability: 45,
  evidenceConfidence: 0.55,
};

/** Below Tier B, class is decided by which dimension is carrying the lead:
 *  attractive company but no live trigger is a strategic account, not a lead. */
export const CLASS_FLOORS = {
  /** Account fit at or above this with sub-Tier-B intent → strategic account. */
  strategicAccountMinFit: 55,
  /** Any live-ish intent below Tier B → watchlist rather than research. */
  watchlistMinIntent: 30,
  /** Below this overall, the record is not worth a reviewer's attention. */
  rejectedMaxOverall: 20,
} as const;

// ---------------------------------------------------------------- gate codes

export const GATE_CODES = [
  "GATE_NAMED_ENTITY",
  "GATE_CURRENT_TRIGGER",
  "GATE_PRODUCT_FIT",
  "GATE_FRESHNESS",
  "GATE_CREDIBLE_EVIDENCE",
  "GATE_COMMERCIAL_ROUTE",
  "GATE_CONCRETE_ACTION",
  "GATE_NO_DISQUALIFIER",
] as const;
export type GateCode = (typeof GATE_CODES)[number];

export const GATE_LABELS: Record<GateCode, string> = {
  GATE_NAMED_ENTITY: "A real, named buying entity is identified",
  GATE_CURRENT_TRIGGER: "An explicit, cited current buying trigger exists",
  GATE_PRODUCT_FIT: "The required material/system/application is explicit",
  GATE_FRESHNESS: "A live date, future milestone or verified recent signal",
  GATE_CREDIBLE_EVIDENCE: "One authoritative source, or two independent credible ones",
  GATE_COMMERCIAL_ROUTE: "At least one actionable route to the buyer is known",
  GATE_CONCRETE_ACTION: "An entity-specific next action with owner and deadline",
  GATE_NO_DISQUALIFIER: "No competitor, duplicate, mismatch or expiry disqualifier",
};

export interface GateResult {
  code: GateCode;
  passed: boolean;
  /** Why it passed or failed, in reviewer-readable terms. */
  detail: string;
}

// ----------------------------------------------------------------- cap table

export const CAP_CODES = [
  "CAP_PRODUCT_LISTING_NO_DEMAND",
  "CAP_GENERIC_PROJECT_NEWS",
  "CAP_AGGREGATOR_UNVERIFIED",
  "CAP_EXPIRED_TENDER",
  "CAP_UNKNOWN_SIGNAL_DATE",
  "CAP_SINGLE_WEAK_SOURCE",
  "CAP_NO_ACTION_ROUTE",
  "CAP_NO_PRODUCT_EVIDENCE",
  "CAP_RECONSTRUCTED_SOURCE",
  "CAP_SUSPECTED_COMPETITOR",
  "CAP_DUPLICATE_OPPORTUNITY",
  "CAP_LOW_EVIDENCE_CONFIDENCE",
  "CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY",
] as const;
export type CapCode = (typeof CAP_CODES)[number];

export interface CapRule {
  code: CapCode;
  /** Hard ceiling on Overall Priority when this cap fires. */
  maxScore: number;
  /** Class ceiling. A cap can only lower the class, never raise it. */
  maxClass: LeadClass;
  label: string;
}

/**
 * Caps are ceilings, not penalties. A capped lead keeps its dimension scores —
 * so a reviewer can see the opportunity was attractive — but its Overall
 * Priority and class are held down, with the reason code visible.
 *
 * This is the mechanism that fixes the workbooks: an Ashirvad distributor page
 * scored 100 because it genuinely was a good account. Under this table it keeps
 * its account fit and lands at 54 / Strategic Account, with the reason attached.
 */
export const CAP_RULES: Record<CapCode, CapRule> = {
  CAP_PRODUCT_LISTING_NO_DEMAND: {
    code: "CAP_PRODUCT_LISTING_NO_DEMAND",
    maxScore: 54,
    maxClass: "STRATEGIC_ACCOUNT_TO_QUALIFY",
    label: "Product listing, dealer page or catalogue with no current demand signal",
  },
  CAP_GENERIC_PROJECT_NEWS: {
    code: "CAP_GENERIC_PROJECT_NEWS",
    maxScore: 49,
    maxClass: "WATCHLIST_SIGNAL",
    label: "Generic project news with no relevant pipe/fitting package identified",
  },
  CAP_AGGREGATOR_UNVERIFIED: {
    code: "CAP_AGGREGATOR_UNVERIFIED",
    maxScore: 59,
    maxClass: "TIER_B_QUALIFIED_OPPORTUNITY",
    label: "Tender aggregator without official NIT/BOQ verification",
  },
  CAP_EXPIRED_TENDER: {
    code: "CAP_EXPIRED_TENDER",
    maxScore: 25,
    maxClass: "WATCHLIST_SIGNAL",
    label: "Expired tender with no verified extension or rebid",
  },
  CAP_UNKNOWN_SIGNAL_DATE: {
    code: "CAP_UNKNOWN_SIGNAL_DATE",
    maxScore: 64,
    maxClass: "TIER_B_QUALIFIED_OPPORTUNITY",
    label: "Signal date unknown — recency cannot be established",
  },
  CAP_SINGLE_WEAK_SOURCE: {
    code: "CAP_SINGLE_WEAK_SOURCE",
    maxScore: 59,
    maxClass: "TIER_B_QUALIFIED_OPPORTUNITY",
    label: "Only one weak or secondary source supports the claim",
  },
  CAP_NO_ACTION_ROUTE: {
    code: "CAP_NO_ACTION_ROUTE",
    maxScore: 64,
    maxClass: "TIER_B_QUALIFIED_OPPORTUNITY",
    label: "No entity-specific action route is known",
  },
  CAP_NO_PRODUCT_EVIDENCE: {
    code: "CAP_NO_PRODUCT_EVIDENCE",
    maxScore: 54,
    maxClass: "STRATEGIC_ACCOUNT_TO_QUALIFY",
    label: "No product-level evidence — addressable scope unproven",
  },
  CAP_RECONSTRUCTED_SOURCE: {
    code: "CAP_RECONSTRUCTED_SOURCE",
    maxScore: 39,
    maxClass: "RESEARCH_ONLY",
    label: "Reconstructed or missing source link — claim is not traceable",
  },
  CAP_SUSPECTED_COMPETITOR: {
    code: "CAP_SUSPECTED_COMPETITOR",
    maxScore: 0,
    maxClass: "REJECTED",
    label: "Suspected competitor or manufacturer rather than a buyer",
  },
  CAP_DUPLICATE_OPPORTUNITY: {
    code: "CAP_DUPLICATE_OPPORTUNITY",
    maxScore: 30,
    maxClass: "RESEARCH_ONLY",
    label: "Duplicate or near-duplicate of an existing opportunity",
  },
  CAP_LOW_EVIDENCE_CONFIDENCE: {
    code: "CAP_LOW_EVIDENCE_CONFIDENCE",
    maxScore: 59,
    maxClass: "TIER_B_QUALIFIED_OPPORTUNITY",
    label: "Evidence confidence below the Tier-A floor",
  },
  /**
   * Every source is an account-universe source: a directory, a marketplace, an
   * aggregator, or an unclassified page.
   *
   * The distinction this enforces is the audit's core discovery principle —
   * target-account evidence must never become a live opportunity. It was
   * previously enforced only by SIGNAL TYPE, via
   * CAP_PRODUCT_LISTING_NO_DEMAND, which meant an extractor that labelled a
   * directory page PROCUREMENT_NOTICE walked straight past it. Nothing asked
   * whether a directory can establish a procurement event at all. It cannot,
   * whatever the page is labelled.
   */
  CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY: {
    code: "CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY",
    maxScore: 35,
    maxClass: "STRATEGIC_ACCOUNT_TO_QUALIFY",
    label: "Only directory, marketplace or aggregator sources — account universe, not demand",
  },
};

export interface AppliedCap {
  code: CapCode;
  maxScore: number;
  label: string;
  /** The specific finding that triggered this cap on THIS lead. */
  detail: string;
}

// ------------------------------------------------------------------ penalties

export const PENALTY_CODES = [
  "PEN_STALE_SIGNAL",
  "PEN_GEOGRAPHY_MISMATCH",
  "PEN_NO_INDEPENDENT_CORROBORATION",
  "PEN_INFERENCE_HEAVY",
] as const;
export type PenaltyCode = (typeof PENALTY_CODES)[number];

export const PENALTY_RULES: Record<PenaltyCode, { points: number; label: string }> = {
  PEN_STALE_SIGNAL: { points: 8, label: "Newest supporting signal is over 12 months old" },
  PEN_GEOGRAPHY_MISMATCH: { points: 6, label: "Geography outside the engine's serviceable market" },
  PEN_NO_INDEPENDENT_CORROBORATION: { points: 6, label: "All signals trace to a single origin" },
  PEN_INFERENCE_HEAVY: { points: 5, label: "Majority of signals are inference rather than stated fact" },
};

export interface AppliedPenalty {
  code: PenaltyCode;
  points: number;
  label: string;
  detail: string;
}

// -------------------------------------------------------------------- config

/**
 * The runtime-overridable slice of the policy. Overrides arrive as AppSettings
 * so thresholds can be calibrated against labelled data without a deploy —
 * but they are validated here, because a malformed threshold silently
 * reclassifying the whole pipeline is exactly the failure mode being fixed.
 */
export interface ScoringPolicyConfig {
  weights: DimensionWeights;
  tierA: TierThresholds;
  tierB: TierThresholds;
  version: string;
}

export const DEFAULT_POLICY: ScoringPolicyConfig = {
  weights: DIMENSION_WEIGHTS,
  tierA: TIER_A_THRESHOLDS,
  tierB: TIER_B_THRESHOLDS,
  version: SCORING_POLICY_VERSION,
};

export function validatePolicy(config: ScoringPolicyConfig): string[] {
  const errors: string[] = [];
  const w = config.weights;
  const sum = w.accountFit + w.opportunityIntent + w.actionability + w.strategicAdjustment;
  if (Math.abs(sum - 1) > 0.001) {
    errors.push(`Dimension weights must sum to 1.0 (got ${sum.toFixed(3)}).`);
  }
  for (const [key, value] of Object.entries(w)) {
    if (value < 0 || value > 1) errors.push(`Weight ${key} must be between 0 and 1 (got ${value}).`);
  }
  for (const [name, t] of [
    ["tierA", config.tierA],
    ["tierB", config.tierB],
  ] as const) {
    if (t.overallPriority < 0 || t.overallPriority > 100) errors.push(`${name}.overallPriority must be 0–100.`);
    if (t.opportunityIntent < 0 || t.opportunityIntent > 100) errors.push(`${name}.opportunityIntent must be 0–100.`);
    if (t.actionability < 0 || t.actionability > 100) errors.push(`${name}.actionability must be 0–100.`);
    if (t.evidenceConfidence < 0 || t.evidenceConfidence > 1) errors.push(`${name}.evidenceConfidence must be 0–1.`);
  }
  // Tier A must be strictly harder than Tier B on every axis, or the classes
  // invert and a weaker lead outranks a stronger one.
  if (config.tierA.overallPriority <= config.tierB.overallPriority) {
    errors.push("Tier-A overall threshold must exceed Tier-B's.");
  }
  if (config.tierA.opportunityIntent <= config.tierB.opportunityIntent) {
    errors.push("Tier-A intent threshold must exceed Tier-B's.");
  }
  if (config.tierA.evidenceConfidence <= config.tierB.evidenceConfidence) {
    errors.push("Tier-A evidence-confidence threshold must exceed Tier-B's.");
  }
  return errors;
}

// --------------------------------------------------------- band compatibility

import type { PriorityBand } from "./constants";

/**
 * The v2 `priorityBand` column and the ~30 pages and badges that read it stay
 * alive during the migration. Band becomes a DERIVED display value of class —
 * never an input to any decision.
 */
export function bandForClass(leadClass: LeadClass): PriorityBand {
  switch (leadClass) {
    case "TIER_A_LIVE_OPPORTUNITY":
      return "IMMEDIATE_HOT";
    case "TIER_B_QUALIFIED_OPPORTUNITY":
      return "HOT";
    case "STRATEGIC_ACCOUNT_TO_QUALIFY":
      return "QUALIFIED_NURTURE";
    case "WATCHLIST_SIGNAL":
    case "RESEARCH_ONLY":
      return "WATCHLIST";
    case "REJECTED":
      return "REJECT";
  }
}
