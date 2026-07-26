import { prisma } from "@/lib/prisma";
import { getSettingInt } from "@/lib/settings";
import { PageTitle, Table, Td } from "@/components/Table";
import { ActionButton } from "@/components/ActionButton";
import { RiskBadge, ScorePill } from "@/components/badges";
import { AgentSuggestion } from "@/components/AgentSuggestion";
import { AgentTriageButton } from "@/components/AgentTriageButton";
import { assessSource, type AgentAction } from "@/lib/constants";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

/**
 * Views, not raw statuses.
 *
 * The queue previously defaulted to ALL and took the first 100 of 674 rows with
 * no count and no pagination — so two thirds of it was unreachable, and most of
 * what was visible had already been decided. A reviewer opening this page wants
 * the rows still awaiting a decision, which is what "Needs review" shows.
 */
const VIEWS = {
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

type ViewKey = keyof typeof VIEWS;

/** Working queue first, archive last. */
const VIEW_ORDER: ViewKey[] = [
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

export default async function SourceReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; view?: string; page?: string }>;
}) {
  const params = await searchParams;
  // `status` was the original query param; keep honouring it so existing links work.
  const requested = params.view ?? params.status ?? "NEEDS_REVIEW";
  const view: ViewKey = requested in VIEWS ? (requested as ViewKey) : "NEEDS_REVIEW";
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const where: Prisma.RawSearchResultWhereInput = VIEWS[view].where;

  const [results, total, minFirecrawl, recs, counts] = await Promise.all([
    prisma.rawSearchResult.findMany({
      where,
      orderBy: [{ preScore: "desc" }, { discoveredAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        run: { include: { campaign: true } },
        sourcePages: { where: { status: "EXTRACTED" }, take: 1 },
        lead: { select: { id: true } },
      },
    }),
    prisma.rawSearchResult.count({ where }),
    getSettingInt("minScoreForFirecrawl"),
    prisma.agentRecommendation.findMany({ where: { queue: "SOURCE_REVIEW", status: "PENDING" } }),
    Promise.all(
      VIEW_ORDER.map(async (k) => [k, await prisma.rawSearchResult.count({ where: VIEWS[k].where })] as const)
    ),
  ]);

  const recByTarget = new Map(recs.map((r) => [r.targetId, r]));
  const countFor = (k: ViewKey) => counts.find(([key]) => key === k)?.[1] ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (k: ViewKey, p = 1) => `/source-review?view=${k}${p > 1 ? `&page=${p}` : ""}`;

  return (
    <div>
      <PageTitle
        title="Source Review Queue"
        subtitle={`Raw discovery results. Extract with Firecrawl (pre-score ≥ ${minFirecrawl} only), then convert good sources into leads.`}
        actions={<AgentTriageButton queue="SOURCE_REVIEW" />}
      />

      <div className="mb-3 flex flex-wrap gap-1.5">
        {VIEW_ORDER.map((k) => {
          const active = k === view;
          const n = countFor(k);
          return (
            <a
              key={k}
              href={href(k)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                active
                  ? "bg-blue-600 text-white"
                  : n === 0
                    ? "border border-slate-100 bg-slate-50 text-slate-300"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {VIEWS[k].label}
              <span className={`ml-1.5 tabular-nums ${active ? "text-blue-100" : "text-slate-400"}`}>{n}</span>
            </a>
          );
        })}
      </div>

      <p className="mb-4 text-xs text-slate-500">
        {VIEWS[view].hint}
        {total > 0 && (
          <>
            {" "}
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}.
          </>
        )}
      </p>

      <Table
        headers={["Campaign / Query", "Result", "Product match", "Pre-score", "Dup risk", "Status", "Actions"]}
        empty={!results.length}
      >
        {results.map((r) => {
          const products: string[] = r.productMatch ? JSON.parse(r.productMatch) : [];
          const extracted = r.sourcePages[0];
          const canExtract = r.preScore >= minFirecrawl && r.duplicateRisk !== "HIGH" && !extracted && !r.lead;
          const rec = recByTarget.get(r.id);
          const source = assessSource(r.url);
          return (
            <tr key={r.id} className="hover:bg-slate-50">
              <Td className="max-w-48">
                <div className="text-xs font-medium text-slate-700">{r.run.campaign.name}</div>
                <div className="truncate text-xs text-slate-400" title={r.query}>{r.query}</div>
              </Td>
              <Td className="max-w-md">
                <a href={r.url} target="_blank" rel="noreferrer" className="font-medium text-blue-700 hover:underline">
                  {r.title}
                </a>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span
                    className={`rounded px-1 py-0.5 ${
                      source.tier <= 2
                        ? "bg-emerald-50 text-emerald-700"
                        : source.tier === 3
                          ? "bg-amber-50 text-amber-700"
                          : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    Tier {source.tier} · {source.role.toLowerCase().replace(/_/g, " ")}
                  </span>
                  {/* A search-results page is never a specific opportunity, and
                      ranking these like real tenders was a documented failure. */}
                  {source.isSearchOrCategoryPage && (
                    <span className="rounded bg-rose-50 px-1 py-0.5 text-rose-700">search / category page</span>
                  )}
                </div>
                <div className="line-clamp-2 text-xs text-slate-500">{r.snippet}</div>
                {extracted && (
                  <div className="mt-1 rounded bg-emerald-50 p-1.5 text-xs text-emerald-800">
                    <span className="font-medium">Firecrawl extract:</span> {extracted.summary?.slice(0, 200)}…
                  </div>
                )}
                {r.relevanceReason && <div className="mt-0.5 text-[11px] text-slate-400">{r.relevanceReason}</div>}
              </Td>
              <Td className="max-w-40 text-xs">
                {products.length ? products.slice(0, 3).join(", ") : <span className="text-slate-400">none</span>}
              </Td>
              <Td><ScorePill score={r.preScore} /></Td>
              <Td><RiskBadge risk={r.duplicateRisk} /></Td>
              <Td className="text-xs">{r.processingStatus.replace(/_/g, " ")}</Td>
              <Td>
                {rec && (
                  <AgentSuggestion
                    recId={rec.id} queue="SOURCE_REVIEW" action={rec.action as AgentAction}
                    confidence={rec.confidence} reasoning={rec.reasoning} source={rec.source} targetId={r.id}
                  />
                )}
                <div className="flex flex-wrap gap-1">
                  {canExtract && <ActionButton url={`/api/results/${r.id}/extract`} label="Extract (Firecrawl)" variant="warn" small />}
                  {!r.lead && r.processingStatus !== "REJECTED" && (
                    <ActionButton url={`/api/results/${r.id}/convert`} label="Approve → Lead" variant="success" small />
                  )}
                  {r.lead && <a href={`/leads/${r.lead.id}`} className="text-xs text-blue-600 underline">View lead</a>}
                  {!r.lead && r.processingStatus !== "REJECTED" && (
                    <ActionButton url={`/api/results/${r.id}`} method="PATCH" body={{ processingStatus: "REJECTED" }} label="Reject" variant="danger" small />
                  )}
                  {!r.lead && r.processingStatus !== "WATCHLIST" && r.processingStatus !== "REJECTED" && (
                    <ActionButton url={`/api/results/${r.id}`} method="PATCH" body={{ processingStatus: "WATCHLIST" }} label="Watchlist" variant="neutral" small />
                  )}
                </div>
              </Td>
            </tr>
          );
        })}
      </Table>

      {pages > 1 && (
        <div className="mt-4 flex items-center gap-2 text-xs">
          {page > 1 && (
            <a href={href(view, page - 1)} className="rounded border border-slate-200 bg-white px-2.5 py-1 text-slate-600 hover:bg-slate-100">
              ← Previous
            </a>
          )}
          <span className="text-slate-500">
            Page {page} of {pages}
          </span>
          {page < pages && (
            <a href={href(view, page + 1)} className="rounded border border-slate-200 bg-white px-2.5 py-1 text-slate-600 hover:bg-slate-100">
              Next →
            </a>
          )}
        </div>
      )}
    </div>
  );
}
