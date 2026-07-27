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

describe("usage dates", () => {
  it("uses the local calendar date, since a daily cap is a business-day concept", () => {
    const date = usageDateFor(new Date(2026, 6, 28, 23, 30));
    expect(date).toBe("2026-07-28");
  });
});
