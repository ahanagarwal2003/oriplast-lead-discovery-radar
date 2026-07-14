import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { ActionButton } from "@/components/ActionButton";
import { CAMPAIGN_TYPE_LABELS, type CampaignType } from "@/lib/constants";

export const dynamic = "force-dynamic";

function ratio(cost: number, count: number): string {
  if (!count) return "—";
  return `${(cost / count).toFixed(1)}`;
}

export default async function RoiPage() {
  const campaigns = await prisma.discoveryCampaign.findMany({
    include: { metrics: { orderBy: { snapshotDate: "desc" }, take: 1 } },
    orderBy: { name: "asc" },
  });

  const rows = campaigns
    .map((c) => ({ c, m: c.metrics[0] }))
    .filter((r) => r.m);

  const totals = rows.reduce(
    (acc, { m }) => {
      acc.leads += m!.leads; acc.qualified += m!.qualified; acc.hot += m!.hot;
      acc.enriched += m!.enriched; acc.orders += m!.orders; acc.creditCost += m!.creditCost;
      return acc;
    },
    { leads: 0, qualified: 0, hot: 0, enriched: 0, orders: 0, creditCost: 0 }
  );

  return (
    <div>
      <PageTitle
        title="Campaign ROI"
        subtitle="Per-campaign funnel, cost and conversion from the latest metric snapshot. The dashboard learns which campaigns and sources actually produce qualified opportunities and orders."
        actions={<ActionButton url="/api/roi/refresh" label="Refresh metrics" variant="neutral" />}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <KpiCard label="Leads" value={totals.leads} />
        <KpiCard label="Qualified" value={totals.qualified} accent="text-blue-600" />
        <KpiCard label="Hot" value={totals.hot} accent="text-rose-600" />
        <KpiCard label="Enriched" value={totals.enriched} />
        <KpiCard label="Enrich credits" value={totals.creditCost.toFixed(0)} hint={`${ratio(totals.creditCost, totals.qualified)} / qualified`} />
      </div>

      <SectionTitle>By campaign</SectionTitle>
      <Table headers={["Campaign", "Type", "Universe", "Leads", "Qual", "Hot", "Enriched", "Credits", "Cost/qual", "Dup%", "FP%"]} empty={!rows.length}>
        {rows.map(({ c, m }) => (
          <tr key={c.id} className="hover:bg-slate-50">
            <Td className="max-w-48 font-medium text-slate-800">{c.name}</Td>
            <Td className="text-[11px]">{CAMPAIGN_TYPE_LABELS[c.campaignType as CampaignType] ?? c.campaignType}</Td>
            <Td className="text-xs">{m!.universeRecords}</Td>
            <Td className="text-xs">{m!.leads}</Td>
            <Td className="text-xs text-blue-600">{m!.qualified}</Td>
            <Td className="text-xs text-rose-600">{m!.hot}</Td>
            <Td className="text-xs">{m!.enriched}</Td>
            <Td className="text-xs">{m!.creditCost.toFixed(0)}</Td>
            <Td className="text-xs">{ratio(m!.creditCost, m!.qualified)}</Td>
            <Td className="text-xs">{Math.round(m!.duplicateRate * 100)}%</Td>
            <Td className="text-xs">{Math.round(m!.falsePositiveRate * 100)}%</Td>
          </tr>
        ))}
      </Table>
      <p className="mt-2 text-xs text-slate-400">
        Snapshots refresh automatically after each campaign run, or on demand. Revenue/margin and cost-per-order populate once sales outcomes are recorded.
      </p>
    </div>
  );
}
