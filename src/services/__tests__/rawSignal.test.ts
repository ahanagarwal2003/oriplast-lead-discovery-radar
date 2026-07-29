// The normalisation contract every discovery path reduces to.
//
// Eight paths produce candidates and each invented its own row shape, so "how
// did we come by this, and what is it allowed to prove?" had eight partial
// answers. The two questions that matter across all of them had none: whether a
// signal came from live automation or a human export, and what its source can
// actually establish.
//
// These tests pin the parts that stop a path claiming more than it has.

import { describe, expect, it } from "vitest";
import {
  ACQUISITION_METHODS,
  APPROVED_ENRICHMENT,
  DISCOVERY_PATHS,
  HUMAN_EXPORT,
  PUBLIC_WEB,
  checkSignalCompliance,
  expectedEvidenceFor,
  fromCollectorRecord,
  fromDirectoryRecord,
  fromEnrichmentContact,
  fromTavilyResult,
  fromTenderNotice,
  toRawSignal,
} from "../rawSignal";

const AT = "2026-07-29";

describe("capability is derived, not declared", () => {
  it("lets only official and owner-side sources carry an opportunity", () => {
    expect(expectedEvidenceFor("OFFICIAL", "LIVE_API")).toBe("OPPORTUNITY");
    expect(expectedEvidenceFor("PROJECT_OWNER", "LIVE_CRAWL")).toBe("OPPORTUNITY");
  });

  it("reduces directories and marketplaces to account universe", () => {
    expect(expectedEvidenceFor("DIRECTORY", "IMPORTED")).toBe("ACCOUNT_UNIVERSE");
    expect(expectedEvidenceFor("MARKETPLACE", "IMPORTED")).toBe("ACCOUNT_UNIVERSE");
    expect(expectedEvidenceFor("AGGREGATOR", "LIVE_API")).toBe("ACCOUNT_UNIVERSE");
  });

  it("makes enrichment a contact route whatever the host says", () => {
    // Even from an official domain: a contact record says who to call, not that
    // anyone is buying.
    expect(expectedEvidenceFor("OFFICIAL", "ENRICHMENT")).toBe("CONTACT_ROUTE");
  });

  it("leaves conditional roles at corroboration", () => {
    expect(expectedEvidenceFor("TRADE_PRESS", "LIVE_API")).toBe("CORROBORATION");
    expect(expectedEvidenceFor("SOCIAL", "LIVE_API")).toBe("CORROBORATION");
  });

  it("cannot be overridden by a caller", () => {
    // There is no field to pass. A path that wanted to claim its directory row
    // proves a purchase has no way to express it.
    const signal = toRawSignal({
      platform: "X",
      sourceType: "DIRECTORY",
      acquisition: "IMPORTED",
      compliance: HUMAN_EXPORT,
      title: "Some Trading Co",
      sourceRole: "DIRECTORY",
      retrievedAt: AT,
    });
    expect(signal.expectedEvidence).toBe("ACCOUNT_UNIVERSE");
  });
});

describe("grading uses the source's nature", () => {
  it("recognises an engine's own publisher that the generic patterns miss", () => {
    const signal = toRawSignal({
      platform: "TAVILY",
      sourceType: "WEB_SEARCH",
      acquisition: "LIVE_API",
      compliance: PUBLIC_WEB,
      title: "Airports Authority tender for roof drainage",
      url: "https://aai.aero/en/tenders/12",
      engineType: "SIPHONIC_DRAINAGE",
      retrievedAt: AT,
    });
    expect(signal.sourceRole).toBe("OFFICIAL");
    expect(signal.sourceTier).toBe(1);
    expect(signal.expectedEvidence).toBe("OPPORTUNITY");
  });

  it("does not extend that recognition to another engine", () => {
    const signal = toRawSignal({
      platform: "TAVILY",
      sourceType: "WEB_SEARCH",
      acquisition: "LIVE_API",
      compliance: PUBLIC_WEB,
      title: "Airports Authority tender",
      url: "https://aai.aero/en/tenders/12",
      engineType: "PVCO",
      retrievedAt: AT,
    });
    expect(signal.sourceRole).not.toBe("OFFICIAL");
  });

  it("keeps published and event dates separate, with their own certainty", () => {
    const signal = toRawSignal({
      platform: "TENDER_PORTAL",
      sourceType: "WEB_SEARCH",
      acquisition: "IMPORTED",
      compliance: HUMAN_EXPORT,
      title: "NIT",
      publishedDate: "Q1 2026",
      eventDate: "2026-09-28",
      retrievedAt: AT,
    });
    expect(signal.publishedCertainty).toBe("APPROXIMATE");
    expect(signal.eventDate).toBe("2026-09-28");
    expect(signal.eventCertainty).toBe("EXACT");
    // The retrieval date is never evidence the event is current.
    expect(signal.retrievedAt).toBe(AT);
  });
});

describe("adapters for the paths that exist", () => {
  it("maps a Tavily result with its query, run and cost", () => {
    const s = fromTavilyResult(
      { title: "PHED tender", url: "https://wbphed.gov.in/nit-9", content: "Supply of uPVC pipes." },
      { campaignId: "c1", runId: "r1", query: "PVC-O tender West Bengal", retrievedAt: AT, engineType: "PVCO" }
    );
    expect(s.acquisition).toBe("LIVE_API");
    expect(s.query).toBe("PVC-O tender West Bengal");
    expect(s.creditCost).toBe(2);
    expect(s.campaignId).toBe("c1");
  });

  it("treats a tender with no URL as official but a tier lower", () => {
    // A portal export carries its authority in its reference number, so it is
    // not untraceable — but the host cannot be confirmed either.
    const s = fromTenderNotice(
      { title: "Supply of HDPE pipes", url: null, authority: "Odisha RWSS", description: null, closingDate: "2026-09-28", publishedDate: "2026-07-01", referenceKey: "OD/RWSS/2026/117", state: "Odisha", country: "India", productMatch: '["HDPE pipes"]', engineType: "HDPE_MDPE", acquisition: "IMPORTED" },
      { retrievedAt: AT }
    );
    expect(s.sourceRole).toBe("OFFICIAL");
    expect(s.sourceTier).toBe(2);
    expect(s.acquisition).toBe("IMPORTED");
    expect(s.syndicationGroup).toBe("event:OD/RWSS/2026/117");
    expect(s.products).toEqual(["HDPE pipes"]);
  });

  it("marks a live tender API call as live and its export as imported", () => {
    const base = { title: "t", url: null, authority: null, description: null, closingDate: null, publishedDate: null, referenceKey: "k", state: null, country: "India", productMatch: null, engineType: null };
    expect(fromTenderNotice({ ...base, acquisition: "LIVE_API" }, { retrievedAt: AT }).acquisition).toBe("LIVE_API");
    expect(fromTenderNotice({ ...base, acquisition: "IMPORTED" }, { retrievedAt: AT }).acquisition).toBe("IMPORTED");
  });

  it("holds a collector record whose robots policy disallows retrieval", () => {
    const s = fromCollectorRecord(
      { company: "Some Co", title: "listing", snippet: null, sourceUrl: "https://x.example.com/a", geography: "Odisha", retrievedAt: null },
      { platform: "SCRAPY", retrievedAt: AT, robotsAllowed: false, termsReviewed: false }
    );
    expect(s.compliance.suppressed).toBe(true);
    expect(checkSignalCompliance(s).some((i) => i.severity === "BLOCK")).toBe(true);
  });

  it("maps a directory row as account universe, carrying its credit cost", () => {
    const s = fromDirectoryRecord(
      { company: "Gulf Pipes Trading", website: "https://gulfpipes.example.com", country: "UAE", state: null, city: "Dubai", productsServices: "PVC pipes", sourceRecordId: "up-12", creditConsumed: 1 },
      { platform: "UPLEAD", retrievedAt: AT }
    );
    expect(s.expectedEvidence).toBe("ACCOUNT_UNIVERSE");
    expect(s.acquisition).toBe("IMPORTED");
    expect(s.creditCost).toBe(1);
    expect(s.country).toBe("UAE");
  });

  it("maps an enrichment contact as a route and nothing more", () => {
    const s = fromEnrichmentContact(
      { name: "A. Sharma", email: "a@x.com", companyName: "Some Buyer Ltd" },
      { platform: "CLAY", retrievedAt: AT, creditCost: 1 }
    );
    expect(s.expectedEvidence).toBe("CONTACT_ROUTE");
    expect(checkSignalCompliance(s)).toEqual([]);
  });
});

describe("compliance checks refuse what the audit forbids", () => {
  const base = { platform: "X", sourceType: "WEB_SEARCH" as const, title: "t", retrievedAt: AT };

  it("blocks an opted-out subject", () => {
    const s = toRawSignal({
      ...base,
      acquisition: "IMPORTED",
      compliance: { ...HUMAN_EXPORT, consentStatus: "OPTED_OUT" },
    });
    expect(checkSignalCompliance(s).some((i) => i.severity === "BLOCK" && /opted out/i.test(i.message))).toBe(true);
  });

  it("blocks enrichment output that claims to be more than a route", () => {
    // Constructed by hand, because the derivation makes this unreachable
    // through toRawSignal — which is the point. The check is the backstop for
    // a future path that builds the object itself.
    const s = { ...toRawSignal({ ...base, acquisition: "ENRICHMENT", compliance: APPROVED_ENRICHMENT }), expectedEvidence: "OPPORTUNITY" as const };
    const issues = checkSignalCompliance(s);
    expect(issues.some((i) => i.severity === "BLOCK" && /never evidence that one is buying/i.test(i.message))).toBe(true);
  });

  it("blocks an account-universe source claiming opportunity evidence", () => {
    const s = { ...toRawSignal({ ...base, acquisition: "IMPORTED", compliance: HUMAN_EXPORT, sourceRole: "DIRECTORY" }), expectedEvidence: "OPPORTUNITY" as const };
    expect(checkSignalCompliance(s).some((i) => i.severity === "BLOCK")).toBe(true);
  });

  it("passes a clean official signal", () => {
    const s = toRawSignal({ ...base, acquisition: "LIVE_API", compliance: PUBLIC_WEB, url: "https://wbphed.gov.in/nit-9" });
    expect(checkSignalCompliance(s)).toEqual([]);
  });
});

describe("the declared path registry", () => {
  it("uses only known acquisition methods", () => {
    for (const p of DISCOVERY_PATHS) {
      expect(ACQUISITION_METHODS, p.platform).toContain(p.acquisition);
    }
  });

  it("never claims an import is live automation", () => {
    // The audit's explicit prohibition. LinkedIn/UpLead exports, collector
    // output and portal exports are all human exports and must say so.
    for (const platform of ["DIRECTORY_IMPORT", "WEB_COLLECTOR", "EVENT_IMPORT", "TENDER_PORTAL"]) {
      const path = DISCOVERY_PATHS.find((p) => p.platform === platform)!;
      expect(path.acquisition, platform).toBe("IMPORTED");
    }
  });

  it("caps every import path at account universe except official tenders", () => {
    const directory = DISCOVERY_PATHS.find((p) => p.platform === "DIRECTORY_IMPORT")!;
    const collector = DISCOVERY_PATHS.find((p) => p.platform === "WEB_COLLECTOR")!;
    const tender = DISCOVERY_PATHS.find((p) => p.platform === "TENDER_PORTAL")!;
    expect(directory.strongestEvidence).toBe("ACCOUNT_UNIVERSE");
    expect(collector.strongestEvidence).toBe("ACCOUNT_UNIVERSE");
    // A tender notice IS the buying event, whoever typed the export.
    expect(tender.strongestEvidence).toBe("OPPORTUNITY");
  });

  it("caps both enrichment providers at contact route", () => {
    for (const platform of ["CLAY", "APOLLO"]) {
      expect(DISCOVERY_PATHS.find((p) => p.platform === platform)!.strongestEvidence).toBe("CONTACT_ROUTE");
    }
  });

  it("gives every path a stated basis a reviewer can read", () => {
    for (const p of DISCOVERY_PATHS) {
      expect(p.compliance.basis.length, p.platform).toBeGreaterThan(20);
      expect(p.note.length, p.platform).toBeGreaterThan(20);
    }
  });
});
