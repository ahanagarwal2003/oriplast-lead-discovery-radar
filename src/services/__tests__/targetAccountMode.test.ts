// Target-account discovery, made selectable — and made survivable.
//
// A live probe ran a RECURRING_ACCOUNT campaign in target-account mode over
// Odisha. Four results came back and every one was a competitor: Finolex's
// dealer locator, Apollo's Odisha SEO page, Prince Pipes. Two were prequalified
// and would have spent extraction credit.
//
// That is structural, not bad luck. Search "Odisha PVC pipe dealer" and
// manufacturers rank first, because they invest in ranking for exactly those
// terms; the dealers themselves rarely have sites that rank at all. So the mode
// is only useful if competitor sites are refused before they cost anything.

import { describe, expect, it } from "vitest";
import { COMPETITOR_DOMAINS, discoveryModeFor, isCompetitorDomain, type QueryVariantClass } from "@/lib/constants";
import { engineConfig } from "@/lib/engines";
import { prequalifyResult } from "../verification";

describe("competitor sites are refused before they cost anything", () => {
  it("rejects the exact pages the live probe surfaced", () => {
    const cases = [
      { title: "Find Authorized Finolex Dealers - Quality Pipes & Fittings", url: "https://www.finolexpipes.com/dealers" },
      { title: "PVC Pipe Manufacturers in Odisha | Best PVC Pipes in Odisha", url: "https://www.apollopipes.com/pvc-pipe-manufacturer-in-Odisha" },
      { title: "PRINCE - PIYUSH CHHEDA GROUP Pipes", url: "https://www.princeswr.com/homepage" },
    ];
    for (const c of cases) {
      const verdict = prequalifyResult({ ...c, snippet: null, engineType: "RECURRING_ACCOUNT" });
      expect(verdict.disposition, c.url).toBe("REJECTED");
      expect(verdict.reasons.join(" ")).toMatch(/competing manufacturer/i);
    }
  });

  it("matches subdomains but not lookalikes", () => {
    expect(isCompetitorDomain("https://www.astralpipes.com/x")).toBe(true);
    expect(isCompetitorDomain("https://shop.astralpipes.com/x")).toBe(true);
    expect(isCompetitorDomain("https://astralpipes.com.evil.example/x")).toBe(false);
    expect(isCompetitorDomain("https://notastralpipes.com/x")).toBe(false);
  });

  // The failure mode that matters more than the one being fixed. A PHED
  // approved-make list naming Supreme and Astral is among the strongest buying
  // signals there is, and blocking it would cost a real customer.
  it("does not reject a buyer's page for MENTIONING a competitor", () => {
    const verdict = prequalifyResult({
      title: "Approved make list for uPVC pressure pipes — Supreme, Astral, Finolex",
      snippet: "PHED Malda invites bids; approved makes include Supreme, Astral and Finolex.",
      url: "https://wbphed.gov.in/tenders/approved-makes",
      engineType: "PVCO",
    });
    expect(verdict.disposition).not.toBe("REJECTED");
  });

  it("blocks only domains that were verified to resolve", () => {
    // A wrong entry here rejects a real buyer, which is worse than letting a
    // competitor through — so unverified candidates were left out.
    for (const d of COMPETITOR_DOMAINS) {
      expect(d, d).toMatch(/^[a-z0-9.-]+\.[a-z]{2,}$/);
    }
    for (const dropped of ["jains.com", "dutron.com", "prakashpipes.com"]) {
      expect(COMPETITOR_DOMAINS as readonly string[], dropped).not.toContain(dropped);
    }
  });

  it("handles junk input without throwing", () => {
    expect(isCompetitorDomain(null)).toBe(false);
    expect(isCompetitorDomain("not a url")).toBe(false);
  });
});

describe("a campaign can be restricted to one discovery mode", () => {
  /** What the create route computes from the chosen mode. */
  const classesFor = (engineType: string, mode: "OPPORTUNITY" | "TARGET_ACCOUNT") =>
    (Object.keys(engineConfig(engineType).variantTemplates) as QueryVariantClass[]).filter((c) => discoveryModeFor(c) === mode);

  it("gives the dealer engine a real set of account-hunting classes", () => {
    const classes = classesFor("RECURRING_ACCOUNT", "TARGET_ACCOUNT");
    expect(classes).toContain("PRODUCT_LISTING");
    expect(classes).toContain("DISTRIBUTOR_BRANDS");
  });

  it("keeps the two modes disjoint for every engine", () => {
    for (const engine of ["RECURRING_ACCOUNT", "EXPORT_BUYER", "PVCO", "DOMESTIC_PROJECT"]) {
      const opportunity = classesFor(engine, "OPPORTUNITY");
      const account = classesFor(engine, "TARGET_ACCOUNT");
      expect(opportunity.filter((c) => account.includes(c)), engine).toEqual([]);
    }
  });

  it("leaves engines that declare no account classes with an empty set", () => {
    // The route refuses rather than creating a campaign with no queries —
    // HDPE_MDPE and PLB_DUCT hunt projects, not shopfronts.
    for (const engine of ["HDPE_MDPE", "PLB_DUCT", "SIPHONIC_DRAINAGE"]) {
      expect(classesFor(engine, "TARGET_ACCOUNT"), engine).toEqual([]);
    }
  });

  it("still gives every engine something to search in opportunity mode", () => {
    for (const engine of ["RECURRING_ACCOUNT", "EXPORT_BUYER", "PVCO", "HDPE_MDPE", "PLB_DUCT"]) {
      expect(classesFor(engine, "OPPORTUNITY").length, engine).toBeGreaterThan(0);
    }
  });
});
