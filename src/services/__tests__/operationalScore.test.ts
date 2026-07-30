// One score, and it is the one that gets stored.
//
// Conversion persisted the v4 score to the lead row and RETURNED the v2 total
// (`pipeline.ts:727` against `:790`), then priced enrichment off v2 as well. So
// the API said one number, the row held another, and the decision about whether
// to spend a Clay credit was made by a third. This test file pins the property
// that makes those disagreements impossible: there is exactly one scorer, and
// every surface reads its output.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SCORING_POLICY_VERSION, DEFAULT_POLICY, bandForClass, validatePolicy } from "@/lib/scoringPolicy";
import { scoreLead } from "../leadScoring";
import { inputsFromAnalysis } from "../qualificationInputs";
import { analyzeWithRules } from "../llmInference";
import { enrichmentPriorityFor } from "../scoring";

const PIPELINE = readFileSync(join(process.cwd(), "src/services/pipeline.ts"), "utf8");

describe("the v2 scorer is out of the operational path", () => {
  it("is not imported by the pipeline at all", () => {
    expect(PIPELINE).not.toMatch(/\bscoreLeadV2\b/);
    expect(PIPELINE).not.toMatch(/\bbandForScore\b/);
  });

  it("returns the score it persisted", () => {
    // Both statements read the same `v3` object. Written as a source assertion
    // because the alternative — standing up Prisma, a campaign and a raw result
    // in a unit test — would test the harness more than the rule.
    expect(PIPELINE).toMatch(/score: v3\.overallPriority,/);
    expect(PIPELINE).toMatch(/total: v3\.overallPriority,/);
  });

  it("prices enrichment off the persisted score", () => {
    const enrichCalls = PIPELINE.match(/enrichmentPriorityFor\(\{\s*score: ([^,]+),/g) ?? [];
    expect(enrichCalls.length).toBeGreaterThanOrEqual(2);
    for (const call of enrichCalls) {
      expect(call).toContain("v3.overallPriority");
    }
  });

  it("gates page extraction on the same scorer, uncapped", () => {
    // Uncapped on purpose: at discovery time there is no route and no
    // product-level evidence, so the caps that will rightly hold the final score
    // down have not been earned or refuted yet.
    expect(PIPELINE).toMatch(/preScoreBreakdown\.uncappedPriority >= minScore/);
    expect(PIPELINE).toMatch(/preScore: preScoreBreakdown\.uncappedPriority,/);
  });
});

describe("scoring policy v4.0.0", () => {
  it("is stamped on every score the scorer produces", () => {
    expect(SCORING_POLICY_VERSION).toBe("v4.0.0");
    const analysis = analyzeWithRules({
      engineType: "DOMESTIC_PROJECT",
      leadType: "DOMESTIC",
      geography: "West Bengal",
      title: "PHED tender for uPVC pipes",
      snippet: "Water supply scheme, uPVC pipe supply, closing 15 Sep 2026.",
      url: "https://wbphed.gov.in/t/9",
      pageText: null,
      contacts: { emails: [], phones: [] },
      preScore: 0,
    });
    const scored = scoreLead(
      inputsFromAnalysis(analysis, {
        engineType: "DOMESTIC_PROJECT",
        leadType: "DOMESTIC",
        geography: "West Bengal",
        url: "https://wbphed.gov.in/t/9",
        hasEmail: false,
        hasPhone: false,
        asOfDate: "2026-07-28",
        accessedDate: "2026-07-28",
        extractedBy: "RULES",
      })
    );
    expect(scored.policyVersion).toBe("v4.0.0");
  });

  it("keeps the v3 dimension model — the weight redesign is a later release", () => {
    // Stated as a test so the version bump cannot be read as "the Phase-4
    // six-dimension model shipped". It did not.
    expect(Object.keys(DEFAULT_POLICY.weights).sort()).toEqual(
      ["accountFit", "actionability", "opportunityIntent", "strategicAdjustment"].sort()
    );
    expect(validatePolicy(DEFAULT_POLICY)).toEqual([]);
  });

  it("derives the display band from the class, never the other way round", () => {
    expect(bandForClass("TIER_A_LIVE_OPPORTUNITY")).toBe("IMMEDIATE_HOT");
    expect(bandForClass("STRATEGIC_ACCOUNT_TO_QUALIFY")).toBe("QUALIFIED_NURTURE");
    expect(bandForClass("REJECTED")).toBe("REJECT");
  });
});

describe("enrichment priority follows the operational score", () => {
  const base = {
    independentSignalGroups: 2,
    productFitConfirmed: true,
    windowKnown: true,
    duplicateRisk: "NONE",
    hasWebsiteOrDomain: true,
    hasDecisionMakerContact: false,
  };

  it("refuses to spend on a lead below the threshold", () => {
    expect(enrichmentPriorityFor({ ...base, score: 40 }).priority).toBe("DO_NOT_ENRICH");
  });

  it("spends first on a strong lead with no contact", () => {
    expect(enrichmentPriorityFor({ ...base, score: 88 }).priority).toBe("ENRICH_NOW");
  });

  it("never spends without confirmed product fit, whatever the score", () => {
    expect(enrichmentPriorityFor({ ...base, score: 95, productFitConfirmed: false }).priority).toBe("DO_NOT_ENRICH");
  });
});

describe("asynchronous enrichment re-scores", () => {
  const CALLBACK = readFileSync(join(process.cwd(), "src/app/api/webhooks/clay/route.ts"), "utf8");

  it("stores contacts before re-scoring, not after", () => {
    const storeAt = CALLBACK.indexOf("prisma.contact.create");
    const rescoreAt = CALLBACK.indexOf("await rescoreLead(");
    expect(storeAt).toBeGreaterThan(-1);
    expect(rescoreAt).toBeGreaterThan(storeAt);
  });

  it("ignores a duplicated delivery rather than doubling the contacts", () => {
    expect(CALLBACK).toMatch(/findFirst/);
    expect(CALLBACK).toMatch(/if \(existing\) continue;/);
  });

  it("records why the score moved", () => {
    expect(CALLBACK).toMatch(/reason: `Clay callback/);
  });

  it("re-scores on every enrichment path, not just Clay", () => {
    for (const reason of ["Clay enrichment", "Apollo enrichment", "Nimble enrichment"]) {
      expect(PIPELINE, reason).toContain(reason);
    }
  });
});
