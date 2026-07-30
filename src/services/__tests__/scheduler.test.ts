import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { isDue, withinWindow } from "../scheduler";
import { ENGINES_WITHOUT_WEB_SUPPLY, hasWebSupply, LEAD_ENGINE_LABELS, LEAD_ENGINE_TYPES, type LeadEngineType } from "@/lib/constants";

const SCHEDULER = readFileSync(join(process.cwd(), "src/services/scheduler.ts"), "utf8");

const NOW = new Date("2026-07-15T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86400000);

describe("isDue", () => {
  it("is never due without a recurrence (one-off / manual)", () => {
    expect(isDue(null, null, NOW)).toBe(false);
    expect(isDue(null, daysAgo(365), NOW)).toBe(false);
  });

  it("rejects invalid recurrence values", () => {
    expect(isDue("DAILY", null, NOW)).toBe(false);
    expect(isDue("YEARLY", daysAgo(999), NOW)).toBe(false);
  });

  it("is due immediately when never run", () => {
    expect(isDue("WEEKLY", null, NOW)).toBe(true);
    expect(isDue("MONTHLY", null, NOW)).toBe(true);
  });

  it("WEEKLY: due only after 7 days elapsed", () => {
    expect(isDue("WEEKLY", daysAgo(6), NOW)).toBe(false);
    expect(isDue("WEEKLY", daysAgo(7), NOW)).toBe(true);
    expect(isDue("WEEKLY", daysAgo(30), NOW)).toBe(true);
  });

  it("MONTHLY: due only after 30 days elapsed", () => {
    expect(isDue("MONTHLY", daysAgo(29), NOW)).toBe(false);
    expect(isDue("MONTHLY", daysAgo(30), NOW)).toBe(true);
  });

  it("just-run campaign is not due (idempotent tick)", () => {
    expect(isDue("WEEKLY", NOW, NOW)).toBe(false);
    expect(isDue("MONTHLY", daysAgo(1), NOW)).toBe(false);
  });

  it("is deterministic", () => {
    const a = isDue("WEEKLY", daysAgo(8), NOW);
    const b = isDue("WEEKLY", daysAgo(8), NOW);
    expect(a).toEqual(b);
  });
});

describe("withinWindow", () => {
  it("open on both sides when bounds are null", () => {
    expect(withinWindow(null, null, NOW)).toBe(true);
  });

  it("respects startDate", () => {
    expect(withinWindow(daysAgo(1), null, NOW)).toBe(true);
    expect(withinWindow(new Date("2026-08-01T00:00:00Z"), null, NOW)).toBe(false);
  });

  it("respects endDate", () => {
    expect(withinWindow(null, new Date("2026-08-01T00:00:00Z"), NOW)).toBe(true);
    expect(withinWindow(null, daysAgo(1), NOW)).toBe(false);
  });

  it("requires now inside a closed window", () => {
    expect(withinWindow(daysAgo(10), daysAgo(1), NOW)).toBe(false);
    expect(withinWindow(daysAgo(10), daysAgo(-10), NOW)).toBe(true);
  });
});

// A scheduled run used to call runCampaign() and stop, leaving every result in
// the Source Review Queue for a human to click through one at a time. Nothing
// the rebuild added — verification, official-source recovery, scoring,
// classification — ever ran on scheduled work.
describe("a scheduled run completes the funnel", () => {
  it("carries results through extraction and conversion, not just discovery", () => {
    expect(SCHEDULER).toMatch(/await extractSource\(raw\.id\)/);
    expect(SCHEDULER).toMatch(/await convertToLead\(raw\.id\)/);
  });

  it("never triggers enrichment — that stays an explicit human approval", () => {
    // Clay/Apollo/Nimble are the expensive calls and the ones the audit's role
    // matrix reserves for an Admin. An autonomous tick must not spend them.
    for (const forbidden of ["enrichWithClay", "enrichWithApollo", "enrichWithNimble"]) {
      expect(SCHEDULER, forbidden).not.toContain(forbidden);
    }
  });

  it("locks per campaign as well as per tick", () => {
    // The tick lock stops two ticks overlapping; it knows nothing about a
    // manual run of the same campaign started from the UI.
    expect(SCHEDULER).toMatch(/withLock\("cron:tick"/);
    expect(SCHEDULER).toMatch(/withLock\(`campaign:\$\{c\.id\}`/);
  });

  it("does not let one bad result abort the batch", () => {
    // Each failure is counted and the loop moves on. The only early exit is the
    // budget case below, which is a different situation: it applies to every
    // result after it too.
    expect(SCHEDULER).toMatch(/summary\.extractionFailed\+\+;[\s\S]{0,600}?continue;/);
    expect(SCHEDULER).toMatch(/summary\.conversionFailed\+\+;[\s\S]{0,300}?continue;/);
    expect(SCHEDULER).toMatch(/extractionFailed: number;/);
    expect(SCHEDULER).toMatch(/conversionFailed: number;/);
  });

  it("stops early when a budget is exhausted instead of retrying it per result", () => {
    expect(SCHEDULER).toMatch(/budget\|cap reached\|limit/);
  });

  it("queues Tier A, Tier B and evidence-uplift work separately", () => {
    expect(SCHEDULER).toMatch(/tierA/);
    expect(SCHEDULER).toMatch(/tierB/);
    expect(SCHEDULER).toMatch(/evidenceUplift/);
    // Uplift is a research action, not a sales action — different queue.
    expect(SCHEDULER).toMatch(/LIFTABLE_CAPS/);
  });

  it("reports per-stage diagnostics rather than a bare count", () => {
    expect(SCHEDULER).toMatch(/notes: string\[\]/);
    expect(SCHEDULER).toMatch(/qualification\.notes\.unshift/);
  });
});

describe("engines the web cannot supply are not run unattended", () => {
  // The fourteen-engine retrieval evaluation measured these four returning zero
  // usable results from six each, while the newest five prequalified 60% on the
  // same machinery. Running them on a cron buys competitors' own catalogues.

  it("names the four measured engines, with the reason attached to each", () => {
    for (const engine of ["RECURRING_ACCOUNT", "HYDROPONICS", "PLANT_GUARD", "SUCTION_HOSE"]) {
      expect(ENGINES_WITHOUT_WEB_SUPPLY, engine).toHaveProperty(engine);
      // A bare list would decay into folklore. The reason has to travel with it.
      expect(ENGINES_WITHOUT_WEB_SUPPLY[engine as LeadEngineType], engine).toMatch(/0 of 6 usable/);
    }
  });

  it("leaves the productive engines alone", () => {
    // Especially the five newest: they are the ones carrying the results, and a
    // over-broad list here would silently switch off the best of the fleet.
    for (const engine of ["PLB_DUCT", "EPC_CONTRACTOR", "HDPE_MDPE", "SWR_DRAINAGE", "BOREWELL_SYSTEMS", "PVCO", "DOMESTIC_PROJECT", "EXPORT_BUYER"]) {
      expect(hasWebSupply(engine), engine).toBe(true);
    }
    expect(hasWebSupply("HYDROPONICS")).toBe(false);
  });

  it("treats an unknown or absent engine as runnable", () => {
    // Fail open: a new engine must not be switched off by forgetting to list it.
    expect(hasWebSupply("SOME_NEW_ENGINE")).toBe(true);
    expect(hasWebSupply(null)).toBe(true);
  });

  it("keeps them defined, because the product lines still exist", () => {
    // Deleting the engine type would orphan every historical record carrying it
    // and read as "Ori-Plast stopped selling suction hose". The finding is about
    // the channel, not the product.
    for (const engine of Object.keys(ENGINES_WITHOUT_WEB_SUPPLY)) {
      expect(LEAD_ENGINE_TYPES, engine).toContain(engine);
      expect(LEAD_ENGINE_LABELS[engine as LeadEngineType], engine).toBeTruthy();
    }
  });

  it("skips them in the scheduler rather than filtering them out of due", () => {
    // Filtering inside dueCampaigns would make the skip invisible: the campaign
    // would simply stop appearing, which reads as a broken cron.
    expect(SCHEDULER).toMatch(/ENGINES_WITHOUT_WEB_SUPPLY\[c\.engineType/);
    expect(SCHEDULER).toMatch(/skipped: `\$\{c\.engineType\}/);
  });

  it("does not count a skip as a run", () => {
    // A skip carries ok:true because nothing went wrong. Counting it would
    // report coverage and spend that never happened.
    expect(SCHEDULER).toMatch(/ranCount: results\.filter\(\(r\) => r\.ok && !r\.skipped\)/);
    expect(SCHEDULER).toMatch(/skippedCount:/);
  });

  it("does not advance lastRunAt, so re-enabling resumes immediately", () => {
    // The skip path `continue`s before runCampaign, which is what writes
    // lastRunAt. Asserted as an absence of any write on that path.
    const skipBlock = SCHEDULER.slice(SCHEDULER.indexOf("const noWebSupply"), SCHEDULER.indexOf("// A second lock per campaign"));
    expect(skipBlock).toContain("continue;");
    expect(skipBlock).not.toContain("lastRunAt");
  });
});
