import { describe, it, expect } from "vitest";
import { computePropensity, type PropensityInputs } from "../propensity";
import { buildSeedProfile, scoreLookalike } from "../lookalike";

function inputs(o: Partial<PropensityInputs> = {}): PropensityInputs {
  return {
    fitScore: 0, activeSignalCount: 0, windowKnown: false, productBreadth: 0,
    hasWebsite: false, hasContacts: false, yearsOperating: null, branchCount: null, isCustomerOrRepeat: false,
    ...o,
  };
}

describe("computePropensity", () => {
  it("is deterministic", () => {
    const a = computePropensity(inputs({ fitScore: 80, activeSignalCount: 2, windowKnown: true }));
    const b = computePropensity(inputs({ fitScore: 80, activeSignalCount: 2, windowKnown: true }));
    expect(a).toEqual(b);
  });

  it("stays within 0–100 and never returns a priority band", () => {
    const max = computePropensity(inputs({ fitScore: 100, activeSignalCount: 10, windowKnown: true, productBreadth: 10, hasWebsite: true, hasContacts: true, yearsOperating: 30, branchCount: 10, isCustomerOrRepeat: true }));
    expect(max.score).toBeLessThanOrEqual(100);
    expect(max.score).toBeGreaterThanOrEqual(0);
    // advisory: no band field exists on the result
    expect(max).not.toHaveProperty("band");
    expect(max).not.toHaveProperty("priorityBand");
  });

  it("empty account scores near zero", () => {
    expect(computePropensity(inputs()).score).toBe(0);
  });

  it("probabilities are monotonic: qualify ≥ quote ≥ firstOrder180 ≥ repeat", () => {
    const p = computePropensity(inputs({ fitScore: 90, activeSignalCount: 3, windowKnown: true, productBreadth: 4, hasWebsite: true, hasContacts: true })).probabilities;
    expect(p.qualify).toBeGreaterThanOrEqual(p.quote);
    expect(p.quote).toBeGreaterThanOrEqual(p.firstOrder180);
    expect(p.firstOrder180).toBeGreaterThanOrEqual(p.repeat);
  });

  it("higher fit yields higher propensity, all else equal", () => {
    const lo = computePropensity(inputs({ fitScore: 30 })).score;
    const hi = computePropensity(inputs({ fitScore: 90 })).score;
    expect(hi).toBeGreaterThan(lo);
  });

  it("confidence is capped for the unlabelled rule model", () => {
    const p = computePropensity(inputs({ fitScore: 100, activeSignalCount: 10, windowKnown: true, productBreadth: 10, hasWebsite: true, hasContacts: true, yearsOperating: 30, branchCount: 10, isCustomerOrRepeat: true }));
    expect(p.confidence).toBeLessThanOrEqual(0.7);
  });
});

describe("lookalike scoring", () => {
  const seeds = [
    { products: JSON.stringify(["CPVC pipes and fittings", "SWR pipes and drainage"]), geography: "West Bengal", accountType: "DEALER" },
    { products: JSON.stringify(["CPVC pipes and fittings"]), geography: "West Bengal", accountType: "DEALER" },
  ];

  it("a candidate matching products+geo+type scores high", () => {
    const profile = buildSeedProfile(seeds);
    const { score } = scoreLookalike({ products: ["CPVC pipes and fittings", "SWR pipes and drainage"], geography: "West Bengal", accountType: "DEALER", fitScore: 80 }, profile);
    expect(score).toBeGreaterThanOrEqual(70);
  });

  it("an unrelated candidate scores low", () => {
    const profile = buildSeedProfile(seeds);
    const { score } = scoreLookalike({ products: ["Plant and sapling guards"], geography: "Kerala", accountType: "PROJECT", fitScore: 10 }, profile);
    expect(score).toBeLessThan(20);
  });

  it("is deterministic", () => {
    const profile = buildSeedProfile(seeds);
    const c = { products: ["CPVC pipes and fittings"], geography: "West Bengal", accountType: "DEALER", fitScore: 60 };
    expect(scoreLookalike(c, profile)).toEqual(scoreLookalike(c, profile));
  });
});
