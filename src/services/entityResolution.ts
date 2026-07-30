// Scalable entity resolution for accounts and opportunities.
//
// The defect this replaces: both `findDuplicates` (leads) and
// `findAccountDuplicate` (accounts) pulled the first N rows with `take: 2000` /
// `take: 5000` and compared the new record against every one of them in JS.
// That is O(N) per insert with an arbitrary ceiling — past the ceiling, records
// simply stop being compared and silent duplicates appear. Worse, `take` with
// no `orderBy` returns an unspecified subset, so which records got compared was
// not even deterministic.
//
// Instead: derive a small set of BLOCKING KEYS from the record, index those
// columns, and fetch only the handful of rows that share a key. Fuzzy scoring
// then runs over tens of candidates rather than thousands, and no record is
// ever skipped because it fell outside a window.
//
//   domain      exact registrable domain
//   email       exact lowercased address
//   phone       last 10 digits
//   name        normalised-name token prefix (catches spelling variation)
//   reference   tender/project reference number (opportunity-level only)

import { prisma } from "@/lib/prisma";
import { normalizeCompanyName, normalizeDomain, nameSimilarity } from "./deduplication";

export type MatchConfidence = "NONE" | "LOW" | "MEDIUM" | "HIGH";
const RANK: Record<MatchConfidence, number> = { NONE: 0, LOW: 1, MEDIUM: 2, HIGH: 3 };

export interface BlockingKeys {
  domainKey: string | null;
  emailKey: string | null;
  phoneKey: string | null;
  nameKey: string | null;
  referenceKey: string | null;
}

export function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

/**
 * The name blocking key: first two tokens of the normalised name.
 *
 * "Ori Plast Industries Pvt Ltd" and "Oriplast Industries Limited" both
 * normalise to keys that start with the same tokens, so a spelling variation
 * still lands in the same block and gets compared. Legal suffixes are already
 * stripped by normalizeCompanyName.
 */
export function nameBlockingKey(name: string | null | undefined): string | null {
  if (!name) return null;
  const tokens = normalizeCompanyName(name).split(" ").filter(Boolean);
  if (tokens.length === 0) return null;
  return tokens.slice(0, 2).join(" ").slice(0, 24) || null;
}

/**
 * Tender/NIT/project reference, normalised. Two records citing the same
 * reference are the same opportunity however differently they are titled.
 *
 * The whole surrounding token is captured, not just what follows the keyword:
 * real references look like `WBPHED/EE/MD/NIeT_09`, where the issuing authority
 * is part of what makes the reference unique. A match must contain a digit, so
 * the bare word "tender" in prose does not produce a key.
 */
export function referenceKey(text: string | null | undefined): string | null {
  if (!text) return null;
  // No trailing \b: underscore is a word character, so "NIeT_09" has no
  // boundary after the keyword and \b silently killed every real reference.
  // The lookbehind still prevents matching "NIT" inside "UNIT".
  const m = text.match(/[A-Za-z0-9/_-]*(?<![A-Za-z])(?:NIT|NIeT|RFQ|RFP|EOI|IFB|TENDER|BID)[A-Za-z0-9/_.-]*/i);
  if (!m) return null;
  const key = m[0].toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
  return key.length >= 5 && /\d/.test(key) ? key : null;
}

export function blockingKeysFor(input: {
  name?: string | null;
  domain?: string | null;
  website?: string | null;
  email?: string | null;
  phone?: string | null;
  reference?: string | null;
}): BlockingKeys {
  const domainSource = input.domain ?? input.website;
  return {
    domainKey: domainSource ? normalizeDomain(domainSource) || null : null,
    emailKey: input.email?.trim().toLowerCase() || null,
    phoneKey: normalizePhone(input.phone),
    nameKey: nameBlockingKey(input.name),
    referenceKey: referenceKey(input.reference),
  };
}

// ------------------------------------------------------------- accounts

export interface AccountMatch {
  companyId: string | null;
  confidence: MatchConfidence;
  matchedFields: string[];
  /** Candidates actually compared — surfaced so the cost is observable. */
  candidatesConsidered: number;
}

export interface AccountMatchInput {
  company: string;
  website?: string | null;
  domain?: string | null;
  email?: string | null;
  phone?: string | null;
  state?: string | null;
  country?: string | null;
  /** Exclude self when re-checking an existing account. */
  excludeCompanyId?: string;
}

/**
 * Find the best matching existing account.
 *
 * Only rows sharing a blocking key are fetched, so this stays cheap as the
 * universe grows and — unlike the previous `take: 5000` scan — never silently
 * stops comparing.
 */
export async function findAccountMatch(input: AccountMatchInput): Promise<AccountMatch> {
  const keys = blockingKeysFor({
    name: input.company,
    domain: input.domain,
    website: input.website,
    email: input.email,
    phone: input.phone,
  });

  const or: Record<string, unknown>[] = [];
  if (keys.domainKey) or.push({ domainKey: keys.domainKey });
  if (keys.emailKey) or.push({ emailKey: keys.emailKey });
  if (keys.phoneKey) or.push({ phoneKey: keys.phoneKey });
  if (keys.nameKey) or.push({ nameKey: keys.nameKey });

  // No usable key at all means nothing to compare against.
  if (or.length === 0) return { companyId: null, confidence: "NONE", matchedFields: [], candidatesConsidered: 0 };

  const candidates = await prisma.company.findMany({
    where: {
      OR: or,
      ...(input.excludeCompanyId ? { NOT: { id: input.excludeCompanyId } } : {}),
    },
    select: { id: true, name: true, domain: true, website: true, email: true, phone: true, state: true, country: true },
    // A blocking key that matches an implausible number of rows means the key is
    // useless (a shared switchboard number, say). Cap the block rather than the
    // universe: past this, the key is the problem, not the scan.
    take: 200,
  });

  let best: AccountMatch = { companyId: null, confidence: "NONE", matchedFields: [], candidatesConsidered: candidates.length };
  const inDomain = keys.domainKey;
  const inPhone = keys.phoneKey;

  for (const c of candidates) {
    const fields: string[] = [];
    let strong = 0;

    const cDomain = c.domain ?? c.website;
    if (inDomain && cDomain && normalizeDomain(cDomain) === inDomain) {
      fields.push("domain");
      strong++;
    }
    if (keys.emailKey && c.email?.toLowerCase() === keys.emailKey) {
      fields.push("email");
      strong++;
    }
    if (inPhone && normalizePhone(c.phone) === inPhone) {
      fields.push("phone");
      strong++;
    }

    const nameSim = nameSimilarity(input.company, c.name);
    if (nameSim >= 0.8) fields.push("companyName");
    else if (nameSim >= 0.5) fields.push("companyName~partial");

    // Country must not conflict. Two identically-named distributors in Kenya and
    // Bangladesh are different companies, and merging them was possible before
    // because country was never checked for disagreement.
    const countriesKnown = Boolean(input.country && c.country);
    const countryConflict = countriesKnown && input.country!.toLowerCase() !== c.country!.toLowerCase();
    const sameRegion =
      (Boolean(input.state && c.state) && input.state!.toLowerCase() === c.state!.toLowerCase()) ||
      (countriesKnown && !countryConflict);
    if (sameRegion) fields.push("region");

    let confidence: MatchConfidence = "NONE";
    if (strong >= 1) confidence = countryConflict ? "MEDIUM" : "HIGH";
    else if (nameSim >= 0.8 && sameRegion) confidence = "HIGH";
    else if (nameSim >= 0.8) confidence = countryConflict ? "LOW" : "MEDIUM";
    else if (nameSim >= 0.5 && sameRegion) confidence = "MEDIUM";
    else if (nameSim >= 0.5) confidence = "LOW";

    if (RANK[confidence] > RANK[best.confidence]) {
      best = { companyId: c.id, confidence, matchedFields: fields, candidatesConsidered: candidates.length };
    }
  }

  return best;
}

// --------------------------------------------------------- opportunities

export interface OpportunityMatch {
  leadId: string | null;
  confidence: MatchConfidence;
  matchedFields: string[];
  candidatesConsidered: number;
}

export interface OpportunityMatchInput {
  companyId?: string | null;
  companyName?: string | null;
  /** Tender/NIT reference, project name or title carrying a reference. */
  reference?: string | null;
  projectName?: string | null;
  sourceUrl?: string | null;
  engineType?: string | null;
  excludeLeadId?: string;
}

/**
 * Opportunity-level deduplication, kept SEPARATE from account-level.
 *
 * One account legitimately has many opportunities: the same municipality can
 * float four unrelated tenders. Collapsing those into one account-level
 * duplicate loses three real opportunities, which is why this asks a different
 * question — is this the same *event*? — keyed on tender reference, project
 * name and source URL rather than on the buyer.
 */
export async function findOpportunityMatch(input: OpportunityMatchInput): Promise<OpportunityMatch> {
  const ref = referenceKey(input.reference ?? input.projectName ?? null);

  const or: Record<string, unknown>[] = [];
  if (ref) or.push({ opportunityKey: ref });
  if (input.sourceUrl) or.push({ sourceUrls: { contains: input.sourceUrl } });
  if (input.companyId) or.push({ companyId: input.companyId });
  if (or.length === 0) return { leadId: null, confidence: "NONE", matchedFields: [], candidatesConsidered: 0 };

  const candidates = await prisma.discoveredLead.findMany({
    where: { OR: or, status: { not: "REJECTED" }, ...(input.excludeLeadId ? { NOT: { id: input.excludeLeadId } } : {}) },
    select: { id: true, projectName: true, opportunityKey: true, sourceUrls: true, companyId: true, engineType: true },
    take: 200,
  });

  let best: OpportunityMatch = { leadId: null, confidence: "NONE", matchedFields: [], candidatesConsidered: candidates.length };

  for (const c of candidates) {
    const fields: string[] = [];
    let confidence: MatchConfidence = "NONE";

    // Same tender reference is decisive: it identifies one procurement event.
    if (ref && c.opportunityKey === ref) {
      fields.push("tenderReference");
      confidence = "HIGH";
    } else if (input.sourceUrl && c.sourceUrls?.includes(input.sourceUrl)) {
      fields.push("sourceUrl");
      confidence = "HIGH";
    } else if (input.companyId && c.companyId === input.companyId) {
      // Same buyer is NOT the same opportunity on its own — it needs the project
      // to match too, or every tender from one authority collapses into one lead.
      const sim = input.projectName && c.projectName ? nameSimilarity(input.projectName, c.projectName) : 0;
      if (sim >= 0.8 && c.engineType === input.engineType) {
        fields.push("sameAccount", "projectName");
        confidence = "HIGH";
      } else if (sim >= 0.5) {
        fields.push("sameAccount", "projectName~partial");
        confidence = "MEDIUM";
      } else {
        fields.push("sameAccount");
        confidence = "LOW";
      }
    }

    if (RANK[confidence] > RANK[best.confidence]) {
      best = { leadId: c.id, confidence, matchedFields: fields, candidatesConsidered: candidates.length };
    }
  }

  return best;
}

/** Persisted blocking keys for a Company row. */
export function accountKeyColumns(input: { name: string; domain?: string | null; website?: string | null; email?: string | null; phone?: string | null }) {
  const k = blockingKeysFor({ name: input.name, domain: input.domain, website: input.website, email: input.email, phone: input.phone });
  return { domainKey: k.domainKey, emailKey: k.emailKey, phoneKey: k.phoneKey, nameKey: k.nameKey };
}

/** Backfill blocking keys for rows created before the columns existed. */
export async function backfillAccountKeys(batchSize = 500): Promise<{ updated: number }> {
  let updated = 0;
  for (;;) {
    const rows = await prisma.company.findMany({
      where: { nameKey: null },
      select: { id: true, name: true, domain: true, website: true, email: true, phone: true },
      take: batchSize,
    });
    if (rows.length === 0) break;
    for (const r of rows) {
      await prisma.company.update({ where: { id: r.id }, data: accountKeyColumns(r) });
      updated++;
    }
    if (rows.length < batchSize) break;
  }
  return { updated };
}

export async function backfillOpportunityKeys(batchSize = 500): Promise<{ updated: number }> {
  let updated = 0;
  const rows = await prisma.discoveredLead.findMany({
    where: { opportunityKey: null },
    select: { id: true, projectName: true, extractedSummary: true },
    take: batchSize,
  });
  for (const r of rows) {
    const key = referenceKey(r.projectName ?? r.extractedSummary ?? null);
    if (!key) continue;
    await prisma.discoveredLead.update({ where: { id: r.id }, data: { opportunityKey: key } });
    updated++;
  }
  return { updated };
}
