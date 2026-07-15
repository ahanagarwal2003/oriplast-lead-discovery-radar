import { describe, it, expect } from "vitest";
import { isDue, withinWindow } from "../scheduler";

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
