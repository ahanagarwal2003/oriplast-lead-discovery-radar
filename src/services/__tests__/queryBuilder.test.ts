// Discovery query construction.
//
// These guard the properties that decide whether a search returns the right
// industry at all — a leaked placeholder or a missing exclusion is invisible in
// review but silently wastes the whole search budget.

import { describe, it, expect } from "vitest";
import { buildQueriesForEngine } from "../queryBuilder";
import { LEAD_ENGINE_TYPES } from "@/lib/constants";

const GEO = "West Bengal";

describe("query hygiene", () => {
  it("never leaks an unsubstituted placeholder except the run-time {year}", () => {
    // A leaked "{geography}" searches for the literal text and returns nothing
    // useful, while still costing a credit.
    for (const engine of LEAD_ENGINE_TYPES) {
      for (const q of buildQueriesForEngine(engine, GEO)) {
        const braces = q.query.match(/\{[a-zA-Z]+\}/g) ?? [];
        expect(braces.every((b) => b === "{year}"), `${engine}: ${q.query}`).toBe(true);
      }
    }
  });

  it("puts the geography in every query", () => {
    for (const engine of LEAD_ENGINE_TYPES) {
      for (const q of buildQueriesForEngine(engine, GEO)) {
        expect(q.query, `${engine}`).toContain(GEO);
      }
    }
  });

  it("appends negative terms to every query", () => {
    for (const engine of LEAD_ENGINE_TYPES) {
      for (const q of buildQueriesForEngine(engine, GEO)) {
        expect(q.query, `${engine}: ${q.query}`).toMatch(/\s-\S/);
      }
    }
  });

  it("produces no duplicate queries within an engine", () => {
    for (const engine of LEAD_ENGINE_TYPES) {
      const queries = buildQueriesForEngine(engine, GEO).map((q) => q.query);
      expect(new Set(queries).size, `${engine} emitted a duplicate`).toBe(queries.length);
    }
  });

  it("records which pack fields composed each query", () => {
    for (const q of buildQueriesForEngine("PVCO", GEO)) {
      expect(q.basis.length).toBeGreaterThan(3);
    }
  });

  it("keeps queries short enough to retain recall", () => {
    for (const engine of LEAD_ENGINE_TYPES) {
      for (const q of buildQueriesForEngine(engine, GEO)) {
        expect(q.query.length).toBeLessThanOrEqual(220);
      }
    }
  });
});

describe("engine-specific exclusions come first", () => {
  it("excludes HVAC from PLB duct searches", () => {
    // "duct" is dominated by air conditioning. Without this exclusion the engine
    // returns HVAC suppliers; the generic -job/-vacancy terms would have
    // crowded it out of the query.
    const queries = buildQueriesForEngine("PLB_DUCT", GEO);
    expect(queries.length).toBeGreaterThan(0);
    for (const q of queries) expect(q.query).toContain('-"air duct"');
  });

  it("excludes share-price noise from EPC award searches", () => {
    for (const q of buildQueriesForEngine("EPC_CONTRACTOR", GEO)) {
      expect(q.query).toContain('-"share price"');
    }
  });

  it("excludes oil and gas wells from borewell searches", () => {
    for (const q of buildQueriesForEngine("BOREWELL_SYSTEMS", GEO)) {
      expect(q.query).toContain('-"oil well"');
    }
  });
});

describe("each engine hunts its own product vocabulary", () => {
  const namesFor = (engine: string) => buildQueriesForEngine(engine, GEO).map((q) => q.query.toLowerCase()).join(" | ");

  it("PLB duct reaches telecom, not plumbing", () => {
    const t = namesFor("PLB_DUCT");
    expect(t).toMatch(/plb duct|optical fibre|bharatnet|microduct/);
  });

  it("borewell names column and casing pipe", () => {
    expect(namesFor("BOREWELL_SYSTEMS")).toMatch(/column pipe|casing pipe|tubewell|borewell/);
  });

  it("HDPE/MDPE reaches city gas distribution, not only water", () => {
    const t = namesFor("HDPE_MDPE");
    expect(t).toMatch(/mdpe|gas distribution|city gas|pe 100|pe 63/);
  });

  it("SWR names soil-waste-rainwater vocabulary", () => {
    expect(namesFor("SWR_DRAINAGE")).toMatch(/swr|soil waste|rainwater/);
  });

  it("EPC hunts awards rather than products", () => {
    expect(namesFor("EPC_CONTRACTOR")).toMatch(/award|wins|bags|order|contract/);
  });

  it("siphonic still names roof drainage", () => {
    expect(namesFor("SIPHONIC_DRAINAGE")).toMatch(/siphonic|roof|warehouse|logistics/);
  });

  it("gives every engine a distinct query set", () => {
    // Two engines producing identical queries means one of them is wasted
    // budget searching for the other's leads.
    const sets = LEAD_ENGINE_TYPES.map((e) => buildQueriesForEngine(e, GEO).map((q) => q.query).sort().join("||"));
    expect(new Set(sets).size).toBe(LEAD_ENGINE_TYPES.length);
  });
});

describe("coverage and rotation", () => {
  it("builds several queries per engine so one campaign covers real breadth", () => {
    for (const engine of LEAD_ENGINE_TYPES) {
      expect(buildQueriesForEngine(engine, GEO).length, engine).toBeGreaterThanOrEqual(6);
    }
  });

  it("rotates through product aliases rather than repeating the first", () => {
    // One campaign should cover "PVC-O", "O-PVC" and "oriented PVC"; searching
    // only the first spelling misses tenders that use another.
    const procurement = buildQueriesForEngine("PVCO", GEO).filter((q) => q.variantClass === "PROCUREMENT");
    expect(procurement.length).toBeGreaterThan(1);
    expect(new Set(procurement.map((q) => q.basis)).size).toBeGreaterThan(1);
  });

  it("only builds classes the engine actually declares", () => {
    // EPC hunts awards, not dealers, and declares no PRODUCT_LISTING class.
    // Emitting one anyway would spend a search on the wrong question.
    const classes = new Set(buildQueriesForEngine("EPC_CONTRACTOR", GEO).map((q) => q.variantClass));
    expect(classes.has("PRODUCT_LISTING")).toBe(false);
    expect(classes.has("CONTRACTOR_AWARD")).toBe(true);
  });

  it("respects an explicit class filter", () => {
    const only = buildQueriesForEngine("PVCO", GEO, { classes: ["PROCUREMENT"] });
    expect(only.length).toBeGreaterThan(0);
    expect(only.every((q) => q.variantClass === "PROCUREMENT")).toBe(true);
  });
});

describe("geographic binding", () => {
  it("anchors domestic queries to India", () => {
    // A state name alone did not bind the search: "Assam drilling contractor
    // awarded tubewell" returned Halliburton in Greenland and Chevron in
    // Malaysia, and "Odisha fibre rollout" returned Zimbabwe.
    for (const engine of ["BOREWELL_SYSTEMS", "PLB_DUCT", "SWR_DRAINAGE", "DOMESTIC_PROJECT"]) {
      for (const q of buildQueriesForEngine(engine, "Assam")) {
        expect(q.query, `${engine}: ${q.query}`).toContain("India");
      }
    }
  });

  it("does NOT anchor export queries to India", () => {
    // The export engine's whole purpose is buyers outside India.
    for (const q of buildQueriesForEngine("EXPORT_BUYER", "UAE")) {
      expect(q.query).not.toMatch(/\bIndia\b/);
    }
  });
});
