import { describe, it, expect } from "vitest";
import { detectCompetitorBrands, computeGap } from "../competitorMapping";

describe("detectCompetitorBrands", () => {
  it("detects known brands in free text", () => {
    const brands = detectCompetitorBrands(["We stock Astral and Supreme CPVC", "Finolex dealer"]);
    expect(brands).toContain("Astral");
    expect(brands).toContain("Supreme");
    expect(brands).toContain("Finolex");
  });

  it("does not flag Ori-Plast itself", () => {
    expect(detectCompetitorBrands(["Ori-Plast authorised dealer"])).not.toContain("Ori-Plast");
  });

  it("returns empty when no brand present", () => {
    expect(detectCompetitorBrands(["generic pipe trader"])).toEqual([]);
  });

  it("avoids partial-word false positives", () => {
    // "prince" inside another word shouldn't match with boundaries
    expect(detectCompetitorBrands(["princely traders"])).not.toContain("Prince");
  });
});

describe("computeGap", () => {
  it("is deterministic", () => {
    const args = { relevantCategories: ["CPVC pipes and fittings", "SWR pipes and drainage", "Tanks and water management"], productsCarried: ["CPVC pipes and fittings"], competitorBrands: ["Astral"] };
    expect(computeGap(args)).toEqual(computeGap(args));
  });

  it("computes missing = relevant − carried", () => {
    const g = computeGap({ relevantCategories: ["CPVC pipes and fittings", "SWR pipes and drainage", "Tanks and water management"], productsCarried: ["CPVC pipes and fittings"], competitorBrands: [] });
    expect(g.missingCategories).toContain("SWR pipes and drainage");
    expect(g.missingCategories).toContain("Tanks and water management");
    expect(g.missingCategories).not.toContain("CPVC pipes and fittings");
  });

  it("frames a switch pitch when competitor brands are present", () => {
    const g = computeGap({ relevantCategories: ["CPVC pipes and fittings", "SWR pipes and drainage"], productsCarried: ["CPVC pipes and fittings"], competitorBrands: ["Astral", "Supreme"] });
    expect(g.switchPitch).toMatch(/Convert from Astral/);
  });

  it("frames a complementary pitch when no competitor brand but a gap exists", () => {
    const g = computeGap({ relevantCategories: ["CPVC pipes and fittings", "Tanks and water management"], productsCarried: ["CPVC pipes and fittings"], competitorBrands: [] });
    expect(g.switchPitch).toMatch(/Complementary add-on/);
  });

  it("no pitch when nothing is missing and no competitor", () => {
    const g = computeGap({ relevantCategories: ["CPVC pipes and fittings"], productsCarried: ["CPVC pipes and fittings"], competitorBrands: [] });
    expect(g.switchPitch).toBeNull();
  });
});
