import { describe, it, expect } from "vitest";
import { parseCollectorPayload, guardCollector } from "../webCollectors";

describe("parseCollectorPayload", () => {
  it("parses a JSON array", () => {
    const items = parseCollectorPayload('[{"company":"Acme"},{"company":"Beta"}]');
    expect(items.map((i) => i.company)).toEqual(["Acme", "Beta"]);
  });

  it("parses JSONL and skips malformed lines gracefully", () => {
    const items = parseCollectorPayload('{"company":"Acme"}\nnot json\n{"company":"Beta"}');
    expect(items.map((i) => i.company)).toEqual(["Acme", "Beta"]);
  });

  it("parses CSV and maps common columns", () => {
    const items = parseCollectorPayload("company,url,signal\nAcme Pipes,https://x.in,PROJECT_ANNOUNCEMENT");
    expect(items[0].company).toBe("Acme Pipes");
    expect(items[0].sourceUrl).toBe("https://x.in");
    expect(items[0].signalType).toBe("PROJECT_ANNOUNCEMENT");
  });

  it("returns empty for blank input", () => {
    expect(parseCollectorPayload("   ")).toEqual([]);
  });
});

describe("guardCollector — compliance gate", () => {
  const base = { active: true, robotsStatus: "ALLOWED", loginRequired: false, termsReviewed: true };

  it("allows a compliant collector", () => {
    expect(guardCollector(base).allowed).toBe(true);
  });

  it("blocks a shut-off collector", () => {
    const g = guardCollector({ ...base, active: false });
    expect(g.allowed).toBe(false);
  });

  it("blocks a robots-disallowed collector", () => {
    const g = guardCollector({ ...base, robotsStatus: "DISALLOWED" });
    expect(g.allowed).toBe(false);
  });

  it("blocks a login-required collector without reviewed terms", () => {
    expect(guardCollector({ ...base, loginRequired: true, termsReviewed: false }).allowed).toBe(false);
    // …but allows it once terms are reviewed
    expect(guardCollector({ ...base, loginRequired: true, termsReviewed: true }).allowed).toBe(true);
  });
});
