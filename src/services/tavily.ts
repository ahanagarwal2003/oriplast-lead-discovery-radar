// Tavily — broad web discovery. Stage 1 of the pipeline: cheap, wide search.
// Results are stored raw; nothing downstream runs automatically.

import { apiKeyFor, isMocked } from "@/lib/env";
import { callJsonApi, logConnectorCall, notConfigured, type ConnectorResult } from "./connectorBase";
import { MOCK_TAVILY_DOMESTIC, MOCK_TAVILY_EXPORT } from "./mocks";

export interface TavilyResult {
  title: string;
  url: string;
  content: string;
  score?: number;
  raw: unknown;
}

interface TavilyApiResponse {
  results?: { title: string; url: string; content: string; score?: number }[];
}

// Social/media-hosting domains never contain demand evidence we can use —
// excluding them at the API stops them consuming result-budget at all.
// (Directories like IndiaMART are NOT excluded: prequalification shelves
// them as research results, which the spec allows.)
const EXCLUDED_DOMAINS = [
  "instagram.com",
  "facebook.com",
  "youtube.com",
  "pinterest.com",
  "scribd.com",
  "slideshare.net",
  "quora.com",
  "reddit.com",
  "tripadvisor.com",
  "wonderslate.com",
];

export async function tavilySearch(params: {
  query: string;
  maxResults: number;
  leadType: string; // used only to pick the right mock fixture
  // News-recency mode for announcement/award/progress variant classes:
  // fresher results, news-indexed sources.
  recentNews?: boolean;
  /**
   * Restrict results to these hosts. Used by Stage-B official-source recovery
   * to search the issuing authority's own site rather than the open web.
   *
   * A parameter rather than a `site:` prefix in the query text — the backend
   * takes this as a filter, whereas `site:` would be matched as literal words
   * and quietly return nothing.
   */
  includeDomains?: string[];
}): Promise<ConnectorResult<TavilyResult[]>> {
  if (isMocked("TAVILY")) {
    // Rank fixtures by query-term overlap so different campaigns/variants get
    // different (relevant) mock results, like a real search engine would.
    const fixture = params.leadType === "EXPORT" ? MOCK_TAVILY_EXPORT : MOCK_TAVILY_DOMESTIC;
    const terms = params.query.toLowerCase().split(/\s+/).filter((t) => t.length > 3);
    const results = fixture
      .map((r) => {
        const text = `${r.title} ${r.content}`.toLowerCase();
        const overlap = terms.filter((t) => text.includes(t)).length;
        return { r, overlap };
      })
      .sort((a, b) => b.overlap - a.overlap || (b.r.score ?? 0) - (a.r.score ?? 0))
      .slice(0, params.maxResults)
      .map(({ r }) => ({ ...r, raw: r }));
    await logConnectorCall({
      tool: "TAVILY",
      action: "search",
      requestSummary: params.query,
      success: true,
      mock: true,
    });
    return { ok: true, data: results, mock: true };
  }

  const key = apiKeyFor("TAVILY");
  if (!key) return notConfigured("TAVILY");

  const res = await callJsonApi<TavilyApiResponse>({
    tool: "TAVILY",
    action: "search",
    url: "https://api.tavily.com/search",
    headers: { Authorization: `Bearer ${key}` },
    body: {
      query: params.query,
      search_depth: "advanced", // richer snippets → far better free pre-scoring
      max_results: Math.min(params.maxResults, 20),
      include_answer: false,
      exclude_domains: EXCLUDED_DOMAINS,
      ...(params.includeDomains?.length ? { include_domains: params.includeDomains } : {}),
      ...(params.recentNews ? { topic: "news", days: 90 } : {}),
    },
    requestSummary: params.query,
    creditCost: 2, // advanced depth costs 2 Tavily credits
  });
  if (!res.ok) return res;

  const results: TavilyResult[] = (res.data.results ?? []).map((r) => ({
    title: r.title ?? "(untitled)",
    url: r.url,
    content: r.content ?? "",
    score: r.score,
    raw: r,
  }));
  return { ok: true, data: results, mock: false };
}
