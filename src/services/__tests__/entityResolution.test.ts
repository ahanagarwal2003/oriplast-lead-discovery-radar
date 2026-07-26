// Phase 4 regressions: geography resolution and blocking keys.
//
// The bug being pinned: NormalizedDirectoryRow parsed city/state/country
// separately, DirectoryRecord flattened them into one string, and promotion
// then hardcoded `isExport = false` — so every promoted account became Indian.

import { describe, it, expect } from "vitest";
import { resolveGeography, canonicalCountry, canonicalIndianState } from "@/lib/geography";
import { nameBlockingKey, referenceKey, normalizePhone, blockingKeysFor } from "../entityResolution";

describe("geography resolution", () => {
  it("keeps a foreign account foreign", () => {
    const g = resolveGeography({ country: "Kenya", city: "Nairobi" });
    expect(g.country).toBe("Kenya");
    expect(g.isExport).toBe(true);
    // The old code wrote the geography into `state` and India into `country`.
    expect(g.state).toBeNull();
  });

  it("resolves a foreign country out of free text", () => {
    const g = resolveGeography({ geography: "Nairobi, Kenya" });
    expect(g.country).toBe("Kenya");
    expect(g.isExport).toBe(true);
  });

  it("recognises country aliases used in exports", () => {
    expect(resolveGeography({ country: "UAE" }).country).toBe("UAE");
    expect(resolveGeography({ geography: "Dubai" }).country).toBe("UAE");
    expect(resolveGeography({ country: "KSA" }).country).toBe("Saudi Arabia");
    expect(canonicalCountry("u.a.e.")).toBe("UAE");
  });

  it("resolves Indian states and their common spellings", () => {
    expect(resolveGeography({ state: "West Bengal" })).toMatchObject({ country: "India", state: "West Bengal", isExport: false });
    expect(canonicalIndianState("orissa")).toBe("Odisha");
    expect(canonicalIndianState("WB")).toBe("West Bengal");
  });

  it("infers the state from a known Indian city", () => {
    const g = resolveGeography({ geography: "Howrah" });
    expect(g).toMatchObject({ country: "India", state: "West Bengal", isExport: false });
  });

  it("prefers an explicit country over a state that contradicts it", () => {
    // A row with country=Bangladesh must not be dragged into India by a stray
    // state value — this is exactly how foreign records became Indian.
    const g = resolveGeography({ country: "Bangladesh", state: "West Bengal" });
    expect(g.country).toBe("Bangladesh");
    expect(g.isExport).toBe(true);
    expect(g.state).toBeNull();
  });

  it("trusts an unrecognised country field rather than defaulting to India", () => {
    const g = resolveGeography({ country: "Zambia" });
    expect(g.country).toBe("Zambia");
    expect(g.isExport).toBe(true);
  });

  it("returns null rather than guessing India when nothing resolves", () => {
    const g = resolveGeography({ geography: "Zone 4, Industrial Estate" });
    expect(g.country).toBeNull();
    expect(g.basis).toBe("UNRESOLVED");
  });

  it("handles India stated with no state", () => {
    expect(resolveGeography({ geography: "India" })).toMatchObject({ country: "India", isExport: false });
  });
});

describe("blocking keys", () => {
  it("puts spelling variations of one company in the same block", () => {
    const a = nameBlockingKey("Ori Plast Industries Pvt Ltd");
    const b = nameBlockingKey("Ori Plast Industries Limited");
    expect(a).toBe(b);
    expect(a).toBeTruthy();
  });

  it("separates genuinely different companies", () => {
    expect(nameBlockingKey("Davis & Shirtliff")).not.toBe(nameBlockingKey("Juma Hardware Stores"));
  });

  it("normalises phone numbers to their last ten digits", () => {
    expect(normalizePhone("+91 98300 12345")).toBe("9830012345");
    expect(normalizePhone("098300-12345")).toBe("9830012345");
    expect(normalizePhone("12345")).toBeNull();
  });

  it("extracts a tender reference so one procurement event has one key", () => {
    const a = referenceKey("WBPHED/EE/MD/NIeT_09 of 2025-2026, Sl. No. 03");
    const b = referenceKey("NIeT_09 tender notice");
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
    expect(referenceKey("Warehouse construction in Howrah")).toBeNull();
  });

  it("derives every key from one record", () => {
    const k = blockingKeysFor({
      name: "Grameen Sanitary",
      website: "https://www.grameen-sanitary.com.bd/about",
      email: "Import@Grameen.com.BD",
      phone: "+880 171 2345678",
    });
    expect(k.domainKey).toBe("grameen-sanitary.com.bd");
    expect(k.emailKey).toBe("import@grameen.com.bd");
    expect(k.phoneKey).toBe("1712345678");
    expect(k.nameKey).toBeTruthy();
  });

  it("returns no keys for an empty record, so nothing is compared", () => {
    const k = blockingKeysFor({});
    expect(Object.values(k).every((v) => v === null)).toBe(true);
  });
});
