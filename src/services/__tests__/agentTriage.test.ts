import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  validateRecommendation,
  rulesSourceReview,
  rulesDuplicate,
  rulesEnrichment,
  rulesContact,
  rulesLeadDecision,
} from "../agentTriage";
import { confirmRouteFor } from "../../lib/agentActionRoutes";
import { AGENT_QUEUE_ACTIONS } from "../../lib/constants";

describe("validateRecommendation", () => {
  it("accepts an action valid for the queue", () => {
    const v = validateRecommendation("SOURCE_REVIEW", { action: "EXTRACT", confidence: 0.8, reasoning: "ok" });
    expect(v).toEqual({ action: "EXTRACT", confidence: 0.8, reasoning: "ok" });
  });

  it("rejects an action not valid for the queue", () => {
    // MERGE belongs to DUPLICATE, not SOURCE_REVIEW
    expect(validateRecommendation("SOURCE_REVIEW", { action: "MERGE", confidence: 0.9, reasoning: "x" })).toBeNull();
    // ENRICH_CLAY is never a duplicate action
    expect(validateRecommendation("DUPLICATE", { action: "ENRICH_CLAY", confidence: 0.9, reasoning: "x" })).toBeNull();
  });

  it("rejects malformed input", () => {
    expect(validateRecommendation("CONTACT", null)).toBeNull();
    expect(validateRecommendation("CONTACT", { action: 123 })).toBeNull();
    expect(validateRecommendation("CONTACT", {})).toBeNull();
  });

  it("clamps confidence to [0,1] and defaults missing reasoning", () => {
    const hi = validateRecommendation("CONTACT", { action: "KEEP", confidence: 5, reasoning: "" });
    expect(hi?.confidence).toBe(1);
    expect(typeof hi?.reasoning).toBe("string");
    expect(hi?.reasoning.length).toBeGreaterThan(0);
    const lo = validateRecommendation("CONTACT", { action: "REJECT", confidence: -2, reasoning: "no" });
    expect(lo?.confidence).toBe(0);
  });
});

describe("rules engine", () => {
  it("only ever emits actions valid for the queue", () => {
    const cases = [
      ["SOURCE_REVIEW", rulesSourceReview({ preScore: 40, prequalified: true, duplicateRisk: "NONE", processingStatus: "NEW", minFirecrawl: 15 })],
      ["SOURCE_REVIEW", rulesSourceReview({ preScore: 5, prequalified: true, duplicateRisk: "NONE", processingStatus: "NEW", minFirecrawl: 15 })],
      ["SOURCE_REVIEW", rulesSourceReview({ preScore: 40, prequalified: true, duplicateRisk: "HIGH", processingStatus: "NEW", minFirecrawl: 15 })],
      ["SOURCE_REVIEW", rulesSourceReview({ preScore: 40, prequalified: false, duplicateRisk: "NONE", processingStatus: "NEW", minFirecrawl: 15 })],
      ["DUPLICATE", rulesDuplicate({ confidence: "HIGH", matchedFields: "domain" })],
      ["DUPLICATE", rulesDuplicate({ confidence: "LOW", matchedFields: "name" })],
      ["ENRICHMENT", rulesEnrichment({ score: 80, clayStatus: "NOT_RUN", independentSignalGroups: 3, hasProductFit: true, procurementWindow: "NEAR_TERM", duplicateConfidence: "NONE", decisionMakers: 0, minClay: 75, minApollo: 85, clayUsable: true })],
      ["ENRICHMENT", rulesEnrichment({ score: 50, clayStatus: "NOT_RUN", independentSignalGroups: 1, hasProductFit: false, procurementWindow: "UNKNOWN", duplicateConfidence: "NONE", decisionMakers: 0, minClay: 75, minApollo: 85, clayUsable: true })],
      ["CONTACT", rulesContact({ personaCategory: "PROCUREMENT", hasEmail: true, hasPhone: false, title: "Head of Procurement" })],
      ["CONTACT", rulesContact({ personaCategory: "OTHER", hasEmail: false, hasPhone: false, title: null })],
      ["LEAD_DECISION", rulesLeadDecision({ score: 90 })],
      ["LEAD_DECISION", rulesLeadDecision({ score: 30 })],
    ] as const;
    for (const [queue, rec] of cases) {
      expect((AGENT_QUEUE_ACTIONS[queue] as readonly string[])).toContain(rec.action);
    }
  });

  it("rules confidence never exceeds the 0.5 advisory cap", () => {
    const recs = [
      rulesSourceReview({ preScore: 100, prequalified: true, duplicateRisk: "NONE", processingStatus: "NEW", minFirecrawl: 15 }),
      rulesDuplicate({ confidence: "HIGH", matchedFields: "domain" }),
      rulesEnrichment({ score: 100, clayStatus: "NOT_RUN", independentSignalGroups: 5, hasProductFit: true, procurementWindow: "IMMEDIATE", duplicateConfidence: "NONE", decisionMakers: 0, minClay: 75, minApollo: 85, clayUsable: true }),
      rulesContact({ personaCategory: "PROCUREMENT", hasEmail: true, hasPhone: true, title: "x" }),
      rulesLeadDecision({ score: 100 }),
    ];
    for (const r of recs) expect(r.confidence).toBeLessThanOrEqual(0.5);
  });

  it("is deterministic and mirrors the gates", () => {
    const a = rulesSourceReview({ preScore: 40, prequalified: true, duplicateRisk: "NONE", processingStatus: "NEW", minFirecrawl: 15 });
    const b = rulesSourceReview({ preScore: 40, prequalified: true, duplicateRisk: "NONE", processingStatus: "NEW", minFirecrawl: 15 });
    expect(a).toEqual(b);
    expect(a.action).toBe("EXTRACT"); // above gate, no dup → extract
    // preconditions unmet → never recommends spending a credit
    expect(rulesEnrichment({ score: 90, clayStatus: "NOT_RUN", independentSignalGroups: 1, hasProductFit: false, procurementWindow: "UNKNOWN", duplicateConfidence: "HIGH", decisionMakers: 0, minClay: 75, minApollo: 85, clayUsable: true }).action).toBe("SKIP_ENRICH");
  });
});

describe("confirmRouteFor", () => {
  it("maps every queue/action pair to a real endpoint", () => {
    for (const queue of Object.keys(AGENT_QUEUE_ACTIONS) as (keyof typeof AGENT_QUEUE_ACTIONS)[]) {
      for (const action of AGENT_QUEUE_ACTIONS[queue]) {
        const route = confirmRouteFor(queue, action, "abc123");
        expect(route, `${queue}/${action}`).not.toBeNull();
        expect(route!.url).toContain("abc123");
      }
    }
  });

  it("routes enrichment confirms to the human enrich endpoint (not a bypass)", () => {
    expect(confirmRouteFor("ENRICHMENT", "ENRICH_CLAY", "L1")).toEqual({ url: "/api/leads/L1/enrich", method: "POST", body: { tool: "CLAY" } });
  });
});

describe("copilot-never-spends invariant", () => {
  it("agentTriage.ts never imports enrichment spenders or the pipeline", () => {
    const src = readFileSync(join(__dirname, "..", "agentTriage.ts"), "utf8");
    expect(src).not.toMatch(/enrichWith/);
    expect(src).not.toMatch(/from ["']\.\/pipeline["']/);
    expect(src).not.toMatch(/clayEnrich|apolloFindPeople|nimbleEnrich/);
  });
});
