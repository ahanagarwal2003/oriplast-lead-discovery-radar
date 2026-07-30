// Phase 3's core principle: two discovery modes, never conflated.
//
//   OPPORTUNITY    — find a current buying EVENT.
//   TARGET_ACCOUNT — find an attractive ORGANISATION to qualify or canvass.
//
// Both are worth searching for. What must never happen is target-account
// evidence becoming a live opportunity — "this company sells pipes" is not
// "this company is buying pipes". That conflation is what put dealer catalogue
// pages in the 90s in the original workbooks.
//
// Two halves are enforced here. The QUERY half: a target-account query is not
// forced to carry "tender", and an opportunity query is. The EVIDENCE half: a
// source whose whole contribution is account universe cannot carry a live
// opportunity, asked by source ROLE rather than by the signal type an extractor
// happened to assign.

import { describe, expect, it } from "vitest";
import {
  DISCOVERY_MODE_BY_VARIANT_CLASS,
  QUERY_VARIANT_CLASSES,
  SOURCE_ROLE_CAPABILITY,
  SOURCE_ROLES,
  canProveIntentAlone,
  discoveryModeFor,
  isAccountUniverseRole,
  type SourceRole,
} from "@/lib/constants";
import { scoreLead, type LeadQualificationInputs, type ScoringSignal } from "../leadScoring";
import { validateQuery } from "../queryValidator";

const AS_OF = "2026-07-29";

describe("every variant class declares a mode", () => {
  it("covers all of them, so a new class cannot default silently", () => {
    for (const cls of QUERY_VARIANT_CLASSES) {
      expect(DISCOVERY_MODE_BY_VARIANT_CLASS[cls], cls).toBeDefined();
    }
  });

  it("treats an unknown class as opportunity discovery", () => {
    // The stricter side: a new class must earn its intent terms rather than
    // skipping them by being unrecognised.
    expect(discoveryModeFor("SOMETHING_NEW")).toBe("OPPORTUNITY");
    expect(discoveryModeFor(null)).toBe("OPPORTUNITY");
  });

  it("puts listing and brand searches in target-account mode", () => {
    expect(discoveryModeFor("PRODUCT_LISTING")).toBe("TARGET_ACCOUNT");
    expect(discoveryModeFor("DISTRIBUTOR_BRANDS")).toBe("TARGET_ACCOUNT");
    expect(discoveryModeFor("HISTORICAL")).toBe("TARGET_ACCOUNT");
  });

  it("puts hiring in target-account mode, not opportunity", () => {
    // A job advert says a company is growing. That is an account signal, not a
    // purchase, and treating it as intent is the inference the audit rejects.
    expect(discoveryModeFor("HIRING")).toBe("TARGET_ACCOUNT");
  });

  it("puts tender and award searches in opportunity mode", () => {
    for (const cls of ["PROCUREMENT", "CONTRACTOR_AWARD", "VENDOR_REGISTRATION", "ANNOUNCEMENT"]) {
      expect(discoveryModeFor(cls), cls).toBe("OPPORTUNITY");
    }
  });
});

describe("the mode decides what a query must carry", () => {
  const ctx = { engineType: "PVCO", leadType: "DOMESTIC", geography: "West Bengal", source: "TEMPLATE" as const };

  it("requires an intent term in opportunity mode", () => {
    const v = validateQuery("PVC-O pipe West Bengal India", {
      ...ctx,
      intentRequired: discoveryModeFor("PROCUREMENT") === "OPPORTUNITY",
    });
    expect(v.changes.join(" ")).toContain("buying-intent term");
  });

  it("does not force one in target-account mode", () => {
    const v = validateQuery("PVC-O pipe distributor West Bengal India", {
      ...ctx,
      intentRequired: discoveryModeFor("DISTRIBUTOR_BRANDS") === "OPPORTUNITY",
    });
    expect(v.changes.join(" ")).not.toContain("buying-intent term");
  });
});

describe("the source-role capability table", () => {
  it("classifies every role", () => {
    for (const role of SOURCE_ROLES) {
      expect(SOURCE_ROLE_CAPABILITY[role], role).toBeDefined();
      expect(SOURCE_ROLE_CAPABILITY[role].use.length).toBeGreaterThan(10);
    }
  });

  it("lets only official and owner-side sources prove intent alone", () => {
    const proving = SOURCE_ROLES.filter((r) => canProveIntentAlone(r));
    expect(proving.sort()).toEqual(["OFFICIAL", "PROJECT_OWNER"]);
  });

  it("treats directories, marketplaces and aggregators as account universe", () => {
    for (const role of ["DIRECTORY", "MARKETPLACE", "AGGREGATOR", "UNKNOWN"] as SourceRole[]) {
      expect(isAccountUniverseRole(role), role).toBe(true);
      expect(canProveIntentAlone(role), role).toBe(false);
    }
  });

  it("marks conditional roles with the condition spelled out", () => {
    for (const role of ["TRADE_PRESS", "SOCIAL", "DOC_HOST"] as SourceRole[]) {
      expect(SOURCE_ROLE_CAPABILITY[role].provesIntent).toBe("CONDITIONAL");
      expect(SOURCE_ROLE_CAPABILITY[role].condition, role).toBeTruthy();
    }
  });

  it("treats a missing role as unable to prove anything", () => {
    expect(canProveIntentAlone(null)).toBe(false);
    expect(isAccountUniverseRole(null)).toBe(true);
  });
});

// The half that actually changes a score. Without this the rule was enforced
// only by SIGNAL TYPE, so a directory page whose extraction labelled it
// PROCUREMENT_NOTICE walked straight past — nothing asked whether a directory
// can establish a procurement event at all.
describe("account-universe sources cannot carry a live opportunity", () => {
  const signal = (over: Partial<ScoringSignal> = {}): ScoringSignal => ({
    signalType: "PROCUREMENT_NOTICE",
    sourceTier: 2,
    confidence: 0.9,
    independentSignalGroup: "a.example.com",
    status: "ACTIVE",
    factOrInference: "FACT",
    sourceUrl: "https://a.example.com/x",
    sourceRole: "OFFICIAL",
    claimText: "Invites bids for uPVC pressure pipes, closing 2026-09-30.",
    eventDate: "2026-09-30",
    dateCertainty: "EXACT",
    ...over,
  });

  const inputs = (signals: ScoringSignal[]): LeadQualificationInputs => ({
    engineType: "PVCO",
    leadType: "DOMESTIC",
    procurementWindow: "IMMEDIATE",
    projectStage: "TENDERING",
    opportunitySizeBand: "HIGH",
    geography: "West Bengal",
    asOfDate: AS_OF,
    signals,
    chain: [],
    opportunities: [{ productCategory: "PVCO/O-PVC pipes", confidence: "HIGH", estValueBand: "HIGH" }],
    historical: [],
    accountProfile: null,
    contacts: { hasEmail: true, hasPhone: false },
    engineData: {},
    entity: { name: "Some Buyer Ltd", role: "BUYER", isNamedEntity: true, certainty: 0.9 },
    timing: { deadline: "2026-09-30", verifiedExtension: false, nextMilestone: null },
  });

  it("caps a lead whose only sources are a directory and a marketplace", () => {
    const scored = scoreLead(
      inputs([
        signal({ sourceRole: "DIRECTORY", sourceUrl: "https://dir.example.com/a", independentSignalGroup: "dir" }),
        signal({ sourceRole: "MARKETPLACE", sourceUrl: "https://mkt.example.com/b", independentSignalGroup: "mkt" }),
      ])
    );
    const caps = scored.caps.map((c) => c.code);
    expect(caps).toContain("CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY");
    expect(scored.overallPriority).toBeLessThanOrEqual(35);
    expect(scored.leadClass).not.toBe("TIER_A_LIVE_OPPORTUNITY");
  });

  it("fires even when the extractor labelled the page a procurement notice", () => {
    // The precise hole this closes: signal type says PROCUREMENT_NOTICE, source
    // role says DIRECTORY. The role wins, because it is the source's nature
    // rather than the extractor's opinion.
    const scored = scoreLead(inputs([signal({ sourceRole: "DIRECTORY", signalType: "PROCUREMENT_NOTICE" })]));
    expect(scored.caps.map((c) => c.code)).toContain("CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY");
  });

  it("does not fire when one source can prove intent", () => {
    const scored = scoreLead(
      inputs([
        signal({ sourceRole: "DIRECTORY", sourceUrl: "https://dir.example.com/a", independentSignalGroup: "dir" }),
        signal({ sourceRole: "OFFICIAL", sourceTier: 1, sourceUrl: "https://phed.gov.in/nit-9", independentSignalGroup: "phed" }),
      ])
    );
    expect(scored.caps.map((c) => c.code)).not.toContain("CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY");
  });

  it("does not fire on trade press, which is conditional rather than barred", () => {
    const scored = scoreLead(inputs([signal({ sourceRole: "TRADE_PRESS" })]));
    expect(scored.caps.map((c) => c.code)).not.toContain("CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY");
  });

  it("falls back to the URL when no role was recorded", () => {
    // Pre-v4 rows carry no sourceRole. Judging them by their URL keeps the rule
    // applying to the back catalogue rather than only to new leads.
    const scored = scoreLead(
      inputs([signal({ sourceRole: null, sourceUrl: "https://www.indiamart.com/proddetail/upvc-pipes-123.html" })])
    );
    expect(scored.caps.map((c) => c.code)).toContain("CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY");
  });

  it("does not fire on an unclassified host", () => {
    // Found by a live run: a WAPCOS tender PDF — a Jal Shakti PSU on a .co.in
    // domain the generic patterns do not recognise — was graded UNKNOWN and
    // capped here as though it were a marketplace listing. "We could not
    // classify this host" is not "we know this is a directory", and the
    // unclassified case is held down proportionately by CAP_SINGLE_WEAK_SOURCE
    // and Tier-4 weighting instead.
    const scored = scoreLead(inputs([signal({ sourceRole: "UNKNOWN", sourceUrl: "https://www.wapcos.co.in/media/docs/Tenders/t.pdf" })]));
    expect(scored.caps.map((c) => c.code)).not.toContain("CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY");
  });

  it("leaves a lead with no signals alone", () => {
    // Nothing to judge is not the same as judged and found wanting; other caps
    // cover the empty case.
    const scored = scoreLead(inputs([]));
    expect(scored.caps.map((c) => c.code)).not.toContain("CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY");
  });
});
