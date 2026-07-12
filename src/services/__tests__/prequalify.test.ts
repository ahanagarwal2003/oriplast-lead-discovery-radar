import { describe, it, expect } from "vitest";
import { prequalifyResult } from "../verification";

describe("prequalifyResult", () => {
  it("prequalifies a live project announcement", () => {
    const r = prequalifyResult({
      title: "New factory expansion announced in Odisha",
      snippet: "Private manufacturer to build a new plant; construction begins 2026.",
      url: "https://www.businessnews.example/odisha-factory",
      engineType: "DOMESTIC_PROJECT",
    });
    expect(r.disposition).toBe("PREQUALIFIED");
  });

  it("rejects travel/lifestyle content", () => {
    const r = prequalifyResult({
      title: "Top 10 tourist places in West Bengal",
      snippet: "A travel listicle.",
      url: "https://www.travelblog.example/west-bengal",
      engineType: "DOMESTIC_PROJECT",
    });
    expect(r.disposition).toBe("REJECTED");
  });

  it("rejects social-media sources", () => {
    const r = prequalifyResult({
      title: "Factory project update",
      snippet: "construction progress",
      url: "https://www.facebook.com/somepage",
      engineType: "DOMESTIC_PROJECT",
    });
    expect(r.disposition).toBe("REJECTED");
  });

  it("shelves stale completed projects as historical evidence", () => {
    const r = prequalifyResult({
      title: "Warehouse project",
      snippet: "The logistics park was completed in 2021 and inaugurated the same year.",
      url: "https://www.news.example/old-project",
      engineType: "DOMESTIC_PROJECT",
    });
    expect(r.disposition).toBe("HISTORICAL_EVIDENCE");
  });

  it("shelves on-topic results with no demand keywords as research", () => {
    const r = prequalifyResult({
      title: "About PVC material properties",
      snippet: "An overview of polymer chemistry.",
      url: "https://www.sciencesite.example/pvc",
      engineType: "DOMESTIC_PROJECT",
    });
    expect(r.disposition).toBe("RESEARCH_RESULT");
  });

  it("shelves bare directory listings as research", () => {
    const r = prequalifyResult({
      title: "PVC pipes in Kolkata",
      snippet: "Listing of PVC pipe suppliers with phone numbers.",
      url: "https://www.indiamart.com/kolkata/pvc-pipes",
      engineType: "DOMESTIC_PROJECT",
    });
    expect(r.disposition).toBe("RESEARCH_RESULT");
  });

  it("keeps a directory listing that has demand language for a dealer engine", () => {
    const r = prequalifyResult({
      title: "Pump dealer distributor network Assam",
      snippet: "Authorized pump and hose dealer seeking suppliers, borewell equipment stockist.",
      url: "https://www.indiamart.com/assam/pump-dealers",
      engineType: "SUCTION_HOSE",
    });
    expect(r.disposition).toBe("PREQUALIFIED");
    expect(r.reasons.join()).toContain("Tier 4");
  });
});
