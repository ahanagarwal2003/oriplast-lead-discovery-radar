// Per-engine official domains: where THIS engine's opportunities are published.
//
// Two jobs. Stage-B recovery is aimed at the issuing authority's own hosts
// instead of hoping an official page ranks in an open-web search — and a
// matched official source is what lifts CAP_AGGREGATOR_UNVERIFIED. And official
// bodies the generic `.gov.` pattern misses are recognised: `aai.aero` and
// `bsnl.co.in` are PSU project owners with no `.gov.` in sight, and were being
// graded unknown Tier-4 sources.
//
// The risk this introduces is the mirror of the benefit: a wrong domain here
// promotes an unrelated page to Tier 1. So the matching is deliberately narrow,
// and these tests pin the narrowness rather than the coverage.

import { describe, expect, it } from "vitest";
import { LEAD_ENGINE_TYPES } from "@/lib/constants";
import {
  SIGNAL_PACKS,
  STATE_TENDER_PORTALS,
  isEngineOfficialDomain,
  officialDomainsFor,
  officialSourceSearchFor,
  signalPack,
} from "@/lib/signalPacks";

describe("every engine declares its publishers", () => {
  it("has the field on all fourteen packs", () => {
    for (const engine of LEAD_ENGINE_TYPES) {
      expect(Array.isArray(SIGNAL_PACKS[engine].officialDomains), engine).toBe(true);
    }
  });

  it("leaves it empty for engines whose buyers are private or overseas", () => {
    // No Indian authority publishes a distributor's restocking or an overseas
    // importer's purchase. An invented domain would be worse than none.
    for (const engine of ["RECURRING_ACCOUNT", "EXPORT_BUYER", "HYDROPONICS", "SUCTION_HOSE", "PLANT_GUARD"] as const) {
      expect(signalPack(engine).officialDomains, engine).toEqual([]);
    }
  });

  it("gives water engines the water authorities", () => {
    expect(signalPack("PVCO").officialDomains).toContain("jaljeevanmission.gov.in");
    expect(signalPack("HDPE_MDPE").officialDomains).toContain("jalshakti-ddws.gov.in");
  });

  it("includes PSUs whose host the generic patterns cannot recognise", () => {
    // WAPCOS is a central PSU under the Ministry of Jal Shakti and publishes
    // water-project tenders — but sits on .co.in, so the generic `.gov.`
    // patterns grade it unknown. A live run surfaced one of its tender PDFs and
    // scored it as an unclassified source.
    expect(signalPack("PVCO").officialDomains).toContain("wapcos.co.in");
    expect(isEngineOfficialDomain("PVCO", "https://www.wapcos.co.in/media/docs/Tenders/t.pdf")).toBe(true);
    // Not extended to engines whose work WAPCOS does not publish.
    expect(isEngineOfficialDomain("PLB_DUCT", "https://www.wapcos.co.in/t.pdf")).toBe(false);
  });

  it("gives duct and drainage engines their own, different publishers", () => {
    // The point of per-engine domains: a telecom duct tender is not published
    // where a roof-drainage one is.
    const duct = signalPack("PLB_DUCT").officialDomains;
    const siphonic = signalPack("SIPHONIC_DRAINAGE").officialDomains;
    expect(duct).toContain("bsnl.co.in");
    expect(siphonic).toContain("aai.aero");
    expect(duct).not.toContain("aai.aero");
  });

  it("declares only registrable domains, never paths or schemes", () => {
    for (const engine of LEAD_ENGINE_TYPES) {
      for (const d of SIGNAL_PACKS[engine].officialDomains) {
        expect(d, d).toMatch(/^[a-z0-9.-]+\.[a-z]{2,}$/);
        expect(d).not.toContain("/");
        expect(d).not.toContain("http");
      }
    }
  });

  it("keeps state portals on the geography axis, not inside a product pack", () => {
    // wbtenders.gov.in publishes every kind of work for one state. Filing it
    // under PVCO would imply it carries only pressure-pipe tenders, and would
    // have to be repeated in all fourteen packs.
    for (const engine of LEAD_ENGINE_TYPES) {
      expect(SIGNAL_PACKS[engine].officialDomains, engine).not.toContain("wbtenders.gov.in");
    }
    expect(STATE_TENDER_PORTALS).toContain("wbtenders.gov.in");
    expect(officialDomainsFor("PVCO")).toContain("wbtenders.gov.in");
  });
});

describe("domain matching is narrow on purpose", () => {
  it("matches the host and its subdomains", () => {
    expect(isEngineOfficialDomain("PVCO", "https://jaljeevanmission.gov.in/tenders/nit-9")).toBe(true);
    expect(isEngineOfficialDomain("PVCO", "https://www.jaljeevanmission.gov.in/x")).toBe(true);
    expect(isEngineOfficialDomain("PVCO", "https://mis.jaljeevanmission.gov.in/x")).toBe(true);
  });

  it("does not match a lookalike host that merely ends in the same words", () => {
    // The failure this guards: matching on substring rather than on the
    // registrable domain once graded tenderdetail.com a Tier-1 official portal.
    expect(isEngineOfficialDomain("PVCO", "https://jaljeevanmission.gov.in.evil.com/x")).toBe(false);
    expect(isEngineOfficialDomain("PVCO", "https://fakejaljeevanmission.gov.in/x")).toBe(false);
  });

  it("does not match on path text", () => {
    expect(isEngineOfficialDomain("PVCO", "https://tenderdetail.com/jaljeevanmission.gov.in/tender-123")).toBe(false);
  });

  it("keeps engines apart", () => {
    expect(isEngineOfficialDomain("SIPHONIC_DRAINAGE", "https://aai.aero/en/tenders")).toBe(true);
    expect(isEngineOfficialDomain("PVCO", "https://aai.aero/en/tenders")).toBe(false);
  });

  it("still recognises the shared state portals for every engine", () => {
    expect(isEngineOfficialDomain("EXPORT_BUYER", "https://wbtenders.gov.in/nicgep/app")).toBe(true);
  });

  it("handles junk input without throwing", () => {
    expect(isEngineOfficialDomain("PVCO", null)).toBe(false);
    expect(isEngineOfficialDomain("PVCO", "")).toBe(false);
    expect(isEngineOfficialDomain("PVCO", "not a url")).toBe(false);
  });
});

describe("the targeted recovery search", () => {
  it("restricts by domain list rather than a site: operator", () => {
    // The backend takes include_domains as a parameter. A `site:` prefix in the
    // query text is matched as literal words and returns nothing useful.
    const search = officialSourceSearchFor("PVCO", "West Bengal PHED");
    expect(search).not.toBeNull();
    expect(search!.query).not.toContain("site:");
    expect(search!.includeDomains.length).toBeGreaterThan(0);
    // The engine's own publishers lead — asserted as a property rather than by
    // naming one, so adding a publisher does not break the test.
    expect(signalPack("PVCO").officialDomains).toContain(search!.includeDomains[0]);
  });

  it("puts the engine's own authorities ahead of the generic state portals", () => {
    const search = officialSourceSearchFor("PLB_DUCT", "BSNL Kolkata")!;
    expect(search.includeDomains.indexOf("bsnl.co.in")).toBeLessThan(search.includeDomains.indexOf("eprocure.gov.in"));
  });

  it("carries the entity and the engine's product vocabulary", () => {
    const search = officialSourceSearchFor("PVCO", "West Bengal PHED")!;
    expect(search.query).toContain("West Bengal PHED");
    expect(search.query).toContain("PVC-O");
  });

  it("returns null for engines with no official publisher", () => {
    // An unrestricted "official" search for a private buyer is just the generic
    // search again at twice the cost.
    expect(officialSourceSearchFor("EXPORT_BUYER", "Davis & Shirtliff")).toBeNull();
    expect(officialSourceSearchFor("RECURRING_ACCOUNT", "Sri Balaji Pipes")).toBeNull();
  });
});
