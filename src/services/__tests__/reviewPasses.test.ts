import { describe, it, expect } from "vitest";
import { mockTriangulation, mockExportReview, mockFinalAudit } from "../mocks";

// Contracts for the Phase 3 lead-review mock verdicts, which drive the mock e2e
// path. The real prompts are exercised against the live API separately.

describe("mockTriangulation", () => {
  it("is a no-op: keeps every signal and its existing independence group", () => {
    const out = mockTriangulation(3) as { identityConsistent: boolean; signals: { index: number; keep: boolean; independentGroupKey: null }[] };
    expect(out.identityConsistent).toBe(true);
    expect(out.signals).toHaveLength(3);
    expect(out.signals.every((s) => s.keep === true && s.independentGroupKey === null)).toBe(true);
    expect(out.signals.map((s) => s.index)).toEqual([0, 1, 2]);
  });
});

describe("mockExportReview", () => {
  it("passes a genuine distributor with at least 2 evidence types", () => {
    const out = mockExportReview("Gulf Pipes Trading") as { isBuyer: boolean; verdict: string; distinctEvidenceCount: number };
    expect(out.isBuyer).toBe(true);
    expect(out.verdict).toBe("PASS");
    expect(out.distinctEvidenceCount).toBeGreaterThanOrEqual(2);
  });
});

describe("mockFinalAudit", () => {
  it("PASSes a lead with a known window and confirmed product fit", () => {
    const out = mockFinalAudit({
      procurementWindow: { window: "NEAR_TERM" },
      productOpportunities: [{ confidence: "HIGH" }],
      evidenceSignals: [{}, {}],
    }) as { decision: string };
    expect(out.decision).toBe("PASS");
  });

  it("DEMOTEs a lead with an unknown window or no confirmed product fit", () => {
    const unknownWindow = mockFinalAudit({
      procurementWindow: { window: "UNKNOWN" },
      productOpportunities: [{ confidence: "HIGH" }],
      evidenceSignals: [{}],
    }) as { decision: string };
    expect(unknownWindow.decision).toBe("DEMOTE");

    const noProduct = mockFinalAudit({
      procurementWindow: { window: "NEAR_TERM" },
      productOpportunities: [{ confidence: "LOW" }],
      evidenceSignals: [{}],
    }) as { decision: string };
    expect(noProduct.decision).toBe("DEMOTE");
  });
});
