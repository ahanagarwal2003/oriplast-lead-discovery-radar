import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { ACCOUNT_SOURCE_TYPE_LABELS, type AccountSourceType } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function SourcesPage() {
  const accounts = await prisma.company.findMany({
    select: { originSource: true, fitScore: true, _count: { select: { leads: true } } },
    take: 20000,
  });

  // Aggregate the funnel by origin source.
  const agg = new Map<string, { accounts: number; withLead: number; fitSum: number }>();
  for (const a of accounts) {
    const g = agg.get(a.originSource) ?? { accounts: 0, withLead: 0, fitSum: 0 };
    g.accounts++;
    if (a._count.leads > 0) g.withLead++;
    g.fitSum += a.fitScore;
    agg.set(a.originSource, g);
  }
  const sourceRows = [...agg.entries()].map(([source, g]) => ({ source, ...g, avgFit: g.accounts ? Math.round(g.fitSum / g.accounts) : 0, leadRate: g.accounts ? Math.round((g.withLead / g.accounts) * 100) : 0 })).sort((a, b) => b.accounts - a.accounts);

  const [pubs, collectors, imports] = await Promise.all([
    prisma.publicationSource.findMany({ select: { name: true, signalYield: true, qualifiedYield: true }, orderBy: { qualifiedYield: "desc" }, take: 20 }),
    prisma.webCollector.findMany({ select: { name: true, recordsCollected: true, qualifiedYield: true, duplicateYield: true }, orderBy: { recordsCollected: "desc" }, take: 20 }),
    prisma.directoryImport.aggregate({ _sum: { recordCount: true, promotedCount: true, duplicateCount: true } }),
  ]);

  return (
    <div>
      <PageTitle
        title="Source Quality Dashboard"
        subtitle="Which channels build the universe and convert it to leads. Compare origin sources, publications, collectors and directory imports by yield and quality."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Total accounts" value={accounts.length} />
        <KpiCard label="Distinct sources" value={sourceRows.length} />
        <KpiCard label="Directory promoted" value={imports._sum.promotedCount ?? 0} />
        <KpiCard label="Directory dupes" value={imports._sum.duplicateCount ?? 0} accent="text-amber-600" />
      </div>

      <SectionTitle>Accounts by origin source</SectionTitle>
      <Table headers={["Source", "Accounts", "Became leads", "Lead rate", "Avg fit"]} empty={!sourceRows.length}>
        {sourceRows.map((r) => (
          <tr key={r.source} className="hover:bg-slate-50">
            <Td className="text-xs font-medium">{ACCOUNT_SOURCE_TYPE_LABELS[r.source as AccountSourceType] ?? r.source}</Td>
            <Td className="text-xs">{r.accounts}</Td>
            <Td className="text-xs">{r.withLead}</Td>
            <Td className="text-xs text-blue-600">{r.leadRate}%</Td>
            <Td className="text-xs">{r.avgFit}</Td>
          </tr>
        ))}
      </Table>

      <SectionTitle>Publications</SectionTitle>
      <Table headers={["Publication", "Signals", "Qualified"]} empty={!pubs.length}>
        {pubs.map((p) => (
          <tr key={p.name} className="hover:bg-slate-50">
            <Td className="text-xs">{p.name}</Td>
            <Td className="text-xs">{p.signalYield || "—"}</Td>
            <Td className="text-xs text-blue-600">{p.qualifiedYield || "—"}</Td>
          </tr>
        ))}
      </Table>

      <SectionTitle>Collectors</SectionTitle>
      <Table headers={["Collector", "Records", "Qualified", "Duplicates"]} empty={!collectors.length}>
        {collectors.map((c) => (
          <tr key={c.name} className="hover:bg-slate-50">
            <Td className="text-xs">{c.name}</Td>
            <Td className="text-xs">{c.recordsCollected}</Td>
            <Td className="text-xs text-blue-600">{c.qualifiedYield}</Td>
            <Td className="text-xs text-amber-600">{c.duplicateYield}</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
