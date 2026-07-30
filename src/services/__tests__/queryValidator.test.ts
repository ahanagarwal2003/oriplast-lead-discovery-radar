// Every query source goes through one validator.
//
// `buildQueriesForEngine` applied the domestic anchor, negative terms, a length
// cap and de-duplication. `generateVariantsForCampaignLLM` applied none of them,
// and the campaign's manual `queryTemplate` fallback applied none either — so
// two of the three routes to Tavily bypassed every safeguard the third had.

import { describe, expect, it } from "vitest";
import { validateQuery, validateQueries, queryFingerprint, dedupeQueries, MAX_QUERY_CHARS } from "../queryValidator";

const DOMESTIC = {
  engineType: "PVCO",
  leadType: "DOMESTIC",
  geography: "West Bengal",
  source: "LLM" as const,
};

const EXPORT = {
  engineType: "EXPORT_BUYER",
  leadType: "EXPORT",
  geography: "Kenya",
  source: "LLM" as const,
};

describe("geography", () => {
  it("anchors a domestic query to its state and to India", () => {
    const v = validateQuery("PVC-O pipe tender", DOMESTIC);
    expect(v.ok).toBe(true);
    expect(v.query).toContain("West Bengal");
    expect(v.query).toContain("India");
    expect(v.changes.join(" ")).toContain("geography");
  });

  it("does not add a second India anchor to a query that has one", () => {
    const v = validateQuery("PVC-O pipe tender West Bengal India", DOMESTIC);
    expect(v.query.match(/India/gi)?.length).toBe(1);
  });

  it("refuses a domestic query with no geography to anchor to", () => {
    const v = validateQuery("PVC-O pipe tender", { ...DOMESTIC, geography: "" });
    expect(v.ok).toBe(false);
    expect(v.rejectedReason).toContain("no geography");
  });

  it("strips India from an export query", () => {
    // The defect: an export campaign searching India returns Indian traders,
    // which then score as export buyers.
    const v = validateQuery("HDPE pipe importer India distributor", EXPORT);
    expect(v.ok).toBe(true);
    expect(v.query).not.toMatch(/\bIndia\b/i);
    expect(v.query).toContain("Kenya");
    expect(v.changes.join(" ")).toContain("Removed India anchoring");
  });

  it("strips an Indian state from an export query too", () => {
    const v = validateQuery("HDPE pipe importer West Bengal", EXPORT);
    expect(v.query).not.toMatch(/West Bengal/i);
    expect(v.query).toContain("Kenya");
  });

  it("refuses an export query with no market", () => {
    const v = validateQuery("HDPE pipe importer", { ...EXPORT, geography: "" });
    expect(v.ok).toBe(false);
    expect(v.rejectedReason).toContain("no target market");
  });
});

describe("vocabulary and intent", () => {
  it("adds engine product vocabulary when the query names none", () => {
    const v = validateQuery("water supply scheme tender", DOMESTIC);
    expect(v.ok).toBe(true);
    expect(v.query.toLowerCase()).toMatch(/pvc-o|pvco|o-pvc|oriented pvc/);
  });

  it("leaves a query that already uses the engine's vocabulary alone", () => {
    const v = validateQuery("PVC-O pumping main tender West Bengal India", DOMESTIC);
    expect(v.changes.join(" ")).not.toContain("Added product vocabulary");
  });

  it("adds a buying-intent term when the query is hunting an event", () => {
    const v = validateQuery("PVC-O pipe West Bengal India", { ...DOMESTIC, intentRequired: true });
    expect(v.ok).toBe(true);
    expect(v.changes.join(" ")).toContain("buying-intent term");
  });

  it("does not force intent onto target-account discovery", () => {
    // Account discovery legitimately looks for organisations with no trigger.
    // Forcing "tender" in would find the wrong thing and then score it as
    // demand — the exact conflation the rebuild exists to prevent.
    const v = validateQuery("PVC-O pipe distributor West Bengal India", { ...DOMESTIC, intentRequired: false });
    expect(v.changes.join(" ")).not.toContain("buying-intent term");
  });

  it("appends the engine's negative terms", () => {
    const v = validateQuery("PVC-O tender West Bengal India", DOMESTIC);
    expect(v.query).toContain("-");
    expect(v.changes.join(" ")).toContain("negative terms");
  });
});

describe("refusals", () => {
  it("rejects an unrestricted category query", () => {
    for (const q of ["PVC companies", "pipe suppliers", "HDPE manufacturers"]) {
      const v = validateQuery(q, DOMESTIC);
      expect(v.ok, q).toBe(false);
      expect(v.rejectedReason).toContain("Unrestricted");
    }
  });

  it("rejects a listicle query", () => {
    expect(validateQuery("Top 10 pipe suppliers in Kolkata", DOMESTIC).ok).toBe(false);
  });

  it("rejects an empty query", () => {
    expect(validateQuery("   ", DOMESTIC).ok).toBe(false);
  });
});

describe("normalisation", () => {
  it("removes operators the backend does not honour", () => {
    const v = validateQuery('intitle:"PVC-O tender" inurl:gov.in West Bengal India', DOMESTIC);
    expect(v.query).not.toContain("intitle:");
    expect(v.query).not.toContain("inurl:");
    expect(v.changes.join(" ")).toContain("unsupported search operators");
  });

  it("removes an unbalanced quote that would swallow the rest of the query", () => {
    const v = validateQuery('PVC-O "pumping main tender West Bengal India', DOMESTIC);
    expect(v.changes.join(" ")).toContain("unbalanced quote");
    // The engine's negative terms legitimately carry quoted phrases
    // (-"case study"), so the assertion is balance, not absence.
    expect((v.query.match(/"/g) ?? []).length % 2).toBe(0);
    expect(v.query).toContain("PVC-O pumping main tender");
  });

  it("caps length on a word boundary", () => {
    const v = validateQuery(`PVC-O ${"pumping main tender ".repeat(40)}`, DOMESTIC);
    expect(v.query.length).toBeLessThanOrEqual(MAX_QUERY_CHARS);
    expect(v.query.endsWith(" ")).toBe(false);
  });
});

describe("de-duplication", () => {
  it("treats reordered and re-punctuated queries as one", () => {
    expect(queryFingerprint("PVC-O tender West Bengal")).toBe(queryFingerprint("west bengal, tender  PVC O"));
  });

  it("keeps the first of a near-duplicate pair", () => {
    const { kept, dropped } = dedupeQueries([
      { query: "PVC-O tender West Bengal" },
      { query: "West Bengal PVC O tender" },
      { query: "CPVC plumbing package Odisha" },
    ]);
    expect(kept).toHaveLength(2);
    expect(dropped).toHaveLength(1);
    expect(kept[0].query).toBe("PVC-O tender West Bengal");
  });

  it("reports rejections and duplicates separately from what it accepted", () => {
    const result = validateQueries(
      [
        { query: "PVC-O pumping main tender" },
        { query: "tender pumping main PVC-O" },
        { query: "PVC companies" },
      ],
      DOMESTIC
    );
    expect(result.accepted).toHaveLength(1);
    expect(result.duplicates).toHaveLength(1);
    expect(result.rejected).toHaveLength(1);
  });
});

describe("provenance", () => {
  it("records which source authored the query and what was changed", () => {
    const v = validateQuery("water supply tender", { ...DOMESTIC, source: "CAMPAIGN_TEMPLATE" });
    expect(v.source).toBe("CAMPAIGN_TEMPLATE");
    expect(v.changes.length).toBeGreaterThan(0);
  });

  it("applies the identical rules whoever wrote the query", () => {
    const fromModel = validateQuery("water supply scheme", { ...DOMESTIC, source: "LLM" });
    const fromTemplate = validateQuery("water supply scheme", { ...DOMESTIC, source: "TEMPLATE" });
    expect(fromModel.query).toBe(fromTemplate.query);
  });
});
