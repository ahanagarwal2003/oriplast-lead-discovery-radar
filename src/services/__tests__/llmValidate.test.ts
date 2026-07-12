import { describe, it, expect } from "vitest";
import { validateAnalysis, analyzeWithRules } from "../llmInference";
import { mockLlmAnalysis } from "../mocks";

describe("validateAnalysis", () => {
  it("accepts every mock fixture as valid", () => {
    for (const probe of ["ambuja siliguri township", "al madina almadina distributor", "hydroponic greenhouse", "random travel content"]) {
      const analysis = validateAnalysis(mockLlmAnalysis(probe));
      expect(analysis.whyNow.length).toBeGreaterThan(0);
      expect(analysis.overallConfidence).toBeGreaterThanOrEqual(0);
      expect(analysis.overallConfidence).toBeLessThanOrEqual(1);
    }
  });

  it("drops signals with unknown types and clamps confidences", () => {
    const analysis = validateAnalysis({
      evidenceSignals: [
        { signalType: "NOT_A_REAL_TYPE", title: "bad" },
        { signalType: "PROCUREMENT_NOTICE", title: "good", confidence: 7 },
      ],
      projectStage: { stage: "IMAGINARY_STAGE", confidence: -1, rationale: "x" },
      procurementWindow: { window: "TOMORROW", confidence: 2 },
      routeToMarket: "SPACESHIP",
      enrichmentRecommendation: { priority: "SPEND_EVERYTHING", reason: "no" },
    });
    expect(analysis.evidenceSignals).toHaveLength(1);
    expect(analysis.evidenceSignals[0].confidence).toBe(1);
    expect(analysis.projectStage.stage).toBe("UNKNOWN");
    expect(analysis.procurementWindow.window).toBe("UNKNOWN");
    expect(analysis.routeToMarket).toBe("UNKNOWN");
    expect(analysis.enrichmentRecommendation.priority).toBe("MANUAL_REVIEW");
  });

  it("drops product opportunities with unknown categories", () => {
    const analysis = validateAnalysis({
      productOpportunities: [
        { productCategory: "Flying carpets", confidence: "HIGH" },
        { productCategory: "CPVC pipes and fittings", confidence: "HIGH" },
      ],
    });
    expect(analysis.productOpportunities).toHaveLength(1);
    expect(analysis.productOpportunities[0].productCategory).toBe("CPVC pipes and fittings");
  });

  it("parses engineDataJson and rejects malformed JSON", () => {
    const good = validateAnalysis({ engineDataJson: '{"roofAreaSqm": 25000}' });
    expect(good.engineData).toEqual({ roofAreaSqm: 25000 });
    const bad = validateAnalysis({ engineDataJson: "not json{" });
    expect(bad.engineData).toBeNull();
  });

  it("caps array lengths", () => {
    const analysis = validateAnalysis({
      evidenceSignals: Array.from({ length: 30 }, (_, i) => ({ signalType: "OTHER", title: `s${i}` })),
    });
    expect(analysis.evidenceSignals.length).toBeLessThanOrEqual(12);
  });
});

describe("analyzeWithRules", () => {
  const input = {
    engineType: "DOMESTIC_PROJECT",
    leadType: "DOMESTIC",
    geography: "West Bengal",
    title: "Township construction underway in Siliguri",
    snippet: "Civil work in progress; plumbing package expected. Residential township with apartments.",
    url: "https://www.newsportal.example/siliguri",
    pageText: null,
    contacts: { emails: [], phones: [] },
    preScore: 0,
  };

  it("is structurally unable to reach Hot (single independence group, low confidence)", () => {
    const analysis = analyzeWithRules(input);
    const groups = new Set(analysis.evidenceSignals.map((s) => s.independentGroupKey));
    expect(groups.size).toBeLessThanOrEqual(1);
    for (const s of analysis.evidenceSignals) expect(s.confidence).toBeLessThanOrEqual(0.5);
    expect(analysis.overallConfidence).toBeLessThanOrEqual(0.5);
  });

  it("infers a stage and window from keywords", () => {
    const analysis = analyzeWithRules(input);
    expect(analysis.projectStage.stage).not.toBe("UNKNOWN");
    expect(analysis.procurementWindow.window).not.toBe("UNKNOWN");
  });

  it("returns UNKNOWNs for keyword-free text", () => {
    const analysis = analyzeWithRules({ ...input, title: "quarterly report", snippet: "financial results overview" });
    expect(analysis.projectStage.stage).toBe("UNKNOWN");
  });
});
