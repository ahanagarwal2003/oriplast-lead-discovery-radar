import { describe, it, expect } from "vitest";
import { validateQueryGen, type QueryGenInput } from "../llmInference";
import { mockQueryVariants } from "../mocks";

const input: QueryGenInput = {
  engineType: "EXPORT_BUYER",
  leadType: "EXPORT",
  geographies: ["UAE", "Kenya"],
  variantClasses: ["ANNOUNCEMENT", "HIRING"],
  productCategory: "CPVC pipes and fittings",
};

describe("validateQueryGen", () => {
  it("keeps valid (class, geography) queries and drops unknown/out-of-set ones", () => {
    const out = validateQueryGen(
      {
        variants: [
          { variantClass: "ANNOUNCEMENT", geography: "UAE", query: "UAE new project announcement {year}" },
          { variantClass: "NOT_A_CLASS", geography: "UAE", query: "junk" }, // unknown class
          { variantClass: "PROCUREMENT", geography: "UAE", query: "class not in requested set" }, // valid enum, not requested
          { variantClass: "HIRING", geography: "Mars", query: "geo not in set" }, // bad geo
          { variantClass: "HIRING", geography: "Kenya", query: "" }, // empty query
        ],
      },
      input
    );
    expect(out).toEqual([{ variantClass: "ANNOUNCEMENT", geography: "UAE", query: "UAE new project announcement {year}" }]);
  });

  it("dedupes repeated (class, geography) pairs, keeping the first", () => {
    const out = validateQueryGen(
      {
        variants: [
          { variantClass: "HIRING", geography: "UAE", query: "first" },
          { variantClass: "HIRING", geography: "UAE", query: "second" },
        ],
      },
      input
    );
    expect(out).toHaveLength(1);
    expect(out[0].query).toBe("first");
  });

  it("returns an empty array on a malformed response", () => {
    expect(validateQueryGen({}, input)).toEqual([]);
    expect(validateQueryGen(null, input)).toEqual([]);
  });
});

describe("mockQueryVariants", () => {
  it("emits one query per (class × geography) with the {year} token preserved", () => {
    const raw = mockQueryVariants(input);
    const parsed = validateQueryGen(raw, input);
    expect(parsed).toHaveLength(input.variantClasses.length * input.geographies.length);
    expect(parsed.every((v) => v.query.includes("{year}"))).toBe(true);
    // every requested slot is present exactly once
    const slots = new Set(parsed.map((v) => `${v.variantClass}|${v.geography}`));
    expect(slots.size).toBe(parsed.length);
  });
});
