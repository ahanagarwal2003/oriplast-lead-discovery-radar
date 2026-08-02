// The source-review queue's filters, shared by the page and the export.
//
// These used to live inside the page component. The export has to reproduce
// exactly what a reviewer is looking at — an export that quietly disagrees with
// the screen is worse than no export, because the discrepancy is invisible
// until someone acts on the file. Defining them once removes the possibility.

import type { Prisma } from "@prisma/client";

export const VIEWS = {
  NEEDS_REVIEW: {
    label: "Needs review",
    hint: "Discovered results still awaiting a decision. This is the working queue.",
    where: { processingStatus: { in: ["NEW", "EXTRACTED", "WATCHLIST"] } },
  },
  NEW: { label: "New", hint: "Not yet triaged.", where: { processingStatus: "NEW" } },
  EXTRACTED: {
    label: "Extracted",
    hint: "Firecrawl has pulled the page; ready to convert or reject.",
    where: { processingStatus: "EXTRACTED" },
  },
  WATCHLIST: { label: "Watchlist", hint: "Parked for later.", where: { processingStatus: "WATCHLIST" } },
  RESEARCH_RESULT: {
    label: "Research only",
    hint: "Shelved at prequalification — kept as background research, not a lead candidate.",
    where: { processingStatus: "RESEARCH_RESULT" },
  },
  SKIPPED_LOW_SCORE: {
    label: "Low score",
    hint: "Pre-score below the Firecrawl threshold, so no extraction credit was spent.",
    where: { processingStatus: "SKIPPED_LOW_SCORE" },
  },
  REJECTED: { label: "Rejected", hint: "Already dismissed.", where: { processingStatus: "REJECTED" } },
  CONVERTED: { label: "Converted", hint: "Already became a lead.", where: { processingStatus: "CONVERTED" } },
  ALL: { label: "All", hint: "Everything ever discovered, decided or not.", where: {} },
} as const satisfies Record<string, { label: string; hint: string; where: Prisma.RawSearchResultWhereInput }>;

export type ViewKey = keyof typeof VIEWS;

/** Working queue first, archive last. */
export const VIEW_ORDER: ViewKey[] = [
  "NEEDS_REVIEW",
  "NEW",
  "EXTRACTED",
  "WATCHLIST",
  "RESEARCH_RESULT",
  "SKIPPED_LOW_SCORE",
  "REJECTED",
  "CONVERTED",
  "ALL",
];

/** Sort orders. Chronological matters because results arrive in campaign-run
 *  batches: reviewing a run together is far easier than meeting its results
 *  scattered through a score-ranked list. */
export const SORTS = {
  SCORE: { label: "Best first", orderBy: [{ preScore: "desc" }, { discoveredAt: "desc" }] },
  NEWEST: { label: "Newest first", orderBy: [{ discoveredAt: "desc" }] },
  OLDEST: { label: "Oldest first", orderBy: [{ discoveredAt: "asc" }] },
} as const satisfies Record<string, { label: string; orderBy: Prisma.RawSearchResultOrderByWithRelationInput[] }>;

export type SortKey = keyof typeof SORTS;
export const SORT_ORDER: SortKey[] = ["SCORE", "NEWEST", "OLDEST"];

/** Resolve untrusted query-string values to a known view/sort. */
export function resolveView(value: string | undefined): ViewKey {
  return value && value in VIEWS ? (value as ViewKey) : "NEEDS_REVIEW";
}
export function resolveSort(value: string | undefined): SortKey {
  return value && value in SORTS ? (value as SortKey) : "SCORE";
}

/** The one place a view and a campaign scope combine into a query. */
export function sourceReviewWhere(view: ViewKey, campaignId: string | null): Prisma.RawSearchResultWhereInput {
  return { ...VIEWS[view].where, ...(campaignId ? { run: { campaignId } } : {}) };
}
