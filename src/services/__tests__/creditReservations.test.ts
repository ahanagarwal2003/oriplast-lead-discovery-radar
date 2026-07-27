// Every paid provider reserves before it spends.
//
// Clay and Apollo already did. Tavily, Firecrawl, the LLM and Nimble used
// `checkDailyLimit` / `checkCampaignBudget`, which are read-only: two concurrent
// callers both pass and both spend, so a cap of 5 could spend 6 or more
// depending on timing. Campaign budgets had the same shape.
//
// Reservation semantics are exercised against the real database in the live-run
// script; what is pinned here is the contract every caller must honour, checked
// at the source so a future caller cannot quietly go back to check-then-act.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { usageDateFor } from "../creditReservation";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const PIPELINE = read("src/services/pipeline.ts");
const LLM = read("src/services/llm.ts");
const CREDIT_CONTROL = read("src/services/creditControl.ts");

describe("reserve before spend", () => {
  it("holds a campaign reservation around every Tavily search", () => {
    const reserveAt = PIPELINE.indexOf('reserveCampaignCredit(campaignId, "TAVILY"');
    const searchAt = PIPELINE.indexOf("await tavilySearch({ query");
    expect(reserveAt).toBeGreaterThan(-1);
    expect(searchAt).toBeGreaterThan(reserveAt);
  });

  it("holds a campaign reservation around every Firecrawl scrape", () => {
    const reserveAt = PIPELINE.indexOf('reserveCampaignCredit(raw.run.campaignId, "FIRECRAWL"');
    const scrapeAt = PIPELINE.indexOf("await firecrawlScrape(raw.url)");
    expect(reserveAt).toBeGreaterThan(-1);
    expect(scrapeAt).toBeGreaterThan(reserveAt);
  });

  it("reserves the daily allowance at the single point every LLM call passes through", () => {
    const reserveAt = LLM.indexOf('reserveDailyCredit("LLM"');
    const callAt = LLM.indexOf("client.messages.create");
    expect(reserveAt).toBeGreaterThan(-1);
    expect(callAt).toBeGreaterThan(reserveAt);
  });

  it("reserves for Nimble rather than checking", () => {
    expect(PIPELINE).toMatch(/reserveDailyCredit\("NIMBLE"/);
    expect(PIPELINE).not.toMatch(/checkDailyLimit\("NIMBLE"\)/);
  });

  it("keeps reserving for Clay and Apollo", () => {
    expect(PIPELINE).toMatch(/reserveDailyCredit\("CLAY"/);
    expect(PIPELINE).toMatch(/reserveDailyCredit\("APOLLO"/);
  });
});

describe("failed calls give the budget back", () => {
  it("releases the Tavily reservation when the search fails", () => {
    expect(PIPELINE).toMatch(/if \(!search\.ok\) \{\s*\n\s*\/\/[^\n]*\n\s*await settleCredit\(reservation\.reservationId, false\);/);
  });

  it("releases the Firecrawl reservation when the scrape fails", () => {
    expect(PIPELINE).toMatch(/await settleCredit\(firecrawlReservation\.reservationId, false\);/);
  });

  it("releases the LLM reservation when the request never lands", () => {
    // A network error consumed no tokens, so the allowance goes back. A refusal
    // or a truncation DID consume tokens and is settled as spent — those are
    // different failures and must not be reconciled the same way.
    expect(LLM).toMatch(/\/\/ The request never landed[\s\S]{0,80}await settle\(false\)/);
    expect(LLM).toMatch(/await settle\(true\); \/\/ The refusal still consumed tokens/);
    expect(LLM).toMatch(/await settle\(true\); \/\/ Truncated output was still generated/);
  });

  it("commits the real number of results, not the estimate", () => {
    expect(PIPELINE).toMatch(/settleCredit\(reservation\.reservationId, true, search\.data\.length\)/);
  });
});

describe("retries are idempotent", () => {
  it("keys a Tavily reservation on the run and the query", () => {
    // A retry of the same query in the same run must reuse its reservation.
    // Without the key, re-running a failed scheduler tick spends the budget
    // again for work already paid for.
    expect(PIPELINE).toMatch(/idempotencyKey: `tavily:\$\{run\.id\}:\$\{queryFingerprint\(query\)\}`/);
  });

  it("keys a Firecrawl reservation on the raw result", () => {
    expect(PIPELINE).toMatch(/idempotencyKey: `firecrawl:\$\{rawResultId\}`/);
  });
});

describe("campaign and daily budgets are separate ceilings", () => {
  it("counts campaign reservations under their own scope", () => {
    expect(CREDIT_CONTROL).toMatch(/reservationUsage\(tool, \{ scope: "CAMPAIGN", scopeKey: campaignId \}\)/);
  });

  it("counts in-flight reservations against both caps", () => {
    // A reservation is committed spend that has not reached ConnectorLog yet;
    // ignoring it lets the check wave through a call the cap already allocated.
    const daily = CREDIT_CONTROL.match(/export async function checkDailyLimit[\s\S]*?\n\}/)?.[0] ?? "";
    const campaign = CREDIT_CONTROL.match(/export async function checkCampaignBudget[\s\S]*?\n\}/)?.[0] ?? "";
    expect(daily).toContain("reservationUsage");
    expect(campaign).toContain("reservationUsage");
  });
});

// Found by the live run, not by a unit test: with a Firecrawl budget of 6 and
// one used, the SECOND scrape of every run was refused with "could not reserve
// under contention". A released reservation still occupies its slot under the
// unique constraint, but the slot was derived from the COMMITTED count — which
// excludes released rows. So after a failed call released slot 0, the next
// reservation computed slot 0 again, collided, and retried the same number until
// it gave up, while the budget sat almost entirely unspent.
describe("the slot allocator", () => {
  /** The two counts the real reservation makes, against an in-memory store. */
  function reserve(rows: { slot: number; status: string }[], limit: number): { ok: boolean; slot?: number; error?: string } {
    const maxAttempts = limit + 5;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const committed = rows.filter((r) => r.status === "RESERVED" || r.status === "CONSUMED").length;
      const everWritten = rows.length;
      if (committed >= limit) return { ok: false, error: "limit reached" };

      const slot = everWritten + attempt;
      if (rows.some((r) => r.slot === slot)) continue; // unique-constraint collision
      rows.push({ slot, status: "RESERVED" });
      return { ok: true, slot };
    }
    return { ok: false, error: "under contention" };
  }

  it("does not let a released reservation block the next one", () => {
    const rows: { slot: number; status: string }[] = [];
    const first = reserve(rows, 6);
    expect(first.ok).toBe(true);
    rows[0].status = "RELEASED"; // the call failed and gave its budget back

    const second = reserve(rows, 6);
    expect(second.ok, second.error).toBe(true);
    expect(second.slot).not.toBe(first.slot);
  });

  it("survives a long run of failures without exhausting a healthy budget", () => {
    const rows: { slot: number; status: string }[] = [];
    for (let i = 0; i < 5; i++) {
      const r = reserve(rows, 6);
      expect(r.ok, `attempt ${i}: ${r.error}`).toBe(true);
      rows[rows.length - 1].status = "RELEASED";
    }
    // Nothing was ever committed, so the whole budget must still be available.
    expect(reserve(rows, 6).ok).toBe(true);
  });

  it("still enforces the cap on committed spend", () => {
    const rows: { slot: number; status: string }[] = [];
    for (let i = 0; i < 3; i++) {
      reserve(rows, 3);
      rows[rows.length - 1].status = "CONSUMED";
    }
    const overCap = reserve(rows, 3);
    expect(overCap.ok).toBe(false);
    expect(overCap.error).toContain("limit reached");
  });

  it("takes the next free slot when rows already exist", () => {
    const rows = [{ slot: 0, status: "RESERVED" }];
    const next = reserve(rows, 5);
    expect(next.ok).toBe(true);
    expect(next.slot).toBe(1);
  });

  it("advances past a slot a concurrent writer already took", () => {
    // One row exists but at slot 1, so the computed slot (everWritten = 1)
    // collides. The retry must move on rather than spinning on the same number.
    const rows = [{ slot: 1, status: "RESERVED" }];
    const next = reserve(rows, 5);
    expect(next.ok).toBe(true);
    expect(next.slot).toBe(2);
  });
});

describe("usage dates", () => {
  it("uses the local calendar date, since a daily cap is a business-day concept", () => {
    const date = usageDateFor(new Date(2026, 6, 28, 23, 30));
    expect(date).toBe("2026-07-28");
  });
});
