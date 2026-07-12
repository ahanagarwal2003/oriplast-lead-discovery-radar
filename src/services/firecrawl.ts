// Firecrawl — source extraction. Stage 3: only called for results that passed
// the pre-score gate (>= minScoreForFirecrawl), have a URL, and are not duplicates.

import { apiKeyFor, isMocked } from "@/lib/env";
import { callJsonApi, logConnectorCall, notConfigured, type ConnectorResult } from "./connectorBase";
import { mockFirecrawlPage } from "./mocks";

export interface FirecrawlPage {
  markdown: string;
  metadata: Record<string, unknown>;
  raw: unknown;
}

interface FirecrawlApiResponse {
  success?: boolean;
  data?: { markdown?: string; metadata?: Record<string, unknown> };
}

export async function firecrawlScrape(url: string): Promise<ConnectorResult<FirecrawlPage>> {
  if (isMocked("FIRECRAWL")) {
    const page = mockFirecrawlPage(url);
    await logConnectorCall({ tool: "FIRECRAWL", action: "scrape", requestSummary: url, success: true, mock: true });
    return { ok: true, data: { markdown: page.markdown, metadata: page.metadata, raw: page }, mock: true };
  }

  const key = apiKeyFor("FIRECRAWL");
  if (!key) return notConfigured("FIRECRAWL");

  const res = await callJsonApi<FirecrawlApiResponse>({
    tool: "FIRECRAWL",
    action: "scrape",
    url: "https://api.firecrawl.dev/v1/scrape",
    headers: { Authorization: `Bearer ${key}` },
    body: { url, formats: ["markdown"], onlyMainContent: true },
    requestSummary: url,
    timeoutMs: 60000,
  });
  if (!res.ok) return res;

  const markdown = res.data.data?.markdown ?? "";
  if (!markdown) return { ok: false, error: "Firecrawl returned no markdown content." };
  return { ok: true, data: { markdown, metadata: res.data.data?.metadata ?? {}, raw: res.data }, mock: false };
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
