// Two things the audit calls out that were being applied identically across all
// fourteen engines.
//
// Freshness: "Do not use identical weights, triggers or freshness assumptions
// for every engine." The stale penalty used a flat 365 days for everything — so
// a six-month-old import manifest and a six-month-old tender with an open
// deadline were treated the same, when the first is dead intent and the second
// is a live opportunity.
//
// Intent: every engine's pack carries its own buying language — "approved make
// PVC-O", "AMRUT 2.0 package", "rising main procurement" — and only two of the
// fourteen query recipes ever touched it. Queries asked for "water supply
// scheme", which matches a status report and a budget document as readily as a
// tender. The last live run returned exactly those two things.

import { describe, expect, it } from "vitest";
import { LEAD_ENGINE_TYPES } from "@/lib/constants";
import { SIGNAL_PACKS, negativeQuerySuffix, signalPack } from "@/lib/signalPacks";
import { buildQueriesForEngine } from "../queryBuilder";
import { validateQuery, MAX_QUERY_CHARS } from "../queryValidator";
import { scoreLead, type LeadQualificationInputs, type ScoringSignal } from "../leadScoring";

const AS_OF = "2026-07-29";

describe("freshness is per engine", () => {
  it("is declared on every pack with a reason", () => {
    for (const engine of LEAD_ENGINE_TYPES) {
      const w = SIGNAL_PACKS[engine].freshnessWindow;
      expect(w.staleAfterDays, engine).toBeGreaterThan(0);
      expect(w.note.length, engine).toBeGreaterThan(20);
    }
  });

  it("is not the same number everywhere", () => {
    // The point of the change. A single shared value would pass every other
    // assertion in this file.
    const distinct = new Set(LEAD_ENGINE_TYPES.map((e) => SIGNAL_PACKS[e].freshnessWindow.staleAfterDays));
    expect(distinct.size).toBeGreaterThan(3);
  });

  it("expires import intent faster than a tender", () => {
    // Shipment recency is the signal for an importer; a tender's publication
    // date says little while its deadline is open.
    expect(signalPack("EXPORT_BUYER").freshnessWindow.staleAfterDays).toBeLessThan(
      signalPack("PVCO").freshnessWindow.staleAfterDays
    );
  });

  it("keeps an account-shaped engine's records alive longest", () => {
    // A distributor listed 18 months ago is still a distributor. What ages is
    // the trigger, not the account.
    expect(signalPack("RECURRING_ACCOUNT").freshnessWindow.staleAfterDays).toBeGreaterThan(
      signalPack("PLANT_GUARD").freshnessWindow.staleAfterDays
    );
  });
});

describe("the stale penalty uses the engine's own horizon", () => {
  const signal = (eventDate: string): ScoringSignal => ({
    signalType: "PROCUREMENT_NOTICE",
    sourceTier: 1,
    confidence: 0.9,
    independentSignalGroup: "a",
    status: "ACTIVE",
    factOrInference: "FACT",
    sourceUrl: "https://wbphed.gov.in/x",
    sourceRole: "OFFICIAL",
    claimText: "Supply of pipes.",
    eventDate,
    dateCertainty: "EXACT",
  });

  const inputs = (engineType: string, eventDate: string): LeadQualificationInputs => ({
    engineType,
    leadType: engineType === "EXPORT_BUYER" ? "EXPORT" : "DOMESTIC",
    procurementWindow: "NEAR_TERM",
    projectStage: "TENDERING",
    opportunitySizeBand: "MEDIUM",
    geography: engineType === "EXPORT_BUYER" ? "Kenya" : "West Bengal",
    asOfDate: AS_OF,
    signals: [signal(eventDate)],
    chain: [],
    opportunities: [{ productCategory: "pipes", confidence: "HIGH", estValueBand: "MEDIUM" }],
    historical: [],
    accountProfile: null,
    contacts: { hasEmail: false, hasPhone: false },
    engineData: {},
    entity: { name: "Some Buyer", role: "BUYER", isNamedEntity: true, certainty: 0.9 },
  });

  const stale = (r: ReturnType<typeof scoreLead>) => r.penalties.some((p) => p.code === "PEN_STALE_SIGNAL");

  it("penalises a 210-day-old export signal but not the same-age tender", () => {
    // 210 days: past EXPORT_BUYER's 180-day horizon, inside PVCO's 270.
    const date = "2026-01-01";
    expect(stale(scoreLead(inputs("EXPORT_BUYER", date))), "export").toBe(true);
    expect(stale(scoreLead(inputs("PVCO", date))), "tender").toBe(false);
  });

  it("still penalises genuinely ancient evidence on any engine", () => {
    for (const engine of ["PVCO", "EXPORT_BUYER", "RECURRING_ACCOUNT"]) {
      expect(stale(scoreLead(inputs(engine, "2022-01-01"))), engine).toBe(true);
    }
  });

  it("names the horizon and the reason in the penalty detail", () => {
    const scored = scoreLead(inputs("EXPORT_BUYER", "2026-01-01"));
    const penalty = scored.penalties.find((p) => p.code === "PEN_STALE_SIGNAL")!;
    expect(penalty.detail).toContain("180 days");
    expect(penalty.detail).toMatch(/shipment recency/i);
  });
});

describe("opportunity queries lead with the engine's buying language", () => {
  it("puts a high-intent phrase in front for opportunity classes", () => {
    const queries = buildQueriesForEngine("PVCO", "West Bengal");
    const procurement = queries.find((q) => q.variantClass === "ANNOUNCEMENT")!;
    expect(procurement.basis).toContain("intent:");
    expect(signalPack("PVCO").highIntentPhrases.some((p) => procurement.query.startsWith(p))).toBe(true);
  });

  it("leaves target-account classes alone", () => {
    // Forcing a buying phrase into a distributor search finds the wrong
    // companies, and then invites their results to be read as demand.
    const listing = buildQueriesForEngine("PVCO", "West Bengal").find((q) => q.variantClass === "PRODUCT_LISTING");
    if (listing) expect(listing.basis).not.toContain("intent:");
  });

  it("uses different phrases across slots rather than repeating one", () => {
    const announcements = buildQueriesForEngine("PVCO", "West Bengal").filter((q) => q.variantClass === "ANNOUNCEMENT");
    const leads = new Set(announcements.map((q) => q.query.split(" ").slice(0, 3).join(" ")));
    expect(leads.size).toBeGreaterThan(1);
  });
});

// Both truncation paths. The composed query and the validator each appended
// what mattered and then sliced the assembled string, so a long query silently
// lost the anchor and exclusions it had just been given.
describe("the length cap never eats what it just added", () => {
  it("keeps the India anchor and the negatives on every composed query", () => {
    let checked = 0;
    for (const engine of LEAD_ENGINE_TYPES) {
      const isExport = engine === "EXPORT_BUYER";
      for (const q of buildQueriesForEngine(engine, "West Bengal")) {
        checked++;
        expect(q.query.length, `${engine} over cap`).toBeLessThanOrEqual(MAX_QUERY_CHARS);
        expect(q.query, `${engine} lost its negatives`).toContain("-");
        if (!isExport) expect(q.query, `${engine} lost its India anchor`).toMatch(/\bIndia\b/i);
      }
    }
    // Guard against the loop passing because nothing was built.
    expect(checked).toBeGreaterThan(100);
  });

  it("keeps the negatives when the validator has to truncate", () => {
    const negatives = negativeQuerySuffix("PVCO");
    const overlong = `PVC-O pumping main ${"rising main procurement ".repeat(20)}`;
    const v = validateQuery(overlong, { engineType: "PVCO", leadType: "DOMESTIC", geography: "West Bengal", source: "LLM" });
    expect(v.ok).toBe(true);
    expect(v.query.length).toBeLessThanOrEqual(MAX_QUERY_CHARS);
    expect(v.query).toContain(negatives.split(" ")[0]);
    expect(v.changes.join(" ")).toContain("Truncated");
  });
});
