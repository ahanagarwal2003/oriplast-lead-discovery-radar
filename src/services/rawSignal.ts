// The one shape every discovery path reduces to.
//
// Eight paths currently produce candidates — Tavily search, page extraction,
// tender feeds and imports, directory uploads, web-collector files, trade-fair
// files, referral entries and paid enrichment — and each invented its own row
// shape. So "how did we come by this, and what is it allowed to prove?" had
// eight partial answers, and the two questions that matter most across all of
// them had none:
//
//   * Was this obtained by live automation, or by a human exporting a file?
//     The audit is blunt that a manual import must not be presented as a live
//     integration. `acquisition` records which it was, per signal.
//
//   * What can this source establish? A directory can name a company; it cannot
//     establish that the company is buying. That is the source-role capability
//     table, applied at the point of ingestion rather than left to whichever
//     signal type an extractor happened to assign.
//
// This is a NORMALISATION contract, not a replacement schema. Each path keeps
// its own model — RawSearchResult, TenderNotice, DirectoryRecord and the rest
// stay exactly as they are — and gains an adapter that expresses a row in this
// shape. Nothing is migrated, and the comparison, provenance and cost questions
// get one answer instead of eight.

import { assessSource, canProveIntentAlone, isAccountUniverseRole, SOURCE_ROLE_CAPABILITY, type AccountSourceType, type SourceRole } from "@/lib/constants";
import { isEngineOfficialDomain } from "@/lib/signalPacks";
import { contentHashFor, normaliseDate } from "./evidenceMapper";
import type { DateCertainty } from "./leadScoring";

/**
 * How a signal was obtained. The distinction the audit insists on: a CSV a human
 * exported from a portal is not a live integration, however similar the row
 * looks once ingested.
 */
export const ACQUISITION_METHODS = [
  "LIVE_API", // a provider API this system called
  "LIVE_CRAWL", // a public page this system fetched
  "IMPORTED", // a file a human exported and uploaded
  "MANUAL_ENTRY", // typed in by a person
  "ENRICHMENT", // a paid contact provider, after human approval
] as const;
export type AcquisitionMethod = (typeof ACQUISITION_METHODS)[number];

export const ACQUISITION_METHOD_LABELS: Record<AcquisitionMethod, string> = {
  LIVE_API: "Live API call",
  LIVE_CRAWL: "Live page fetch",
  IMPORTED: "Human-exported file",
  MANUAL_ENTRY: "Manual entry",
  ENRICHMENT: "Paid enrichment (approved)",
};

/** What a signal is permitted to be used for, carried with the signal itself. */
export interface CompliancePosture {
  /** Was the underlying source publicly accessible without authentication? */
  publicSource: boolean;
  /** Set when a human accepted the platform's terms for this path. */
  termsReviewed: boolean;
  /** PUBLIC | CONSENTED | LEGITIMATE_INTEREST | UNKNOWN | OPTED_OUT */
  consentStatus: string;
  /** True when outreach is blocked regardless of score. */
  suppressed: boolean;
  /** Why this path is permitted, in one line, for the governance report. */
  basis: string;
}

/**
 * A candidate from any path, normalised.
 *
 * Deliberately flat and free of Prisma types: adapters build it from rows, and
 * consumers (dedup, cost attribution, provenance reporting) read it without
 * knowing which of the eight paths produced it.
 */
export interface RawSignal {
  // ---- provenance
  /** Which connector or import produced this. */
  platform: string;
  /** The account-source family it belongs to, for existing reports. */
  sourceType: AccountSourceType;
  acquisition: AcquisitionMethod;
  compliance: CompliancePosture;
  /** The provider's own id for this result, where it has one. */
  providerResultId: string | null;

  // ---- retrieval context
  campaignId: string | null;
  runId: string | null;
  /** The query that surfaced it, when it came from a search. */
  query: string | null;
  /** ISO date this system obtained it. Never evidence of the event's currency. */
  retrievedAt: string;

  // ---- the thing itself
  url: string | null;
  canonicalUrl: string | null;
  title: string;
  snippet: string | null;
  /** The organisation named, when one was resolved. */
  entityName: string | null;

  // ---- dating, kept separate on purpose
  publishedDate: string | null;
  publishedCertainty: DateCertainty;
  /** When the described event happens or closes. */
  eventDate: string | null;
  eventCertainty: DateCertainty;

  // ---- geography, kept separate on purpose
  country: string | null;
  state: string | null;
  city: string | null;

  // ---- what it claims
  products: string[];
  /** The evidence type this source family can support, not what it asserts. */
  expectedEvidence: "OPPORTUNITY" | "CORROBORATION" | "ACCOUNT_UNIVERSE" | "CONTACT_ROUTE";

  // ---- grading
  sourceRole: SourceRole;
  sourceTier: 1 | 2 | 3 | 4;
  contentHash: string;
  syndicationGroup: string | null;

  // ---- accounting
  /** Provider credits this signal cost to obtain. Zero for imports. */
  creditCost: number;
  extractionStatus: "NOT_ATTEMPTED" | "EXTRACTED" | "FAILED";
}

/**
 * What this source family may be used for.
 *
 * Derived from the source role rather than declared by the caller, so a path
 * cannot claim more than its sources can support. An adapter that wants to say
 * "this directory row proves a purchase" has no way to express it.
 */
export function expectedEvidenceFor(role: SourceRole, acquisition: AcquisitionMethod): RawSignal["expectedEvidence"] {
  if (acquisition === "ENRICHMENT") return "CONTACT_ROUTE";
  if (canProveIntentAlone(role)) return "OPPORTUNITY";
  if (isAccountUniverseRole(role)) return "ACCOUNT_UNIVERSE";
  return "CORROBORATION";
}

/** The fields every adapter must supply; the rest are derived. */
export interface RawSignalInput {
  platform: string;
  sourceType: AccountSourceType;
  acquisition: AcquisitionMethod;
  compliance: CompliancePosture;
  title: string;
  url?: string | null;
  canonicalUrl?: string | null;
  snippet?: string | null;
  entityName?: string | null;
  providerResultId?: string | null;
  campaignId?: string | null;
  runId?: string | null;
  query?: string | null;
  retrievedAt: string;
  publishedDate?: string | null;
  eventDate?: string | null;
  country?: string | null;
  state?: string | null;
  city?: string | null;
  products?: string[];
  /** Engine context, so an engine's own publishers are graded correctly. */
  engineType?: string | null;
  /** Overrides the URL-derived role — a tender export carries its authority in
   *  its reference number, not its host. */
  sourceRole?: SourceRole;
  sourceTier?: 1 | 2 | 3 | 4;
  syndicationGroup?: string | null;
  creditCost?: number;
  extractionStatus?: RawSignal["extractionStatus"];
}

/**
 * Build a normalised signal.
 *
 * Grading is derived here rather than trusted from the caller: the source's
 * nature decides what it can prove, and an engine's own publisher is official
 * even when the generic host patterns miss it.
 */
export function toRawSignal(input: RawSignalInput): RawSignal {
  const assessed = assessSource(input.url);
  const engineOfficial = input.engineType ? isEngineOfficialDomain(input.engineType, input.url) : false;

  const sourceRole: SourceRole = input.sourceRole ?? (engineOfficial && assessed.role === "UNKNOWN" ? "OFFICIAL" : assessed.role);
  const sourceTier = input.sourceTier ?? ((engineOfficial && assessed.tier > 1 ? 1 : assessed.tier) as 1 | 2 | 3 | 4);

  const published = normaliseDate(input.publishedDate);
  const event = normaliseDate(input.eventDate);
  const canonicalUrl = input.canonicalUrl ?? input.url ?? null;

  return {
    platform: input.platform,
    sourceType: input.sourceType,
    acquisition: input.acquisition,
    compliance: input.compliance,
    providerResultId: input.providerResultId ?? null,

    campaignId: input.campaignId ?? null,
    runId: input.runId ?? null,
    query: input.query ?? null,
    retrievedAt: input.retrievedAt,

    url: input.url ?? null,
    canonicalUrl,
    title: input.title,
    snippet: input.snippet ?? null,
    entityName: input.entityName ?? null,

    publishedDate: published.date,
    publishedCertainty: published.certainty,
    eventDate: event.date,
    eventCertainty: event.certainty,

    country: input.country ?? null,
    state: input.state ?? null,
    city: input.city ?? null,

    products: input.products ?? [],
    expectedEvidence: expectedEvidenceFor(sourceRole, input.acquisition),

    sourceRole,
    sourceTier,
    contentHash: contentHashFor({ signalType: input.platform, claimText: input.snippet, title: input.title, canonicalUrl }),
    syndicationGroup: input.syndicationGroup ?? null,

    creditCost: input.creditCost ?? 0,
    extractionStatus: input.extractionStatus ?? "NOT_ATTEMPTED",
  };
}

// --------------------------------------------------------------- posture

/** Public web pages this system fetched itself. */
export const PUBLIC_WEB: CompliancePosture = {
  publicSource: true,
  termsReviewed: false,
  consentStatus: "PUBLIC",
  suppressed: false,
  basis: "Publicly accessible page retrieved without authentication.",
};

/** Government portals and open-data APIs. */
export const PUBLIC_OFFICIAL: CompliancePosture = {
  publicSource: true,
  termsReviewed: true,
  consentStatus: "PUBLIC",
  suppressed: false,
  basis: "Official publication intended for public bidding.",
};

/** A file a human exported from a platform and uploaded here. */
export const HUMAN_EXPORT: CompliancePosture = {
  publicSource: false,
  termsReviewed: true,
  consentStatus: "LEGITIMATE_INTEREST",
  suppressed: false,
  basis: "Exported by an authorised user from a platform they hold an account with. Not automated retrieval.",
};

/** Paid contact enrichment, only after explicit human approval. */
export const APPROVED_ENRICHMENT: CompliancePosture = {
  publicSource: false,
  termsReviewed: true,
  consentStatus: "LEGITIMATE_INTEREST",
  suppressed: false,
  basis: "Paid provider called after explicit human approval of the spend.",
};

// ---------------------------------------------------------------- registry

export interface DiscoveryPath {
  platform: string;
  label: string;
  sourceType: AccountSourceType;
  acquisition: AcquisitionMethod;
  compliance: CompliancePosture;
  /** The strongest thing signals from this path can support. */
  strongestEvidence: RawSignal["expectedEvidence"];
  /** What the path is, in the terms a reviewer would use. */
  note: string;
}

/**
 * Every path that can put a candidate into this system.
 *
 * Declarative so the governance page can state, without querying anything, how
 * each path obtains data and what that data is permitted to prove. The audit's
 * requirement that a manual import never be presented as live automation is
 * only checkable if the claim is written down somewhere; this is where.
 */
export const DISCOVERY_PATHS: DiscoveryPath[] = [
  {
    platform: "TAVILY",
    label: "Tavily web search",
    sourceType: "WEB_SEARCH",
    acquisition: "LIVE_API",
    compliance: PUBLIC_WEB,
    strongestEvidence: "OPPORTUNITY",
    note: "Live search API. What it returns is graded by host: an official portal can carry an opportunity, an aggregator cannot.",
  },
  {
    platform: "FIRECRAWL",
    label: "Page extraction",
    sourceType: "WEB_SEARCH",
    acquisition: "LIVE_CRAWL",
    compliance: PUBLIC_WEB,
    strongestEvidence: "OPPORTUNITY",
    note: "Fetches a public page this system already found. PDFs bypass it and are parsed directly.",
  },
  {
    platform: "TENDER_PORTAL",
    label: "Official tender feeds and portal exports",
    sourceType: "WEB_SEARCH",
    acquisition: "IMPORTED",
    compliance: PUBLIC_OFFICIAL,
    strongestEvidence: "OPPORTUNITY",
    note: "data.gov.in is a live API but publishes no tender notices; CPPP and the state NIC portals publish HTML only, so those are human exports rather than integrations.",
  },
  {
    platform: "DIRECTORY_IMPORT",
    label: "Directory and prospecting exports",
    sourceType: "DIRECTORY",
    acquisition: "IMPORTED",
    compliance: HUMAN_EXPORT,
    strongestEvidence: "ACCOUNT_UNIVERSE",
    note: "LinkedIn Sales Navigator, UpLead and similar. Exported by an authorised user; never retrieved automatically. Names organisations, never proves a purchase.",
  },
  {
    platform: "WEB_COLLECTOR",
    label: "Scrapy / ParseHub output",
    sourceType: "COLLECTOR",
    acquisition: "IMPORTED",
    compliance: HUMAN_EXPORT,
    strongestEvidence: "ACCOUNT_UNIVERSE",
    note: "The crawl runs outside this system; only its output is uploaded. Held and unusable when the source's robots policy disallows retrieval.",
  },
  {
    platform: "EVENT_IMPORT",
    label: "Trade-fair and event lists",
    sourceType: "EVENT",
    acquisition: "IMPORTED",
    compliance: HUMAN_EXPORT,
    strongestEvidence: "ACCOUNT_UNIVERSE",
    note: "Exhibitor and visitor lists. Visitor sources require recorded consent before any follow-up.",
  },
  {
    platform: "CLAY",
    label: "Clay contact enrichment",
    sourceType: "MANUAL",
    acquisition: "ENRICHMENT",
    compliance: APPROVED_ENRICHMENT,
    strongestEvidence: "CONTACT_ROUTE",
    note: "Paid, and only after a human approves the spend. A contact is a route to a buyer, never evidence that one is buying.",
  },
  {
    platform: "APOLLO",
    label: "Apollo contact enrichment",
    sourceType: "MANUAL",
    acquisition: "ENRICHMENT",
    compliance: APPROVED_ENRICHMENT,
    strongestEvidence: "CONTACT_ROUTE",
    note: "As Clay: paid, human-approved, route only.",
  },
];

// -------------------------------------------------------------- adapters
//
// One per existing path. Each maps a row this repository already stores; none
// changes what is stored.

export function fromTavilyResult(
  r: { title: string; url: string; content?: string | null },
  ctx: { campaignId: string; runId: string; query: string; retrievedAt: string; engineType?: string | null }
): RawSignal {
  return toRawSignal({
    platform: "TAVILY",
    sourceType: "WEB_SEARCH",
    acquisition: "LIVE_API",
    compliance: PUBLIC_WEB,
    title: r.title,
    url: r.url,
    snippet: r.content ?? null,
    query: ctx.query,
    campaignId: ctx.campaignId,
    runId: ctx.runId,
    retrievedAt: ctx.retrievedAt,
    engineType: ctx.engineType,
    creditCost: 2, // advanced search depth
  });
}

export function fromTenderNotice(
  n: {
    title: string;
    url: string | null;
    authority: string | null;
    description: string | null;
    closingDate: string | null;
    publishedDate: string | null;
    referenceKey: string;
    state: string | null;
    country: string;
    productMatch: string | null;
    engineType: string | null;
    acquisition: string;
  },
  ctx: { retrievedAt: string }
): RawSignal {
  const products: string[] = n.productMatch ? JSON.parse(n.productMatch) : [];
  // A tender export carries its authority in its reference number, so it is an
  // official source even when the row has no URL to grade.
  return toRawSignal({
    platform: "TENDER_PORTAL",
    sourceType: "WEB_SEARCH",
    acquisition: n.acquisition === "LIVE_API" ? "LIVE_API" : "IMPORTED",
    compliance: PUBLIC_OFFICIAL,
    title: n.title,
    url: n.url,
    snippet: n.description,
    entityName: n.authority,
    providerResultId: n.referenceKey,
    publishedDate: n.publishedDate,
    eventDate: n.closingDate,
    state: n.state,
    country: n.country,
    products,
    engineType: n.engineType,
    sourceRole: "OFFICIAL",
    sourceTier: n.url ? 1 : 2,
    // Mirrors of one notice across portals are one origin.
    syndicationGroup: `event:${n.referenceKey}`,
    retrievedAt: ctx.retrievedAt,
  });
}

export function fromDirectoryRecord(
  r: { company: string; website: string | null; country: string | null; state: string | null; city: string | null; productsServices: string | null; sourceRecordId: string | null; creditConsumed: number },
  ctx: { platform: string; retrievedAt: string }
): RawSignal {
  return toRawSignal({
    platform: ctx.platform,
    sourceType: "DIRECTORY",
    acquisition: "IMPORTED",
    compliance: HUMAN_EXPORT,
    title: r.company,
    url: r.website,
    entityName: r.company,
    providerResultId: r.sourceRecordId,
    country: r.country,
    state: r.state,
    city: r.city,
    products: r.productsServices ? [r.productsServices] : [],
    // A directory row names an organisation. It cannot establish a purchase,
    // and the role is what enforces that downstream.
    sourceRole: "DIRECTORY",
    creditCost: r.creditConsumed,
    retrievedAt: ctx.retrievedAt,
  });
}

export function fromCollectorRecord(
  r: { company: string | null; title: string | null; snippet: string | null; sourceUrl: string | null; geography: string | null; retrievedAt: Date | null },
  ctx: { platform: string; retrievedAt: string; robotsAllowed: boolean; termsReviewed: boolean }
): RawSignal {
  return toRawSignal({
    platform: ctx.platform,
    sourceType: "COLLECTOR",
    acquisition: "IMPORTED", // Scrapy/ParseHub run externally; output is uploaded
    compliance: {
      publicSource: ctx.robotsAllowed,
      termsReviewed: ctx.termsReviewed,
      consentStatus: ctx.robotsAllowed ? "PUBLIC" : "UNKNOWN",
      suppressed: !ctx.robotsAllowed,
      basis: ctx.robotsAllowed
        ? "Collector output from a source whose robots policy permits retrieval; the crawl itself runs outside this system."
        : "Robots policy does not permit retrieval — signal is held and must not be acted on.",
    },
    title: r.title ?? r.company ?? "(untitled)",
    url: r.sourceUrl,
    snippet: r.snippet,
    entityName: r.company,
    state: r.geography,
    retrievedAt: r.retrievedAt ? r.retrievedAt.toISOString().slice(0, 10) : ctx.retrievedAt,
  });
}

export function fromEnrichmentContact(
  c: { name: string; email: string | null; companyName: string | null },
  ctx: { platform: string; retrievedAt: string; creditCost: number }
): RawSignal {
  return toRawSignal({
    platform: ctx.platform,
    sourceType: "MANUAL",
    acquisition: "ENRICHMENT",
    compliance: APPROVED_ENRICHMENT,
    title: `${c.name}${c.companyName ? ` — ${c.companyName}` : ""}`,
    entityName: c.companyName,
    // A contact is a route to a buyer, never proof that one is buying. The
    // expectedEvidence derivation enforces it; this comment records why.
    sourceRole: "UNKNOWN",
    creditCost: ctx.creditCost,
    retrievedAt: ctx.retrievedAt,
  });
}

// ------------------------------------------------------------ validation

export interface SignalComplianceIssue {
  severity: "BLOCK" | "WARN";
  message: string;
}

/**
 * Check a signal against what its own provenance permits.
 *
 * The audit's prohibitions, made checkable: a suppressed source must not be
 * acted on, a manual import must not claim to be live automation, and no path
 * may present a contact record as buying intent.
 */
export function checkSignalCompliance(signal: RawSignal): SignalComplianceIssue[] {
  const issues: SignalComplianceIssue[] = [];

  if (signal.compliance.suppressed) {
    issues.push({ severity: "BLOCK", message: `${signal.platform}: source is suppressed — held for audit, must not be acted on.` });
  }
  if (signal.compliance.consentStatus === "OPTED_OUT") {
    issues.push({ severity: "BLOCK", message: `${signal.platform}: the subject has opted out.` });
  }
  if (signal.acquisition === "IMPORTED" && signal.compliance.publicSource && !signal.compliance.termsReviewed) {
    issues.push({ severity: "WARN", message: `${signal.platform}: imported without a recorded terms review.` });
  }
  if (signal.acquisition === "ENRICHMENT" && signal.expectedEvidence !== "CONTACT_ROUTE") {
    issues.push({
      severity: "BLOCK",
      message: `${signal.platform}: enrichment output claims ${signal.expectedEvidence}. A contact record is a route to a buyer, never evidence that one is buying.`,
    });
  }
  if (signal.expectedEvidence === "OPPORTUNITY" && !canProveIntentAlone(signal.sourceRole)) {
    issues.push({
      severity: "BLOCK",
      message: `${signal.platform}: claims opportunity evidence from a ${signal.sourceRole} source, which ${SOURCE_ROLE_CAPABILITY[signal.sourceRole].use.toLowerCase()}.`,
    });
  }
  return issues;
}
