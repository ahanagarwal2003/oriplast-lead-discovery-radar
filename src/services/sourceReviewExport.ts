// Export of the source-review queue.
//
// Distinct from `export.ts` in two ways that matter. That one exports APPROVED
// LEADS and deliberately mutates: it records an ExportBatch and moves each lead
// to EXPORTED, because handing a lead to the CRM is an event in its life. This
// one is a REPORT. It reads the queue and writes a file, changes nothing, and
// can be run as often as anyone likes.
//
// It also carries every field rather than a curated 23. The approved export is
// a handover to another system with a fixed contract; this is for looking at
// the queue in a spreadsheet, where the column you need is always the one that
// was left out.

import ExcelJS from "exceljs";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SORTS, sourceReviewWhere, type SortKey, type ViewKey } from "@/lib/sourceReviewViews";

/** Excel refuses a cell over 32,767 characters and writes a corrupt file rather
 *  than an error. `rawJson` routinely exceeds it. */
const EXCEL_CELL_LIMIT = 32767;

export const SOURCE_REVIEW_COLUMNS = [
  "id",
  "discoveredAt",
  "processingStatus",
  "campaign",
  "campaignEngine",
  "runId",
  "engineType",
  "tool",
  "query",
  "variantClass",
  "variantQuery",
  "title",
  "url",
  "sourceDomain",
  "snippet",
  "preScore",
  "sourceTier",
  "prequalified",
  "prequalReasons",
  "preScoreBreakdown",
  "relevanceReason",
  "productMatch",
  "issuerType",
  "addressableRoute",
  "duplicateRisk",
  "extracted",
  "extractor",
  "pageSummary",
  "leadId",
  "leadClass",
  "overallPriority",
  "rawJson",
] as const;

export type SourceReviewColumn = (typeof SOURCE_REVIEW_COLUMNS)[number];

/** JSON-encoded list columns are stored as text. A reviewer wants the values,
 *  not the brackets — but a value that is not a list is passed through rather
 *  than dropped, because silently emptying a cell hides data. */
export function flattenJsonList(value: string | null | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => (typeof item === "string" ? item : JSON.stringify(item)))
        .filter(Boolean)
        .join("; ");
    }
    if (parsed && typeof parsed === "object") {
      return Object.entries(parsed as Record<string, unknown>)
        .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
        .join("; ");
    }
    return String(parsed);
  } catch {
    return raw;
  }
}

export function domainOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Declared once and reused as the row type. Inferring the payload from the
 *  query resolved to the bare model, silently dropping every relation. */
const QUEUE_INCLUDE = {
  run: { include: { campaign: { select: { name: true, engineType: true } } } },
  variant: { select: { query: true, variantClass: true } },
  sourcePages: { select: { status: true, extractor: true, summary: true } },
  lead: { select: { id: true, leadClass: true, overallPriority: true } },
} satisfies Prisma.RawSearchResultInclude;

type QueueRow = Prisma.RawSearchResultGetPayload<{ include: typeof QUEUE_INCLUDE }>;

async function loadQueueRows(view: ViewKey, campaignId: string | null, sort: SortKey): Promise<QueueRow[]> {
  return prisma.rawSearchResult.findMany({
    where: sourceReviewWhere(view, campaignId),
    orderBy: [...SORTS[sort].orderBy],
    include: QUEUE_INCLUDE,
  });
}

export function queueRowToExportRow(r: QueueRow): Record<SourceReviewColumn, string | number> {
  const extractedPage = r.sourcePages.find((p) => p.status === "EXTRACTED") ?? r.sourcePages[0];
  return {
    id: r.id,
    discoveredAt: r.discoveredAt.toISOString(),
    processingStatus: r.processingStatus,
    campaign: r.run?.campaign?.name ?? "",
    campaignEngine: r.run?.campaign?.engineType ?? "",
    runId: r.runId,
    engineType: r.engineType ?? "",
    tool: r.tool,
    query: r.query,
    // Which query class produced this result, and the template it came from.
    variantClass: r.variant?.variantClass ?? "",
    variantQuery: r.variant?.query ?? "",
    title: r.title,
    url: r.url,
    sourceDomain: domainOf(r.url),
    snippet: r.snippet ?? "",
    preScore: r.preScore,
    sourceTier: r.sourceTier,
    // Written as words, not TRUE/FALSE: Excel coerces a bare TRUE to a boolean
    // and a reader filtering the column then misses the text rows.
    prequalified: r.prequalified ? "yes" : "no",
    prequalReasons: flattenJsonList(r.prequalReasons),
    preScoreBreakdown: flattenJsonList(r.preScoreBreakdown),
    relevanceReason: r.relevanceReason ?? "",
    productMatch: flattenJsonList(r.productMatch),
    issuerType: r.issuerType ?? "",
    addressableRoute: r.addressableRoute ?? "",
    duplicateRisk: r.duplicateRisk,
    extracted: extractedPage ? "yes" : "no",
    extractor: extractedPage?.extractor ?? "",
    pageSummary: extractedPage?.summary ?? "",
    leadId: r.lead?.id ?? "",
    leadClass: r.lead?.leadClass ?? "",
    overallPriority: r.lead?.overallPriority ?? "",
    rawJson: r.rawJson ?? "",
  };
}

function csvEscape(value: string | number): string {
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Truncation is announced in the cell. A silently shortened audit payload is
 *  indistinguishable from a complete one. */
export function fitExcelCell(value: string | number): string | number {
  if (typeof value !== "string" || value.length <= EXCEL_CELL_LIMIT) return value;
  const marker = `…[truncated — ${value.length} chars total, full value in the CSV export]`;
  return value.slice(0, EXCEL_CELL_LIMIT - marker.length) + marker;
}

export async function buildSourceReviewExport(
  format: "CSV" | "XLSX",
  opts: { view: ViewKey; campaignId: string | null; sort: SortKey }
): Promise<{ buffer: Buffer; fileName: string; rowCount: number }> {
  const rows = (await loadQueueRows(opts.view, opts.campaignId, opts.sort)).map(queueRowToExportRow);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const scope = opts.campaignId ? "campaign" : opts.view.toLowerCase().replace(/_/g, "-");
  const fileName = `oriplast-source-review-${scope}-${stamp}.${format.toLowerCase()}`;

  let buffer: Buffer;
  if (format === "CSV") {
    const lines = [
      SOURCE_REVIEW_COLUMNS.map(csvEscape).join(","),
      ...rows.map((r) => SOURCE_REVIEW_COLUMNS.map((c) => csvEscape(r[c] ?? "")).join(",")),
    ];
    // BOM so Excel opens UTF-8 correctly on a double click.
    buffer = Buffer.from("﻿" + lines.join("\r\n"), "utf-8");
  } else {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Source Review");
    ws.columns = SOURCE_REVIEW_COLUMNS.map((c) => ({
      header: c,
      key: c,
      width: Math.max(12, Math.min(c.length + 6, 45)),
    }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    for (const r of rows) {
      const fitted: Record<string, string | number> = {};
      for (const c of SOURCE_REVIEW_COLUMNS) fitted[c] = fitExcelCell(r[c] ?? "");
      ws.addRow(fitted);
    }
    if (rows.length > 0) {
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: SOURCE_REVIEW_COLUMNS.length } };
    }
    buffer = Buffer.from(await wb.xlsx.writeBuffer());
  }

  // No ExportBatch, no status change. This is a report, not a handover.
  return { buffer, fileName, rowCount: rows.length };
}
