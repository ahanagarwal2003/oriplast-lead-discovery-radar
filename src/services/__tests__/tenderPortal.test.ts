// Tender-portal ingestion, relevance and the promotion path.
//
// The scoring assertions matter most: a tender is the first evidence type in the
// system that can actually clear the Tier-A gates, and it must do so without
// weakening any of them — an expired or product-less tender is still capped.

import { describe, it, expect } from "vitest";
import {
  normaliseTenderDate,
  tenderReferenceKey,
  assessTenderRelevance,
  rowsToTenderNotices,
  xmlToTenderNotices,
  TENDER_SOURCES,
  tenderSource,
  effectiveAcquisition,
} from "../tenderPortal";
import { tenderScoringInputs } from "../tenderPromotion";
import { scoreLead } from "../leadScoring";

const AS_OF = "2026-07-26";

function notice(over: Partial<Parameters<typeof tenderScoringInputs>[0]> = {}) {
  return {
    title: "Supply of 250mm PVC-O pressure pipes for Malda transmission main",
    authority: "West Bengal PHED",
    url: "https://wbtenders.gov.in/nicgep/app?tender=NIT-09-2026",
    description: "Supply and laying of PVC-O pressure pipe, PN 12.5, 18 km.",
    closingDate: "2026-10-15",
    publishedDate: "2026-07-10",
    valueText: "₹5,98,00,000",
    emdText: "₹5,98,000",
    state: "West Bengal",
    country: "India",
    engineType: "PVCO",
    productMatch: JSON.stringify(["PVC-O", "pressure pipe"]),
    referenceRaw: "WBPHED/EE/MD/NIeT_09 of 2026",
    referenceKey: "WBPHEDEEMDNIET09",
    ...over,
  };
}

describe("source capability labels", () => {
  it("labels data.gov.in live and the portal imports as imports", () => {
    expect(tenderSource("DATA_GOV_IN")?.acquisition).toBe("LIVE_API");
    expect(tenderSource("CPPP_IMPORT")?.acquisition).toBe("IMPORTED");
    expect(tenderSource("STATE_NIC_IMPORT")?.acquisition).toBe("IMPORTED");
  });

  it("downgrades a live source with no key to NOT_CONFIGURED rather than pretending", () => {
    const original = process.env.DATA_GOV_IN_API_KEY;
    delete process.env.DATA_GOV_IN_API_KEY;
    expect(effectiveAcquisition(tenderSource("DATA_GOV_IN")!)).toBe("NOT_CONFIGURED");
    process.env.DATA_GOV_IN_API_KEY = "test-key";
    expect(effectiveAcquisition(tenderSource("DATA_GOV_IN")!)).toBe("LIVE_API");
    if (original === undefined) delete process.env.DATA_GOV_IN_API_KEY;
    else process.env.DATA_GOV_IN_API_KEY = original;
  });

  it("never labels an import as live", () => {
    for (const s of TENDER_SOURCES.filter((x) => x.acquisition === "IMPORTED")) {
      expect(s.note.toLowerCase()).toMatch(/not a live integration|html only|import/);
    }
  });
});

describe("date normalisation", () => {
  it("reads the formats these portals actually emit", () => {
    expect(normaliseTenderDate("2026-10-15")).toBe("2026-10-15");
    expect(normaliseTenderDate("15-10-2026")).toBe("2026-10-15");
    expect(normaliseTenderDate("15/10/2026 17:30")).toBe("2026-10-15");
    expect(normaliseTenderDate("15-Oct-2026")).toBe("2026-10-15");
  });

  it("treats ambiguous dd-mm as day-first, matching NIC portals", () => {
    // 05-10-2026 is 5 October on an Indian portal, not 10 May. Getting this
    // backwards would silently move deadlines by months.
    expect(normaliseTenderDate("05-10-2026")).toBe("2026-10-05");
  });

  it("returns null rather than guessing", () => {
    expect(normaliseTenderDate("as per portal")).toBeNull();
    expect(normaliseTenderDate("")).toBeNull();
    expect(normaliseTenderDate("32-13-2026")).toBeNull();
  });
});

describe("reference keys", () => {
  it("collapses the same tender across syncs", () => {
    const a = tenderReferenceKey({ title: "x", referenceRaw: "WBPHED/EE/MD/NIeT_09 of 2026" });
    const b = tenderReferenceKey({ title: "y", referenceRaw: "wbphed/ee/md/niet_09 of 2026" });
    expect(a).toBe(b);
  });

  it("falls back to a deterministic digest when there is no reference number", () => {
    const input = { title: "Supply of pipes", authority: "PHED", closingDate: "2026-10-15" };
    expect(tenderReferenceKey(input)).toBe(tenderReferenceKey({ ...input }));
    expect(tenderReferenceKey(input)).not.toBe(tenderReferenceKey({ ...input, title: "Supply of cement" }));
  });
});

describe("relevance filtering", () => {
  it("keeps a tender that names an Ori-Plast material", () => {
    const v = assessTenderRelevance({ title: "Supply of CPVC pipes and fittings for hospital block" });
    expect(v.relevant).toBe(true);
    expect(v.productMatch.length).toBeGreaterThan(0);
  });

  it("keeps a piping application even when no material is named, but says so", () => {
    const v = assessTenderRelevance({ title: "Laying of rising main for water supply scheme" });
    expect(v.relevant).toBe(true);
    expect(v.note).toMatch(/no explicit material/i);
  });

  it("rejects procurement Ori-Plast cannot supply", () => {
    for (const title of [
      "Supply of desktop computers and printers",
      "Annual maintenance of air conditioning units",
      "Catering services for staff canteen",
      "Construction of boundary wall",
    ]) {
      expect(assessTenderRelevance({ title }).relevant).toBe(false);
    }
  });
});

describe("import parsing", () => {
  it("maps the NIC/CPPP export columns", () => {
    const rows = [
      {
        "tender reference number": "WBPHED/EE/MD/NIeT_09 of 2026",
        "tender title": "Supply of uPVC pressure pipes",
        "organisation chain": "PHE Department||Malda Division",
        "bid submission end date": "15-10-2026",
        "tender value": "59800000",
      },
    ];
    const [n] = rowsToTenderNotices(rows);
    expect(n.title).toBe("Supply of uPVC pressure pipes");
    expect(n.authority).toContain("PHE Department");
    expect(n.closingDate).toBe("2026-10-15");
  });

  it("drops rows that are not tenders", () => {
    expect(rowsToTenderNotices([{ note: "exported on 26/07/2026" }])).toHaveLength(0);
  });

  it("parses the NIC integration XML, including CDATA", () => {
    const xml = `<tenders><tender>
      <tenderReferenceNumber>NIT-42-2026</tenderReferenceNumber>
      <tenderTitle><![CDATA[Supply of HDPE pipes]]></tenderTitle>
      <organisationChain>PHED</organisationChain>
      <bidSubmissionEndDate>15-10-2026</bidSubmissionEndDate>
    </tender></tenders>`;
    const [n] = xmlToTenderNotices(xml);
    expect(n.title).toBe("Supply of HDPE pipes");
    expect(n.closingDate).toBe("2026-10-15");
    expect(n.referenceRaw).toBe("NIT-42-2026");
  });
});

describe("a live official tender reaches Tier A", () => {
  it("clears every gate — the thing no benchmark case could do", () => {
    const r = scoreLead(tenderScoringInputs(notice(), { asOfDate: AS_OF }));
    // The gates that failed on 130+/150 benchmark cases.
    expect(r.gates.find((g) => g.code === "GATE_FRESHNESS")?.passed).toBe(true);
    expect(r.gates.find((g) => g.code === "GATE_CREDIBLE_EVIDENCE")?.passed).toBe(true);
    expect(r.gates.find((g) => g.code === "GATE_CURRENT_TRIGGER")?.passed).toBe(true);
    expect(r.gates.find((g) => g.code === "GATE_PRODUCT_FIT")?.passed).toBe(true);
    expect(r.caps).toHaveLength(0);
    expect(["TIER_A_LIVE_OPPORTUNITY", "TIER_B_QUALIFIED_OPPORTUNITY"]).toContain(r.leadClass);
  });
});

describe("tenders do not get a free pass", () => {
  it("caps an expired tender exactly as before", () => {
    const r = scoreLead(tenderScoringInputs(notice({ closingDate: "2026-06-01" }), { asOfDate: AS_OF }));
    expect(r.caps.map((c) => c.code)).toContain("CAP_EXPIRED_TENDER");
    expect(r.overallPriority).toBeLessThanOrEqual(25);
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
  });

  it("caps a tender with no product scope", () => {
    const r = scoreLead(tenderScoringInputs(notice({ productMatch: "[]" }), { asOfDate: AS_OF }));
    expect(r.caps.map((c) => c.code)).toContain("CAP_NO_PRODUCT_EVIDENCE");
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
  });

  it("does not treat a non-government host as an official source", () => {
    const r = scoreLead(
      tenderScoringInputs(notice({ url: "https://www.tenderdetail.com/tender/12345" }), { asOfDate: AS_OF })
    );
    expect(r.evidenceComponents.sourceAuthority).toBeLessThan(1);
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
  });

  it("fails the named-entity gate when no issuing authority is given", () => {
    const r = scoreLead(tenderScoringInputs(notice({ authority: null }), { asOfDate: AS_OF }));
    expect(r.gates.find((g) => g.code === "GATE_NAMED_ENTITY")?.passed).toBe(false);
  });

  it("does not call a referenced tender untraceable just because the export omits a URL", () => {
    // Portal CSV exports routinely have no URL column while still carrying the
    // official reference number. That tender IS checkable — a reviewer looks the
    // reference up on the portal — so CAP_RECONSTRUCTED_SOURCE must not fire.
    // It stays below Tier A on evidence confidence, because without a link the
    // host cannot be verified, and the score says exactly that.
    const noUrl = scoreLead(
      tenderScoringInputs(notice({ url: null, sourceKey: "CPPP_IMPORT" }), { asOfDate: AS_OF })
    );
    expect(noUrl.caps.map((c) => c.code)).not.toContain("CAP_RECONSTRUCTED_SOURCE");
    expect(noUrl.opportunityIntent).toBeGreaterThan(70);
    expect(noUrl.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");

    // Supplying the portal link is what unlocks the top tier.
    const withUrl = scoreLead(tenderScoringInputs(notice({ sourceKey: "CPPP_IMPORT" }), { asOfDate: AS_OF }));
    expect(withUrl.overallPriority).toBeGreaterThan(noUrl.overallPriority);
  });

  it("still calls a tender with neither link nor reference untraceable", () => {
    const r = scoreLead(
      tenderScoringInputs(notice({ url: null, referenceRaw: null, sourceKey: "CPPP_IMPORT" }), { asOfDate: AS_OF })
    );
    expect(r.caps.map((c) => c.code)).toContain("CAP_RECONSTRUCTED_SOURCE");
  });

  it("fails freshness when a tender has no closing date", () => {
    // CAP_UNKNOWN_SIGNAL_DATE deliberately does NOT fire here: the signal is
    // dated (it was published), so recency is establishable. What is missing is
    // the deadline, and that is a freshness-gate failure — there is no live date
    // or future milestone to act against.
    const r = scoreLead(tenderScoringInputs(notice({ closingDate: null }), { asOfDate: AS_OF }));
    expect(r.gates.find((g) => g.code === "GATE_FRESHNESS")?.passed).toBe(false);
    expect(r.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
  });
});
