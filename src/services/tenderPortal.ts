// Tender-portal sources.
//
// Until now every "tender" in the system arrived as a web search result — a news
// article or an aggregator listing that happened to mention one. That is why
// aggregator category pages kept surfacing as opportunities and why almost
// nothing cleared the Tier-A evidence gate: only ~9% of discovered results
// carried an official domain, and none carried a checkable deadline.
//
// A tender notice is different in kind from a search hit. It already has an
// issuing authority, a reference number and a hard closing date, so it can
// satisfy the freshness and credible-evidence gates on its own.
//
// WHAT IS ACTUALLY AVAILABLE (checked, not assumed):
//
//   data.gov.in      LIVE_API   Official Open Government Data platform. Real
//                               REST API, verified response envelope. Needs a
//                               free API key. This is the only sanctioned
//                               programmatic route into Indian government
//                               procurement data.
//   CPPP / eProcure  IMPORTED   eprocure.gov.in publishes tenders as HTML only
//                               — no RSS, no XML, no CSV export, confirmed by
//                               fetching the portal. Scraping it would be
//                               fragile and against its terms, so this adapter
//                               takes the CSV/XML a user exports from the portal
//                               or its MIS reports. It is labelled IMPORTED and
//                               must never be described as a live integration.
//   State NIC portals IMPORTED  wbtenders / odishatenders etc. are NIC eProc
//                               instances with the same HTML-only limitation.
//
// Adding a source means adding an entry to TENDER_SOURCES and a fetch/parse
// function; the normalisation, relevance filtering and promotion path are shared.

import { prisma } from "@/lib/prisma";
import { signalPack } from "@/lib/signalPacks";
import { referenceKey } from "./entityResolution";
import { logConnectorCall } from "./connectorBase";
import { LEAD_ENGINE_TYPES, type LeadEngineType } from "@/lib/constants";

// ------------------------------------------------------------- capabilities

export const ACQUISITION_MODES = ["LIVE_API", "CRAWLED", "IMPORTED", "MANUAL_REVIEW", "NOT_CONFIGURED"] as const;
export type AcquisitionMode = (typeof ACQUISITION_MODES)[number];

export interface TenderSourceDef {
  key: string;
  label: string;
  acquisition: AcquisitionMode;
  /** Plain description of what this source can and cannot do. */
  note: string;
  /** Env var that enables it, when it needs one. */
  envVar?: string;
  homepage: string;
}

export const TENDER_SOURCES: TenderSourceDef[] = [
  {
    key: "DATA_GOV_IN",
    label: "data.gov.in — Open Government Data",
    acquisition: "LIVE_API",
    // Checked against the live catalog on 2026-07-29 with a valid key, because
    // the earlier wording ("coverage depends on which datasets the ministry
    // keeps current") read as though live tenders were merely patchy. They are
    // not there at all. Of 285,830 resources: "tender" returns six Tender
    // COCONUT price series, "NIT" returns National Institutes of Technology
    // faculty, "bid" returns census data for Bid district, and the 242
    // "procurement" datasets are closed-year statistics — Assam Public
    // Procurement Data 2017-18, coarsegrain procurement, defence procurement
    // share. None carries a reference number or a closing date, so none can
    // clear GATE_CURRENT_TRIGGER or GATE_FRESHNESS.
    //
    // data.gov.in is a STATISTICS portal. Live NITs are published by CPPP and
    // the state NIC instances below, which is why those are the productive
    // sources despite being manual imports. Keep this adapter for the market,
    // price and infrastructure datasets it genuinely serves.
    note: "Official REST API, and the key works — but the catalog carries statistical datasets, not live tender notices. Verified 2026-07-29: no procurement dataset here has a tender reference or closing date. For live NITs use the CPPP or state NIC import below.",
    envVar: "DATA_GOV_IN_API_KEY",
    homepage: "https://data.gov.in",
  },
  {
    key: "CPPP_IMPORT",
    label: "CPPP / eProcure (import)",
    acquisition: "IMPORTED",
    note: "eprocure.gov.in publishes tenders as HTML only — no feed, no export API. Paste or upload a CSV/XML exported from the portal. Not a live integration.",
    homepage: "https://eprocure.gov.in/epublish/app",
  },
  {
    key: "STATE_NIC_IMPORT",
    label: "State NIC eProcurement (import)",
    acquisition: "IMPORTED",
    note: "wbtenders.gov.in, odishatenders.gov.in and peers are NIC eProcurement instances with the same HTML-only limitation. Import their exports here.",
    homepage: "https://eprocure.gov.in",
  },
];

export function tenderSource(key: string): TenderSourceDef | undefined {
  return TENDER_SOURCES.find((s) => s.key === key);
}

/** Resolve a source's effective mode: a LIVE_API with no key is NOT_CONFIGURED. */
export function effectiveAcquisition(source: TenderSourceDef): AcquisitionMode {
  if (source.acquisition === "LIVE_API" && source.envVar && !process.env[source.envVar]) return "NOT_CONFIGURED";
  return source.acquisition;
}

// --------------------------------------------------------------- normalising

export interface TenderNoticeInput {
  referenceRaw?: string | null;
  title: string;
  authority?: string | null;
  url?: string | null;
  description?: string | null;
  closingDate?: string | null;
  publishedDate?: string | null;
  valueText?: string | null;
  emdText?: string | null;
  state?: string | null;
  country?: string | null;
  raw?: unknown;
}

/** Accept the date formats these portals actually emit. */
export function normaliseTenderDate(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;

  const iso = v.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  // dd-mm-yyyy / dd/mm/yyyy — the NIC portals' default, day first.
  const dmy = v.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/);
  if (dmy) {
    const [, d, m, y] = dmy;
    const day = Number(d);
    const month = Number(m);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const dMonY = v.match(/\b(\d{1,2})[-\s]([A-Za-z]{3,})[-\s](\d{4})\b/);
  if (dMonY) {
    const m = months.indexOf(dMonY[2].slice(0, 3).toLowerCase());
    if (m >= 0) return `${dMonY[3]}-${String(m + 1).padStart(2, "0")}-${dMonY[1].padStart(2, "0")}`;
  }
  return null;
}

/** A stable key for a tender, so re-syncing updates instead of duplicating. */
export function tenderReferenceKey(input: TenderNoticeInput): string {
  const fromRef = referenceKey(input.referenceRaw ?? null);
  if (fromRef) return fromRef;
  const fromTitle = referenceKey(input.title);
  if (fromTitle) return fromTitle;
  // No reference number anywhere: fall back to a deterministic digest of the
  // fields that identify the notice, so the same tender still collapses.
  const basis = `${input.authority ?? ""}|${input.title}|${input.closingDate ?? ""}`.toLowerCase().replace(/\s+/g, " ").trim();
  let hash = 0;
  for (let i = 0; i < basis.length; i++) hash = (hash * 31 + basis.charCodeAt(i)) | 0;
  return `T${Math.abs(hash).toString(36).toUpperCase()}`;
}

// ---------------------------------------------------------------- relevance

export interface RelevanceVerdict {
  relevant: boolean;
  engineType: LeadEngineType | null;
  productMatch: string[];
  note: string;
}

/**
 * Is this tender something Ori-Plast could actually supply?
 *
 * Government portals carry every category of procurement — road works, IT
 * hardware, catering. Matching is done against the engine signal packs so the
 * vocabulary stays in one place, and a tender that merely says "construction"
 * without naming a pipe or drainage scope is rejected: the whole point of the
 * scoring rebuild is that generic project language is not product evidence.
 */
export function assessTenderRelevance(input: TenderNoticeInput): RelevanceVerdict {
  const text = `${input.title} ${input.description ?? ""}`.toLowerCase();

  let best: { engine: LeadEngineType; hits: string[] } | null = null;
  for (const engine of LEAD_ENGINE_TYPES) {
    const pack = signalPack(engine);
    const hits = [...pack.productAliases, ...pack.internationalTerms].filter((a) => text.includes(a.toLowerCase()));
    if (hits.length && (!best || hits.length > best.hits.length)) best = { engine, hits };
  }

  if (best) {
    return {
      relevant: true,
      engineType: best.engine,
      productMatch: [...new Set(best.hits)].slice(0, 6),
      note: `Names ${best.hits.slice(0, 3).join(", ")} — matched to ${best.engine}.`,
    };
  }

  // Secondary pass: application language that reliably implies piping scope.
  const applicationTerms = [
    "water supply", "pipeline", "rising main", "pumping main", "drainage", "sewerage",
    "plumbing", "sanitary", "borewell", "irrigation", "water tank", "overhead tank",
  ];
  const appHits = applicationTerms.filter((t) => text.includes(t));
  if (appHits.length) {
    return {
      relevant: true,
      engineType: appHits.some((t) => /pipeline|rising main|pumping main|water supply/.test(t)) ? "PVCO" : "DOMESTIC_PROJECT",
      productMatch: appHits.slice(0, 4),
      note: `No explicit material named, but the application implies piping scope (${appHits.slice(0, 3).join(", ")}). Verify the BOQ before bidding.`,
    };
  }

  return {
    relevant: false,
    engineType: null,
    productMatch: [],
    note: "No Ori-Plast product or piping application named — generic procurement.",
  };
}

// ------------------------------------------------------------ data.gov.in

interface DataGovResponse {
  status?: string;
  message?: string;
  total?: number;
  count?: number;
  records?: Record<string, unknown>[];
  field?: { id: string; name?: string }[];
}

/** Pick the first present value among candidate field names, case-insensitively. */
function fieldValue(record: Record<string, unknown>, candidates: string[]): string | null {
  const lowerKeys = new Map(Object.keys(record).map((k) => [k.toLowerCase().replace(/[^a-z0-9]/g, ""), k]));
  for (const c of candidates) {
    const key = lowerKeys.get(c.toLowerCase().replace(/[^a-z0-9]/g, ""));
    if (key === undefined) continue;
    const v = record[key];
    if (v !== null && v !== undefined && String(v).trim() !== "") return String(v).trim();
  }
  return null;
}

/**
 * Fetch tender records from a data.gov.in resource.
 *
 * Resource ids differ per dataset and their column names are not standardised,
 * so field mapping is by candidate-name matching rather than a fixed schema —
 * one ministry's "tender_title" is another's "work_description".
 */
export async function fetchDataGovTenders(params: {
  resourceId: string;
  limit?: number;
  offset?: number;
}): Promise<{ ok: true; notices: TenderNoticeInput[]; total: number } | { ok: false; error: string; notConfigured?: boolean }> {
  const key = process.env.DATA_GOV_IN_API_KEY;
  if (!key) {
    return {
      ok: false,
      notConfigured: true,
      error: "DATA_GOV_IN_API_KEY is not set. Register free at https://data.gov.in and add the key to .env.",
    };
  }

  const url = new URL(`https://api.data.gov.in/resource/${encodeURIComponent(params.resourceId)}`);
  url.searchParams.set("api-key", key);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", String(Math.min(params.limit ?? 100, 1000)));
  url.searchParams.set("offset", String(params.offset ?? 0));

  const started = Date.now();
  let body: DataGovResponse;
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      await logConnectorCall({ tool: "TENDER_PORTAL", action: "data_gov_in_fetch", requestSummary: params.resourceId, success: false, mock: false, error: `HTTP ${res.status}` });
      return { ok: false, error: `data.gov.in returned HTTP ${res.status}.` };
    }
    body = (await res.json()) as DataGovResponse;
  } catch (e) {
    const message = e instanceof Error ? e.message : "request failed";
    await logConnectorCall({ tool: "TENDER_PORTAL", action: "data_gov_in_fetch", requestSummary: params.resourceId, success: false, mock: false, error: message });
    return { ok: false, error: `data.gov.in request failed: ${message}` };
  }

  if (body.status && body.status !== "ok") {
    return { ok: false, error: `data.gov.in error: ${body.message ?? body.status}` };
  }

  const notices = (body.records ?? []).map<TenderNoticeInput>((r) => ({
    referenceRaw: fieldValue(r, ["tender_reference_number", "tender_id", "nit_number", "reference_no", "tender_no", "bid_number"]),
    title: fieldValue(r, ["tender_title", "title", "work_description", "item_description", "description", "subject"]) ?? "(untitled tender)",
    authority: fieldValue(r, ["organisation", "organization", "department", "ministry", "authority", "buyer_name", "office_name"]),
    url: fieldValue(r, ["tender_url", "url", "link", "document_link"]),
    description: fieldValue(r, ["work_description", "description", "item_description", "scope"]),
    closingDate: normaliseTenderDate(fieldValue(r, ["bid_submission_end_date", "closing_date", "last_date", "due_date", "end_date", "bid_end_date"])),
    publishedDate: normaliseTenderDate(fieldValue(r, ["published_date", "publish_date", "tender_date", "start_date", "issue_date"])),
    valueText: fieldValue(r, ["tender_value", "estimated_cost", "value", "contract_value", "amount"]),
    emdText: fieldValue(r, ["emd", "emd_amount", "earnest_money"]),
    state: fieldValue(r, ["state", "state_name", "location", "region"]),
    country: "India",
    raw: r,
  }));

  await logConnectorCall({
    tool: "TENDER_PORTAL",
    action: "data_gov_in_fetch",
    requestSummary: `${params.resourceId} (${notices.length} records)`,
    success: true,
    mock: false,
    durationMs: Date.now() - started,
  });

  return { ok: true, notices, total: body.total ?? notices.length };
}

// ------------------------------------------------------------------ import

/** Header aliases the NIC/CPPP exports actually use. */
const IMPORT_FIELDS = {
  reference: ["tender reference number", "tender ref no", "tender id", "nit no", "nit number", "reference no", "tender no", "bid number"],
  title: ["tender title", "title", "work description", "tender brief", "subject", "description of work"],
  authority: ["organisation chain", "organization chain", "organisation", "organization", "department", "ministry", "authority", "office name"],
  url: ["url", "link", "tender url", "detail link"],
  description: ["work description", "tender brief", "description", "scope of work"],
  closing: ["bid submission end date", "closing date", "last date of submission", "due date", "bid submission closing date", "end date"],
  published: ["published date", "publish date", "tender publish date", "epublished date", "issue date"],
  value: ["tender value", "tender value in ₹", "estimated cost", "value", "contract value"],
  emd: ["emd", "emd amount", "earnest money deposit"],
  state: ["state", "location", "state name", "region"],
} as const;

function rowValue(row: Record<string, string>, aliases: readonly string[]): string | null {
  const norm = new Map(Object.keys(row).map((k) => [k.toLowerCase().replace(/[^a-z0-9]/g, ""), k]));
  for (const a of aliases) {
    const key = norm.get(a.toLowerCase().replace(/[^a-z0-9]/g, ""));
    if (key === undefined) continue;
    const v = row[key];
    if (v && v.trim()) return v.trim();
  }
  return null;
}

/** Map already-parsed CSV rows into tender notices. */
export function rowsToTenderNotices(rows: Record<string, string>[]): TenderNoticeInput[] {
  return rows
    .map<TenderNoticeInput>((row) => ({
      referenceRaw: rowValue(row, IMPORT_FIELDS.reference),
      title: rowValue(row, IMPORT_FIELDS.title) ?? "(untitled tender)",
      authority: rowValue(row, IMPORT_FIELDS.authority),
      url: rowValue(row, IMPORT_FIELDS.url),
      description: rowValue(row, IMPORT_FIELDS.description),
      closingDate: normaliseTenderDate(rowValue(row, IMPORT_FIELDS.closing)),
      publishedDate: normaliseTenderDate(rowValue(row, IMPORT_FIELDS.published)),
      valueText: rowValue(row, IMPORT_FIELDS.value),
      emdText: rowValue(row, IMPORT_FIELDS.emd),
      state: rowValue(row, IMPORT_FIELDS.state),
      country: "India",
      raw: row,
    }))
    // A row with neither a title nor a reference is not a tender.
    .filter((n) => n.title !== "(untitled tender)" || n.referenceRaw);
}

/** Parse the tender XML NIC portals emit for their integration module. */
export function xmlToTenderNotices(xml: string): TenderNoticeInput[] {
  const blocks = xml.match(/<(?:tender|Tender|TENDER)\b[^>]*>[\s\S]*?<\/(?:tender|Tender|TENDER)>/g) ?? [];
  const tag = (block: string, names: string[]): string | null => {
    for (const n of names) {
      const m = block.match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)</${n}>`, "i"));
      if (m) {
        const v = m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
        if (v) return v;
      }
    }
    return null;
  };
  return blocks.map<TenderNoticeInput>((b) => ({
    referenceRaw: tag(b, ["tenderReferenceNumber", "referenceNo", "nitNumber", "tenderId"]),
    title: tag(b, ["tenderTitle", "title", "workDescription"]) ?? "(untitled tender)",
    authority: tag(b, ["organisationChain", "organisation", "department"]),
    url: tag(b, ["url", "link"]),
    description: tag(b, ["workDescription", "description"]),
    closingDate: normaliseTenderDate(tag(b, ["bidSubmissionEndDate", "closingDate", "dueDate"])),
    publishedDate: normaliseTenderDate(tag(b, ["publishedDate", "publishDate"])),
    valueText: tag(b, ["tenderValue", "estimatedCost"]),
    emdText: tag(b, ["emd", "emdAmount"]),
    state: tag(b, ["state", "location"]),
    country: "India",
    raw: b.slice(0, 4000),
  }));
}

// ------------------------------------------------------------- persistence

export interface IngestResult {
  runId: string;
  fetched: number;
  created: number;
  updated: number;
  relevant: number;
  skipped: number;
}

/**
 * Store notices, deduplicating on (source, referenceKey).
 *
 * Re-syncing a portal must refresh a tender in place — a closing date that moved
 * because of a corrigendum is exactly the kind of change worth catching, and
 * inserting a second copy instead is the mistake the raw-result queue already made.
 */
export async function ingestTenderNotices(
  sourceKey: string,
  notices: TenderNoticeInput[],
  opts?: { acquisition?: AcquisitionMode }
): Promise<IngestResult> {
  const source = tenderSource(sourceKey);
  const acquisition = opts?.acquisition ?? source?.acquisition ?? "IMPORTED";

  const run = await prisma.tenderSyncRun.create({
    data: { sourceKey, acquisition, status: "RUNNING", fetched: notices.length },
  });

  let created = 0;
  let updated = 0;
  let relevantCount = 0;
  let skipped = 0;

  for (const notice of notices) {
    const key = tenderReferenceKey(notice);
    const verdict = assessTenderRelevance(notice);
    if (verdict.relevant) relevantCount++;
    else skipped++;

    const data = {
      sourceKey,
      acquisition,
      referenceKey: key,
      referenceRaw: notice.referenceRaw ?? null,
      title: notice.title.slice(0, 400),
      authority: notice.authority ?? null,
      url: notice.url ?? null,
      description: notice.description?.slice(0, 4000) ?? null,
      closingDate: notice.closingDate ?? null,
      publishedDate: notice.publishedDate ?? null,
      valueText: notice.valueText ?? null,
      emdText: notice.emdText ?? null,
      state: notice.state ?? null,
      country: notice.country ?? "India",
      productMatch: JSON.stringify(verdict.productMatch),
      engineType: verdict.engineType,
      relevanceNote: verdict.note,
      relevant: verdict.relevant,
      raw: notice.raw ? JSON.stringify(notice.raw).slice(0, 20000) : null,
      fetchedAt: new Date(),
    };

    const existing = await prisma.tenderNotice.findUnique({
      where: { sourceKey_referenceKey: { sourceKey, referenceKey: key } },
      select: { id: true, status: true },
    });

    if (existing) {
      // Never resurrect a tender a human already dismissed or promoted.
      await prisma.tenderNotice.update({
        where: { id: existing.id },
        data: existing.status === "PENDING" ? data : { ...data, status: existing.status },
      });
      updated++;
    } else {
      await prisma.tenderNotice.create({ data });
      created++;
    }
  }

  await prisma.tenderSyncRun.update({
    where: { id: run.id },
    data: { status: "COMPLETED", created, updated, relevant: relevantCount, finishedAt: new Date() },
  });

  return { runId: run.id, fetched: notices.length, created, updated, relevant: relevantCount, skipped };
}
