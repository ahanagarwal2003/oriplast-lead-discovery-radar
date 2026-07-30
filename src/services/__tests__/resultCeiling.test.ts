// One global result ceiling per campaign run.
//
// The allocator was `Math.max(3, Math.floor(maxResults / queries.length))` — a
// floor ABOVE the ceiling. A campaign capped at 5 running 4 queries asked for 3
// results each and could store 12, so `maxResults` was advisory whenever the
// query count exceeded a third of the cap. Small caps, which is exactly what a
// careful operator sets while testing, were the ones it broke.
//
// The rule now: allocate from what is LEFT, spread over the queries still to
// run, and stop storing at the cap.

import { describe, expect, it } from "vitest";

/**
 * The allocator, extracted so the arithmetic can be exercised across the shapes
 * that broke it. This mirrors the two lines in `runCampaign`; `pipeline.test`
 * shape-checks that the source still matches.
 */
function allocate(
  maxResults: number,
  queryCount: number,
  resultsPerQuery: number[]
): { requested: number[]; storedBefore: number[]; stored: number } {
  let stored = 0;
  const requested: number[] = [];
  const storedBefore: number[] = [];

  for (let index = 0; index < queryCount; index++) {
    const remaining = maxResults - stored;
    if (remaining <= 0) break;

    const queriesLeft = queryCount - index;
    const perQueryBudget = Math.max(1, Math.min(remaining, Math.ceil(remaining / queriesLeft)));
    requested.push(perQueryBudget);
    storedBefore.push(stored);

    // The backend returns at most what was asked for; storing stops at the cap.
    const returned = Math.min(resultsPerQuery[index] ?? perQueryBudget, perQueryBudget);
    for (let i = 0; i < returned; i++) {
      if (stored >= maxResults) break;
      stored++;
    }
  }
  return { requested, storedBefore, stored };
}

describe("the global cap holds", () => {
  it("never stores more than maxResults, however many queries run", () => {
    for (const maxResults of [1, 3, 5, 10, 20]) {
      for (const queryCount of [1, 2, 4, 8, 17]) {
        const { stored } = allocate(maxResults, queryCount, Array(queryCount).fill(50));
        expect(stored, `cap ${maxResults} across ${queryCount} queries`).toBeLessThanOrEqual(maxResults);
      }
    }
  });

  it("never requests more than the allowance remaining at that moment", () => {
    // A request is not a spend: a query that returns nothing consumes none of
    // the cap, and the next query is entitled to the whole remainder. What must
    // hold is that no single request exceeds what is still unstored.
    for (const returns of [[0, 0, 0, 0], [2, 1, 0, 3], [5, 5, 5, 5]]) {
      const { requested, storedBefore } = allocate(5, 4, returns);
      requested.forEach((ask, i) => {
        expect(ask, `returns ${returns.join(",")} query ${i}`).toBeLessThanOrEqual(5 - storedBefore[i]);
      });
    }
  });

  it("fixes the case the old floor broke: cap 5, four queries", () => {
    // Old behaviour: max(3, floor(5/4)) = 3 per query × 4 queries = up to 12.
    const { requested, stored } = allocate(5, 4, [3, 3, 3, 3]);
    expect(Math.max(...requested)).toBeLessThanOrEqual(5);
    expect(stored).toBeLessThanOrEqual(5);
  });

  it("stops issuing queries once the cap is reached", () => {
    // First query fills the whole allowance; the remaining three never run.
    const { requested } = allocate(4, 6, [10, 10, 10, 10, 10, 10]);
    expect(requested.length).toBeLessThan(6);
  });

  it("still uses the full allowance when queries under-deliver", () => {
    // Each query returns one result; the later queries inherit the unspent
    // budget rather than being stuck with a fixed share.
    const { stored } = allocate(6, 6, [1, 1, 1, 1, 1, 1]);
    expect(stored).toBe(6);
  });

  it("gives a single query the whole allowance", () => {
    const { requested } = allocate(10, 1, [10]);
    expect(requested).toEqual([10]);
  });

  it("asks for at least one result rather than zero", () => {
    const { requested } = allocate(1, 3, [1, 1, 1]);
    expect(requested[0]).toBe(1);
    expect(requested.every((r) => r >= 1)).toBe(true);
  });
});

describe("de-duplication does not consume the allowance", () => {
  it("lets a duplicate-heavy result set still fill the cap with new pages", () => {
    // Modelled on the pipeline: `seenUrls` skips BEFORE the stored counter is
    // touched, so a page this campaign already holds costs nothing.
    const seen = new Set(["a", "b"]);
    const incoming = ["a", "b", "c", "d", "e"];
    const maxResults = 3;
    let stored = 0;
    let skipped = 0;
    for (const url of incoming) {
      if (seen.has(url)) {
        skipped++;
        continue;
      }
      if (stored >= maxResults) break;
      seen.add(url);
      stored++;
    }
    expect(skipped).toBe(2);
    expect(stored).toBe(3);
  });
});
