import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSettingInt } from "@/lib/settings";
import { usedToday, creditUsageSummary, llmSpendTotals } from "@/services/creditControl";
import { WindowBadge } from "@/components/badges";
import { PROCUREMENT_WINDOW_LABELS, type ProcurementWindow } from "@/lib/constants";
import { KpiCard } from "@/components/KpiCard";
import { Table, Td, SectionTitle, PageTitle } from "@/components/Table";
import { StatusBadge, PriorityBadge, RiskBadge, ScorePill } from "@/components/badges";

export const dynamic = "force-dynamic";

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export default async function DashboardPage() {
  const today = startOfToday();

  const [
    discoveredToday,
    domesticToday,
    exportToday,
    immediateHot,
    hot,
    qualified,
    needsVerification,
    needsEnrichment,
    clayEnriched,
    apolloEnriched,
    approved,
    rejected,
    exported,
    topNewToday,
    awaitingApproval,
    highScoreExport,
    highScoreDomestic,
    failedEnrichment,
    duplicateRisk,
    windowGroups,
    llmSummaryByTool,
    tavilyToday,
    firecrawlToday,
    llmToday,
    llmLimit,
    clayToday,
    apolloToday,
    nimbleToday,
    clayLimit,
    apolloLimit,
    nimbleLimit,
    totalLeads,
    totalEnriched,
    totalApproved,
    llmSpend,
  ] = await Promise.all([
    prisma.discoveredLead.count({ where: { createdAt: { gte: today } } }),
    prisma.discoveredLead.count({ where: { createdAt: { gte: today }, leadType: "DOMESTIC" } }),
    prisma.discoveredLead.count({ where: { createdAt: { gte: today }, leadType: "EXPORT" } }),
    prisma.discoveredLead.count({ where: { priorityBand: "IMMEDIATE_HOT", status: { notIn: ["REJECTED", "EXPORTED"] } } }),
    prisma.discoveredLead.count({ where: { priorityBand: "HOT", status: { notIn: ["REJECTED", "EXPORTED"] } } }),
    prisma.discoveredLead.count({ where: { priorityBand: "QUALIFIED_NURTURE", status: { notIn: ["REJECTED", "EXPORTED"] } } }),
    prisma.discoveredLead.count({ where: { status: "NEEDS_VERIFICATION" } }),
    prisma.discoveredLead.count({ where: { status: "NEEDS_ENRICHMENT" } }),
    prisma.discoveredLead.count({ where: { clayStatus: "ENRICHED" } }),
    prisma.discoveredLead.count({ where: { apolloStatus: "ENRICHED" } }),
    prisma.discoveredLead.count({ where: { status: "APPROVED_FOR_OUTREACH" } }),
    prisma.discoveredLead.count({ where: { status: "REJECTED" } }),
    prisma.discoveredLead.count({ where: { status: "EXPORTED" } }),
    prisma.discoveredLead.findMany({ where: { createdAt: { gte: today } }, orderBy: { score: "desc" }, take: 8, include: { company: true } }),
    prisma.discoveredLead.findMany({ where: { status: { in: ["QUALIFIED", "ENRICHED"] } }, orderBy: { score: "desc" }, take: 8, include: { company: true } }),
    prisma.discoveredLead.findMany({ where: { leadType: "EXPORT", status: { notIn: ["REJECTED", "EXPORTED"] } }, orderBy: { score: "desc" }, take: 5, include: { company: true } }),
    prisma.discoveredLead.findMany({ where: { leadType: "DOMESTIC", status: { notIn: ["REJECTED", "EXPORTED"] } }, orderBy: { score: "desc" }, take: 5, include: { company: true } }),
    prisma.discoveredLead.findMany({ where: { enrichmentStatus: "FAILED" }, take: 5, include: { company: true } }),
    prisma.discoveredLead.findMany({ where: { duplicateConfidence: { in: ["MEDIUM", "HIGH"] }, status: { not: "REJECTED" } }, take: 5, include: { company: true } }),
    prisma.discoveredLead.groupBy({
      by: ["procurementWindow"],
      where: { status: { notIn: ["REJECTED", "EXPORTED"] }, disposition: "LEAD_CANDIDATE", priorityBand: { not: "REJECT" } },
      _count: { _all: true },
    }),
    creditUsageSummary(),
    usedToday("TAVILY"),
    usedToday("FIRECRAWL"),
    usedToday("LLM"),
    getSettingInt("maxLlmCallsPerDay"),
    usedToday("CLAY"),
    usedToday("APOLLO"),
    usedToday("NIMBLE"),
    getSettingInt("maxClayEnrichmentsPerDay"),
    getSettingInt("maxApolloEnrichmentsPerDay"),
    getSettingInt("maxNimbleEnrichmentsPerDay"),
    prisma.discoveredLead.count(),
    prisma.discoveredLead.count({ where: { enrichmentStatus: "ENRICHED" } }),
    prisma.discoveredLead.count({ where: { status: { in: ["APPROVED_FOR_OUTREACH", "EXPORTED"] } } }),
    llmSpendTotals(),
  ]);

  const leadRow = (l: (typeof topNewToday)[number]) => (
    <tr key={l.id} className="hover:bg-slate-50">
      <Td>
        <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
          {l.projectName ?? l.company?.name ?? "(unnamed)"}
        </Link>
        <div className="text-xs text-slate-400">{l.company?.name}</div>
      </Td>
      <Td>{l.leadType === "EXPORT" ? l.country : l.state}</Td>
      <Td><ScorePill score={l.score} /></Td>
      <Td><PriorityBadge band={l.priorityBand} /></Td>
      <Td><StatusBadge status={l.status} /></Td>
    </tr>
  );
  const leadHeaders = ["Lead", "Geography", "Score", "Priority", "Status"];

  return (
    <div>
      <PageTitle title="Discovery Dashboard" subtitle="Pipeline health across discovery, verification, enrichment and approval." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <KpiCard label="Discovered today" value={discoveredToday} />
        <KpiCard label="Domestic today" value={domesticToday} />
        <KpiCard label="Export today" value={exportToday} />
        <KpiCard label="Immediate Hot" value={immediateHot} accent="text-red-600" />
        <KpiCard label="Hot leads" value={hot} accent="text-orange-500" />
        <KpiCard label="Qualified / Nurture" value={qualified} accent="text-amber-600" />
        <KpiCard label="Needs verification" value={needsVerification} accent="text-amber-600" />
        <KpiCard label="Needs enrichment" value={needsEnrichment} accent="text-violet-600" />
        <KpiCard label="Enriched by Clay" value={clayEnriched} />
        <KpiCard label="Enriched by Apollo" value={apolloEnriched} />
        <KpiCard label="Approved" value={approved} accent="text-emerald-600" />
        <KpiCard label="Rejected" value={rejected} accent="text-rose-500" />
        <KpiCard label="Exported to Command Center" value={exported} accent="text-teal-600" />
      </div>

      <SectionTitle>Procurement windows (active leads)</SectionTitle>
      <div className="mb-2 flex flex-wrap gap-2">
        {windowGroups
          .sort((a, b) => b._count._all - a._count._all)
          .map((g) => (
            <Link key={g.procurementWindow} href="/windows" className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-sm hover:bg-slate-50">
              <WindowBadge window={g.procurementWindow} />
              <b>{g._count._all}</b>
              <span className="text-slate-400">{PROCUREMENT_WINDOW_LABELS[g.procurementWindow as ProcurementWindow]?.split(" (")[0]}</span>
            </Link>
          ))}
        {!windowGroups.length && <span className="text-xs text-slate-400">No active leads yet — run a campaign.</span>}
      </div>

      <SectionTitle>Credit usage today</SectionTitle>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <KpiCard
          label="Claude API spend"
          value={`$${llmSpend.allTimeCost.toFixed(llmSpend.allTimeCost < 1 ? 4 : 2)}`}
          hint={`all-time · $${llmSpend.todayCost.toFixed(llmSpend.todayCost < 1 ? 4 : 2)} today · ${llmSpend.allTimeCalls} calls · this app only`}
          accent="text-violet-600"
        />
        <KpiCard label="Tavily searches" value={tavilyToday} />
        <KpiCard label="Firecrawl pages" value={firecrawlToday} />
        <KpiCard
          label="LLM analyses"
          value={`${llmToday} / ${llmLimit}`}
          accent={llmToday >= llmLimit ? "text-rose-600" : undefined}
          hint={llmSummaryByTool.LLM ? `$${llmSummaryByTool.LLM.creditCost.toFixed(2)} today` : "no real spend"}
        />
        <KpiCard label="Clay enrichments" value={`${clayToday} / ${clayLimit}`} accent={clayToday >= clayLimit ? "text-rose-600" : undefined} />
        <KpiCard label="Apollo enrichments" value={`${apolloToday} / ${apolloLimit}`} accent={apolloToday >= apolloLimit ? "text-rose-600" : undefined} />
        <KpiCard label="Nimble enrichments" value={`${nimbleToday} / ${nimbleLimit}`} hint="manual only" />
        <KpiCard label="Funnel" value={`${totalLeads} → ${totalEnriched} → ${totalApproved}`} hint="discovered → enriched → approved" />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div>
          <SectionTitle>Top new leads today</SectionTitle>
          <Table headers={leadHeaders} empty={!topNewToday.length}>{topNewToday.map(leadRow)}</Table>
        </div>
        <div>
          <SectionTitle>Leads awaiting approval</SectionTitle>
          <Table headers={leadHeaders} empty={!awaitingApproval.length}>{awaitingApproval.map(leadRow)}</Table>
        </div>
        <div>
          <SectionTitle>High-score export leads</SectionTitle>
          <Table headers={leadHeaders} empty={!highScoreExport.length}>{highScoreExport.map(leadRow)}</Table>
        </div>
        <div>
          <SectionTitle>High-score domestic project leads</SectionTitle>
          <Table headers={leadHeaders} empty={!highScoreDomestic.length}>{highScoreDomestic.map(leadRow)}</Table>
        </div>
        <div>
          <SectionTitle>Failed enrichment</SectionTitle>
          <Table headers={leadHeaders} empty={!failedEnrichment.length}>{failedEnrichment.map(leadRow)}</Table>
        </div>
        <div>
          <SectionTitle>Duplicate-risk leads</SectionTitle>
          <Table headers={["Lead", "Geography", "Score", "Risk", "Status"]} empty={!duplicateRisk.length}>
            {duplicateRisk.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50">
                <Td>
                  <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
                    {l.projectName ?? l.company?.name ?? "(unnamed)"}
                  </Link>
                </Td>
                <Td>{l.leadType === "EXPORT" ? l.country : l.state}</Td>
                <Td><ScorePill score={l.score} /></Td>
                <Td><RiskBadge risk={l.duplicateConfidence} /></Td>
                <Td><StatusBadge status={l.status} /></Td>
              </tr>
            ))}
          </Table>
        </div>
      </div>
    </div>
  );
}
