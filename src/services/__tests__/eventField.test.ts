import { describe, it, expect } from "vitest";
import { consentAllowed } from "../eventWorkflow";
import { scoreCluster } from "../fieldPlanning";

describe("consentAllowed — event lead consent gate", () => {
  it("blocks any opted-out record regardless of source", () => {
    expect(consentAllowed("EXHIBITOR", "OPTED_OUT")).toBe(false);
    expect(consentAllowed("VISITOR_OPTIN", "OPTED_OUT")).toBe(false);
  });

  it("requires explicit consent for visitor-derived sources", () => {
    expect(consentAllowed("VISITOR_OPTIN", "CONSENTED")).toBe(true);
    expect(consentAllowed("VISITOR_OPTIN", "PUBLIC")).toBe(false);
    expect(consentAllowed("VISITOR_OPTIN", "UNKNOWN")).toBe(false);
    expect(consentAllowed("CARD_SCAN", "LEGITIMATE_INTEREST")).toBe(false);
    expect(consentAllowed("CARD_SCAN", "CONSENTED")).toBe(true);
  });

  it("allows public exhibitor/speaker/partner lists", () => {
    expect(consentAllowed("EXHIBITOR", "PUBLIC")).toBe(true);
    expect(consentAllowed("SPEAKER", "UNKNOWN")).toBe(true);
    expect(consentAllowed("HOSTED_BUYER", "LEGITIMATE_INTEREST")).toBe(true);
  });
});

describe("scoreCluster", () => {
  const acct = (fitScore: number, leadCount = 0, competitor: string | null = null) => ({
    id: "x", name: "n", fitScore, city: null, state: null, phone: null, email: null, competitorBrands: competitor, leadCount,
  });

  it("is deterministic", () => {
    const a = scoreCluster([acct(80), acct(60)]);
    const b = scoreCluster([acct(80), acct(60)]);
    expect(a).toEqual(b);
  });

  it("empty cluster scores zero", () => {
    const s = scoreCluster([]);
    expect(s.opportunityScore).toBe(0);
    expect(s.priorityScore).toBe(0);
    expect(s.coverageGap).toBe(0);
  });

  it("coverage gap reflects untapped accounts", () => {
    const s = scoreCluster([acct(50, 0), acct(50, 0), acct(50, 1), acct(50, 1)]);
    expect(s.existingCoverage).toBe(2);
    expect(s.coverageGap).toBe(50);
  });

  it("detects competitor presence", () => {
    expect(scoreCluster([acct(50, 0, '["Astral"]')]).competitorPresence).toBe(true);
    expect(scoreCluster([acct(50, 0, "[]")]).competitorPresence).toBe(false);
    expect(scoreCluster([acct(50, 0, null)]).competitorPresence).toBe(false);
  });

  it("opportunity score is the mean fit", () => {
    expect(scoreCluster([acct(100), acct(0)]).opportunityScore).toBe(50);
  });
});
