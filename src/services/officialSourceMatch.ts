// Decide whether an official-looking page is the official page for THIS event.
//
// Stage B used to take the first search result whose host looked governmental
// and call the lead confirmed. That is not verification — "phed.wb.gov.in has a
// tenders page" says nothing about the Malda water-supply tender the lead is
// about. It lifted CAP_AGGREGATOR_UNVERIFIED on evidence that did not exist.
//
// The rule here is the prompt's: accept on ONE unique strong identifier (a
// matching reference number) or TWO independent matching attributes, and reject
// outright on any conflicting reference, buyer, location or date. Conflict beats
// everything — a page that agrees on three attributes and disagrees on the
// tender number is a different tender by the same department.
//
// Claude may be asked to compare two event descriptions when the deterministic
// pass is inconclusive. It classifies; it never scores, and it can only move a
// candidate from "inconclusive" to accepted/rejected, never overturn a conflict.

import type { OpportunityFingerprint, AttributeComparison } from "./opportunityFingerprint";
import { compareFingerprints } from "./opportunityFingerprint";

export type MatchMethod = "REFERENCE" | "ATTRIBUTES" | "SEMANTIC" | "CONFLICT" | "INSUFFICIENT";

export interface OfficialMatchResult {
  accepted: boolean;
  /** 0–1. Traceability, not a score: it records how the decision was reached. */
  confidence: number;
  method: MatchMethod;
  matchedFields: string[];
  conflicts: string[];
  /** Reviewer-readable justification for accepting or rejecting. */
  reason: string;
  comparisons: AttributeComparison[];
}

/** Attributes strong enough to count towards the two-attribute rule. A shared
 *  publication month is not one: half the tenders in a state share it. */
const CORROBORATING_FIELDS = ["issuer", "title", "geography", "closingDate", "product"];

/**
 * Deterministic match. Runs first and decides on its own whenever it can.
 *
 * Returns `method: "INSUFFICIENT"` when there is neither a conflict nor enough
 * agreement — that is the only case where a semantic comparison is worth paying
 * for.
 */
export function matchOfficialCandidate(
  event: OpportunityFingerprint,
  candidate: OpportunityFingerprint
): OfficialMatchResult {
  const comparisons = compareFingerprints(event, candidate);
  const conflicts = comparisons.filter((c) => c.verdict === "CONFLICT");
  const matched = comparisons.filter((c) => c.verdict === "MATCH");
  const matchedFields = matched.map((c) => c.field);

  // A conflict is disqualifying, full stop. Two tenders from one department in
  // one district differ only by reference number and closing date, so tolerating
  // a mismatch on either is how the wrong NIT gets attached to a lead.
  if (conflicts.length > 0) {
    return {
      accepted: false,
      confidence: 0,
      method: "CONFLICT",
      matchedFields,
      conflicts: conflicts.map((c) => `${c.field}: ${c.detail}`),
      reason: `Rejected — conflicting ${conflicts.map((c) => c.field).join(", ")}. ${conflicts[0].detail}.`,
      comparisons,
    };
  }

  if (matchedFields.includes("reference")) {
    return {
      accepted: true,
      confidence: 0.95,
      method: "REFERENCE",
      matchedFields,
      conflicts: [],
      reason: `Accepted — both records cite reference ${event.referenceKey}, with no conflicting attribute.`,
      comparisons,
    };
  }

  const corroborating = matchedFields.filter((f) => CORROBORATING_FIELDS.includes(f));
  if (corroborating.length >= 2) {
    return {
      accepted: true,
      confidence: corroborating.length >= 3 ? 0.85 : 0.7,
      method: "ATTRIBUTES",
      matchedFields,
      conflicts: [],
      reason: `Accepted — ${corroborating.length} independent attributes agree (${corroborating.join(", ")}) and none conflict.`,
      comparisons,
    };
  }

  return {
    accepted: false,
    confidence: 0,
    method: "INSUFFICIENT",
    matchedFields,
    conflicts: [],
    reason:
      corroborating.length === 1
        ? `Not matched — only ${corroborating[0]} agrees; one attribute is not enough to prove it is the same event.`
        : "Not matched — no reference number and no two attributes in agreement.",
    comparisons,
  };
}

/** What a semantic comparison returns. Deliberately narrow: same event or not. */
export interface SemanticEventVerdict {
  sameEvent: boolean;
  confidence: number;
  reason: string;
}

/**
 * Second pass for inconclusive candidates.
 *
 * `compare` is injected so this stays pure and testable, and so the LLM call
 * site keeps its own budget gate. A null verdict (LLM disabled, over budget,
 * malformed output) leaves the deterministic result untouched — the candidate
 * stays unmatched, which is the safe direction.
 */
export async function refineMatchSemantically(
  deterministic: OfficialMatchResult,
  event: OpportunityFingerprint,
  candidate: OpportunityFingerprint,
  compare: (a: OpportunityFingerprint, b: OpportunityFingerprint) => Promise<SemanticEventVerdict | null>
): Promise<OfficialMatchResult> {
  // A conflict is never re-litigated, and an accepted match needs no help.
  if (deterministic.method !== "INSUFFICIENT") return deterministic;

  const verdict = await compare(event, candidate);
  if (!verdict) return deterministic;

  if (!verdict.sameEvent) {
    return {
      ...deterministic,
      accepted: false,
      method: "SEMANTIC",
      reason: `Not matched — semantic comparison judged these different events: ${verdict.reason}`,
    };
  }

  // Semantic agreement alone is a weaker basis than a reference number, so it
  // still requires one corroborating attribute and caps its own confidence.
  const corroborating = deterministic.matchedFields.filter((f) => CORROBORATING_FIELDS.includes(f));
  if (corroborating.length === 0) {
    return {
      ...deterministic,
      accepted: false,
      method: "SEMANTIC",
      reason: `Not matched — semantic comparison suggested the same event but no attribute corroborates it: ${verdict.reason}`,
    };
  }

  return {
    ...deterministic,
    accepted: true,
    confidence: Math.min(0.65, verdict.confidence),
    method: "SEMANTIC",
    reason: `Accepted — semantic comparison judged the same event, corroborated by ${corroborating.join(", ")}: ${verdict.reason}`,
  };
}
