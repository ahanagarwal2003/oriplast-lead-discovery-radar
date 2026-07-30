// Lead-scoring v3 acceptance suite.
//
// The negative and positive fixtures are the prompt's mandatory lists, one test
// each. They encode the actual failures observed in the lead workbooks — an
// expired railway-tender search page that scored 98, a Scribd PVCO deck at 95,
// an Ashirvad dealer page at 100 — so a regression that reinstates any of them
// fails here rather than in a sales meeting.

import { describe, it, expect } from "vitest";
import { scoreLead, type LeadQualificationInputs, type ScoringSignal } from "../leadScoring";
import { TIER_A_THRESHOLDS } from "@/lib/scoringPolicy";

const AS_OF = "2026-07-26";
const FUTURE = "2026-10-15";
const PAST = "2026-06-18";

function signal(over: Partial<ScoringSignal> = {}): ScoringSignal {
  return {
    signalType: "PROCUREMENT_NOTICE",
    sourceTier: 1,
    confidence: 0.9,
    independentSignalGroup: "wbphed.gov.in",
    status: "ACTIVE",
    factOrInference: "FACT",
    sourceUrl: "https://wbphed.gov.in/tenders/nit-09-2026",
    claimText: "Supply of 250mm PVC-O pressure pipe, PN12.5, quantity 18 km.",
    eventDate: "2026-07-10",
    dateCertainty: "EXACT",
    ...over,
  };
}

/** A fully-evidenced live opportunity. Every negative fixture is this, with
 *  exactly one thing taken away — so a failure names the missing element. */
function tierABase(over: Partial<LeadQualificationInputs> = {}): LeadQualificationInputs {
  return {
    engineType: "PVCO",
    leadType: "DOMESTIC",
    procurementWindow: "IMMEDIATE",
    projectStage: "TENDERING",
    opportunitySizeBand: "HIGH",
    geography: "West Bengal",
    asOfDate: AS_OF,
    signals: [
      signal(),
      signal({
        signalType: "CONTRACTOR_AWARD",
        sourceTier: 2,
        confidence: 0.8,
        independentSignalGroup: "constructionworld.in",
        sourceUrl: "https://www.constructionworld.in/water/wbphed-awards-pipeline-package",
        claimText: "WBPHED awards the Malda transmission package; pipe supply still open.",
      }),
    ],
    chain: [
      { role: "OWNER_DEVELOPER", personName: "Executive Engineer, Malda Division", orgName: "WBPHED", influence: "HIGH", identified: true },
    ],
    opportunities: [{ productCategory: "PVCO/O-PVC pipes", confidence: "HIGH", estValueBand: "HIGH" }],
    historical: [],
    accountProfile: null,
    contacts: { hasEmail: true, hasPhone: true },
    engineData: {},
    entity: { name: "West Bengal PHED — Malda Division", role: "BUYER", isNamedEntity: true, certainty: 0.9 },
    route: {
      officialPortalUrl: "https://wbtenders.gov.in/nicgep/app",
      namedPerson: "Executive Engineer, Malda Division",
      verifiedContact: true,
      registrationPath: "PHED vendor empanelment",
    },
    action: {
      text: "Download NIT-09/2026 BOQ, confirm PN12.5 250mm availability, submit EMD before 15 Oct.",
      isEntitySpecific: true,
      owner: "East India Projects",
      channel: "Tender portal",
      dueDate: FUTURE,
      requiredDocuments: ["ISO 16422 certificate", "EMD draft", "Turnover certificate"],
    },
    timing: { deadline: FUTURE, verifiedExtension: false, nextMilestone: "Technical bid opening" },
    evidence: {
      hasOfficialConfirmation: true,
      hasProductLevelEvidence: true,
      hasQuantityEvidence: true,
      isProductListingOnly: false,
      isGenericProjectNews: false,
      isReconstructed: false,
    },
    ...over,
  };
}

const isTierA = (i: LeadQualificationInputs) => scoreLead(i).leadClass === "TIER_A_LIVE_OPPORTUNITY";

// ---------------------------------------------------------------- positives

describe("mandatory positive fixtures — these must reach Tier A", () => {
  it("live official tender with BOQ, future deadline and a bid route", () => {
    const r = scoreLead(tierABase());
    expect(r.leadClass).toBe("TIER_A_LIVE_OPPORTUNITY");
    expect(r.gates.every((g) => g.passed)).toBe(true);
    expect(r.caps).toHaveLength(0);
    expect(r.overallPriority).toBeGreaterThanOrEqual(TIER_A_THRESHOLDS.overallPriority);
    expect(r.evidenceConfidence).toBeGreaterThanOrEqual(TIER_A_THRESHOLDS.evidenceConfidence);
  });

  it("recent project award with an identified EPC and an open procurement package", () => {
    expect(
      isTierA(
        tierABase({
          projectStage: "MAIN_CONTRACTOR_APPOINTED",
          signals: [
            signal({ signalType: "CONTRACTOR_AWARD", claimText: "L&T appointed for the WTP package; MEP pipe supply not yet placed." }),
            signal({
              signalType: "MEP_AWARD",
              sourceTier: 2,
              independentSignalGroup: "projectstoday.com",
              sourceUrl: "https://www.projectstoday.com/News/epc-award-wtp",
              claimText: "Plumbing and drainage package tendered separately.",
            }),
          ],
          chain: [{ role: "EPC", personName: "Procurement Head, L&T Water", orgName: "L&T", influence: "HIGH", identified: true }],
          route: { officialPortalUrl: null, epcOrContractorRoute: "L&T Water procurement", verifiedContact: true, namedPerson: "Procurement Head, L&T Water", registrationPath: "L&T approved-vendor list" },
        })
      )
    ).toBe(true);
  });

  it("repeated importer shipments with a current product match and a procurement route", () => {
    expect(
      isTierA(
        tierABase({
          engineType: "EXPORT_BUYER",
          leadType: "EXPORT",
          geography: "Bangladesh",
          procurementWindow: "RECURRING",
          projectStage: "UNKNOWN",
          signals: [
            signal({ signalType: "IMPORT_EVIDENCE", sourceTier: 1, independentSignalGroup: "customs-bd", sourceUrl: "https://customs.gov.bd/records/9912", claimText: "CPVC fittings shipment, 3 containers, 30 Apr 2026." }),
            signal({ signalType: "IMPORT_EVIDENCE", sourceTier: 2, independentSignalGroup: "trade-journal", sourceUrl: "https://www.thedailystar.net/business/import-cpvc", claimText: "Repeat CPVC shipments recorded across Q1 and Q2 2026." }),
          ],
          opportunities: [{ productCategory: "CPVC pipes and fittings", confidence: "HIGH", estValueBand: "HIGH" }],
          accountProfile: { accountType: "DISTRIBUTOR", repeatPotential: "HIGH", demandFrequency: "CONTINUOUS" },
          timing: { deadline: null, verifiedExtension: false, nextMilestone: "Q3 restocking cycle" },
          action: {
            text: "Send CPVC export price list and private-label terms to the named import manager.",
            isEntitySpecific: true,
            owner: "Export Sales",
            channel: "Email",
            dueDate: FUTURE,
            requiredDocuments: ["Export price list", "ISO 15877 certificate"],
          },
        })
      )
    ).toBe(true);
  });

  it("distributor explicitly expanding into a relevant category and seeking suppliers", () => {
    expect(
      isTierA(
        tierABase({
          engineType: "RECURRING_ACCOUNT",
          procurementWindow: "NEAR_TERM",
          projectStage: "UNKNOWN",
          signals: [
            signal({ signalType: "PRODUCT_REQUIREMENT", claimText: "Seeking CPVC suppliers for a new plumbing division across three branches.", sourceUrl: "https://example-distributor.in/supplier-enquiry", sourceTier: 1 }),
            signal({ signalType: "NEW_BRANCH", sourceTier: 2, independentSignalGroup: "trade-press", sourceUrl: "https://www.constructionworld.in/dealer-expansion", claimText: "Opened two new warehouses in 2026." }),
          ],
          accountProfile: { accountType: "DISTRIBUTOR", repeatPotential: "HIGH", demandFrequency: "CONTINUOUS" },
          opportunities: [{ productCategory: "CPVC pipes and fittings", confidence: "HIGH", estValueBand: "MEDIUM" }],
        })
      )
    ).toBe(true);
  });

  it("MEP/roofing project at specification stage with a named consultant", () => {
    expect(
      isTierA(
        tierABase({
          engineType: "SIPHONIC_DRAINAGE",
          projectStage: "MEP_TENDERING",
          signals: [
            signal({ signalType: "MEP_AWARD", claimText: "Roof drainage package for a 42,000 sqm logistics park out to tender.", sourceUrl: "https://kmda.wb.gov.in/projects/logistics-park" }),
            signal({ signalType: "CONSULTANT_APPOINTMENT", sourceTier: 2, independentSignalGroup: "trade-press", sourceUrl: "https://www.constructionworld.in/mep-consultant-appointed", claimText: "Drainage consultant appointed for the envelope package." }),
          ],
          opportunities: [{ productCategory: "Siphonic roof drainage systems", confidence: "HIGH", estValueBand: "HIGH" }],
          chain: [{ role: "MEP_CONSULTANT", personName: "Principal Consultant", orgName: "AECOM India", influence: "HIGH", identified: true }],
        })
      )
    ).toBe(true);
  });

  it("water project with a PVCO specification and a live vendor route", () => {
    expect(isTierA(tierABase({ procurementWindow: "NEAR_TERM" }))).toBe(true);
  });
});

// ---------------------------------------------------------------- negatives

describe("mandatory negative fixtures — these must never reach Tier A", () => {
  it("expired tender with no official extension", () => {
    const r = scoreLead(tierABase({ timing: { deadline: PAST, verifiedExtension: false, nextMilestone: null } }));
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
    expect(r.leadClass).not.toBe("TIER_B_QUALIFIED_OPPORTUNITY");
    expect(r.caps.map((c) => c.code)).toContain("CAP_EXPIRED_TENDER");
    expect(r.overallPriority).toBeLessThanOrEqual(25);
  });

  it("tender aggregator category page with no official NIT/BOQ", () => {
    const r = scoreLead(
      tierABase({
        signals: [signal({ sourceTier: 3, sourceUrl: "https://www.tenderdetail.com/State-tenders/west-bengal-tenders/upvc-pipe-tenders", independentSignalGroup: "tenderdetail.com" })],
        route: { officialPortalUrl: null, verifiedContact: false },
        contacts: { hasEmail: false, hasPhone: false },
        evidence: { hasOfficialConfirmation: false, hasProductLevelEvidence: true, hasQuantityEvidence: false },
      })
    );
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
    expect(r.caps.map((c) => c.code)).toContain("CAP_AGGREGATOR_UNVERIFIED");
  });

  it("distributor product page with no active buying signal", () => {
    const r = scoreLead(
      tierABase({
        procurementWindow: "UNKNOWN",
        projectStage: "UNKNOWN",
        signals: [signal({ signalType: "DISTRIBUTOR_PRODUCT_LISTING", sourceTier: 4, sourceUrl: "https://ashirvad.com/products/cpvc", independentSignalGroup: "ashirvad.com", claimText: "CPVC pipes and fittings product range." })],
        timing: { deadline: null, verifiedExtension: false, nextMilestone: null },
        evidence: { isProductListingOnly: true, hasOfficialConfirmation: false, hasProductLevelEvidence: true },
      })
    );
    expect(r.leadClass).toBe("STRATEGIC_ACCOUNT_TO_QUALIFY");
    expect(r.caps.map((c) => c.code)).toContain("CAP_PRODUCT_LISTING_NO_DEMAND");
    expect(r.overallPriority).toBeLessThanOrEqual(54);
  });

  it("competitor manufacturer page", () => {
    const r = scoreLead(tierABase({ entity: { name: "Meghna PVC Limited", role: "COMPETITOR", isNamedEntity: true, certainty: 0.9 } }));
    expect(r.leadClass).toBe("REJECTED");
    expect(r.caps.map((c) => c.code)).toContain("CAP_SUSPECTED_COMPETITOR");
  });

  it("old presentation on a document host", () => {
    const r = scoreLead(
      tierABase({
        procurementWindow: "UNKNOWN",
        projectStage: "UNKNOWN",
        signals: [signal({ sourceTier: 4, sourceUrl: "https://www.scribd.com/document/4471/pvco-presentation", independentSignalGroup: "scribd.com", eventDate: null, dateCertainty: "UNKNOWN", signalType: "OTHER" })],
        timing: { deadline: null, verifiedExtension: false, nextMilestone: null },
        evidence: { hasOfficialConfirmation: false, hasProductLevelEvidence: true },
      })
    );
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
    expect(r.caps.map((c) => c.code)).toEqual(expect.arrayContaining(["CAP_UNKNOWN_SIGNAL_DATE", "CAP_SINGLE_WEAK_SOURCE"]));
  });

  it("generic LinkedIn project announcement with no package or buyer route", () => {
    const r = scoreLead(
      tierABase({
        signals: [signal({ sourceTier: 3, sourceUrl: "https://in.linkedin.com/posts/industrial-expansion", independentSignalGroup: "linkedin.com", signalType: "PROJECT_ANNOUNCEMENT" })],
        opportunities: [],
        route: { officialPortalUrl: null, verifiedContact: false },
        contacts: { hasEmail: false, hasPhone: false },
        evidence: { isGenericProjectNews: true, hasProductLevelEvidence: false, hasOfficialConfirmation: false },
      })
    );
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
    expect(r.caps.map((c) => c.code)).toContain("CAP_GENERIC_PROJECT_NEWS");
  });

  it('company website saying "we sell PVC pipes"', () => {
    const r = scoreLead(
      tierABase({
        procurementWindow: "UNKNOWN",
        projectStage: "UNKNOWN",
        signals: [signal({ signalType: "DISTRIBUTOR_PRODUCT_LISTING", sourceTier: 4, sourceUrl: "https://somepipeco.in/about", independentSignalGroup: "somepipeco.in" })],
        timing: { deadline: null, verifiedExtension: false, nextMilestone: null },
        evidence: { isProductListingOnly: true, hasProductLevelEvidence: true, hasOfficialConfirmation: false },
      })
    );
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
    expect(r.gates.find((g) => g.code === "GATE_CURRENT_TRIGGER")?.passed).toBe(false);
  });

  it("directory record with phone and email but no evidence of demand", () => {
    const r = scoreLead(
      tierABase({
        procurementWindow: "UNKNOWN",
        projectStage: "UNKNOWN",
        signals: [signal({ signalType: "OTHER", sourceTier: 3, sourceUrl: "https://www.indiamart.com/company/12345", independentSignalGroup: "indiamart.com", eventDate: null, dateCertainty: "UNKNOWN" })],
        opportunities: [],
        timing: { deadline: null, verifiedExtension: false, nextMilestone: null },
        evidence: { hasProductLevelEvidence: false, hasOfficialConfirmation: false },
      })
    );
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
    // Contactability alone must not manufacture a lead.
    expect(r.gates.find((g) => g.code === "GATE_CURRENT_TRIGGER")?.passed).toBe(false);
  });

  it("export distributor with a historic or unknown import date", () => {
    const r = scoreLead(
      tierABase({
        engineType: "EXPORT_BUYER",
        leadType: "EXPORT",
        geography: "Kenya",
        procurementWindow: "UNKNOWN",
        projectStage: "UNKNOWN",
        signals: [signal({ signalType: "IMPORT_EVIDENCE", sourceTier: 3, sourceUrl: "https://www.volza.com/company-profile/x", independentSignalGroup: "volza.com", eventDate: null, dateCertainty: "UNKNOWN" })],
        timing: { deadline: null, verifiedExtension: false, nextMilestone: null },
        evidence: { hasOfficialConfirmation: false, hasProductLevelEvidence: true },
      })
    );
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
    expect(r.caps.map((c) => c.code)).toContain("CAP_UNKNOWN_SIGNAL_DATE");
  });

  it("lead with a missing or untraceable source URL", () => {
    const r = scoreLead(
      tierABase({
        signals: [signal({ sourceUrl: null, claimText: null, sourceTier: 4 })],
        evidence: { isReconstructed: true, hasOfficialConfirmation: false, hasProductLevelEvidence: true },
      })
    );
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
    expect(r.caps.map((c) => c.code)).toContain("CAP_RECONSTRUCTED_SOURCE");
    expect(r.overallPriority).toBeLessThanOrEqual(39);
  });

  it("duplicate opportunity under a spelling variation", () => {
    const r = scoreLead(tierABase({ engineData: { duplicateConfidence: "HIGH" } }));
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
    expect(r.caps.map((c) => c.code)).toContain("CAP_DUPLICATE_OPPORTUNITY");
  });

  it("project with a large total value but no quantified pipe scope", () => {
    const r = scoreLead(
      tierABase({
        opportunities: [],
        evidence: { hasProductLevelEvidence: false, hasQuantityEvidence: false, hasOfficialConfirmation: true, isGenericProjectNews: true },
      })
    );
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
    expect(r.caps.map((c) => c.code)).toContain("CAP_NO_PRODUCT_EVIDENCE");
    expect(r.gates.find((g) => g.code === "GATE_PRODUCT_FIT")?.passed).toBe(false);
  });
});

// ---------------------------------------------------------------- boundaries

describe("boundary cases", () => {
  it("strong account fit but no live intent becomes a strategic account, not Tier A", () => {
    const r = scoreLead(
      tierABase({
        procurementWindow: "UNKNOWN",
        projectStage: "UNKNOWN",
        signals: [signal({ signalType: "DISTRIBUTOR_PRODUCT_LISTING", sourceTier: 2, independentSignalGroup: "a.com", sourceUrl: "https://a.com/products" })],
        accountProfile: { accountType: "DISTRIBUTOR", repeatPotential: "HIGH", demandFrequency: "CONTINUOUS" },
        historical: [{ isRecurring: true, productCategory: "CPVC pipes and fittings" }],
        timing: { deadline: null, verifiedExtension: false, nextMilestone: null },
        evidence: { isProductListingOnly: true, hasProductLevelEvidence: true, hasOfficialConfirmation: false },
      })
    );
    expect(r.accountFit).toBeGreaterThanOrEqual(55);
    expect(r.opportunityIntent).toBeLessThan(TIER_A_THRESHOLDS.opportunityIntent);
    expect(r.leadClass).toBe("STRATEGIC_ACCOUNT_TO_QUALIFY");
  });

  it("strong intent but weak evidence is capped pending verification", () => {
    const r = scoreLead(
      tierABase({
        signals: [signal({ sourceTier: 4, independentSignalGroup: "unknown.com", sourceUrl: "https://unknown.com/notice", confidence: 0.5 })],
        evidence: { hasOfficialConfirmation: false, hasProductLevelEvidence: true, hasQuantityEvidence: true },
      })
    );
    expect(r.opportunityIntent).toBeGreaterThan(50);
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
    expect(r.evidenceConfidence).toBeLessThan(TIER_A_THRESHOLDS.evidenceConfidence);
  });

  it("strong evidence but expired timing goes to watchlist, never Tier A or B", () => {
    const r = scoreLead(tierABase({ timing: { deadline: PAST, verifiedExtension: false, nextMilestone: null } }));
    expect(r.evidenceConfidence).toBeGreaterThan(0.8);
    expect(["WATCHLIST_SIGNAL", "RESEARCH_ONLY", "REJECTED"]).toContain(r.leadClass);
  });

  it("no direct person but a live official bid route can still qualify", () => {
    const r = scoreLead(
      tierABase({
        chain: [],
        route: { officialPortalUrl: "https://wbtenders.gov.in/nicgep/app", verifiedContact: false, namedPerson: null, registrationPath: "PHED vendor empanelment" },
        contacts: { hasEmail: false, hasPhone: false },
      })
    );
    expect(r.gates.find((g) => g.code === "GATE_COMMERCIAL_ROUTE")?.passed).toBe(true);
    expect(["TIER_A_LIVE_OPPORTUNITY", "TIER_B_QUALIFIED_OPPORTUNITY"]).toContain(r.leadClass);
  });

  it("a verified extension rescues an otherwise expired tender", () => {
    const expired = scoreLead(tierABase({ timing: { deadline: PAST, verifiedExtension: false, nextMilestone: null } }));
    const extended = scoreLead(tierABase({ timing: { deadline: PAST, verifiedExtension: true, nextMilestone: "Extended bid opening" } }));
    expect(expired.caps.map((c) => c.code)).toContain("CAP_EXPIRED_TENDER");
    expect(extended.caps.map((c) => c.code)).not.toContain("CAP_EXPIRED_TENDER");
    expect(extended.overallPriority).toBeGreaterThan(expired.overallPriority);
  });

  it("multiple secondary sources copied from one origin count as a single source", () => {
    const syndicated = scoreLead(
      tierABase({
        signals: [
          signal({ sourceTier: 2, independentSignalGroup: "outlet-a.com", syndicationGroup: "pti-wire-8891", sourceUrl: "https://outlet-a.com/story" }),
          signal({ sourceTier: 2, independentSignalGroup: "outlet-b.com", syndicationGroup: "pti-wire-8891", sourceUrl: "https://outlet-b.com/story" }),
          signal({ sourceTier: 2, independentSignalGroup: "outlet-c.com", syndicationGroup: "pti-wire-8891", sourceUrl: "https://outlet-c.com/story" }),
        ],
      })
    );
    const independent = scoreLead(
      tierABase({
        signals: [
          signal({ sourceTier: 2, independentSignalGroup: "outlet-a.com", sourceUrl: "https://outlet-a.com/story" }),
          signal({ sourceTier: 2, independentSignalGroup: "outlet-b.com", sourceUrl: "https://outlet-b.com/story" }),
          signal({ sourceTier: 2, independentSignalGroup: "outlet-c.com", sourceUrl: "https://outlet-c.com/story" }),
        ],
      })
    );
    expect(syndicated.evidenceComponents.sourceIndependence).toBeLessThan(independent.evidenceComponents.sourceIndependence);
    expect(syndicated.penalties.map((p) => p.code)).toContain("PEN_NO_INDEPENDENT_CORROBORATION");
  });
});

// -------------------------------------------------------------- calibration

describe("calibration", () => {
  it("re-running identical evidence produces an identical score", () => {
    const inputs = tierABase();
    const a = scoreLead(inputs);
    const b = scoreLead(inputs);
    expect(b.overallPriority).toBe(a.overallPriority);
    expect(b.leadClass).toBe(a.leadClass);
    expect(b.evidenceConfidence).toBe(a.evidenceConfidence);
    expect(JSON.stringify(b.gates)).toBe(JSON.stringify(a.gates));
  });

  it("every applied cap carries a reason code and a specific detail", () => {
    const r = scoreLead(
      tierABase({
        timing: { deadline: PAST, verifiedExtension: false, nextMilestone: null },
        signals: [signal({ sourceTier: 4, sourceUrl: "https://tenderkart.in/tender/x", independentSignalGroup: "tenderkart.in" })],
        evidence: { hasOfficialConfirmation: false, hasProductLevelEvidence: false },
      })
    );
    expect(r.caps.length).toBeGreaterThan(0);
    for (const cap of r.caps) {
      expect(cap.code).toMatch(/^CAP_[A-Z_]+$/);
      expect(cap.detail.length).toBeGreaterThan(10);
      expect(cap.label.length).toBeGreaterThan(10);
    }
  });

  it("every gate result carries a reason code and a detail either way", () => {
    const r = scoreLead(tierABase());
    expect(r.gates).toHaveLength(8);
    for (const g of r.gates) {
      expect(g.code).toMatch(/^GATE_[A-Z_]+$/);
      expect(g.detail.length).toBeGreaterThan(5);
    }
  });

  it("a capped lead keeps its dimension scores so the cost of the cap is visible", () => {
    const r = scoreLead(tierABase({ timing: { deadline: PAST, verifiedExtension: false, nextMilestone: null } }));
    expect(r.accountFit).toBeGreaterThan(50);
    expect(r.uncappedPriority).toBeGreaterThan(r.overallPriority);
  });

  it("a cap can only lower the class, never raise it", () => {
    const weak = scoreLead(
      tierABase({
        opportunities: [],
        signals: [signal({ signalType: "OTHER", sourceTier: 4, sourceUrl: "https://x.com/a", independentSignalGroup: "x.com", eventDate: null, dateCertainty: "UNKNOWN" })],
        route: { officialPortalUrl: null, verifiedContact: false },
        contacts: { hasEmail: false, hasPhone: false },
        evidence: { hasProductLevelEvidence: false, hasOfficialConfirmation: false },
      })
    );
    // CAP_NO_PRODUCT_EVIDENCE allows STRATEGIC_ACCOUNT_TO_QUALIFY, but the lead
    // is genuinely weaker than that, so the cap must not promote it.
    expect(["RESEARCH_ONLY", "REJECTED", "WATCHLIST_SIGNAL"]).toContain(weak.leadClass);
  });

  it("the score explains itself: rationale, missing fields and uplift are populated", () => {
    const r = scoreLead(
      tierABase({
        opportunities: [],
        chain: [],
        action: { text: null, isEntitySpecific: false, owner: null, channel: null, dueDate: null, requiredDocuments: [] },
      })
    );
    expect(r.rationale.length).toBeGreaterThan(0);
    expect(r.missingFields.length).toBeGreaterThan(0);
    expect(r.upliftEvidence.length).toBeGreaterThan(0);
    expect(r.tierAReason).toContain("Not Tier A");
    expect(r.policyVersion).toBeTruthy();
  });
});
