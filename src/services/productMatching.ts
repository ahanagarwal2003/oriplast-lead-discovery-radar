// Encodes the Ori-Plast product-fit rules: domestic project types and export
// country/buyer types map to product categories. Pure functions — no API cost.

import {
  DOMESTIC_PRODUCT_RULES,
  EXPORT_BUYER_RULES,
  EXPORT_COUNTRY_RULES,
  CATALOGUE_BY_PRODUCT,
} from "@/lib/constants";

export interface ProductMatchResult {
  products: string[];
  projectType?: string;
  buyerType?: string;
  reasons: string[];
  confidence: "HIGH" | "MEDIUM" | "LOW";
}

const PIPE_KEYWORDS = [
  "pipe", "pipes", "pvc", "cpvc", "hdpe", "upvc", "fitting", "fittings", "plumbing",
  "sanitaryware", "sanitary", "drainage", "swr", "irrigation", "sprinkler", "borewell",
  "water tank", "tanks", "bath fitting", "faucet", "taps", "solvent",
];

export function matchDomestic(text: string): ProductMatchResult {
  const lower = text.toLowerCase();
  for (const rule of DOMESTIC_PRODUCT_RULES) {
    const hit = rule.keywords.find((k) => lower.includes(k));
    if (hit) {
      return {
        products: rule.products,
        projectType: rule.projectType,
        reasons: [`Matched project type "${rule.projectType}" via keyword "${hit}"`],
        confidence: "HIGH",
      };
    }
  }
  const pipeHit = PIPE_KEYWORDS.find((k) => lower.includes(k));
  if (pipeHit) {
    return {
      products: ["PVC/uPVC pipes", "CPVC pipes and fittings", "HDPE/MDPE pipes"],
      reasons: [`Generic pipe/plumbing signal via keyword "${pipeHit}"`],
      confidence: "MEDIUM",
    };
  }
  return { products: [], reasons: ["No project-type or product keywords found"], confidence: "LOW" };
}

export function matchExport(text: string, country?: string): ProductMatchResult {
  const lower = text.toLowerCase();
  const reasons: string[] = [];
  let products: string[] = [];
  let buyerType: string | undefined;
  let confidence: "HIGH" | "MEDIUM" | "LOW" = "LOW";

  for (const rule of EXPORT_BUYER_RULES) {
    const hit = rule.keywords.find((k) => lower.includes(k));
    if (hit) {
      buyerType = rule.buyerType;
      products = [...rule.products];
      reasons.push(`Matched buyer type "${rule.buyerType}" via keyword "${hit}"`);
      confidence = "HIGH";
      break;
    }
  }

  if (country) {
    const countryRule = EXPORT_COUNTRY_RULES.find((r) =>
      r.countries.some((c) => c.toLowerCase() === country.toLowerCase())
    );
    if (countryRule) {
      reasons.push(`Country "${country}" default product profile applied`);
      products = products.length ? Array.from(new Set([...products, ...countryRule.products])) : [...countryRule.products];
      if (confidence === "LOW") confidence = "MEDIUM";
    }
  }

  if (!products.length) {
    const pipeHit = PIPE_KEYWORDS.find((k) => lower.includes(k));
    if (pipeHit) {
      products = ["PVC/uPVC pipes", "CPVC pipes and fittings", "HDPE/MDPE pipes"];
      reasons.push(`Generic pipe/plumbing signal via keyword "${pipeHit}"`);
      confidence = "MEDIUM";
    } else {
      reasons.push("No buyer-type, country, or product keywords found");
    }
  }

  return { products, buyerType, reasons, confidence };
}

export function matchProducts(leadType: string, text: string, country?: string): ProductMatchResult {
  return leadType === "EXPORT" ? matchExport(text, country) : matchDomestic(text);
}

// Suggest at most 2 catalogues (spec: 1-2 attachments, never more)
export function recommendCatalogues(products: string[]): string[] {
  const out: string[] = [];
  for (const p of products) {
    const cat = CATALOGUE_BY_PRODUCT[p];
    if (cat && !out.includes(cat)) out.push(cat);
    if (out.length >= 2) break;
  }
  return out;
}
