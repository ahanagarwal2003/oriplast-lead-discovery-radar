// Regressions for three defects that silently removed good leads or let bad
// ones through. Each test pins the behaviour that was wrong.

import { describe, it, expect } from "vitest";
import { verifyLead, prequalifyResult, mentionsStaleCompletion, mentionsFreshSignal } from "../verification";
import { assessSource, EXPLICIT_NEED_SIGNAL_TYPES } from "@/lib/constants";
import { isEntitySpecificAction, looksLikeNamedEntity, normaliseDate } from "../qualificationInputs";

const base = {
  companyName: "West Bengal PHED",
  sourceUrl: "https://wbphed.gov.in/tenders/nit-09",
  productFitConfidence: "HIGH" as const,
  hasContactPath: true,
  leadType: "DOMESTIC",
  duplicateRisk: "NONE",
};

describe("government tenders are opportunities, not disqualifiers", () => {
  it("keeps a government tender that has no private contractor route", () => {
    const r = verifyLead({ ...base, text: "Government tender. NIT No. 09/2026 for supply of uPVC pressure pipes. Ministry of Jal Shakti." });
    expect(r.verdict).not.toBe("REJECT");
    expect(r.notes.join(" ")).toMatch(/direct bid or vendor registration/i);
  });

  it("notes the private route when one exists", () => {
    const r = verifyLead({ ...base, text: "Government tender awarded to a private EPC contractor for the water package." });
    expect(r.verdict).not.toBe("REJECT");
    expect(r.notes.join(" ")).toMatch(/private contractor\/EPC route/i);
  });
});

describe("freshness is relative, not a hardcoded year list", () => {
  const now = new Date("2026-07-26");

  it("treats a long-finished project as stale", () => {
    expect(mentionsStaleCompletion("the plant was completed in 2021", now)).toBe(true);
    expect(mentionsStaleCompletion("inaugurated in 2019 by the minister", now)).toBe(true);
  });

  it("does not treat a recently finished project as stale", () => {
    expect(mentionsStaleCompletion("commissioned in 2026", now)).toBe(false);
  });

  it("keeps working as time advances, which the year list did not", () => {
    // The old list stopped at "completed in 2022", so from 2023 it matched
    // nothing at all. The same sentence must still be stale in a later year.
    expect(mentionsStaleCompletion("completed in 2024", new Date("2030-01-01"))).toBe(true);
  });

  it("recognises forward-looking language relative to now", () => {
    expect(mentionsFreshSignal("tender due 2026", now)).toBe(true);
    expect(mentionsFreshSignal("expansion announced", now)).toBe(true);
  });
});

describe("source authority is decided by host, not by path text", () => {
  it("does not promote an aggregator whose path contains tender vocabulary", () => {
    // "e-tender" is a substring of the path segment "state-tenders".
    const a = assessSource("https://www.tenderdetail.com/State-tenders/west-bengal-tenders/upvc-pipe-tenders");
    expect(a.role).toBe("AGGREGATOR");
    expect(a.tier).toBe(3);
    expect(a.isAggregator).toBe(true);
  });

  it("still recognises genuine government hosts", () => {
    expect(assessSource("https://wbphed.gov.in/tenders/nit-09").tier).toBe(1);
    expect(assessSource("https://eprocure.gov.in/epublish/app").role).toBe("OFFICIAL");
  });

  it("defaults an unknown domain to Tier 4, not Tier 2", () => {
    expect(assessSource("https://somecompany.co.in/products").tier).toBe(4);
  });

  it("promotes a company site only once its identity is verified", () => {
    expect(assessSource("https://somecompany.co.in/about", { verifiedOfficialDomain: true }).tier).toBe(1);
  });

  it("flags search and category pages", () => {
    expect(assessSource("https://www.railway-tenders.co.in/searchresult/?st=txt&sd=swr").isSearchOrCategoryPage).toBe(true);
  });
});

describe("a product listing is account evidence, not demand", () => {
  it("is not an explicit-need signal type", () => {
    expect(EXPLICIT_NEED_SIGNAL_TYPES).not.toContain("DISTRIBUTOR_PRODUCT_LISTING");
  });

  it("a recent import record is an explicit-need signal type", () => {
    expect(EXPLICIT_NEED_SIGNAL_TYPES).toContain("IMPORT_EVIDENCE");
  });
});

describe("entity and action quality checks", () => {
  it("rejects search pages and document ids as named entities", () => {
    expect(looksLikeNamedEntity("Latest Water Pipe Tenders in India 2026")).toBe(false);
    expect(looksLikeNamedEntity("WBPHED/EE/MD/NIeT_09 of 2025-2026")).toBe(false);
    expect(looksLikeNamedEntity("swr - railway tenders", "https://www.railway-tenders.co.in/x")).toBe(false);
  });

  it("accepts real organisations, including public bodies", () => {
    expect(looksLikeNamedEntity("Burdwan Municipality")).toBe(true);
    expect(looksLikeNamedEntity("Davis & Shirtliff Ltd")).toBe(true);
    expect(looksLikeNamedEntity("West Bengal PHED — Malda Division")).toBe(true);
  });

  it("rejects generic next actions and accepts specific ones", () => {
    expect(isEntitySpecificAction("Contact the company")).toBe(false);
    expect(isEntitySpecificAction("Follow up")).toBe(false);
    expect(isEntitySpecificAction("Download NIT-09/2026 BOQ, confirm PN12.5 250mm stock, submit EMD before 15 Oct.")).toBe(true);
  });

  it("separates exact dates from period estimates", () => {
    expect(normaliseDate("2026-10-15")).toEqual({ date: "2026-10-15", certainty: "EXACT" });
    expect(normaliseDate("20 Jun 2026")).toEqual({ date: "2026-06-20", certainty: "EXACT" });
    expect(normaliseDate("Q3 2026")).toEqual({ date: "2026-07-01", certainty: "APPROXIMATE" });
    expect(normaliseDate("sometime soon")).toEqual({ date: null, certainty: "UNKNOWN" });
  });
});

describe("prequalification does not reject real buyers on page furniture", () => {
  const base = { url: "https://gmc.assam.gov.in/tenders", engineType: "BOREWELL_SYSTEMS" };

  it("does not treat an official portal as a seller for naming manufacturers", () => {
    // Assam's Jal Jeevan Mission tender page was rejected as a "seller page"
    // because its snippet read "de-empanelment of HDPE pipe manufacturer and
    // dealer/distributor" — a PHED approved-make notice, and one of the
    // strongest buying signals available.
    const r = prequalifyResult({
      ...base,
      title: "Jal Jeevan Mission tenders",
      snippet: "Notice regarding de-empanelment of HDPE pipe manufacturer and dealer/distributor. Tubewell borewell works.",
    });
    expect(r.disposition).not.toBe("REJECTED");
  });

  it("does not reject a page for a Jobs link in its navigation", () => {
    // Substring matching hit page chrome rather than subject matter.
    const r = prequalifyResult({
      ...base,
      title: "Tender Portal",
      snippet: "Home | About | Jobs | Contact. Notice inviting tender for borewell column pipe supply.",
    });
    expect(r.disposition).toBe("PREQUALIFIED");
  });

  it("still rejects an actual seller page on a non-official host", () => {
    const r = prequalifyResult({
      url: "https://princepipes.com/products",
      engineType: "BOREWELL_SYSTEMS",
      title: "Prince Pipes | Leading PVC, CPVC & PPR Pipe Manufacturer",
      snippet: "We are a leading manufacturer of pipes. Buy online, price list available.",
    });
    expect(r.disposition).toBe("REJECTED");
  });
});
