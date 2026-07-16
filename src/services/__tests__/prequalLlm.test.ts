import { describe, it, expect } from "vitest";
import { validatePrequal } from "../llmInference";
import { mockPrequalify } from "../mocks";

// The LLM prequalification prefilter (SEARCH_RESULT_PREFILTER): validatePrequal
// re-validates the model output against constants, and mockPrequalify supplies
// the zero-credit mock verdict used in mock mode.

describe("validatePrequal", () => {
  it("clamps preScore to 0-100 and sourceTier to 1-4", () => {
    const v = validatePrequal({ relevant: true, role: "BUYER", preScore: 250, sourceTier: 9, firecrawlRecommended: true, reason: "x" });
    expect(v.preScore).toBe(100);
    expect(v.sourceTier).toBe(4);
    const low = validatePrequal({ relevant: true, role: "BUYER", preScore: -30, sourceTier: 0, firecrawlRecommended: true, reason: "x" });
    expect(low.preScore).toBe(0);
    expect(low.sourceTier).toBe(1);
  });

  it("coerces unknown role/enums to safe fallbacks and drops bad signal types", () => {
    const v = validatePrequal({
      relevant: "yes", // not boolean true → false
      role: "SPACESHIP",
      signalTypes: ["PROCUREMENT_NOTICE", "NOT_A_REAL_TYPE"],
      preScore: 40,
      sourceTier: 2,
      firecrawlRecommended: "maybe", // not boolean true → false
      reason: "x",
    });
    expect(v.relevant).toBe(false);
    expect(v.role).toBe("UNCLEAR");
    expect(v.firecrawlRecommended).toBe(false);
    expect(v.signalTypes).toEqual(["PROCUREMENT_NOTICE"]);
  });

  it("defaults a missing verdict to a conservative reject-shaped result", () => {
    const v = validatePrequal({});
    expect(v.relevant).toBe(false);
    expect(v.firecrawlRecommended).toBe(false);
    expect(v.sourceTier).toBe(4);
    expect(v.preScore).toBe(0);
  });
});

describe("mockPrequalify", () => {
  const wrap = (title: string, snippet: string) => `## Search result (title + snippet only — no page body)\nTitle: ${title}\nSnippet: ${snippet}`;

  it("rejects a competitor / manufacturer page as a SELLER", () => {
    const v = validatePrequal(mockPrequalify(wrap("Ashirwad Pipes — leading manufacturer & exporter of CPVC", "We manufacture PVC and CPVC pipes at our manufacturing facility.")));
    expect(v.relevant).toBe(false);
    expect(v.role).toBe("SELLER");
    expect(v.firecrawlRecommended).toBe(false);
  });

  it("rejects a directory listicle", () => {
    const v = validatePrequal(mockPrequalify(wrap("Top 10 pipe suppliers in UAE", "A marketplace listing.")));
    expect(v.relevant).toBe(false);
    expect(v.role).toBe("DIRECTORY");
  });

  it("keeps a genuine distributor as a BUYER worth extracting", () => {
    const v = validatePrequal(mockPrequalify(wrap("Gulf Pipes & Sanitary Trading — plumbing material importer", "Importer and wholesaler of PVC pipes and fittings supplying contractors.")));
    expect(v.relevant).toBe(true);
    expect(v.role).toBe("BUYER");
    expect(v.firecrawlRecommended).toBe(true);
  });
});
