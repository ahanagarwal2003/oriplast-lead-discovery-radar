// The engine evaluation's reporting logic.
//
// These functions do not spend credit or touch the network; what they decide is
// what the report CLAIMS. A funnel that names the wrong stage as the bottleneck
// is worse than no report, because it sends the next week's work at the wrong
// problem with a number attached.

import { describe, expect, it } from "vitest";
import { LEAD_ENGINE_TYPES } from "@/lib/constants";
import { hostOf, lostAt, parseList, rejectionCause, specFor, tally } from "../engineEvalMetrics";

describe("attributing a prequalification rejection to its cause", () => {
  it("does not mistake a keep-note for the rejection reason", () => {
    // The real shape, from the live run. The keyword stage passed the result and
    // logged why; the LLM prefilter then refused. Reading reasons[0] reported
    // "Demand keywords matched" as the rejection cause, ×17.
    const reasons = [
      "Demand keywords matched",
      "High-intent phrase(s): tender for supply",
      "LLM prefilter rejected (SELLER/PRIVATE): Prince Pipes manufactures pipes; it is a competitor, not a buyer.",
    ];
    expect(rejectionCause(reasons)).toBe("LLM prefilter: SELLER/PRIVATE");
    expect(rejectionCause(reasons)).not.toContain("Demand keywords");
  });

  it("groups prefilter refusals by role so a tally has buckets, not one row each", () => {
    // The prefilter's prose is unique per result. Tallying it raw would produce
    // fourteen counts of one and hide that they are all the same finding.
    const a = rejectionCause(["LLM prefilter rejected (DIRECTORY/GOVERNMENT): fragmented multi-state tenders"]);
    const b = rejectionCause(["LLM prefilter rejected (DIRECTORY/GOVERNMENT): generic listing page, no scope"]);
    expect(a).toBe(b);
  });

  it("uses the single stated reason when the free keyword stage rejected", () => {
    expect(rejectionCause(["Competitor / seller / marketplace page — sells pipes, does not buy them"])).toBe(
      "Competitor / seller / marketplace page — sells pipes, does not buy them"
    );
  });

  it("ignores a prefilter keep-note when looking for the cause", () => {
    // Both stages can log a pass and the result still be dropped downstream.
    // The keep-note is never the cause.
    const cause = rejectionCause(["Demand keywords matched", "LLM prefilter kept (BUYER/PRIVATE, issuer PRIVATE, route DIRECT_BID): live tender"]);
    expect(cause).toBe("Demand keywords matched");
    expect(cause).not.toContain("prefilter kept");
  });

  it("says nothing was recorded rather than inventing a cause", () => {
    expect(rejectionCause([])).toBe("no reason recorded");
  });
});

describe("naming the stage where an engine lost the most", () => {
  it("blames the stage with the largest proportional loss, not the largest absolute one", () => {
    // Prequalification drops 36 records and extraction drops 2 — but extraction
    // lost everything it was given. Counting absolute drops would blame
    // prequalification for doing its job.
    expect(lostAt({ queriesIssued: 3, rawResults: 40, prequalified: 4, extracted: 2, converted: 0 })).toContain("conversion");
  });

  it("separates finding nothing from filtering everything out", () => {
    // These need opposite fixes: new vocabulary versus looser filters. Folding
    // "retrieved nothing" in as a 100% prequalification loss would hide that.
    expect(lostAt({ queriesIssued: 3, rawResults: 0, prequalified: 0, extracted: 0, converted: 0 })).toBe("retrieval — nothing found");
    expect(lostAt({ queriesIssued: 3, rawResults: 10, prequalified: 0, extracted: 0, converted: 0 })).toContain("prequalification");
  });

  it("reports a clean run as losing nothing rather than picking an arbitrary stage", () => {
    expect(lostAt({ queriesIssued: 2, rawResults: 6, prequalified: 6, extracted: 6, converted: 6 })).toMatch(/^nothing/);
  });

  it("blames the earliest stage when two lose the same share", () => {
    // A tie means the later stage never saw what the earlier one dropped, so
    // naming it would point past the cause.
    expect(lostAt({ queriesIssued: 2, rawResults: 8, prequalified: 4, extracted: 2, converted: 2 })).toContain("prequalification");
  });

  it("does not name a stage that never ran", () => {
    // Nothing was extracted, so conversion had no input. It cannot be the
    // bottleneck, and a naive 0/0 would read as a 100% loss or a NaN.
    const verdict = lostAt({ queriesIssued: 2, rawResults: 6, prequalified: 6, extracted: 0, converted: 0 });
    expect(verdict).toContain("extraction");
    expect(verdict).not.toContain("conversion");
    expect(verdict).not.toContain("NaN");
  });

  it("says so when no query was issued, rather than blaming retrieval", () => {
    expect(lostAt({ queriesIssued: 0, rawResults: 0, prequalified: 0, extracted: 0, converted: 0 })).toBe("no query issued");
  });
});

describe("tallying diagnostic columns", () => {
  it("counts by frequency, most common first", () => {
    expect(tally(["a", "b", "a", "c", "a", "b"])).toEqual([
      { label: "a", count: 3 },
      { label: "b", count: 2 },
      { label: "c", count: 1 },
    ]);
  });

  it("surfaces missing values instead of dropping them", () => {
    // A column of nulls is a finding — the extractor is not populating it. A
    // tally that skipped them would render an empty list and read as "no data
    // to show" rather than "the data is absent".
    expect(tally([null, undefined, "", "  ", "x"])).toEqual([
      { label: "UNKNOWN", count: 4 },
      { label: "x", count: 1 },
    ]);
  });

  it("orders equal counts stably, so two runs produce comparable reports", () => {
    expect(tally(["b", "a"]).map((t) => t.label)).toEqual(["a", "b"]);
    expect(tally(["a", "b"]).map((t) => t.label)).toEqual(["a", "b"]);
  });
});

describe("reading JSON list columns", () => {
  it("parses a stored string list", () => {
    expect(parseList('["one","two"]')).toEqual(["one", "two"]);
  });

  it("returns empty for null, malformed JSON and non-arrays", () => {
    // These columns are written by several code paths over several versions.
    // Throwing here would kill a whole evaluation run over one bad row.
    expect(parseList(null)).toEqual([]);
    expect(parseList("{not json")).toEqual([]);
    expect(parseList('{"a":1}')).toEqual([]);
  });
});

describe("host extraction", () => {
  it("strips www so one host is not counted as two", () => {
    expect(hostOf("https://www.example.gov.in/tenders?id=1")).toBe("example.gov.in");
    expect(hostOf("https://example.gov.in/x")).toBe("example.gov.in");
  });

  it("labels an unparseable URL instead of throwing", () => {
    expect(hostOf("not a url")).toBe("(unparseable)");
  });
});

describe("per-engine test specification", () => {
  it("gives every engine a geography, product and buyer from its own pack", () => {
    // A missing field here would silently test an engine against an empty query
    // and report the engine as barren.
    for (const engine of LEAD_ENGINE_TYPES) {
      const spec = specFor(engine);
      expect(spec.geography, engine).toBeTruthy();
      expect(spec.productCategory, engine).toBeTruthy();
      expect(spec.customerType, engine).toBeTruthy();
      expect(spec.staleAfterDays, engine).toBeGreaterThan(0);
      expect(spec.validSourceRoles.length, engine).toBeGreaterThan(0);
    }
  });

  it("runs EXPORT_BUYER as an export campaign and everything else as domestic", () => {
    // Domestic campaigns get anchored to India by the query validator. Anchoring
    // an export search to India makes its results meaningless, so this is the
    // one engine whose lead type must differ.
    expect(specFor("EXPORT_BUYER").leadType).toBe("EXPORT");
    for (const engine of LEAD_ENGINE_TYPES.filter((e) => e !== "EXPORT_BUYER")) {
      expect(specFor(engine).leadType, engine).toBe("DOMESTIC");
    }
  });

  it("aims each domestic engine at an Indian state and the export engine abroad", () => {
    expect(specFor("PVCO").geography).toBe("Odisha");
    expect(specFor("PLANT_GUARD").geography).toBe("Assam");
    // EXPORT_BUYER's priority list is countries, not states.
    expect(specFor("EXPORT_BUYER").geography).not.toMatch(/Bengal|Odisha|Assam|Bihar/);
  });
});
