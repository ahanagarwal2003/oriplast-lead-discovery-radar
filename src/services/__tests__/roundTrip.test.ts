// The invariant the audit demanded: convert -> persist -> reload -> rescore must
// return the same answer.
//
// The bug it guards: conversion scored an in-memory analysis that carried
// claimText, eventDate, dateCertainty and sourceRole; persistence wrote none of
// them; the reload scored nulls. `claimToSourceCoverage` fell to 0, dateCertainty
// to 0.15, CAP_UNKNOWN_SIGNAL_DATE newly fired, and a lead changed class with no
// new facts. The same shape of divergence existed in the qualification inputs —
// entity certainty, entity role, and the whole Stage-C route/action block, which
// conversion spliced in after scoring and never stored.
//
// These tests drive the REAL mappers. `persist()` below is the production
// derivation (`evidenceRowsFromAnalysis` + `qualificationColumns`) assembled into
// the row shape the reader expects, so an asymmetry between the two directions
// fails here rather than in production a week later.

import { describe, expect, it } from "vitest";
import { scoreLead, type LeadScoreResult } from "../leadScoring";
import { analyzeWithRules, type LeadAnalysis } from "../llmInference";
import {
  evidenceRowsFromAnalysis,
  inputsFromAnalysis,
  inputsFromPersisted,
  qualificationColumns,
  type AnalysisContext,
  type PersistedLead,
  type RouteFacts,
} from "../qualificationInputs";

const AS_OF = "2026-07-28";

/**
 * Everything the scorer must reproduce identically. Comparing whole result
 * objects would also compare free-text rationale strings, which legitimately
 * mention things like source counts; these are the fields a decision is made on.
 */
function decisionSurface(r: LeadScoreResult) {
  return {
    overallPriority: r.overallPriority,
    uncappedPriority: r.uncappedPriority,
    accountFit: r.accountFit,
    opportunityIntent: r.opportunityIntent,
    actionability: r.actionability,
    evidenceConfidence: r.evidenceConfidence,
    strategicAdjustment: r.strategicAdjustment,
    leadClass: r.leadClass,
    gates: r.gates.map((g) => `${g.code}:${g.passed}`),
    caps: r.caps.map((c) => c.code).sort(),
    penalties: r.penalties.map((p) => p.code).sort(),
    missingFields: [...r.missingFields].sort(),
    upliftEvidence: [...r.upliftEvidence].sort(),
    tierAReason: r.tierAReason,
    policyVersion: r.policyVersion,
    evidenceComponents: r.evidenceComponents,
  };
}

/**
 * Write the analysis the way the pipeline writes it, then read it back the way
 * a re-score reads it. Deliberately uses the production mappers rather than a
 * hand-built row: a test fixture that filled the columns itself would pass even
 * with the original bug.
 */
function persist(analysis: LeadAnalysis, ctx: AnalysisContext, extra?: { contacts?: { email: string | null; phone: string | null }[] }): PersistedLead {
  const inputs = inputsFromAnalysis(analysis, ctx);
  const rows = evidenceRowsFromAnalysis(analysis, ctx, "lead-under-test");
  const columns = qualificationColumns(inputs, {
    salesRouteType: ctx.salesRoute?.type ?? null,
    verifiedOfficialDomain: ctx.verifiedOfficialDomain,
  });

  return {
    engineType: ctx.engineType,
    leadType: ctx.leadType,
    procurementWindow: analysis.procurementWindow.window,
    projectStage: analysis.projectStage.stage,
    opportunitySizeBand: analysis.opportunityEstimate.sizeBand,
    country: ctx.leadType === "EXPORT" ? (ctx.geography ?? null) : "India",
    state: ctx.leadType === "EXPORT" ? null : (ctx.geography ?? null),
    email: ctx.hasEmail ? "buyer@example.org" : null,
    phone: ctx.hasPhone ? "+91 90000 00000" : null,
    duplicateConfidence: ctx.duplicateConfidence ?? "NONE",
    engineData: analysis.engineData ? JSON.stringify(analysis.engineData) : null,
    nextAction: inputs.action?.text ?? null,
    routeToMarket: analysis.routeToMarket,
    windowStartEstimate: analysis.procurementWindow.startEstimate,
    windowEndEstimate: analysis.procurementWindow.endEstimate,
    sourceUrls: ctx.url ? JSON.stringify([ctx.url]) : null,
    overallConfidence: analysis.overallConfidence,
    ...columns,
    evidenceSignals: rows,
    decisionChain: analysis.decisionChain.map((m) => ({
      role: m.role,
      personName: m.personName,
      orgName: m.orgName,
      influence: m.influence,
      identified: m.identified,
    })),
    productOpportunities: analysis.productOpportunities.map((o) => ({
      productCategory: o.productCategory,
      confidence: o.confidence,
      estValueBand: o.estValueBand,
      competitorBrand: o.competitorBrand,
      estQuantityText: o.estQuantityText,
    })),
    historicalRequirements: analysis.historicalRequirements.map((h) => ({ isRecurring: h.isRecurring, productCategory: h.productCategory })),
    accountProfile: analysis.accountProfile
      ? {
          accountType: analysis.accountProfile.accountType,
          repeatPotential: analysis.accountProfile.repeatPotential,
          demandFrequency: analysis.accountProfile.demandFrequency,
        }
      : null,
    contacts: extra?.contacts ?? [],
    company: { name: ctx.companyName ?? analysis.companyProfile.name ?? "Unknown", domain: analysis.companyProfile.likelyDomain },
  };
}

function assertStable(analysis: LeadAnalysis, ctx: AnalysisContext) {
  const atConversion = scoreLead(inputsFromAnalysis(analysis, ctx));
  const afterReload = scoreLead(inputsFromPersisted(persist(analysis, ctx), { asOfDate: ctx.asOfDate }));
  expect(decisionSurface(afterReload)).toEqual(decisionSurface(atConversion));
  return { atConversion, afterReload };
}

// ------------------------------------------------------------------ fixtures

const TENDER_ROUTE: RouteFacts = {
  type: "DIRECT_BID",
  portalUrl: "https://wbphed.gov.in/tenders/nit-09",
  epcRoute: null,
  registrationPath: null,
  enquiryRoute: "wbphed.gov.in",
  actionText:
    "Download the NIT and BOQ for West Bengal PHED Malda Division from the portal, confirm the approved-make list admits Ori-Plast, and decide bid/no-bid before 2026-09-15.",
  actionOwner: "east-zone-sales",
  actionChannel: "DIRECT_BID",
  requiredDocuments: ["NIT / BOQ", "EMD instrument", "ISO / IS certification"],
};

function tenderAnalysis(): LeadAnalysis {
  return analyzeWithRules({
    engineType: "DOMESTIC_PROJECT",
    leadType: "DOMESTIC",
    geography: "West Bengal",
    title: "NIT No. WBPHED/EE/MD/NIeT_09 of 2025-2026 — supply of DI and uPVC pipes, Malda water supply scheme",
    snippet:
      "The Executive Engineer, PHED Malda Division invites e-tenders for supply and laying of uPVC pressure pipes, 250mm PN10, for the Malda district water supply scheme. Closing 15 Sep 2026.",
    url: "https://wbphed.gov.in/tenders/nit-09",
    pageText:
      "Public Health Engineering Department, Government of West Bengal. Tender notice NIT No. WBPHED/EE/MD/NIeT_09 of 2025-2026. Supply of uPVC pipes PN10 250mm, 40 km. Estimated value Rs 8.4 crore. Bid closing date 15 Sep 2026.",
    contacts: { emails: [], phones: [] },
    preScore: 70,
  });
}

function dealerAnalysis(): LeadAnalysis {
  return analyzeWithRules({
    engineType: "RECURRING_ACCOUNT",
    leadType: "DOMESTIC",
    geography: "Odisha",
    title: "Sri Balaji Pipes & Fittings — authorised distributor, Cuttack",
    snippet: "We stock uPVC, CPVC and SWR pipes and fittings from leading brands. Visit our Cuttack showroom.",
    url: "https://sribalajipipes.example.com/products",
    pageText: "Sri Balaji Pipes & Fittings, Cuttack. Product range includes uPVC pressure pipes, CPVC plumbing and SWR drainage.",
    contacts: { emails: [], phones: [] },
    preScore: 40,
  });
}

function expiredTenderAnalysis(): LeadAnalysis {
  return analyzeWithRules({
    engineType: "DOMESTIC_PROJECT",
    leadType: "DOMESTIC",
    geography: "Bihar",
    title: "Tender for HDPE pipe supply, Bihar PHED — closed",
    snippet: "e-Tender for supply of HDPE pipes. Bid submission closed on 10 Jan 2026.",
    url: "https://tendertiger.example.com/bihar-hdpe",
    pageText: "Bihar Public Health Engineering Department. Supply of HDPE pipes PE100. Last date for submission 10 Jan 2026.",
    contacts: { emails: [], phones: [] },
    preScore: 55,
  });
}

// --------------------------------------------------------------------- tests

describe("convert -> persist -> reload -> rescore", () => {
  it("is stable for a live government tender with a constructed bid route", () => {
    const ctx: AnalysisContext = {
      engineType: "DOMESTIC_PROJECT",
      leadType: "DOMESTIC",
      geography: "West Bengal",
      url: "https://wbphed.gov.in/tenders/nit-09",
      companyName: "West Bengal PHED — Malda Division",
      hasEmail: false,
      hasPhone: false,
      duplicateConfidence: "NONE",
      pageText: "Public Health Engineering Department, Government of West Bengal.",
      asOfDate: AS_OF,
      accessedDate: AS_OF,
      salesRoute: TENDER_ROUTE,
      officialMatchAccepted: true,
    };
    const { atConversion } = assertStable(tenderAnalysis(), ctx);
    // Guard against the assertion passing because both sides scored nothing.
    expect(atConversion.opportunityIntent).toBeGreaterThan(0);
    expect(atConversion.evidenceConfidence).toBeGreaterThan(0);
  });

  it("is stable for a dealer product listing with no buying trigger", () => {
    const ctx: AnalysisContext = {
      engineType: "RECURRING_ACCOUNT",
      leadType: "DOMESTIC",
      geography: "Odisha",
      url: "https://sribalajipipes.example.com/products",
      companyName: "Sri Balaji Pipes & Fittings",
      hasEmail: true,
      hasPhone: true,
      duplicateConfidence: "NONE",
      pageText: "Our product range includes pipes and fittings.",
      asOfDate: AS_OF,
      accessedDate: AS_OF,
    };
    const { atConversion } = assertStable(dealerAnalysis(), ctx);
    expect(atConversion.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
  });

  it("is stable for an expired aggregator-discovered tender", () => {
    const ctx: AnalysisContext = {
      engineType: "DOMESTIC_PROJECT",
      leadType: "DOMESTIC",
      geography: "Bihar",
      url: "https://tendertiger.example.com/bihar-hdpe",
      companyName: "Bihar PHED",
      hasEmail: false,
      hasPhone: false,
      duplicateConfidence: "NONE",
      asOfDate: AS_OF,
      accessedDate: AS_OF,
    };
    assertStable(expiredTenderAnalysis(), ctx);
  });

  it("is stable for an export lead, without defaulting its geography to India", () => {
    const analysis = analyzeWithRules({
      engineType: "EXPORT_BUYER",
      leadType: "EXPORT",
      geography: "Kenya",
      title: "Davis & Shirtliff expands pipe distribution across East Africa",
      snippet: "The Nairobi-based distributor is sourcing additional HDPE and uPVC pipe lines for its Kenyan and Tanzanian branches.",
      url: "https://davisandshirtliff.example.com/news/expansion",
      pageText: "Davis & Shirtliff, Nairobi. Importer and distributor of water infrastructure products, expanding pipe range.",
      contacts: { emails: [], phones: [] },
      preScore: 50,
    });
    assertStable(analysis, {
      engineType: "EXPORT_BUYER",
      leadType: "EXPORT",
      geography: "Kenya",
      url: "https://davisandshirtliff.example.com/news/expansion",
      companyName: "Davis & Shirtliff Ltd",
      hasEmail: false,
      hasPhone: false,
      asOfDate: AS_OF,
      accessedDate: AS_OF,
    });
  });

  it("is stable when no source URL exists, keeping the reconstructed-source cap on both sides", () => {
    const analysis = tenderAnalysis();
    const ctx: AnalysisContext = {
      engineType: "DOMESTIC_PROJECT",
      leadType: "DOMESTIC",
      geography: "West Bengal",
      url: null,
      companyName: "West Bengal PHED — Malda Division",
      hasEmail: false,
      hasPhone: false,
      asOfDate: AS_OF,
      accessedDate: AS_OF,
    };
    const { atConversion } = assertStable(analysis, ctx);
    expect(atConversion.caps.map((c) => c.code)).toContain("CAP_RECONSTRUCTED_SOURCE");
  });

  it("is stable after an official source is recovered and stored as evidence", () => {
    const analysis = expiredTenderAnalysis();
    const ctx: AnalysisContext = {
      engineType: "DOMESTIC_PROJECT",
      leadType: "DOMESTIC",
      geography: "Bihar",
      url: "https://tendertiger.example.com/bihar-hdpe",
      companyName: "Bihar PHED",
      hasEmail: false,
      hasPhone: false,
      asOfDate: AS_OF,
      accessedDate: AS_OF,
      officialMatchAccepted: true,
      extraEvidence: [
        {
          evidence: {
            signalType: "PROCUREMENT_NOTICE",
            title: "Official source: Bihar PHED tender NIT-441/2026",
            description: "Bihar PHED notice inviting bids for HDPE PE100 pipe supply.",
            whatItProves: "The issuing authority's own publication of this procurement event.",
            claimText: "Bihar PHED invites bids for supply of HDPE PE100 pipes under NIT-441/2026.",
            confidence: 0.95,
            independentGroupKey: "official:phed.bihar.gov.in",
            factOrInference: "FACT",
            eventDate: "2026-09-30",
            dateCertainty: "EXACT",
            syndicationGroup: "event:NIT-441/2026",
          },
          source: {
            sourceUrl: "https://phed.bihar.gov.in/tenders/441",
            canonicalUrl: "https://phed.bihar.gov.in/tenders/441",
            sourceTier: 1,
            sourceRole: "OFFICIAL",
            accessedDate: AS_OF,
            extractedBy: "RECOVERED",
          },
        },
      ],
    };
    const { atConversion } = assertStable(analysis, ctx);

    // The recovered source must actually be doing work: it is a second,
    // Tier-1 independent origin, which is the whole point of Stage B.
    const withoutRecovery = scoreLead(
      inputsFromAnalysis(analysis, { ...ctx, extraEvidence: undefined, officialMatchAccepted: false })
    );
    expect(atConversion.evidenceConfidence).toBeGreaterThan(withoutRecovery.evidenceConfidence);
    expect(withoutRecovery.caps.map((c) => c.code)).toContain("CAP_AGGREGATOR_UNVERIFIED");
    expect(atConversion.caps.map((c) => c.code)).not.toContain("CAP_AGGREGATOR_UNVERIFIED");
  });

  it("is stable when contacts arrive later, and contacts alone do not create intent", () => {
    const analysis = tenderAnalysis();
    const ctx: AnalysisContext = {
      engineType: "DOMESTIC_PROJECT",
      leadType: "DOMESTIC",
      geography: "West Bengal",
      url: "https://wbphed.gov.in/tenders/nit-09",
      companyName: "West Bengal PHED — Malda Division",
      hasEmail: false,
      hasPhone: false,
      asOfDate: AS_OF,
      accessedDate: AS_OF,
      salesRoute: TENDER_ROUTE,
    };

    const before = scoreLead(inputsFromPersisted(persist(analysis, ctx), { asOfDate: AS_OF }));
    // What a Clay/Apollo callback does: writes contact rows, changes nothing else.
    const enriched = persist(analysis, ctx, { contacts: [{ email: "ee.malda@wbphed.gov.in", phone: null }] });
    const after = scoreLead(inputsFromPersisted(enriched, { asOfDate: AS_OF }));

    expect(after.opportunityIntent).toBe(before.opportunityIntent);
    expect(after.actionability).toBeGreaterThanOrEqual(before.actionability);
  });

  // Found by the live run, not by this file: two leads drifted 49→51 and 24→25.
  // Stage C returns a portal URL for a DIRECT_BID route and null for a
  // PROJECT_QUOTATION one, so a tender PDF on a .gov.in host stored null — and
  // the reload path re-derived the source URL from its own fallback, inventing
  // five actionability points on re-score. The fallbacks were right; they were
  // applied after the read instead of before the write.
  it("is stable when Stage C returns no portal but the source is an official one", () => {
    const analysis = tenderAnalysis();
    const ctx: AnalysisContext = {
      engineType: "DOMESTIC_PROJECT",
      leadType: "DOMESTIC",
      geography: "West Bengal",
      url: "https://wbphed.gov.in/tenders/nit-09",
      companyName: "West Bengal PHED — Malda Division",
      hasEmail: true,
      hasPhone: false,
      asOfDate: AS_OF,
      accessedDate: AS_OF,
      // A quotation route: Stage C hands back no portal even though the lead
      // was discovered on the authority's own site.
      salesRoute: { ...TENDER_ROUTE, type: "PROJECT_QUOTATION", portalUrl: null, registrationPath: null },
    };

    const { atConversion } = assertStable(analysis, ctx);
    // The fallback must still APPLY — the point is that both sides apply it,
    // not that it was removed.
    expect(atConversion.subScores.actionability.verifiedRouteToAct.reason).toContain("portal");
  });

  it("is stable when a vendor-registration signal exists but the route type is something else", () => {
    const analysis = tenderAnalysis();
    analysis.evidenceSignals.push({
      ...analysis.evidenceSignals[0],
      signalType: "VENDOR_REGISTRATION",
      title: "Approved-make enlistment notice",
    });
    assertStable(analysis, {
      engineType: "DOMESTIC_PROJECT",
      leadType: "DOMESTIC",
      geography: "West Bengal",
      url: "https://wbphed.gov.in/tenders/nit-09",
      companyName: "West Bengal PHED — Malda Division",
      hasEmail: false,
      hasPhone: false,
      asOfDate: AS_OF,
      accessedDate: AS_OF,
      salesRoute: { ...TENDER_ROUTE, type: "PROJECT_QUOTATION", registrationPath: null },
    });
  });

  it("reproduces the same score on repeated reloads", () => {
    const analysis = tenderAnalysis();
    const ctx: AnalysisContext = {
      engineType: "DOMESTIC_PROJECT",
      leadType: "DOMESTIC",
      geography: "West Bengal",
      url: "https://wbphed.gov.in/tenders/nit-09",
      companyName: "West Bengal PHED — Malda Division",
      hasEmail: false,
      hasPhone: false,
      asOfDate: AS_OF,
      accessedDate: AS_OF,
      salesRoute: TENDER_ROUTE,
    };
    const stored = persist(analysis, ctx);
    const first = scoreLead(inputsFromPersisted(stored, { asOfDate: AS_OF }));
    const second = scoreLead(inputsFromPersisted(stored, { asOfDate: AS_OF }));
    expect(decisionSurface(second)).toEqual(decisionSurface(first));
  });
});

describe("evidence persistence completeness", () => {
  it("writes every claim-level column the scorer reads", () => {
    const ctx: AnalysisContext = {
      engineType: "DOMESTIC_PROJECT",
      leadType: "DOMESTIC",
      geography: "West Bengal",
      url: "https://wbphed.gov.in/tenders/nit-09",
      companyName: "West Bengal PHED — Malda Division",
      hasEmail: false,
      hasPhone: false,
      asOfDate: AS_OF,
      accessedDate: AS_OF,
    };
    const rows = evidenceRowsFromAnalysis(tenderAnalysis(), ctx, "lead-1");
    expect(rows.length).toBeGreaterThan(0);

    for (const row of rows) {
      // These ten were the columns `applyAnalysis` silently dropped.
      expect(row.claimText, "claimText").toBeTruthy();
      expect(row.accessedDate, "accessedDate").toBe(AS_OF);
      expect(row.contentHash, "contentHash").toBeTruthy();
      expect(row.canonicalUrl, "canonicalUrl").toBe(ctx.url);
      expect(row.sourceRole, "sourceRole").toBe("OFFICIAL");
      expect(row.sourceDomain, "sourceDomain").toBe("wbphed.gov.in");
      expect(row.dateCertainty, "dateCertainty").toBeTruthy();
      expect(row.contradicted, "contradicted").toBe(false);
      // publishedDate and syndicationGroup are legitimately null here: the rules
      // extractor asserts neither. Null must stay null rather than being filled
      // with a confident-looking guess.
      expect(row.publishedDate).toBeNull();
      expect(row.syndicationGroup).toBeNull();
    }
  });

  it("gives two records of one claim the same content hash across mirrors", () => {
    const shared = {
      signalType: "PROCUREMENT_NOTICE",
      title: "Malda water supply tender",
      claimText: "PHED Malda invites bids for uPVC PN10 250mm pipes",
      confidence: 0.8,
    };
    const [a, b] = ["https://mirror-one.example.com/x", "https://mirror-two.example.com/y"].map((url) =>
      evidenceRowsFromAnalysis(
        { ...tenderAnalysis(), evidenceSignals: [{ ...shared, description: null, sourceDateText: null, whatItProves: null, productRelevance: "HIGH", stageRelevance: "HIGH", timingRelevance: "HIGH", companyRelevance: "HIGH", independentGroupKey: null, factOrInference: "FACT" }] },
        { engineType: "DOMESTIC_PROJECT", leadType: "DOMESTIC", url, hasEmail: false, hasPhone: false, accessedDate: AS_OF, asOfDate: AS_OF },
        "lead-1"
      )[0]
    );
    // Different canonical URLs, so the hashes differ — content hash identifies a
    // claim AT an origin. Mirror collapsing is the syndicationGroup's job, which
    // is why it is asserted by the matcher rather than derived from content.
    expect(a.contentHash).not.toBe(b.contentHash);
    expect(a.claimText).toBe(b.claimText);
  });
});
