// Promoting a tender requires naming an owner.
//
// GATE_CONCRETE_ACTION is `isEntitySpecific && text && (owner || dueDate)` —
// owner OR deadline, not both. A tender always carries a closing date, so on
// THIS path the owner does not unlock the gate; the gate was already clear.
// What the owner is worth on a tender is the `assignedOwnerAndChannel`
// sub-score: 10 of Actionability's 100, weighted 0.25, so about two points.
//
// It is required anyway, for two reasons that survive scrutiny:
//
//   1. Most opportunities are NOT tenders and have no deadline. There the owner
//      is the only half of `owner || dueDate` available, and without it the
//      gate cannot be cleared at all.
//   2. A lead nobody owns is not actionable, whatever it scores. The audit's
//      actionability anchors ask for an assigned sales owner by name.
//
// Defaulting it to the acting user would satisfy both without anyone accepting
// the work — an unearned pass of the kind this qualification model exists to
// remove. So it is required, and refused when absent.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scoreLead, type LeadQualificationInputs } from "../leadScoring";
import { tenderScoringInputs } from "../tenderPromotion";

const AS_OF = "2026-07-29";

/** The Odisha notice above, as the CPPP import produced it. */
const NOTICE = {
  title: "Supply of HDPE pipes and fittings for rural water supply scheme",
  authority: "Rural Water Supply and Sanitation||Cuttack",
  url: null as string | null,
  description: "Supply and delivery of HDPE PE100 pipes and fittings.",
  closingDate: "2026-09-28",
  publishedDate: "2026-07-01",
  valueText: "Rs 4.2 crore",
  emdText: null,
  state: "Odisha",
  country: "India",
  engineType: "DOMESTIC_PROJECT",
  productMatch: JSON.stringify(["HDPE pipes"]),
  referenceRaw: "OD/RWSS/2026/117",
  referenceKey: "OD/RWSS/2026/117",
  sourceKey: "CPPP_IMPORT",
};

/** The action a promotion builds, with and without an owner. */
function withAction(inputs: LeadQualificationInputs, owner: string | null): LeadQualificationInputs {
  return {
    ...inputs,
    action: {
      text: "Download NIT OD/RWSS/2026/117 and the BOQ from the Odisha portal, confirm the approved-make list admits Ori-Plast HDPE PE100, and decide bid/no-bid before 2026-09-28.",
      isEntitySpecific: true,
      owner,
      channel: "DIRECT_BID",
      dueDate: "2026-09-28",
      requiredDocuments: ["NIT / BOQ", "EMD", "ISO / IS certificates"],
    },
  };
}

describe("what the owner is actually worth", () => {
  const base = { ...tenderScoringInputs({ ...NOTICE, url: "https://tendersodisha.gov.in/nicgep/app?id=117" }, { asOfDate: AS_OF }), asOfDate: AS_OF };

  it("does NOT carry GATE_CONCRETE_ACTION on a tender — the closing date already does", () => {
    // The gate is `isEntitySpecific && text && (owner || dueDate)`. A tender
    // supplies the deadline, so it clears the gate with no owner at all. Pinned
    // because it is easy to assume the owner is load-bearing here and then
    // justify the requirement on a benefit it does not deliver.
    const scored = scoreLead(withAction(base, null));
    expect(scored.gates.filter((g) => !g.passed).map((g) => g.code)).toEqual([]);
  });

  it("IS what carries the gate when there is no deadline", () => {
    // Most opportunities are not tenders and have no closing date. There the
    // owner is the only half of `owner || dueDate` available, so requiring it
    // is what keeps the gate meaningful across the rest of the pipeline.
    const undated: LeadQualificationInputs = { ...base, timing: { deadline: null, verifiedExtension: false, nextMilestone: null } };
    const noOwner = scoreLead({ ...withAction(undated, null), action: { ...withAction(undated, null).action!, dueDate: null } });
    const owned = scoreLead({ ...withAction(undated, "east-zone-sales"), action: { ...withAction(undated, "east-zone-sales").action!, dueDate: null } });

    expect(noOwner.gates.filter((g) => !g.passed).map((g) => g.code)).toContain("GATE_CONCRETE_ACTION");
    expect(owned.gates.filter((g) => !g.passed).map((g) => g.code)).not.toContain("GATE_CONCRETE_ACTION");
  });

  it("adds the assigned-owner sub-score, worth a couple of points overall", () => {
    // `assignedOwnerAndChannel` is 10 of Actionability's 100, and Actionability
    // is weighted 0.25 — so an owner is worth about two points on the final
    // score, not nine. Stated exactly so nobody quotes a larger figure.
    const without = scoreLead(withAction(base, null));
    const withOwner = scoreLead(withAction(base, "east-zone-sales"));
    expect(withOwner.actionability).toBeGreaterThan(without.actionability);
    expect(withOwner.overallPriority).toBeGreaterThan(without.overallPriority);
    expect(withOwner.overallPriority - without.overallPriority).toBeLessThanOrEqual(4);
  });

  it("does not let the owner invent buying intent", () => {
    // Naming a salesperson says who acts, not that anyone is buying. Intent must
    // be identical either way, or accountability would become demand.
    const without = scoreLead(withAction(base, null));
    const withOwner = scoreLead(withAction(base, "east-zone-sales"));
    expect(withOwner.opportunityIntent).toBe(without.opportunityIntent);
    expect(withOwner.evidenceConfidence).toBe(without.evidenceConfidence);
  });

  it("still refuses an expired tender that has an owner", () => {
    // An owner must never rescue a dead opportunity.
    const expired = { ...tenderScoringInputs({ ...NOTICE, closingDate: "2026-06-05", url: "https://tendersodisha.gov.in/nicgep/app?id=117" }, { asOfDate: AS_OF }), asOfDate: AS_OF };
    const scored = scoreLead(withAction(expired, "east-zone-sales"));
    expect(scored.caps.map((c) => c.code)).toContain("CAP_EXPIRED_TENDER");
    expect(scored.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
  });
});

describe("promotion refuses to proceed without one", () => {
  const SERVICE = readFileSync(join(process.cwd(), "src/services/tenderPromotion.ts"), "utf8");
  const ROUTE = readFileSync(join(process.cwd(), "src/app/api/tenders/[id]/promote/route.ts"), "utf8");

  it("takes the owner as a required argument, not an optional one", () => {
    expect(SERVICE).toMatch(/opts: \{ owner: string; accessedDate\?: string \}/);
  });

  it("rejects an empty owner before doing any work", () => {
    expect(SERVICE).toMatch(/An owner is required to promote a tender/);
  });

  it("passes the owner into the scored action rather than null", () => {
    expect(SERVICE).toMatch(/isEntitySpecificAction\(route\.action[\s\S]{0,120}?owner,/);
  });

  it("validates the owner against active users where any exist", () => {
    expect(SERVICE).toMatch(/prisma\.appUser\.findMany\(\{ where: \{ active: true \}/);
    expect(SERVICE).toMatch(/is not an active user/);
  });

  it("does not fall back to the session user", () => {
    // actingUser() would satisfy the gate without anyone accepting the work.
    expect(SERVICE).not.toMatch(/actingUser/);
    expect(ROUTE).not.toMatch(/actingUser/);
  });

  it("refuses the request with a 400 when the field is absent", () => {
    expect(ROUTE).toMatch(/owner is required/);
    expect(ROUTE).toMatch(/status: 400/);
  });
});
