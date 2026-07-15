import { prisma } from "@/lib/prisma";
import { getSettingInt } from "@/lib/settings";
import { PageTitle, Table, Td } from "@/components/Table";
import { ActionButton } from "@/components/ActionButton";
import { RiskBadge, ScorePill } from "@/components/badges";
import { AgentSuggestion } from "@/components/AgentSuggestion";
import { AgentTriageButton } from "@/components/AgentTriageButton";
import type { AgentAction } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function SourceReviewPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const filter = status ?? "ALL";

  const [results, minFirecrawl, recs] = await Promise.all([
    prisma.rawSearchResult.findMany({
      where: filter === "ALL" ? {} : { processingStatus: filter },
      orderBy: [{ preScore: "desc" }, { discoveredAt: "desc" }],
      take: 100,
      include: {
        run: { include: { campaign: true } },
        sourcePages: { where: { status: "EXTRACTED" }, take: 1 },
        lead: { select: { id: true } },
      },
    }),
    getSettingInt("minScoreForFirecrawl"),
    prisma.agentRecommendation.findMany({ where: { queue: "SOURCE_REVIEW", status: "PENDING" } }),
  ]);
  const recByTarget = new Map(recs.map((r) => [r.targetId, r]));

  const filters = ["ALL", "NEW", "EXTRACTED", "CONVERTED", "SKIPPED_LOW_SCORE", "REJECTED", "WATCHLIST"];

  return (
    <div>
      <PageTitle
        title="Source Review Queue"
        subtitle={`Raw discovery results. Extract with Firecrawl (pre-score ≥ ${minFirecrawl} only), then convert good sources into leads.`}
        actions={<AgentTriageButton queue="SOURCE_REVIEW" />}
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {filters.map((f) => (
          <a
            key={f}
            href={f === "ALL" ? "/source-review" : `/source-review?status=${f}`}
            className={`rounded-full px-3 py-1 text-xs font-medium ${filter === f ? "bg-blue-600 text-white" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"}`}
          >
            {f.replace(/_/g, " ")}
          </a>
        ))}
      </div>

      <Table
        headers={["Campaign / Query", "Result", "Product match", "Pre-score", "Dup risk", "Status", "Actions"]}
        empty={!results.length}
      >
        {results.map((r) => {
          const products: string[] = r.productMatch ? JSON.parse(r.productMatch) : [];
          const extracted = r.sourcePages[0];
          const canExtract = r.preScore >= minFirecrawl && r.duplicateRisk !== "HIGH" && !extracted && !r.lead;
          const rec = recByTarget.get(r.id);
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
                <div className="line-clamp-2 text-xs text-slate-500">{r.snippet}</div>
                {extracted && (
                  <div className="mt-1 rounded bg-emerald-50 p-1.5 text-xs text-emerald-800">
                    <span className="font-medium">Firecrawl extract:</span> {extracted.summary?.slice(0, 200)}…
                  </div>
                )}
                {r.relevanceReason && <div className="mt-0.5 text-[11px] text-slate-400">{r.relevanceReason}</div>}
              </Td>
              <Td className="max-w-40 text-xs">{products.length ? products.slice(0, 3).join(", ") : <span className="text-slate-400">none</span>}</Td>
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
    </div>
  );
}
