// Identity for a procurement EVENT, as distinct from the company behind it.
//
// One account legitimately has several opportunities; one tender mirrored across
// six aggregators is a single opportunity. Account-level deduplication cannot
// tell those apart, so an event needs its own identity — and official-source
// recovery needs it too, because "an official page about this authority" is not
// the same claim as "the official page for THIS tender".
//
// The strongest identifier by far is the reference number. Every Indian NIT,
// e-tender and RFQ carries one, aggregators reprint it verbatim, and two records
// citing the same normalised reference are the same event however differently
// they are titled. Everything else here is corroboration.

import { nameSimilarity } from "./deduplication";

export interface OpportunityFingerprint {
  /** The buying/issuing organisation. */
  issuer: string | null;
  /** Project or tender title as published. */
  title: string | null;
  /** Reference exactly as it appeared, for display and audit. */
  referenceRaw: string | null;
  /** Normalised reference — the deterministic match key. */
  referenceKey: string | null;
  /** State or country the work is in. */
  geography: string | null;
  /** Materials/systems the event is for. */
  products: string[];
  publishedDate: string | null;
  /** Bid/submission deadline. */
  closingDate: string | null;
  /** Any other dated milestone. */
  eventDate: string | null;
  valueText: string | null;
}

/**
 * Labels that precede a reference number rather than being part of it.
 *
 * Anchored to the start. An unanchored strip eats the same words WITHIN a
 * reference — "WBPHED/EE/MD/NIeT_09" contains "NIeT" — so the identical tender
 * normalised to two different keys depending on whether the source happened to
 * write "NIT No." in front of it.
 */
const REFERENCE_LABEL = /^\s*(?:e-?)?(?:nit|niet|nib|tender|bid|rfq|rfp|eoi|ref(?:erence)?|notice|advt|advertisement)\s*(?:no\.?|number|id)?\s*[:.\-]?\s*/i;

/**
 * Reduce a reference to a comparable key.
 *
 * "NIT No. WBPHED/EE/MD/NIeT_09 of 2025-2026" and
 * "wbphed / ee / md / niet-09 / 2025-26" are the same tender written by two
 * different aggregators. Case, spacing, separator style and the "of" before a
 * financial year all vary; the token sequence does not.
 *
 * Deliberately conservative: a two-year span is NOT collapsed to one year, so
 * "…/2025-2026" never matches "…/2024-2025". Getting that wrong would merge two
 * distinct annual tenders from the same division.
 */
export function normaliseReference(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;

  value = value.replace(REFERENCE_LABEL, "");
  // "09 of 2025-2026" -> "09/2025-2026"
  value = value.replace(/\s+of\s+/gi, "/");
  value = value.toUpperCase();
  // Any run of separators becomes a single slash; underscores are separators too.
  value = value.replace(/[\s_.,]+/g, "/").replace(/[/\\|]+/g, "/");
  // Keep only characters a reference is actually made of.
  value = value.replace(/[^A-Z0-9/-]/g, "");
  value = value.replace(/^\/+|\/+$/g, "");

  // A key with no digit is not a reference — it is a word someone capitalised.
  if (!/\d/.test(value)) return null;
  // Too short to identify anything: a bare "09" matches half the corpus.
  if (value.replace(/[^A-Z0-9]/g, "").length < 5) return null;
  return value;
}

/** Pull a reference number out of free page text, if one is stated. */
export function extractReference(text: string | null | undefined): string | null {
  const t = (text ?? "").slice(0, 4000);
  if (!t) return null;

  // A labelled reference is the only kind worth trusting from prose: unlabelled
  // alphanumeric soup on a tender page is as likely to be a PIN code or a
  // quantity as an identifier.
  //
  // The captured run allows no spaces except the "of 2025-2026" financial-year
  // idiom, so the match ends where the reference ends rather than running on
  // into the sentence around it.
  const labelled = t.match(
    /\b(?:e-?)?(?:NIT|NIeT|NIB|Tender|Bid|RFQ|RFP|EOI|Ref(?:erence)?|Notice)\s*(?:No\.?|Number|ID)?\s*[:.\-]?\s*([A-Za-z0-9][A-Za-z0-9/_.\-]{3,60}(?:\s+of\s+\d{4}[-/]\d{2,4})?)/i
  );
  if (labelled) {
    const key = normaliseReference(labelled[1]);
    if (key) return labelled[1].trim();
  }

  // "…/…/…/09 of 2025-2026" style: at least two slashes and a digit.
  const slashed = t.match(/\b([A-Z]{2,}[A-Za-z0-9]*(?:[/-][A-Za-z0-9_]+){2,}(?:\s+of\s+\d{4}-\d{2,4})?)/);
  if (slashed && normaliseReference(slashed[1])) return slashed[1].trim();

  return null;
}

export interface FingerprintSource {
  issuer?: string | null;
  title?: string | null;
  reference?: string | null;
  /** Free text to mine for a reference when one was not supplied. */
  text?: string | null;
  geography?: string | null;
  products?: string[];
  publishedDate?: string | null;
  closingDate?: string | null;
  eventDate?: string | null;
  valueText?: string | null;
}

export function buildFingerprint(source: FingerprintSource): OpportunityFingerprint {
  const referenceRaw = source.reference ?? extractReference(source.text ?? source.title);
  return {
    issuer: source.issuer?.trim() || null,
    title: source.title?.trim() || null,
    referenceRaw,
    referenceKey: normaliseReference(referenceRaw),
    geography: source.geography?.trim() || null,
    products: (source.products ?? []).filter(Boolean),
    publishedDate: source.publishedDate ?? null,
    closingDate: source.closingDate ?? null,
    eventDate: source.eventDate ?? null,
    valueText: source.valueText ?? null,
  };
}

/**
 * The opportunity key stored on the lead.
 *
 * A reference number when there is one — that is a true unique identifier. When
 * there is not, a composite of issuer, geography and the distinctive words of
 * the title, which is weaker but still separates "Malda water supply" from
 * "Purulia water supply" for the same department. Returns null rather than a
 * near-empty key: a key of "//" would merge every unidentified record into one.
 */
export function opportunityKeyFor(fp: OpportunityFingerprint): string | null {
  if (fp.referenceKey) return fp.referenceKey;
  if (!fp.issuer || !fp.title) return null;

  const titleTokens = fp.title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOP_WORDS.has(w))
    .slice(0, 6)
    .sort();
  if (titleTokens.length < 2) return null;

  return [fp.issuer.toLowerCase().replace(/[^a-z0-9]/g, ""), (fp.geography ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""), titleTokens.join("-")]
    .filter(Boolean)
    .join("|");
}

const STOP_WORDS = new Set([
  "tender", "tenders", "notice", "invitation", "supply", "work", "works", "contract",
  "project", "scheme", "department", "division", "sub", "district", "under", "with",
  "from", "this", "that", "and", "the", "for", "of",
]);

// -------------------------------------------------------------- comparison

export type AttributeVerdict = "MATCH" | "CONFLICT" | "UNKNOWN";

export interface AttributeComparison {
  field: string;
  verdict: AttributeVerdict;
  detail: string;
}

/** Same year, or dates within `toleranceDays`. Unknown on either side is not a
 *  conflict — absence of a date is not evidence of a different date. */
function compareDates(a: string | null, b: string | null, toleranceDays: number): AttributeVerdict {
  if (!a || !b) return "UNKNOWN";
  const da = Date.parse(a);
  const db = Date.parse(b);
  if (Number.isNaN(da) || Number.isNaN(db)) return "UNKNOWN";
  const days = Math.abs(da - db) / 86_400_000;
  return days <= toleranceDays ? "MATCH" : "CONFLICT";
}

/**
 * Names agree or they tell us nothing. They never conflict.
 *
 * Two records of ONE tender routinely name it differently — "Supply of uPVC
 * pressure pipes, Malda district water supply" against "Malda WSS Package 3" —
 * and name the buyer differently too: "WB PHED" against "Public Health
 * Engineering Department, Government of West Bengal". Treating low similarity
 * as a conflict would discard the correct official source, which is a worse
 * failure than leaving the lead unverified: the record silently loses evidence
 * it actually has. Reference numbers, locations and dates carry the conflicts.
 */
function compareNames(a: string | null, b: string | null, threshold: number): AttributeVerdict {
  if (!a || !b) return "UNKNOWN";
  return nameSimilarity(a, b) >= threshold ? "MATCH" : "UNKNOWN";
}

function compareProducts(a: string[], b: string[]): AttributeVerdict {
  if (!a.length || !b.length) return "UNKNOWN";
  const norm = (list: string[]) => new Set(list.map((p) => p.toLowerCase().replace(/[^a-z]/g, "")));
  const left = norm(a);
  const right = norm(b);
  for (const item of left) {
    for (const other of right) {
      if (item && other && (item.includes(other) || other.includes(item))) return "MATCH";
    }
  }
  return "UNKNOWN";
}

/**
 * Compare two fingerprints attribute by attribute.
 *
 * Every field reports MATCH, CONFLICT or UNKNOWN separately, because the caller
 * needs to distinguish "we could not tell" from "these disagree" — the first is
 * a reason to look further, the second is a reason to stop.
 */
export function compareFingerprints(a: OpportunityFingerprint, b: OpportunityFingerprint): AttributeComparison[] {
  const out: AttributeComparison[] = [];

  if (a.referenceKey && b.referenceKey) {
    const same = a.referenceKey === b.referenceKey;
    out.push({
      field: "reference",
      verdict: same ? "MATCH" : "CONFLICT",
      detail: same ? `Both cite ${a.referenceKey}` : `${a.referenceKey} vs ${b.referenceKey}`,
    });
  } else {
    out.push({ field: "reference", verdict: "UNKNOWN", detail: "No reference number on one or both sides" });
  }

  const issuer = compareNames(a.issuer, b.issuer, 0.6);
  out.push({
    field: "issuer",
    verdict: issuer,
    detail: issuer === "UNKNOWN" ? "Issuer not comparable" : `${a.issuer} vs ${b.issuer}`,
  });

  const title = compareNames(a.title, b.title, 0.55);
  out.push({ field: "title", verdict: title, detail: title === "UNKNOWN" ? "Titles not comparable" : `${a.title} vs ${b.title}` });

  const geo =
    a.geography && b.geography
      ? nameSimilarity(a.geography, b.geography) >= 0.8
        ? "MATCH"
        : "CONFLICT"
      : "UNKNOWN";
  out.push({
    field: "geography",
    verdict: geo as AttributeVerdict,
    detail: geo === "UNKNOWN" ? "Geography unknown on one side" : `${a.geography} vs ${b.geography}`,
  });

  // A month of slack: portals and aggregators routinely disagree on whether the
  // date shown is publication, correction or download date.
  const closing = compareDates(a.closingDate, b.closingDate, 31);
  out.push({ field: "closingDate", verdict: closing, detail: `${a.closingDate ?? "?"} vs ${b.closingDate ?? "?"}` });

  const published = compareDates(a.publishedDate, b.publishedDate, 45);
  out.push({ field: "publishedDate", verdict: published, detail: `${a.publishedDate ?? "?"} vs ${b.publishedDate ?? "?"}` });

  const products = compareProducts(a.products, b.products);
  out.push({ field: "product", verdict: products, detail: `${a.products.join("/") || "?"} vs ${b.products.join("/") || "?"}` });

  return out;
}
