// PDFs are read directly instead of through the browser renderer.
//
// The live evaluation found every government tender PDF failing extraction —
// HTTP 408 SCRAPE_TIMEOUT, HTTP 500 ERR_TIMED_OUT, HTTP 502. Those documents
// carry the reference number, authority, scope and closing date that lift
// CAP_AGGREGATOR_UNVERIFIED and clear GATE_CREDIBLE_EVIDENCE, so the pipeline's
// most valuable domestic sources were exactly the ones it could not read.
//
// The hosts were not the problem: fetched directly, the Gujarat document
// returns HTTP 200 in 4.8 seconds. The scraper was rendering a 730-page PDF in a
// headless browser inside a scrape timeout.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assessExtractedText, isPdfContentType, looksLikePdfUrl } from "../pdfExtract";

describe("recognising a PDF", () => {
  it("matches a plain .pdf path", () => {
    expect(looksLikePdfUrl("https://wbiwd.gov.in/uploads/tender/ten_1758021026.pdf")).toBe(true);
  });

  it("matches through a query string and a fragment", () => {
    expect(looksLikePdfUrl("https://x.gov.in/t/nit.pdf?download=1")).toBe(true);
    expect(looksLikePdfUrl("https://x.gov.in/t/nit.pdf#page=3")).toBe(true);
  });

  it("does not match a path that merely mentions pdf", () => {
    // The Gujarat URL lives under /images/pdf/ — matching on the directory
    // would route ordinary HTML pages down the document path.
    expect(looksLikePdfUrl("https://gad.gujarat.gov.in/personnel/images/pdf/")).toBe(false);
    expect(looksLikePdfUrl("https://example.com/pdf-viewer")).toBe(false);
    expect(looksLikePdfUrl("https://example.com/tenders")).toBe(false);
  });

  it("handles null and malformed input", () => {
    expect(looksLikePdfUrl(null)).toBe(false);
    expect(looksLikePdfUrl("not a url at all.pdf")).toBe(true);
  });

  it("reads a content type", () => {
    expect(isPdfContentType("application/pdf")).toBe(true);
    expect(isPdfContentType("application/pdf; charset=binary")).toBe(true);
    expect(isPdfContentType("text/html")).toBe(false);
    expect(isPdfContentType(null)).toBe(false);
  });
});

// The property that matters most. A scanned tender parses successfully and
// yields almost nothing; passing that on as if it were the document would let
// the analysis stage infer facts from a page it never read. Refusing is the
// honest answer — and it is the same failure mode this whole rebuild exists to
// prevent, so it is guarded rather than hoped for.
describe("refusing unusable text", () => {
  const prose = (words: number) => Array.from({ length: words }, (_, i) => `tender${i % 7} supply pipes water`).join(" ");

  it("accepts a real document", () => {
    expect(assessExtractedText(prose(200), 12)).toEqual({ usable: true });
  });

  it("refuses a scanned document that yields nothing", () => {
    const verdict = assessExtractedText("   \n  \n ", 40);
    expect(verdict.usable).toBe(false);
    expect(verdict).toHaveProperty("reason");
    if (!verdict.usable) expect(verdict.reason).toMatch(/scanned|OCR/i);
  });

  it("refuses a document with too few readable words", () => {
    const verdict = assessExtractedText("§ ¶ 12 34 ‡ ‡ ‡ 56 ".repeat(30), 20);
    expect(verdict.usable).toBe(false);
  });

  it("refuses a long document whose body is images behind a text cover page", () => {
    // A readable first page and 200 blank ones: enough characters and words to
    // clear both absolute thresholds, and still not a document worth analysing.
    const coverPage = prose(60);
    const verdict = assessExtractedText(coverPage, 300);
    expect(verdict.usable).toBe(false);
    if (!verdict.usable) expect(verdict.reason).toMatch(/per page/i);
  });

  it("does not apply the per-page rule to a genuinely short document", () => {
    // A two-page NIT is short by nature. The density check is for long
    // documents, where a thin average really does mean scanned pages.
    expect(assessExtractedText(prose(60), 2)).toEqual({ usable: true });
  });

  it("counts Indic script as readable, not as noise", () => {
    // Tender documents are routinely bilingual. Treating Devanagari or Gujarati
    // as unreadable would refuse documents that parsed perfectly well.
    const bilingual = `${prose(30)} जल जीवन मिशन पाइप आपूर्ति निविदा ${prose(30)}`;
    expect(assessExtractedText(bilingual, 6)).toEqual({ usable: true });
  });
});

describe("the extractor is wired in ahead of the scraper", () => {
  const PIPELINE = readFileSync(join(process.cwd(), "src/services/pipeline.ts"), "utf8");

  it("routes PDFs to the direct path", () => {
    const pdfBranch = PIPELINE.indexOf("looksLikePdfUrl(raw.url)");
    const reservation = PIPELINE.indexOf('reserveCampaignCredit(raw.run.campaignId, "FIRECRAWL"');
    expect(pdfBranch).toBeGreaterThan(-1);
    // Before the reservation, so a PDF costs no scraper credit at all.
    expect(pdfBranch).toBeLessThan(reservation);
  });

  it("records which path read each page", () => {
    expect(PIPELINE).toMatch(/extractor: "PDF_DIRECT"/);
    expect(PIPELINE).toMatch(/extractor: "FIRECRAWL"/);
  });

  it("recovers a PDF served from an extensionless path", () => {
    expect(PIPELINE).toMatch(/scrape\.data\.servedPdf/);
  });
});

describe("the scraper retries what is worth retrying", () => {
  const FIRECRAWL = readFileSync(join(process.cwd(), "src/services/firecrawl.ts"), "utf8");

  it("retries transient failures once", () => {
    expect(FIRECRAWL).toMatch(/isTransient\(res\.error\)/);
    expect(FIRECRAWL).toMatch(/408\|429\|500\|502\|503\|504/);
  });

  it("does not retry a missing API key", () => {
    // notConfigured is a configuration error; retrying just waits twice.
    expect(FIRECRAWL).toMatch(/&& !res\.notConfigured/);
  });

  it("gives a slow portal a longer budget than the default", () => {
    expect(FIRECRAWL).toMatch(/SCRAPE_TIMEOUT_MS = 90_000/);
    expect(FIRECRAWL).toMatch(/timeout: 75_000/);
  });
});
