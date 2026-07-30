// Stage C: the system must not stop at discovery when the entity Ori-Plast
// should approach is different from the project owner.

import { describe, it, expect } from "vitest";
import { constructSalesRoute } from "../verificationFunnel";
import { SIGNAL_PACKS, signalPack, negativeQuerySuffix, verificationQueriesFor, matchesCompetitorTerms } from "@/lib/signalPacks";
import { LEAD_ENGINE_TYPES } from "@/lib/constants";

const base = {
  engineType: "PVCO",
  entityName: "West Bengal PHED",
  chain: [],
  hasVerifiedContact: false,
  leadType: "DOMESTIC",
  isTenderOpportunity: false,
  deadline: null,
};

describe("sales-route construction", () => {
  it("routes a live tender with a portal to a direct bid", () => {
    const r = constructSalesRoute({ ...base, isTenderOpportunity: true, officialPortalUrl: "https://wbtenders.gov.in", deadline: "2026-10-15" });
    expect(r.type).toBe("DIRECT_BID");
    expect(r.action).toContain("West Bengal PHED");
    expect(r.action).toContain("2026-10-15");
    expect(r.requiredDocuments.length).toBeGreaterThan(0);
  });

  it("routes to the successful bidder, not the project owner, once an EPC is appointed", () => {
    const r = constructSalesRoute({
      ...base,
      isTenderOpportunity: true,
      officialPortalUrl: null,
      chain: [{ role: "EPC", personName: null, orgName: "L&T Water" }],
    });
    expect(r.type).toBe("VIA_SUCCESSFUL_BIDDER");
    expect(r.approachEntity).toBe("L&T Water");
    expect(r.rationale).toMatch(/not the buyer/i);
  });

  it("routes to the consultant for specification conversion at design stage", () => {
    const r = constructSalesRoute({ ...base, chain: [{ role: "MEP_CONSULTANT", personName: null, orgName: "AECOM India" }] });
    expect(r.type).toBe("CONSULTANT_SPECIFICATION");
    expect(r.approachEntity).toBe("AECOM India");
  });

  it("falls back to vendor registration for a public buyer with no open bid", () => {
    const r = constructSalesRoute({ ...base, isTenderOpportunity: true, officialPortalUrl: null });
    expect(r.type).toBe("VENDOR_REGISTRATION");
  });

  it("routes an export buyer to a trial order", () => {
    const r = constructSalesRoute({ ...base, leadType: "EXPORT", entityName: "Grameen Sanitary" });
    expect(r.type).toBe("IMPORTER_TRIAL");
    expect(r.action).toContain("Grameen Sanitary");
  });

  it("routes a channel account to a dealership discussion", () => {
    const r = constructSalesRoute({ ...base, accountType: "DISTRIBUTOR" });
    expect(r.type).toBe("DEALER_APPOINTMENT");
  });

  it("returns NONE with a concrete research step when nothing is actionable", () => {
    const r = constructSalesRoute(base);
    expect(r.type).toBe("NONE");
    expect(r.approachEntity).toBeNull();
    // Even a dead end must say what to do next, not just "no route".
    expect(r.action).toContain("West Bengal PHED");
  });

  it("never returns a generic action for an actionable route", () => {
    for (const input of [
      { ...base, isTenderOpportunity: true, officialPortalUrl: "https://x.gov.in" },
      { ...base, chain: [{ role: "EPC", personName: null, orgName: "L&T" }] },
      { ...base, leadType: "EXPORT" },
      { ...base, accountType: "DEALER" },
    ]) {
      const r = constructSalesRoute(input);
      expect(r.action.toLowerCase()).not.toBe("contact the company");
      expect(r.action).toContain(input.entityName);
      expect(r.rationale.length).toBeGreaterThan(10);
    }
  });
});

describe("signal packs", () => {
  it("covers every engine in the registry", () => {
    for (const engine of LEAD_ENGINE_TYPES) {
      expect(SIGNAL_PACKS[engine]).toBeDefined();
      expect(SIGNAL_PACKS[engine].engine).toBe(engine);
    }
  });

  it("gives each engine distinct vocabulary rather than one copied prompt", () => {
    const intentSets = LEAD_ENGINE_TYPES.map((e) => SIGNAL_PACKS[e].highIntentPhrases.join("|"));
    expect(new Set(intentSets).size).toBe(LEAD_ENGINE_TYPES.length);

    const aliasSets = LEAD_ENGINE_TYPES.map((e) => SIGNAL_PACKS[e].productAliases.join("|"));
    expect(new Set(aliasSets).size).toBe(LEAD_ENGINE_TYPES.length);
  });

  it("states evidence requirements and a playbook for every engine", () => {
    for (const engine of LEAD_ENGINE_TYPES) {
      const pack = SIGNAL_PACKS[engine];
      expect(pack.evidenceRequirements.length).toBeGreaterThanOrEqual(3);
      expect(pack.salesPlaybook.length).toBeGreaterThanOrEqual(3);
      expect(pack.verificationQueries.length).toBeGreaterThanOrEqual(3);
      expect(pack.validSourceRoles.length).toBeGreaterThan(0);
    }
  });

  it("builds search-engine exclusions from negative terms", () => {
    expect(negativeQuerySuffix("PVCO")).toContain("-job");
    // Multiword terms must be quoted or the search engine treats them as two
    // separate exclusions. The first few PVCO negatives are single words, so
    // take enough of the list to reach one.
    expect(negativeQuerySuffix("PVCO", 40)).toMatch(/-"[^"]+"/);
  });

  it("substitutes the entity into verification queries", () => {
    const qs = verificationQueriesFor("PVCO", "Burdwan Municipality", new Date("2026-01-01"));
    expect(qs[0]).toContain("Burdwan Municipality");
    expect(qs.join(" ")).not.toContain("{entity}");
  });

  it("detects competitor language per engine", () => {
    expect(matchesCompetitorTerms("SIPHONIC_DRAINAGE", "We are a leading manufacturer of siphonic systems")).toBeTruthy();
    expect(matchesCompetitorTerms("PVCO", "Notice inviting tender for supply of PVC-O pipes")).toBeNull();
  });

  it("excludes net-exporter markets from the export engine", () => {
    expect(signalPack("EXPORT_BUYER").geographyRules.excluded).toContain("China");
  });
});
