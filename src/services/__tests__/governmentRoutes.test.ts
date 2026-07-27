// A public-sector buyer is Ori-Plast's best customer, not a rejection reason.
//
// The behaviour being replaced: the LLM prefilter was instructed that
// "government-only tenders with no private/EPC route are weak: relevant=false",
// and the pipeline rejected the GOVERNMENT verdict outright. Live PHED, water
// board, Jal Jeevan Mission, AMRUT, railway and PSU tenders — the single most
// valuable lead type in this business — were deleted before tender qualification
// ever saw them.
//
// The rule now: issuer sector and commercial relevance are separate questions.
// Rejection is allowed only for irrelevant scope, an expired or cancelled
// opportunity, ineligibility with no indirect route, insufficient evidence, or a
// generic search/category page.

import { describe, expect, it } from "vitest";
import { validatePrequal } from "../llmInference";
import { mockPrequalify } from "../mocks";
import { verifyLead } from "../verification";
import { constructSalesRoute } from "../verificationFunnel";

const wrap = (title: string, snippet: string) =>
  `## Search result (title + snippet only — no page body)\nTitle: ${title}\nSnippet: ${snippet}`;

const prequal = (title: string, snippet: string) => validatePrequal(mockPrequalify(wrap(title, snippet)));

/** The predicate the pipeline applies to an LLM verdict. Mirrored here so the
 *  rule itself is under test, not just the verdict that feeds it. */
function rejectedByPipeline(v: ReturnType<typeof validatePrequal>): boolean {
  return !v.relevant || v.role === "SELLER" || v.role === "DIRECTORY" || !v.firecrawlRecommended;
}

describe("public-sector buyers survive prequalification", () => {
  it("keeps a live PHED pipe tender", () => {
    const v = prequal(
      "PHED Malda Division — e-Tender for supply of uPVC pressure pipes",
      "Public Health Engineering Department invites e-tenders for supply of uPVC PN10 pipes for the district water supply scheme."
    );
    expect(v.relevant).toBe(true);
    expect(v.role).toBe("BUYER");
    expect(v.issuerType).toBe("GOVERNMENT");
    expect(rejectedByPipeline(v)).toBe(false);
  });

  it("keeps a Jal Jeevan Mission water-supply tender", () => {
    const v = prequal(
      "Jal Jeevan Mission — HDPE pipe supply, Assam PHE",
      "Government tender for supply and laying of HDPE pipes under the Jal Jeevan Mission water supply programme."
    );
    expect(rejectedByPipeline(v)).toBe(false);
    expect(v.issuerType).toBe("GOVERNMENT");
  });

  it("keeps a municipal drainage tender with no contractor named yet", () => {
    const v = prequal(
      "Nagar Nigam — SWR drainage material procurement",
      "Municipal corporation invites bids for supply of SWR drainage pipes and fittings for the ward-level sewerage works."
    );
    expect(rejectedByPipeline(v)).toBe(false);
    // Not knowing the contractor is not the same as having no route: Ori-Plast
    // can bid directly or enlist as an approved make.
    expect(v.addressableRoute).not.toBe("NONE");
  });

  it("routes an awarded project through the contractor rather than dropping it", () => {
    const v = prequal(
      "Water supply scheme awarded to L&T — municipal water board package",
      "The water board package has been awarded to L&T; pipe material procurement for the plumbing scope is pending."
    );
    expect(rejectedByPipeline(v)).toBe(false);
    expect(v.addressableRoute).toBe("VIA_CONTRACTOR");
  });

  it("keeps a PSU/railway buyer", () => {
    const v = prequal(
      "Railway zonal office — PLB duct and pipe supply tender",
      "Railway invites tenders for supply of PLB ducts and HDPE pipes for the trackside cabling works."
    );
    expect(rejectedByPipeline(v)).toBe(false);
    expect(v.issuerType).toBe("PSU");
  });

  it("still records the sector rather than hiding it", () => {
    const v = prequal("PHED tender for uPVC pipes", "Water supply scheme, uPVC pipe supply.");
    expect(v.issuerType).toBe("GOVERNMENT");
    expect(v.entityType).toBe("GOVERNMENT_BODY");
  });
});

describe("public-sector buyers are still rejected for real reasons", () => {
  it("rejects an unrelated civil tender with no Ori-Plast scope", () => {
    const v = prequal(
      "PWD tender — construction of a district court building",
      "Government tender for civil construction of the district court complex including brickwork and flooring."
    );
    expect(v.relevant).toBe(false);
    expect(rejectedByPipeline(v)).toBe(true);
    expect(v.rejectionReason).toContain("not pipes");
  });

  it("rejects an expired tender with no extension or rebid", () => {
    const v = prequal(
      "PHED — HDPE pipe supply tender",
      "Government tender for HDPE pipe supply. Bid submission closed on 10 Jan 2026."
    );
    expect(v.relevant).toBe(false);
    expect(v.rejectionReason).toContain("closed");
  });

  it("still rejects a tender-aggregator listicle", () => {
    const v = prequal("Top 10 pipe suppliers for government tenders", "B2B marketplace category page.");
    expect(v.role).toBe("DIRECTORY");
    expect(rejectedByPipeline(v)).toBe(true);
  });

  it("still rejects a competitor manufacturer bidding on the same tenders", () => {
    const v = prequal(
      "Ashirwad Pipes — leading manufacturer of CPVC, government supply partner",
      "We manufacture PVC and CPVC pipes at our manufacturing facility and supply government tenders."
    );
    expect(v.role).toBe("SELLER");
    expect(rejectedByPipeline(v)).toBe(true);
  });
});

describe("legacy GOVERNMENT verdicts are translated, not discarded", () => {
  it("reads a stored GOVERNMENT role as a public-sector buyer", () => {
    const v = validatePrequal({
      relevant: true,
      role: "GOVERNMENT",
      entityType: "GOVERNMENT_BODY",
      preScore: 70,
      sourceTier: 1,
      firecrawlRecommended: true,
      reason: "PHED tender",
    });
    // Coercing the unknown role to UNCLEAR would have been safe-looking and
    // wrong: it drops firecrawlRecommended's meaning and re-deletes the lead.
    expect(v.role).toBe("BUYER");
    expect(v.issuerType).toBe("GOVERNMENT");
    expect(rejectedByPipeline(v)).toBe(false);
  });

  it("infers the sector from entityType when the model omits issuerType", () => {
    const v = validatePrequal({ relevant: true, role: "BUYER", entityType: "GOVERNMENT_BODY", preScore: 60, sourceTier: 1, firecrawlRecommended: true, reason: "x" });
    expect(v.issuerType).toBe("GOVERNMENT");
  });
});

describe("verification and route construction for public buyers", () => {
  it("flags rather than rejects a government tender with no private route", () => {
    const outcome = verifyLead({
      companyName: "West Bengal PHED — Malda Division",
      sourceUrl: "https://wbphed.gov.in/tenders/nit-09",
      productFitConfidence: "HIGH",
      hasContactPath: false,
      text: "Government tender, NIT No. WBPHED/EE/MD/NIeT_09. Supply of uPVC pipes for the Malda water supply scheme.",
      leadType: "DOMESTIC",
      duplicateRisk: "NONE",
    });
    expect(outcome.verdict).not.toBe("REJECT");
    expect(outcome.notes.join(" ")).toContain("direct bid or vendor registration");
  });

  it("gives a live tender with a portal a direct-bid route", () => {
    const route = constructSalesRoute({
      engineType: "DOMESTIC_PROJECT",
      entityName: "West Bengal PHED — Malda Division",
      officialPortalUrl: "https://wbphed.gov.in/tenders/nit-09",
      chain: [],
      hasVerifiedContact: false,
      leadType: "DOMESTIC",
      isTenderOpportunity: true,
      deadline: "2026-09-15",
    });
    expect(route.type).toBe("DIRECT_BID");
    expect(route.action).toContain("approved-make");
  });

  it("gives a public buyer with no open bid a vendor-registration route rather than none", () => {
    const route = constructSalesRoute({
      engineType: "DOMESTIC_PROJECT",
      entityName: "Assam PHE",
      officialPortalUrl: null,
      chain: [],
      hasVerifiedContact: false,
      leadType: "DOMESTIC",
      isTenderOpportunity: true,
      deadline: null,
    });
    expect(route.type).toBe("VENDOR_REGISTRATION");
    expect(route.requiredDocuments.length).toBeGreaterThan(0);
  });

  it("routes an awarded project to the successful bidder", () => {
    const route = constructSalesRoute({
      engineType: "DOMESTIC_PROJECT",
      entityName: "Bihar Urban Infrastructure Development Corporation",
      officialPortalUrl: null,
      chain: [{ role: "EPC", personName: null, orgName: "L&T Construction" }],
      hasVerifiedContact: false,
      leadType: "DOMESTIC",
      isTenderOpportunity: true,
      deadline: "2026-10-01",
    });
    expect(route.type).toBe("VIA_SUCCESSFUL_BIDDER");
    expect(route.approachEntity).toBe("L&T Construction");
  });
});
