// Official-source recovery must prove event identity, not domain plausibility.
//
// The behaviour being replaced: Stage B took the first search result whose host
// looked governmental and set `hasOfficialConfirmation = true`, which lifted
// CAP_AGGREGATOR_UNVERIFIED. A PHED tenders index page, or last year's NIT from
// the same division, was enough. These tests pin the rule the audit specified:
// one unique strong identifier, or two independent matching attributes, and any
// conflict is disqualifying.

import { describe, expect, it } from "vitest";
import { buildFingerprint, extractReference, normaliseReference, opportunityKeyFor } from "../opportunityFingerprint";
import { matchOfficialCandidate, refineMatchSemantically } from "../officialSourceMatch";

const MALDA = buildFingerprint({
  issuer: "West Bengal PHED Malda Division",
  title: "Supply of uPVC pressure pipes for Malda district water supply scheme",
  reference: "NIT No. WBPHED/EE/MD/NIeT_09 of 2025-2026",
  geography: "West Bengal",
  products: ["uPVC pipes"],
  closingDate: "2026-09-15",
});

describe("reference normalisation", () => {
  it("treats the same tender written two ways as one key", () => {
    expect(normaliseReference("NIT No. WBPHED/EE/MD/NIeT_09 of 2025-2026")).toBe(
      normaliseReference("wbphed / ee / md / niet_09 / 2025-2026")
    );
  });

  it("keeps different financial years apart", () => {
    expect(normaliseReference("WBPHED/EE/MD/NIeT_09 of 2025-2026")).not.toBe(
      normaliseReference("WBPHED/EE/MD/NIeT_09 of 2024-2025")
    );
  });

  it("rejects text that is not a reference", () => {
    expect(normaliseReference("Public Health Engineering Department")).toBeNull();
    expect(normaliseReference("09")).toBeNull();
    expect(normaliseReference("")).toBeNull();
  });

  it("pulls a labelled reference out of page prose", () => {
    const found = extractReference(
      "Public Health Engineering Department. Tender No. WBPHED/EE/MD/NIeT_09 of 2025-2026, closing 15 Sep 2026."
    );
    expect(normaliseReference(found)).toBe(normaliseReference("WBPHED/EE/MD/NIeT_09/2025-2026"));
  });
});

describe("matching an official candidate to the event", () => {
  it("accepts the authority's own notice for the same reference", () => {
    const candidate = buildFingerprint({
      title: "e-Tender WBPHED/EE/MD/NIeT_09 of 2025-2026 — Malda water supply",
      text: "Tender No. WBPHED/EE/MD/NIeT_09 of 2025-2026 published by PHED Malda Division.",
      geography: "West Bengal",
      products: ["uPVC pipes"],
    });
    const result = matchOfficialCandidate(MALDA, candidate);
    expect(result.accepted).toBe(true);
    expect(result.method).toBe("REFERENCE");
    expect(result.matchedFields).toContain("reference");
  });

  it("rejects a different tender number from the same authority", () => {
    const candidate = buildFingerprint({
      title: "e-Tender WBPHED/EE/MD/NIeT_14 of 2025-2026 — Malda pump house civil work",
      text: "Tender No. WBPHED/EE/MD/NIeT_14 of 2025-2026.",
      geography: "West Bengal",
    });
    const result = matchOfficialCandidate(MALDA, candidate);
    expect(result.accepted).toBe(false);
    expect(result.method).toBe("CONFLICT");
    expect(result.conflicts.join(" ")).toContain("reference");
  });

  it("rejects a similar tender title from a different state", () => {
    const candidate = buildFingerprint({
      title: "Supply of uPVC pressure pipes for district water supply scheme",
      geography: "Bihar",
      products: ["uPVC pipes"],
    });
    const result = matchOfficialCandidate(MALDA, candidate);
    expect(result.accepted).toBe(false);
    expect(result.conflicts.join(" ")).toContain("geography");
  });

  it("rejects the same scheme's tender from a different year", () => {
    const candidate = buildFingerprint({
      title: "Supply of uPVC pressure pipes for Malda district water supply scheme",
      geography: "West Bengal",
      products: ["uPVC pipes"],
      closingDate: "2025-09-12",
    });
    const result = matchOfficialCandidate(MALDA, candidate);
    expect(result.accepted).toBe(false);
    expect(result.conflicts.join(" ")).toContain("closingDate");
  });

  it("accepts on two independent attributes when no reference is available", () => {
    const candidate = buildFingerprint({
      title: "Supply of uPVC pressure pipes for Malda district water supply scheme",
      geography: "West Bengal",
      products: ["uPVC pipes"],
    });
    const result = matchOfficialCandidate(MALDA, candidate);
    expect(result.accepted).toBe(true);
    expect(result.method).toBe("ATTRIBUTES");
    expect(result.matchedFields.length).toBeGreaterThanOrEqual(2);
  });

  it("refuses a bare authority index page that agrees on nothing specific", () => {
    const candidate = buildFingerprint({ title: "Tenders — Public Health Engineering Department" });
    const result = matchOfficialCandidate(MALDA, candidate);
    expect(result.accepted).toBe(false);
    expect(result.method).toBe("INSUFFICIENT");
  });
});

describe("semantic tie-break", () => {
  const inconclusive = buildFingerprint({ title: "Water supply scheme package 3 — pipe supply", geography: "West Bengal" });

  it("never overturns a conflict", async () => {
    const conflicting = buildFingerprint({ title: "Pipe supply", geography: "Bihar" });
    const deterministic = matchOfficialCandidate(MALDA, conflicting);
    const refined = await refineMatchSemantically(deterministic, MALDA, conflicting, async () => ({
      sameEvent: true,
      confidence: 0.99,
      reason: "model is confident",
    }));
    expect(refined.accepted).toBe(false);
    expect(refined.method).toBe("CONFLICT");
  });

  it("still requires one corroborating attribute", async () => {
    const nothingInCommon = buildFingerprint({ title: "Some procurement" });
    const deterministic = matchOfficialCandidate(MALDA, nothingInCommon);
    const refined = await refineMatchSemantically(deterministic, MALDA, nothingInCommon, async () => ({
      sameEvent: true,
      confidence: 0.9,
      reason: "reads like the same scheme",
    }));
    expect(refined.accepted).toBe(false);
    expect(refined.reason).toContain("no attribute corroborates");
  });

  it("accepts with capped confidence when corroborated", async () => {
    const deterministic = matchOfficialCandidate(MALDA, inconclusive);
    expect(deterministic.method).toBe("INSUFFICIENT");
    const refined = await refineMatchSemantically(deterministic, MALDA, inconclusive, async () => ({
      sameEvent: true,
      confidence: 0.95,
      reason: "same scheme and package",
    }));
    expect(refined.accepted).toBe(true);
    // Semantic agreement is weaker evidence than a reference number and must
    // never claim the confidence of one.
    expect(refined.confidence).toBeLessThanOrEqual(0.65);
  });

  it("leaves the candidate unmatched when the comparison is unavailable", async () => {
    const deterministic = matchOfficialCandidate(MALDA, inconclusive);
    const refined = await refineMatchSemantically(deterministic, MALDA, inconclusive, async () => null);
    expect(refined.accepted).toBe(false);
    expect(refined.method).toBe("INSUFFICIENT");
  });
});

describe("opportunity keys", () => {
  it("uses the reference number when there is one", () => {
    expect(opportunityKeyFor(MALDA)).toBe(normaliseReference("WBPHED/EE/MD/NIeT_09/2025-2026"));
  });

  it("separates two schemes from one department when there is not", () => {
    const malda = buildFingerprint({ issuer: "WB PHED", title: "Malda district water supply distribution network", geography: "West Bengal" });
    const purulia = buildFingerprint({ issuer: "WB PHED", title: "Purulia district water supply distribution network", geography: "West Bengal" });
    expect(opportunityKeyFor(malda)).not.toBe(opportunityKeyFor(purulia));
  });

  it("returns null rather than a key that would merge unidentified records", () => {
    expect(opportunityKeyFor(buildFingerprint({ title: "Tender" }))).toBeNull();
  });
});
