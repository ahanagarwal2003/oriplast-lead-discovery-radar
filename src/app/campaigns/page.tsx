import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { isConfigured, isMocked } from "@/lib/env";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { ActionButton } from "@/components/ActionButton";
import { CampaignForm } from "@/components/CampaignForm";
import { ScheduleControl } from "@/components/ScheduleControl";
import { CAMPAIGN_TYPE_LABELS, ENGINES_WITHOUT_WEB_SUPPLY, RECURRENCE_INTERVAL_DAYS, type CampaignType, type LeadEngineType, type Recurrence } from "@/lib/constants";

// Next scheduled run for a recurring campaign (null = not recurring).
function nextRunLabel(recurrence: string | null, lastRunAt: Date | null): string | null {
  if (!recurrence || !(recurrence in RECURRENCE_INTERVAL_DAYS)) return null;
  if (!lastRunAt) return "Due now";
  const next = new Date(lastRunAt.getTime() + RECURRENCE_INTERVAL_DAYS[recurrence as Recurrence] * 86400000);
  return next.getTime() <= Date.now() ? "Due now" : next.toLocaleDateString();
}

export const dynamic = "force-dynamic";

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;

  const campaigns = await prisma.discoveryCampaign.findMany({
    where: { ...(type ? { campaignType: type } : {}) },
    orderBy: [{ leadType: "asc" }, { name: "asc" }],
    include: {
      runs: { orderBy: { startedAt: "desc" }, take: 1, include: { _count: { select: { results: true } } } },
      metrics: { orderBy: { snapshotDate: "desc" }, take: 1 },
      _count: { select: { variants: true } },
    },
  });

  const typeCounts = await prisma.discoveryCampaign.groupBy({ by: ["campaignType"], _count: { _all: true } });
  const countByType = new Map(typeCounts.map((g) => [g.campaignType, g._count._all]));
  const totalCampaigns = typeCounts.reduce((s, g) => s + g._count._all, 0);

  const tavilyReady = isConfigured("TAVILY");
  const mocked = isMocked("TAVILY");

  const renderRows = (leadType: string) =>
    campaigns
      .filter((c) => c.leadType === leadType)
      .map((c) => {
        const lastRun = c.runs[0];
        const m = c.metrics[0];
        return (
          <tr key={c.id} className="hover:bg-slate-50">
            <Td>
              <div className="font-medium text-slate-800">{c.name}</div>
              <div className="max-w-md truncate text-xs text-slate-400" title={c.queryTemplate}>{c.queryTemplate}</div>
            </Td>
            <Td className="text-[11px]">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{CAMPAIGN_TYPE_LABELS[c.campaignType as CampaignType] ?? c.campaignType}</span>
            </Td>
            <Td className="text-xs">{c.engineType.replace(/_/g, " ").toLowerCase()}</Td>
            <Td>{c.geography}</Td>
            <Td className="text-xs">
              {c._count.variants} variant(s)
              {c._count.variants === 0 && <div className="text-slate-400">falls back to template</div>}
            </Td>
            <Td className="text-xs">
              {m ? (
                <span title="leads · qualified · hot (latest snapshot)">
                  {m.leads}L · {m.qualified}Q · <span className="text-rose-600">{m.hot}H</span>
                </span>
              ) : (
                <span className="text-slate-400">—</span>
              )}
            </Td>
            <Td>
              <span className={`text-xs font-medium ${c.status === "ACTIVE" ? "text-emerald-600" : "text-slate-400"}`}>{c.status}</span>
            </Td>
            <Td className="text-xs">
              <ScheduleControl campaignId={c.id} recurrence={c.recurrence} />
              {(() => {
                // A campaign on an engine the web cannot supply stays schedulable
                // and stays due — the scheduler just declines to spend on it. Say
                // so here, or "Due now" that never runs reads as a broken cron.
                const noWebSupply = ENGINES_WITHOUT_WEB_SUPPLY[c.engineType as LeadEngineType];
                if (noWebSupply && c.recurrence) {
                  return (
                    <div className="mt-0.5 text-amber-600" title={noWebSupply}>
                      Not run on a schedule — web search returns no buyers for this engine. Use “Run now” to check again.
                    </div>
                  );
                }
                const nr = nextRunLabel(c.recurrence, c.lastRunAt);
                return nr ? <div className={`mt-0.5 ${nr === "Due now" ? "text-amber-600" : "text-slate-400"}`}>Next: {nr}</div> : null;
              })()}
            </Td>
            <Td className="text-xs">
              {c.lastRunAt ? new Date(c.lastRunAt).toLocaleString() : "Never"}
              {lastRun && <div className="text-slate-400">{lastRun._count.results} results · {lastRun.status}</div>}
            </Td>
            <Td>
              <div className="flex flex-col gap-1">
                <ActionButton url={`/api/campaigns/${c.id}/run`} label="Run now" small />
                <ActionButton url={`/api/campaigns/${c.id}/variants`} label="Generate variants" variant="neutral" small />
              </div>
            </Td>
          </tr>
        );
      });

  const headers = ["Campaign", "Type", "Engine", "Geography", "Query variants", "Funnel", "Status", "Schedule", "Last run", "Actions"];

  return (
    <div>
      <PageTitle
        title="Search Campaigns"
        subtitle="Reusable discovery & prospecting campaigns across every channel. Run manually with 'Run now', or set a Weekly/Monthly schedule and let /api/cron/tick run them autonomously (discovery only — enrichment stays human-approved). Results land in the Source Review Queue."
        actions={<CampaignForm />}
      />

      {!tavilyReady && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          ⚠️ Tavily is not configured — add TAVILY_API_KEY to .env or set MOCK_CONNECTORS=true to test without credits.
        </div>
      )}
      {mocked && (
        <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-800">
          🧪 Mock mode is ON — campaign runs return realistic sample data and consume no API credits.
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Type:</span>
        <Link href="/campaigns" className={`rounded-full px-2.5 py-1 ${!type ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>All ({totalCampaigns})</Link>
        {[...countByType.keys()].map((t) => (
          <Link key={t} href={`/campaigns?type=${t}`} className={`rounded-full px-2.5 py-1 ${type === t ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
            {CAMPAIGN_TYPE_LABELS[t as CampaignType] ?? t} ({countByType.get(t) ?? 0})
          </Link>
        ))}
      </div>

      <SectionTitle>Domestic campaigns ({campaigns.filter((c) => c.leadType === "DOMESTIC").length})</SectionTitle>
      <Table headers={headers} empty={!campaigns.some((c) => c.leadType === "DOMESTIC")}>{renderRows("DOMESTIC")}</Table>

      <SectionTitle>Export campaigns ({campaigns.filter((c) => c.leadType === "EXPORT").length})</SectionTitle>
      <Table headers={headers} empty={!campaigns.some((c) => c.leadType === "EXPORT")}>{renderRows("EXPORT")}</Table>
    </div>
  );
}
