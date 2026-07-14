import { describe, it, expect } from "vitest";
import { parseCsv, normalizeRow } from "../directoryImport";

describe("parseCsv", () => {
  it("parses a simple CSV with a header row", () => {
    const rows = parseCsv("Company,Website,Email\nAcme Ltd,acme.in,info@acme.in\nBeta Co,beta.com,x@beta.com");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ company: "Acme Ltd", website: "acme.in", email: "info@acme.in" });
    expect(rows[1].company).toBe("Beta Co");
  });

  it("handles quoted fields with embedded commas and escaped quotes", () => {
    const rows = parseCsv('Company,Note\n"Acme, Inc.","He said ""hi"""');
    expect(rows[0].company).toBe("Acme, Inc.");
    expect(rows[0].note).toBe('He said "hi"');
  });

  it("ignores blank lines and trailing newline", () => {
    const rows = parseCsv("Company\nAcme\n\nBeta\n");
    expect(rows.map((r) => r.company)).toEqual(["Acme", "Beta"]);
  });

  it("returns empty for empty input", () => {
    expect(parseCsv("")).toEqual([]);
  });
});

describe("normalizeRow — flexible column mapping", () => {
  it("maps common LinkedIn/UpLead/Apollo header variants", () => {
    const r = normalizeRow({ "account name": "Acme Plumbing", "company website": "acme.in", "job title": "Purchase Manager", "work email": "p@acme.in", headcount: "51-200", location: "West Bengal" });
    expect(r).not.toBeNull();
    expect(r!.company).toBe("Acme Plumbing");
    expect(r!.website).toBe("acme.in");
    expect(r!.role).toBe("Purchase Manager");
    expect(r!.email).toBe("p@acme.in");
    expect(r!.employeeCount).toBe("51-200");
    expect(r!.geography).toBe("West Bengal");
  });

  it("returns null when there is no company column", () => {
    expect(normalizeRow({ email: "x@y.com" })).toBeNull();
  });
});
