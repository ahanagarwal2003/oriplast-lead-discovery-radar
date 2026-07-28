// Firecrawl — source extraction. Stage 3: only called for results that passed
// the pre-score gate (>= minScoreForFirecrawl), have a URL, and are not duplicates.

import { apiKeyFor, isMocked } from "@/lib/env";
import { callJsonApi, logConnectorCall, notConfigured, type ConnectorResult } from "./connectorBase";
import { mockFirecrawlPage } from "./mocks";

export interface FirecrawlPage {
  markdown: string;
  metadata: Record<string, unknown>;
  raw: unknown;
  /** The URL served a PDF from a path with no .pdf extension. The caller can
   *  re-read it through the direct extractor, which handles documents the
   *  browser renderer times out on. */
  servedPdf?: boolean;
}

interface FirecrawlApiResponse {
  success?: boolean;
  data?: { markdown?: string; metadata?: Record<string, unknown> };
}

/**
 * Slow government hosts are the norm in this corpus, not the exception.
 * The default was 60s of OUR patience against Firecrawl's own shorter internal
 * limit; raising both gives a genuinely slow portal room to answer.
 */
const SCRAPE_TIMEOUT_MS = 90_000;

/** Failures worth one retry: the request never reached a working backend, or a
 *  transient gateway error. A 4xx other than 408 means the URL is wrong and
 *  retrying just spends the wait again. */
function isTransient(error: string): boolean {
  return /\b(408|429|500|502|503|504)\b/.test(error) || /timed? ?out|ECONNRESET|socket hang up|Bad Gateway/i.test(error);
}

export async function firecrawlScrape(url: string): Promise<ConnectorResult<FirecrawlPage>> {
  if (isMocked("FIRECRAWL")) {
    const page = mockFirecrawlPage(url);
    await logConnectorCall({ tool: "FIRECRAWL", action: "scrape", requestSummary: url, success: true, mock: true });
    return { ok: true, data: { markdown: page.markdown, metadata: page.metadata, raw: page }, mock: true };
  }

  const key = apiKeyFor("FIRECRAWL");
  if (!key) return notConfigured("FIRECRAWL");

  const call = () =>
    callJsonApi<FirecrawlApiResponse>({
      tool: "FIRECRAWL",
      action: "scrape",
      url: "https://api.firecrawl.dev/v1/scrape",
      headers: { Authorization: `Bearer ${key}` },
      body: {
        url,
        formats: ["markdown"],
        onlyMainContent: true,
        // Firecrawl's own budget for loading the page, distinct from our HTTP
        // timeout above. Left at the default a slow portal is abandoned before
        // it has finished responding.
        timeout: 75_000,
        parsePDF: true,
      },
      requestSummary: url,
      timeoutMs: SCRAPE_TIMEOUT_MS,
    });

  let res = await call();
  if (!res.ok && isTransient(res.error) && !res.notConfigured) {
    // One retry. The reservation is already held, so this does not re-charge
    // the campaign budget — it uses the credit that was already committed.
    await new Promise((resolve) => setTimeout(resolve, 2000));
    res = await call();
  }
  if (!res.ok) return res;

  const markdown = res.data.data?.markdown ?? "";
  const contentType = String((res.data.data?.metadata as Record<string, unknown> | undefined)?.contentType ?? "");
  const servedPdf = /application\/(x-)?pdf/i.test(contentType);

  if (!markdown) {
    return servedPdf
      ? { ok: false, error: "Firecrawl returned no content for a PDF — retry through the direct PDF extractor." }
      : { ok: false, error: "Firecrawl returned no markdown content." };
  }
  return { ok: true, data: { markdown, metadata: res.data.data?.metadata ?? {}, raw: res.data, servedPdf }, mock: false };
}

// Cheap contact extraction from scraped markdown (no extra credits).
export function extractContactsFromText(text: string): { emails: string[]; phones: string[] } {
  const emails = Array.from(new Set(text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? []));
  // Phone candidates: single line, spaces/hyphens/parens only (no dots — those
  // match dates like 08.06.2026), 8-14 digits total.
  const phones = Array.from(new Set(text.match(/\+?\d[\d ()\-]{7,16}\d/g) ?? []))
    .map((p) => p.trim())
    .filter((p) => {
      const digits = p.replace(/\D/g, "");
      return digits.length >= 8 && digits.length <= 14;
    });
  return { emails: emails.slice(0, 10), phones: phones.slice(0, 10) };
}
