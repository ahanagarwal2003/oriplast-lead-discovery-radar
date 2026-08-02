import { describe, it, expect } from "vitest";
import {
  SOURCE_REVIEW_COLUMNS,
  domainOf,
  fitExcelCell,
  flattenJsonList,
} from "../sourceReviewExport";
import { VIEWS, VIEW_ORDER, resolveSort, resolveView, sourceReviewWhere } from "@/lib/sourceReviewViews";

describe("flattenJsonList", () => {
  it("joins a JSON array into readable text", () => {
    expect(flattenJsonList('["Demand keywords matched","Tier 1 source"]')).toBe(
      "Demand keywords matched; Tier 1 source"
    );
  });

  it("renders an object as key: value pairs", () => {
    expect(flattenJsonList('{"keyword":10,"tier":5}')).toBe("keyword: 10; tier: 5");
  });

  it("passes non-JSON text through rather than emptying the cell", () => {
    // Silently blanking a column that failed to parse hides data from the
    // reviewer, who has no way to tell an empty field from a lost one.
    expect(flattenJsonList("plain reason text")).toBe("plain reason text");
  });

  it("treats null, undefined and blank as empty", () => {
    expect(flattenJsonList(null)).toBe("");
    expect(flattenJsonList(undefined)).toBe("");
    expect(flattenJsonList("   ")).toBe("");
  });
});

describe("domainOf", () => {
  it("strips the scheme and www", () => {
    expect(domainOf("https://www.eprocure.gov.in/epublish/app")).toBe("eprocure.gov.in");
  });
  it("returns empty for an unparseable or missing url", () => {
    expect(domainOf("not a url")).toBe("");
    expect(domainOf(null)).toBe("");
  });
});

describe("fitExcelCell", () => {
  it("leaves ordinary values untouched", () => {
    expect(fitExcelCell("short")).toBe("short");
    expect(fitExcelCell(42)).toBe(42);
  });

  it("truncates past Excel's cell limit and says so", () => {
    // Excel writes a corrupt file rather than erroring on an over-long cell, so
    // the truncation must happen here — and must be visible, or a shortened
    // audit payload reads as a complete one.
    const huge = "x".repeat(40000);
    const out = fitExcelCell(huge) as string;
    expect(out.length).toBeLessThanOrEqual(32767);
    expect(out).toContain("truncated");
    expect(out).toContain("40000");
  });
});

describe("source review columns", () => {
  it("has no duplicates", () => {
    expect(new Set(SOURCE_REVIEW_COLUMNS).size).toBe(SOURCE_REVIEW_COLUMNS.length);
  });

  it("carries the fields a reviewer decides on", () => {
    for (const c of ["url", "preScore", "processingStatus", "prequalReasons", "issuerType", "campaign"]) {
      expect(SOURCE_REVIEW_COLUMNS).toContain(c);
    }
  });
});

describe("shared view filters", () => {
  it("resolves unknown values to the working queue rather than throwing", () => {
    expect(resolveView(undefined)).toBe("NEEDS_REVIEW");
    expect(resolveView("nonsense")).toBe("NEEDS_REVIEW");
    expect(resolveView("REJECTED")).toBe("REJECTED");
    expect(resolveSort("nonsense")).toBe("SCORE");
    expect(resolveSort("OLDEST")).toBe("OLDEST");
  });

  it("every ordered view exists", () => {
    for (const k of VIEW_ORDER) expect(VIEWS[k]).toBeDefined();
  });

  it("ALL applies no status filter, so an export of ALL is the whole table", () => {
    expect(sourceReviewWhere("ALL", null)).toEqual({});
  });

  it("campaign scope composes with the view filter", () => {
    const where = sourceReviewWhere("NEW", "camp-1");
    expect(where).toEqual({ processingStatus: "NEW", run: { campaignId: "camp-1" } });
  });
});
