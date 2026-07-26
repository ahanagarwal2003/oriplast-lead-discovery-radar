// Outcome vocabulary and metric arithmetic. The database-backed paths are
// exercised by the audit script; these pin the pure logic that decides what
// counts as progress and how conversion is computed.

import { describe, it, expect } from "vitest";
import {
  OUTCOME_STAGES,
  OUTCOME_STAGE_LABELS,
  FUNNEL_ORDER,
  TERMINAL_STAGES,
  REJECTION_REASONS,
  REJECTION_REASON_LABELS,
  isOutcomeStage,
  type OutcomeStage,
} from "../outcomes";

describe("outcome vocabulary", () => {
  it("labels every stage", () => {
    for (const s of OUTCOME_STAGES) {
      expect(OUTCOME_STAGE_LABELS[s]).toBeTruthy();
    }
  });

  it("covers the full funnel the prompt requires", () => {
    for (const required of [
      "APPROVED", "REJECTED", "DUPLICATE", "CONTACT_FOUND", "CONTACTED", "REPLIED",
      "MEETING_BOOKED", "SAMPLE_REQUESTED", "VENDOR_REGISTRATION_STARTED",
      "VENDOR_REGISTRATION_COMPLETED", "QUOTATION_SENT", "NEGOTIATION",
      "ORDER_WON", "LOST", "NO_RESPONSE",
    ]) {
      expect(OUTCOME_STAGES).toContain(required as OutcomeStage);
    }
  });

  it("keeps terminal states out of the progress funnel", () => {
    // A lost deal is not a further step along the funnel; counting it as one
    // would inflate every stage-conversion rate below it.
    for (const t of TERMINAL_STAGES) {
      expect(FUNNEL_ORDER).not.toContain(t);
    }
  });

  it("orders the funnel from approval to order", () => {
    expect(FUNNEL_ORDER[0]).toBe("APPROVED");
    expect(FUNNEL_ORDER.at(-1)).toBe("ORDER_WON");
    expect(FUNNEL_ORDER.indexOf("CONTACTED")).toBeLessThan(FUNNEL_ORDER.indexOf("REPLIED"));
    expect(FUNNEL_ORDER.indexOf("QUOTATION_SENT")).toBeLessThan(FUNNEL_ORDER.indexOf("ORDER_WON"));
  });

  it("validates stage names", () => {
    expect(isOutcomeStage("ORDER_WON")).toBe(true);
    expect(isOutcomeStage("ORDERED")).toBe(false);
  });

  it("labels every rejection reason so the loop can learn from it", () => {
    for (const r of REJECTION_REASONS) {
      expect(REJECTION_REASON_LABELS[r]).toBeTruthy();
    }
    // The reasons must map onto the failures the scorer can actually act on.
    expect(REJECTION_REASONS).toContain("NO_CURRENT_DEMAND");
    expect(REJECTION_REASONS).toContain("COMPETITOR_OR_MANUFACTURER");
    expect(REJECTION_REASONS).toContain("EVIDENCE_TOO_WEAK");
  });
});

describe("margin arithmetic", () => {
  // Gross margin is a percentage of each order, so summing percentages would
  // let a ₹10k order move the reported margin as much as a ₹10 crore one.
  function weightedMargin(orders: { value: number; marginPct: number }[]): number {
    const revenue = orders.reduce((t, o) => t + o.value, 0);
    const margin = orders.reduce((t, o) => t + (o.value * o.marginPct) / 100, 0);
    return revenue === 0 ? 0 : Math.round((margin / revenue) * 1000) / 10;
  }

  it("weights margin by order value", () => {
    const orders = [
      { value: 10_000, marginPct: 50 },
      { value: 990_000, marginPct: 10 },
    ];
    // A naive average of the percentages would report 30%.
    expect(weightedMargin(orders)).toBeCloseTo(10.4, 1);
  });

  it("returns zero rather than dividing by zero with no orders", () => {
    expect(weightedMargin([])).toBe(0);
  });
});
