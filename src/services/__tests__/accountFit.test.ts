import { describe, it, expect } from "vitest";
import { scoreAccountFit, type AccountFitInputs } from "../accountFit";
import { accountFitBand } from "@/lib/constants";

function inputs(overrides: Partial<AccountFitInputs> = {}): AccountFitInputs {
  return {
    bestIndustryFitScore: null,
    industryCodeCount: 0,
    country: null,
    state: null,
    leadType: "DOMESTIC",
    employeeBand: null,
    yearsOperating: null,
    branchCount: null,
    productsCarried: null,
    brandsCarried: null,
    ...overrides,
  };
}

describe("scoreAccountFit", () => {
  it("is deterministic — same inputs give the same score", () => {
    const a = scoreAccountFit(inputs({ bestIndustryFitScore: 90, industryCodeCount: 2, state: "West Bengal" }));
    const b = scoreAccountFit(inputs({ bestIndustryFitScore: 90, industryCodeCount: 2, state: "West Bengal" }));
    expect(a.total).toBe(b.total);
    expect(a.band).toBe(b.band);
  });

  it("scores an empty account POOR_FIT", () => {
    const r = scoreAccountFit(inputs());
    expect(r.total).toBe(0);
    expect(r.band).toBe("POOR_FIT");
  });

  it("a high-fit MEP contractor in a priority state scores HIGH_FIT", () => {
    const r = scoreAccountFit(
      inputs({
        bestIndustryFitScore: 95,
        industryCodeCount: 1,
        state: "West Bengal",
        employeeBand: "51-200",
        yearsOperating: 18,
        branchCount: 4,
        productsCarried: ["CPVC pipes and fittings", "SWR pipes and drainage"],
      })
    );
    expect(r.total).toBeGreaterThanOrEqual(70);
    expect(r.band).toBe("HIGH_FIT");
  });

  it("never exceeds 100 and never goes below 0", () => {
    const max = scoreAccountFit(
      inputs({ bestIndustryFitScore: 100, industryCodeCount: 5, state: "West Bengal", employeeBand: "500+", yearsOperating: 40, branchCount: 20, productsCarried: ["a", "b", "c", "d", "e", "f"] })
    );
    expect(max.total).toBeLessThanOrEqual(100);
    expect(max.total).toBeGreaterThanOrEqual(0);
  });

  it("industry fit dominates but cannot alone make HIGH_FIT (need-independent, but multi-factor)", () => {
    // industry 40 only → 40 → LOW_FIT band (structural fit needs breadth)
    const r = scoreAccountFit(inputs({ bestIndustryFitScore: 100, industryCodeCount: 1 }));
    expect(r.subcomponents.industryFit.points).toBe(40);
    expect(r.band).not.toBe("HIGH_FIT");
  });

  it("priority geography beats non-priority geography", () => {
    const priority = scoreAccountFit(inputs({ state: "West Bengal" }));
    const other = scoreAccountFit(inputs({ state: "Goa" }));
    expect(priority.subcomponents.geographyFit.points).toBeGreaterThan(other.subcomponents.geographyFit.points);
  });
});

describe("accountFitBand thresholds", () => {
  it.each([
    [70, "HIGH_FIT"],
    [69, "MEDIUM_FIT"],
    [50, "MEDIUM_FIT"],
    [49, "LOW_FIT"],
    [30, "LOW_FIT"],
    [29, "POOR_FIT"],
    [0, "POOR_FIT"],
  ] as const)("%i → %s", (score, band) => {
    expect(accountFitBand(score)).toBe(band);
  });
});
