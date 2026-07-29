// One validator, every query source.
//
// `buildQueriesForEngine` applied the domestic anchor, the engine's negative
// terms, a length cap and de-duplication. `generateVariantsForCampaignLLM`
// applied none of them — it stored whatever the model wrote. The campaign's own
// `queryTemplate` fallback applied none of them either. So two of the three ways
// a query could reach Tavily bypassed every safeguard the third one had, and an
// export campaign could quietly search India while a domestic one searched
// nowhere in particular.
//
// This runs after composition and before storage or retrieval. It normalises
// what it can and refuses what it cannot: a query with no product vocabulary and
// no geography is not a weak query, it is a budget leak.

import { signalPack, negativeQuerySuffix } from "@/lib/signalPacks";
import { engineConfig } from "@/lib/engines";
import { canonicalCountry, findIndianStateInText } from "@/lib/geography";

/** Overlong queries lose recall; search APIs weight early terms most. */
export const MAX_QUERY_CHARS = 220;

/** A state name alone does not bind a search to India — "Assam drilling
 *  contractor awarded tubewell" returned Halliburton in Greenland. */
const DOMESTIC_ANCHOR = "India";

/**
 * Operators no search backend here honours. Left in place they are not inert:
 * they consume query budget and, with `intitle:`/`inurl:`, are matched as
 * literal text, which quietly excludes almost everything.
 */
const UNSUPPORTED_OPERATORS = /\b(?:intitle|allintitle|inurl|allinurl|allintext|inanchor|cache|related|info|link):\s*/gi;
const UNSUPPORTED_FUNCTIONS = /\bAROUND\s*\(\s*\d+\s*\)/gi;

/** Terms that indicate someone is buying, as opposed to merely existing. */
const GENERIC_INTENT_TERMS = [
  "tender", "NIT", "RFQ", "BOQ", "bid", "procurement", "supply of", "invites",
  "award", "awarded", "contract", "package", "vendor registration", "approved make",
  "expansion", "new plant", "sourcing", "requirement", "shipment",
];

/** A query that asks for nothing but a category. These return supplier
 *  directories and competitor catalogues, which is the failure the whole
 *  discovery rework exists to stop. */
const UNRESTRICTED_PATTERNS = [
  /^(?:pvc|upvc|cpvc|hdpe|mdpe|swr|pipe|pipes|plastic)\s+(?:compan(?:y|ies)|suppliers?|manufacturers?|dealers?|distributors?|traders?)\s*$/i,
  /^(?:list of|top \d+)\b/i,
];

export type QuerySource = "TEMPLATE" | "LLM" | "CAMPAIGN_TEMPLATE";

export interface QueryContext {
  engineType: string;
  leadType: string;
  /** State for a domestic campaign, country for an export one. */
  geography: string;
  productCategory?: string | null;
  variantClass?: string | null;
  source: QuerySource;
  /**
   * Whether this query is meant to find a buying EVENT. Target-account
   * discovery legitimately searches for organisations with no intent term —
   * conflating the two modes is what let account evidence pose as demand.
   */
  intentRequired?: boolean;
}

export interface ValidatedQuery {
  query: string;
  ok: boolean;
  /** Present when ok is false. The query is not stored and not run. */
  rejectedReason?: string;
  /** Every normalisation applied, for the research trace. */
  changes: string[];
  source: QuerySource;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Words outside quotes, lowercased — for vocabulary and intent checks. */
function containsAny(haystack: string, needles: readonly string[]): boolean {
  const lower = haystack.toLowerCase();
  return needles.some((n) => n && lower.includes(n.toLowerCase()));
}

/**
 * Validate and normalise one query.
 *
 * Order matters: strip first so the checks see the real query, then add what is
 * missing, then apply the length cap last so a truncation never removes the
 * geography or the negatives it just added.
 */
export function validateQuery(raw: string, ctx: QueryContext): ValidatedQuery {
  const changes: string[] = [];
  const reject = (reason: string, query: string): ValidatedQuery => ({ query, ok: false, rejectedReason: reason, changes, source: ctx.source });

  let query = collapse(raw ?? "");
  if (!query) return reject("Empty query.", query);

  // ---- strip ------------------------------------------------------------
  const stripped = query.replace(UNSUPPORTED_OPERATORS, "").replace(UNSUPPORTED_FUNCTIONS, "");
  if (stripped !== query) {
    changes.push("Removed unsupported search operators");
    query = collapse(stripped);
  }

  // An unbalanced quote makes the rest of the query one literal phrase.
  const quoteCount = (query.match(/"/g) ?? []).length;
  if (quoteCount % 2 === 1) {
    query = collapse(query.replace(/"/g, ""));
    changes.push("Removed an unbalanced quote");
  }

  if (UNRESTRICTED_PATTERNS.some((p) => p.test(query))) {
    return reject(`Unrestricted category query — "${query}" returns directories and competitor catalogues, not buyers.`, query);
  }

  const pack = signalPack(ctx.engineType);
  const config = engineConfig(ctx.engineType);
  const isExport = ctx.leadType === "EXPORT";

  // ---- geography --------------------------------------------------------
  if (isExport) {
    // An export campaign anchored to India searches the wrong market entirely.
    // This is the defect that made export discovery return Indian traders.
    const indiaAnchored = /\bindia\b/i.test(query) || Boolean(findIndianStateInText(query));
    if (indiaAnchored) {
      query = collapse(query.replace(/\bindia\b/gi, ""));
      const state = findIndianStateInText(query);
      if (state) query = collapse(query.replace(new RegExp(`\\b${state}\\b`, "gi"), ""));
      changes.push("Removed India anchoring from an export query");
    }
    const market = canonicalCountry(ctx.geography) ?? ctx.geography;
    if (!market?.trim()) {
      return reject("Export query has no target market — it would search everywhere and rank nothing.", query);
    }
    if (!containsAny(query, [market])) {
      query = collapse(`${query} ${market}`);
      changes.push(`Added export market "${market}"`);
    }
  } else {
    if (!ctx.geography?.trim()) {
      return reject("Domestic query has no geography.", query);
    }
    if (!containsAny(query, [ctx.geography])) {
      query = collapse(`${query} ${ctx.geography}`);
      changes.push(`Added geography "${ctx.geography}"`);
    }
    if (!/\bindia\b/i.test(query)) {
      query = collapse(`${query} ${DOMESTIC_ANCHOR}`);
      changes.push("Added India anchor");
    }
  }

  // ---- engine vocabulary ------------------------------------------------
  const vocabulary = [...pack.productAliases, ...(isExport ? pack.internationalTerms : []), ...config.productCategories];
  if (!containsAny(query, vocabulary)) {
    const alias = (isExport ? pack.internationalTerms[0] : null) ?? pack.productAliases[0] ?? ctx.productCategory;
    if (!alias) {
      return reject(`No product vocabulary for engine ${ctx.engineType}, and the query names none.`, query);
    }
    query = collapse(`${query} ${alias}`);
    changes.push(`Added product vocabulary "${alias}"`);
  }

  // ---- intent -----------------------------------------------------------
  if (ctx.intentRequired) {
    const intentTerms = [...GENERIC_INTENT_TERMS, ...pack.highIntentPhrases, ...pack.stagePhrases];
    if (!containsAny(query, intentTerms)) {
      const trigger = pack.highIntentPhrases[0] ?? "tender";
      query = collapse(`${query} ${trigger}`);
      changes.push(`Added buying-intent term "${trigger}"`);
    }
  }

  // ---- negatives and length ---------------------------------------------
  //
  // Done together, because doing them in sequence loses the negatives. The
  // first version appended the exclusions and then sliced the assembled string,
  // so a long query silently dropped the terms it had just been given — the
  // opposite of what the cap is for. The negatives are reserved first and the
  // body is trimmed to fit around them.
  const negatives = negativeQuerySuffix(ctx.engineType);
  const needsNegatives = Boolean(negatives) && !query.includes(negatives.split(" ")[0]);
  const reserved = needsNegatives ? negatives.length + 1 : 0;

  if (query.length + reserved > MAX_QUERY_CHARS) {
    // Cut on a word boundary: a half-word is a term the backend will not match.
    query = query.slice(0, MAX_QUERY_CHARS - reserved).replace(/\s+\S*$/, "");
    changes.push(`Truncated to fit ${MAX_QUERY_CHARS} characters`);
  }
  if (needsNegatives) {
    query = collapse(`${query} ${negatives}`);
    changes.push("Appended engine negative terms");
  }

  return { query, ok: true, changes, source: ctx.source };
}

/** Comparison key: two queries differing only in word order, case or
 *  punctuation cost twice and return the same results once. */
export function queryFingerprint(query: string): string {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(" ");
}

/** Drop near-duplicates, keeping the first occurrence. */
export function dedupeQueries<T extends { query: string }>(items: T[]): { kept: T[]; dropped: T[] } {
  const seen = new Set<string>();
  const kept: T[] = [];
  const dropped: T[] = [];
  for (const item of items) {
    const key = queryFingerprint(item.query);
    if (seen.has(key)) {
      dropped.push(item);
      continue;
    }
    seen.add(key);
    kept.push(item);
  }
  return { kept, dropped };
}

/**
 * Validate a batch and de-duplicate what survives.
 *
 * Generic over the caller's item type so the fields it cares about — variant
 * id, news mode — travel through untouched.
 */
export function validateQueries<T extends { query: string; variantClass?: string | null }>(
  raw: T[],
  ctx: Omit<QueryContext, "variantClass">
): { accepted: (T & ValidatedQuery)[]; duplicates: (T & ValidatedQuery)[]; rejected: (T & ValidatedQuery)[] } {
  const validated = raw.map((r) => ({
    ...r,
    ...validateQuery(r.query, { ...ctx, variantClass: r.variantClass ?? null }),
  }));
  const { kept, dropped } = dedupeQueries(validated.filter((v) => v.ok));
  return { accepted: kept, duplicates: dropped, rejected: validated.filter((v) => !v.ok) };
}
