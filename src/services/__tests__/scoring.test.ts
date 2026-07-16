import { describe, it, expect } from "vitest";
import { priorityBandForScore } from "@/lib/constants";
import { scoreLeadV2, enforceHotGates, countIndependentGroups, enrichmentPriorityFor, type EngineScoreInputs } from "../scoring";

function inputs(overrides: Partial<EngineScoreInputs> = {}): EngineScoreInputs {
  return {
    engineType: "DOMESTIC_PROJECT",
    leadType: "DOMESTIC",
    procurementWindow: "UNKNOWN",
    projectStage: "UNKNOWN",
    opportunitySizeBand: "UNKNOWN",
    geography: "West Bengal",
    signals: [],
    chain: [],
    opportunities: [],
    historical: [],
    accountProfile: null,
    contacts: { hasEmail: false, hasPhone: false },
    engineData: null,
    ...overrides,
  };
}

const strongSignal = (type: string, group: string, tier = 1) => ({
  signalType: type,
  sourceTier: tier,
  confidence: 0.9,
  independentSignalGroup: group,
  status: "ACTIVE",
});

describe("priorityBandForScore boundaries", () => {
  it.each([
    [44, "REJECT"],
    [45, "WATCHLIST"],
    [59, "WATCHLIST"],
    [60, "QUALIFIED_NURTURE"],
    [74, "QUALIFIED_NURTURE"],
    [75, "HOT"],
    [84, "HOT"],
    [85, "IMMEDIATE_HOT"],
    [100, "IMMEDIATE_HOT"],
  ])("score %i → %s", (score, band) => {
    expect(priorityBandForScore(score)).toBe(band);
  });
});

describe("scoreLeadV2", () => {
  it("scores an empty lead near zero", () => {
    const s = scoreLeadV2(inputs());
    expect(s.total).toBeLessThan(15);
    expect(s.needLikelihood).toBe(0);
    expect(s.procurementTiming).toBe(0);
  });

  it("gives full procurement timing for an immediate window", () => {
    const s = scoreLeadV2(inputs({ procurementWindow: "IMMEDIATE" }));
    expect(s.procurementTiming).toBe(25);
  });

  it("gives 20 timing points for an active MEP package", () => {
    const s = scoreLeadV2(inputs({ projectStage: "MEP_TENDERING" }));
    expect(s.procurementTiming).toBe(20);
  });

  it("gives 3 timing points for announcement only", () => {
    const s = scoreLeadV2(inputs({ projectStage: "ANNOUNCED", procurementWindow: "LONG_TERM" }));
    expect(s.procurementTiming).toBe(3);
  });

  it("scores explicit-need signals into needLikelihood", () => {
    const s = scoreLeadV2(inputs({ signals: [strongSignal("PROCUREMENT_NOTICE", "g1")] }));
    expect(s.subcomponents.explicitRequirement.points).toBeGreaterThanOrEqual(12);
  });

  it("clamps the engine modifier to ±8", () => {
    // SIPHONIC with everything boosted would exceed 8 raw (3+3+2+1=9)
    const s = scoreLeadV2(
      inputs({
        engineType: "SIPHONIC_DRAINAGE",
        projectStage: "ROOFING_ENVELOPE",
        signals: [strongSignal("ROOFING_PROGRESS", "g1")],
        chain: [{ role: "MEP_CONSULTANT", personName: null, orgName: "Meinhardt", influence: "HIGH", identified: true }],
        engineData: { roofAreaSqm: 50000 },
      })
    );
    expect(s.engineModifier).toBeLessThanOrEqual(8);
    expect(s.engineModifier).toBeGreaterThan(0);
  });

  it("caps a positive modifier so a weak base cannot reach Hot (≤74)", () => {
    // Construct a base close to 70 and a big positive modifier
    const base = scoreLeadV2(
      inputs({
        engineType: "SIPHONIC_DRAINAGE",
        projectStage: "ROOFING_ENVELOPE",
        procurementWindow: "IMMEDIATE",
        opportunitySizeBand: "HIGH",
        signals: [strongSignal("PROCUREMENT_NOTICE", "g1")],
        chain: [{ role: "MEP_CONSULTANT", personName: null, orgName: "X", influence: "HIGH", identified: true }],
        engineData: { roofAreaSqm: 50000 },
      })
    );
    const baseTotal = base.total - base.engineModifier;
    if (baseTotal < 70) {
      expect(base.total).toBeLessThanOrEqual(74);
    } else {
      expect(base.total).toBe(Math.min(100, baseTotal + base.engineModifier));
    }
  });

  it("computes the advisory evidence-quality readout (10/10 for 2 independent Tier-1 signals)", () => {
    const s = scoreLeadV2(inputs({ signals: [strongSignal("PROJECT_ANNOUNCEMENT", "g1"), strongSignal("MEP_AWARD", "g2")] }));
    expect(s.evidenceQuality.max).toBe(10);
    expect(s.evidenceQuality.points).toBe(10); // 4 independent + 3 tier-1/2 + 3 consistency
  });

  it("counts fact vs inference signals in the evidence-quality readout", () => {
    const s = scoreLeadV2(
      inputs({
        signals: [
          { ...strongSignal("PROJECT_ANNOUNCEMENT", "g1"), factOrInference: "FACT" },
          { ...strongSignal("MEP_AWARD", "g2"), factOrInference: "INFERENCE" },
        ],
      })
    );
    expect(s.evidenceQuality.factCount).toBe(1);
    expect(s.evidenceQuality.inferenceCount).toBe(1);
  });

  it("keeps evidence quality advisory — it is NOT added to the total", () => {
    const s = scoreLeadV2(inputs({ signals: [strongSignal("PROJECT_ANNOUNCEMENT", "g1"), strongSignal("MEP_AWARD", "g2")] }));
    const base = s.needLikelihood + s.procurementTiming + s.commercialAttractiveness + s.actionability + s.engineModifier;
    expect(s.total).toBe(Math.max(0, Math.min(100, base)));
    expect(s.evidenceQuality.points).toBeGreaterThan(0); // has value, but excluded from total
  });
});

describe("countIndependentGroups", () => {
  it("counts distinct groups and standalone signals", () => {
    expect(
      countIndependentGroups([
        { independentSignalGroup: "a" },
        { independentSignalGroup: "a" },
        { independentSignalGroup: "b" },
        { independentSignalGroup: null },
      ])
    ).toBe(3);
  });

  it("ignores dismissed signals", () => {
    expect(
      countIndependentGroups([
        { independentSignalGroup: "a", status: "DISMISSED" },
        { independentSignalGroup: "b", status: "ACTIVE" },
      ])
    ).toBe(1);
  });
});

describe("enforceHotGates", () => {
  const hotInputs = inputs({
    procurementWindow: "NEAR_TERM",
    signals: [strongSignal("PROCUREMENT_NOTICE", "g1"), strongSignal("CONSULTANT_APPOINTMENT", "g2")],
    opportunities: [{ productCategory: "CPVC pipes and fittings", confidence: "HIGH", estValueBand: "HIGH" }],
  });

  it("keeps HOT when all gates pass", () => {
    expect(enforceHotGates("HOT", hotInputs)).toEqual({ band: "HOT", demotions: [] });
  });

  it("demotes with a single independent signal group", () => {
    const single = { ...hotInputs, signals: [strongSignal("PROCUREMENT_NOTICE", "g1"), strongSignal("CONSULTANT_APPOINTMENT", "g1")] };
    const r = enforceHotGates("IMMEDIATE_HOT", single);
    expect(r.band).toBe("QUALIFIED_NURTURE");
    expect(r.demotions.join()).toContain("independent");
  });

  it("demotes without a Tier 1/2 source", () => {
    const weak = { ...hotInputs, signals: [strongSignal("PROCUREMENT_NOTICE", "g1", 4), strongSignal("CONSULTANT_APPOINTMENT", "g2", 3)] };
    const r = enforceHotGates("HOT", weak);
    expect(r.band).toBe("QUALIFIED_NURTURE");
  });

  it("demotes with an unknown procurement window", () => {
    const r = enforceHotGates("HOT", { ...hotInputs, procurementWindow: "UNKNOWN" });
    expect(r.band).toBe("QUALIFIED_NURTURE");
  });

  it("demotes an unresolved high-confidence duplicate", () => {
    const r = enforceHotGates("HOT", { ...hotInputs, engineData: { duplicateConfidence: "HIGH" } });
    expect(r.band).toBe("QUALIFIED_NURTURE");
  });

  it("leaves non-hot bands untouched", () => {
    expect(enforceHotGates("WATCHLIST", inputs()).band).toBe("WATCHLIST");
  });
});

describe("enrichmentPriorityFor", () => {
  const base = {
    score: 90,
    independentSignalGroups: 2,
    productFitConfirmed: true,
    windowKnown: true,
    duplicateRisk: "NONE",
    hasWebsiteOrDomain: true,
    hasDecisionMakerContact: false,
  };

  it("recommends ENRICH_NOW for a high-score lead with no DM", () => {
    expect(enrichmentPriorityFor(base).priority).toBe("ENRICH_NOW");
  });

  it("blocks below the 75 threshold", () => {
    expect(enrichmentPriorityFor({ ...base, score: 74 }).priority).toBe("DO_NOT_ENRICH");
  });

  it("requires two independent signals", () => {
    expect(enrichmentPriorityFor({ ...base, independentSignalGroups: 1 }).priority).toBe("MANUAL_REVIEW");
  });

  it("manual-reviews duplicates", () => {
    expect(enrichmentPriorityFor({ ...base, duplicateRisk: "HIGH" }).priority).toBe("MANUAL_REVIEW");
  });

  it("never enriches without product fit", () => {
    expect(enrichmentPriorityFor({ ...base, productFitConfirmed: false }).priority).toBe("DO_NOT_ENRICH");
  });
});
