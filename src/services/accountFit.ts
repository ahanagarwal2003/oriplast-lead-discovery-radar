// Structural account-fit scoring (v3). Fit is NEED-INDEPENDENT: it measures how
// well an Account's structure (industry, geography, firmographics, product
// alignment) matches Ori-Plast's target profile — regardless of any live
// requirement. Deterministic and explainable, like scoring.ts. A high fitScore
// makes an Account a Prospect; it never sets an opportunity PriorityBand and
// never makes a lead Hot (current evidence + window remain mandatory for that).
//
//   Industry fit      /40  (best ProductIndustryFit for the account's codes)
//   Geography fit     /20  (priority state / export country)
//   Firmographics     /20  (size band, years operating, branch network)
//   Product alignment /20  (Ori-Plast-relevant categories/brands carried)

import {
  PRIORITY_STATES,
  PRIORITY_EXPORT_COUNTRIES,
  PRODUCT_CATEGORIES,
  accountFitBand,
} from "@/lib/constants";

export interface AccountFitInputs {
  // Best ProductIndustryFit.fitScore (0–100) across the account's industry codes.
  bestIndustryFitScore: number | null;
  industryCodeCount: number;
  country?: string | null;
  state?: string | null;
  leadType?: string | null; // DOMESTIC | EXPORT | null
  employeeBand?: string | null; // e.g. "1-10" | "11-50" | "51-200" | "201-500" | "500+"
  yearsOperating?: number | null;
  branchCount?: number | null;
  productsCarried?: string[] | null; // free-text categories the account carries
  brandsCarried?: string[] | null;
}

export interface AccountFitSubcomponent {
  points: number;
  max: number;
  reason: string;
}

export interface AccountFitBreakdown {
  total: number;
  band: ReturnType<typeof accountFitBand>;
  subcomponents: Record<string, AccountFitSubcomponent>;
  reasons: string[];
}

const EMPLOYEE_BAND_POINTS: Record<string, number> = {
  "500+": 8,
  "201-500": 7,
  "51-200": 6,
  "11-50": 4,
  "1-10": 2,
};

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Generic tokens shared across many categories — matching on these alone would
// over-count (e.g. "pipes" appears in half the catalogue). A hit needs a
// distinctive token overlap instead.
const GENERIC_TOKENS = new Set([
  "pipes", "pipe", "fittings", "fitting", "and", "systems", "system", "water",
  "management", "premium", "bath", "roof", "drainage",
]);

function distinctiveTokens(norm: string): string[] {
  return norm.split(" ").filter((t) => t.length >= 3 && !GENERIC_TOKENS.has(t));
}

// Ori-Plast product categories the given items (products/services carried) map
// to — matched on distinctive tokens so generic words like "pipes" don't
// over-count. Shared by the competitor-gap mapper (Phase 6).
export function matchOriPlastCategories(items: string[] | null | undefined): string[] {
  return productAlignmentHits(items);
}

// Ori-Plast product categories the account plausibly carries/needs — matched on
// distinctive tokens so generic words like "pipes" don't over-count.
function productAlignmentHits(carried: string[] | null | undefined): string[] {
  if (!carried?.length) return [];
  const cats = PRODUCT_CATEGORIES.map((c) => ({ raw: c, tokens: distinctiveTokens(normalize(c)) }));
  const hits = new Set<string>();
  for (const item of carried) {
    const itemTokens = distinctiveTokens(normalize(item));
    if (!itemTokens.length) continue;
    for (const c of cats) {
      if (c.tokens.some((ct) => itemTokens.some((it) => it === ct || it.includes(ct) || ct.includes(it)))) {
        hits.add(c.raw);
      }
    }
  }
  return [...hits];
}

export function scoreAccountFit(inputs: AccountFitInputs): AccountFitBreakdown {
  const subs: Record<string, AccountFitSubcomponent> = {};
  const reasons: string[] = [];

  // ---- Industry fit /40
  let industryPoints = 0;
  let industryReason = "No industry code mapped yet";
  if (inputs.bestIndustryFitScore != null && inputs.industryCodeCount > 0) {
    industryPoints = Math.round(40 * Math.min(1, Math.max(0, inputs.bestIndustryFitScore / 100)));
    industryReason = `Best industry-fit ${inputs.bestIndustryFitScore}/100 across ${inputs.industryCodeCount} code(s)`;
  }
  subs.industryFit = { points: industryPoints, max: 40, reason: industryReason };

  // ---- Geography fit /20
  const isExport = inputs.leadType === "EXPORT" || (!inputs.state && !!inputs.country && inputs.country.toLowerCase() !== "india");
  const geoPool = isExport ? PRIORITY_EXPORT_COUNTRIES : PRIORITY_STATES;
  const geoValue = (isExport ? inputs.country : inputs.state) ?? "";
  const geoHit = Boolean(geoValue && geoPool.some((g) => g.toLowerCase() === geoValue.toLowerCase()));
  const geoPoints = geoHit ? 20 : geoValue ? 8 : 0;
  subs.geographyFit = {
    points: geoPoints,
    max: 20,
    reason: geoHit ? `Priority ${isExport ? "export country" : "state"}: ${geoValue}` : geoValue ? `Non-priority geography: ${geoValue}` : "Geography unknown",
  };

  // ---- Firmographics /20  (size 8, longevity 6, network 6)
  const sizePoints = inputs.employeeBand ? EMPLOYEE_BAND_POINTS[inputs.employeeBand] ?? 3 : 0;
  const yearsPoints = inputs.yearsOperating == null ? 0 : inputs.yearsOperating >= 15 ? 6 : inputs.yearsOperating >= 5 ? 4 : 2;
  const branchPoints = inputs.branchCount == null ? 0 : inputs.branchCount >= 5 ? 6 : inputs.branchCount >= 2 ? 4 : 1;
  const firmoPoints = sizePoints + yearsPoints + branchPoints;
  subs.firmographics = {
    points: firmoPoints,
    max: 20,
    reason: [
      inputs.employeeBand ? `size ${inputs.employeeBand}` : "size unknown",
      inputs.yearsOperating != null ? `${inputs.yearsOperating}y operating` : "age unknown",
      inputs.branchCount != null ? `${inputs.branchCount} branch(es)` : "branches unknown",
    ].join(", "),
  };

  // ---- Product alignment /20
  const hits = productAlignmentHits(inputs.productsCarried);
  const alignPoints = Math.min(20, hits.length * 5);
  subs.productAlignment = {
    points: alignPoints,
    max: 20,
    reason: hits.length ? `Carries/needs ${hits.length} Ori-Plast-relevant category(ies): ${hits.slice(0, 4).join(", ")}` : "No product overlap identified yet",
  };

  const total = Math.max(0, Math.min(100, industryPoints + geoPoints + firmoPoints + alignPoints));
  reasons.push(subs.industryFit.reason, subs.geographyFit.reason, subs.firmographics.reason, subs.productAlignment.reason);

  return { total, band: accountFitBand(total), subcomponents: subs, reasons };
}
