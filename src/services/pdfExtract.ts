// Direct PDF text extraction, bypassing the browser-rendering scraper.
//
// The live evaluation found this: every government tender PDF failed extraction.
// `wbiwd.gov.in` returned HTTP 408 SCRAPE_TIMEOUT, `gad.gujarat.gov.in` returned
// HTTP 500 ERR_TIMED_OUT, `wapcos.co.in` timed out. Those are the documents that
// carry a tender's reference number, authority, scope and closing date — the
// evidence that lifts CAP_AGGREGATOR_UNVERIFIED and clears
// GATE_CREDIBLE_EVIDENCE. The highest-value domestic sources were the ones the
// pipeline could not read.
//
// The cause was not the hosts. Fetched directly, the Gujarat document returns
// HTTP 200 in 4.8 seconds — 4.7 MB of `application/pdf`. The scraper was loading
// it into a headless browser to render it, and a 730-page PDF does not render in
// a browser inside a scrape timeout. Fetching the bytes and parsing them takes
// under two seconds and costs no scraper credit.
//
// A hand-rolled extractor was tried first and rejected. It recovered the English
// text but the document's Gujarati runs use a custom-encoded font where the
// bytes are glyph ids, not characters, so ~90% of the output was noise. Noise is
// worse than failure here: it would flow into the LLM analysis and could become
// fabricated evidence. `unpdf` resolves the ToUnicode maps properly — 98.9%
// printable against 8% — and has no transitive dependencies.

import { extractText, getDocumentProxy } from "unpdf";
import { logConnectorCall, type ConnectorResult } from "./connectorBase";

export interface ExtractedPdf {
  text: string;
  pageCount: number;
  bytes: number;
  /** True when the document was longer than the character budget. */
  truncated: boolean;
  sourceUrl: string;
}

/** Big enough for a long tender document, small enough not to blow up an LLM
 *  request or a database row. The Gujarat budget PDF is 1.1M characters. */
const MAX_CHARS = 200_000;
/** Refuse to download something that is not a document. */
const MAX_BYTES = 40 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 60_000;

/** Some government hosts refuse a bare fetch but serve a normal browser. */
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

/** A URL that ends in .pdf, allowing for a query string or fragment. */
export function looksLikePdfUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    return /\.pdf$/i.test(new URL(url).pathname);
  } catch {
    return /\.pdf(?:[?#]|$)/i.test(url);
  }
}

export function isPdfContentType(contentType: string | null | undefined): boolean {
  return /application\/(x-)?pdf/i.test(contentType ?? "");
}

/**
 * Whether extracted text is worth passing downstream.
 *
 * A scanned tender — a photograph of a printed page — parses successfully and
 * yields almost nothing. Returning that empty-ish string as if it were the
 * document would let the analysis stage infer facts from a page it never
 * actually read. Refusing is the honest answer, and it names OCR as the reason
 * so the failure is actionable rather than mysterious.
 */
export function assessExtractedText(text: string, pageCount: number): { usable: true } | { usable: false; reason: string } {
  const trimmed = text.trim();
  if (trimmed.length < 200) {
    return {
      usable: false,
      reason: `PDF parsed but yielded only ${trimmed.length} characters across ${pageCount} page(s) — it is almost certainly a scanned image and needs OCR, which this pipeline does not do.`,
    };
  }

  const words = trimmed.match(/[A-Za-zऀ-෿]{3,}/g) ?? [];
  if (words.length < 40) {
    return {
      usable: false,
      reason: `PDF yielded ${words.length} word-like tokens across ${pageCount} page(s) — not enough readable text to extract evidence from.`,
    };
  }

  // Per-page density catches the case where a long document has a readable
  // cover sheet and scanned content behind it.
  if (pageCount > 3 && trimmed.length / pageCount < 40) {
    return {
      usable: false,
      reason: `PDF averages ${Math.round(trimmed.length / pageCount)} characters per page across ${pageCount} pages — the body is likely scanned images behind a text cover page.`,
    };
  }

  return { usable: true };
}

/**
 * Run a parse with pdf.js's font warnings suppressed.
 *
 * pdf.js writes straight to `console.warn` for every embedded font it cannot
 * substitute and every unsupported operator. Indian government tender PDFs are
 * built in Word with custom-encoded Calibri and Wingdings, so one document emits
 * dozens of lines — enough to bury the progress output of a fourteen-engine
 * evaluation, and to make a clean run look like a failing one.
 *
 * Only the noise is dropped. A parse that genuinely fails still throws and is
 * still reported, and the extraction-quality check downstream is what decides
 * whether the text is usable — that judgement never depended on these warnings.
 */
async function withQuietWarnings<T>(fn: () => Promise<T>): Promise<T> {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return await fn();
  } finally {
    console.warn = warn;
  }
}

/**
 * Fetch a PDF and return its text.
 *
 * Never throws: an unreachable host, a wrong content type and an image-only
 * document are all reported as a typed failure with a reason a reviewer can act
 * on. `wbiwd.gov.in` was unreachable at TCP level from outside India throughout
 * the live evaluation — that is a network fact, not a bug, and it reads as one.
 */
export async function extractPdfFromUrl(url: string): Promise<ConnectorResult<ExtractedPdf>> {
  const started = Date.now();

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "application/pdf,*/*" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: "follow",
    });
  } catch (e) {
    const cause = e instanceof Error ? e.message : String(e);
    const error = `Could not reach ${new URL(url).hostname}: ${cause}. The host is unreachable or too slow from this network — some state government portals refuse traffic from outside India.`;
    await logConnectorCall({ tool: "FIRECRAWL", action: "pdf_direct", requestSummary: url, success: false, error, durationMs: Date.now() - started, creditCost: 0 });
    return { ok: false, error };
  }

  if (!response.ok) {
    const error = `PDF fetch failed: HTTP ${response.status} ${response.statusText}`;
    await logConnectorCall({ tool: "FIRECRAWL", action: "pdf_direct", requestSummary: url, success: false, error, httpStatus: response.status, durationMs: Date.now() - started, creditCost: 0 });
    return { ok: false, error };
  }

  const contentType = response.headers.get("content-type");
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BYTES) {
    const error = `PDF is ${(declaredLength / 1024 / 1024).toFixed(1)} MB, above the ${MAX_BYTES / 1024 / 1024} MB limit.`;
    await logConnectorCall({ tool: "FIRECRAWL", action: "pdf_direct", requestSummary: url, success: false, error, durationMs: Date.now() - started, creditCost: 0 });
    return { ok: false, error };
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  // Captured now, because the parser below takes ownership of this buffer and
  // detaches it — reading `bytes.length` afterwards returns 0, which is how the
  // first version recorded every document as zero bytes.
  const byteLength = bytes.length;

  // Content-type is advisory on these hosts; the magic number is not. A portal
  // that answers a .pdf request with an HTML error page must not be parsed as a
  // document — that is how "the tender says…" gets built out of a 404.
  const isPdfMagic = bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  if (!isPdfMagic) {
    const error = `URL did not return a PDF (content-type ${contentType ?? "unknown"}, ${byteLength} bytes). The host likely served an error or login page.`;
    await logConnectorCall({ tool: "FIRECRAWL", action: "pdf_direct", requestSummary: url, success: false, error, durationMs: Date.now() - started, creditCost: 0 });
    return { ok: false, error };
  }

  let text: string;
  let pageCount: number;
  try {
    const document = await getDocumentProxy(bytes);
    const extracted = await withQuietWarnings(() => extractText(document, { mergePages: true }));
    pageCount = extracted.totalPages;
    text = Array.isArray(extracted.text) ? extracted.text.join("\n") : extracted.text;
  } catch (e) {
    const error = `PDF could not be parsed: ${e instanceof Error ? e.message : String(e)}`;
    await logConnectorCall({ tool: "FIRECRAWL", action: "pdf_direct", requestSummary: url, success: false, error, durationMs: Date.now() - started, creditCost: 0 });
    return { ok: false, error };
  }

  const quality = assessExtractedText(text, pageCount);
  if (!quality.usable) {
    await logConnectorCall({ tool: "FIRECRAWL", action: "pdf_direct", requestSummary: url, success: false, error: quality.reason, durationMs: Date.now() - started, creditCost: 0 });
    return { ok: false, error: quality.reason };
  }

  // Collapse the runs of whitespace a page-based extractor leaves behind, so the
  // character budget buys content rather than padding.
  const normalised = text.replace(/[ \t ]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  const truncated = normalised.length > MAX_CHARS;

  await logConnectorCall({
    tool: "FIRECRAWL",
    action: "pdf_direct",
    requestSummary: url,
    success: true,
    durationMs: Date.now() - started,
    // Costs nothing: no scraper credit was spent to read this.
    creditCost: 0,
  });

  return {
    ok: true,
    mock: false,
    data: {
      text: truncated ? normalised.slice(0, MAX_CHARS) : normalised,
      pageCount,
      bytes: byteLength,
      truncated,
      sourceUrl: url,
    },
  };
}
