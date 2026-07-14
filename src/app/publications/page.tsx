import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { TierBadge } from "@/components/badges";

export const dynamic = "force-dynamic";

const SCRAPE_COLOR: Record<string, string> = {
  PERMITTED: "text-emerald-600",
  UNCERTAIN: "text-amber-600",
  PROHIBITED: "text-rose-600",
};

export default async function PublicationsPage() {
  const [sources, active] = await Promise.all([
    prisma.publicationSource.findMany({ orderBy: [{ sourceTier: "asc" }, { name: "asc" }] }),
    prisma.publicationSource.count({ where: { active: true } }),
  ]);

  const bySector = new Map<string, number>();
  for (const s of sources) bySector.set(s.sector ?? "Other", (bySector.get(s.sector ?? "Other") ?? 0) + 1);

  return (
    <div>
      <PageTitle
        title="Publication Lead Monitor"
        subtitle="Registry of publications & media sources monitored for demand signals (new projects, capex, contractor awards, procurement notices). Signal collection runs through the Web Collector layer, respecting each source's terms."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Sources" value={sources.length} />
        <KpiCard label="Active" value={active} accent="text-emerald-600" />
        <KpiCard label="Sectors" value={bySector.size} />
        <KpiCard label="Scraping permitted" value={sources.filter((s) => s.scrapingStatus === "PERMITTED").length} hint="others: search/RSS/manual only" />
      </div>

      <SectionTitle>Sources</SectionTitle>
      <Table headers={["Publication", "Sector", "Geo", "Tier", "Access", "Scraping", "Collector", "Signals", "Qualified"]} empty={!sources.length}>
        {sources.map((s) => (
          <tr key={s.id} className="hover:bg-slate-50">
            <Td className="max-w-56">
              <span className={`font-medium ${s.active ? "text-slate-800" : "text-slate-400"}`}>{s.name}</span>
              {s.rssAvailable && <span className="ml-1 rounded bg-orange-100 px-1 text-[10px] text-orange-600">RSS</span>}
            </Td>
            <Td className="text-xs">{s.sector ?? "—"}</Td>
            <Td className="text-xs">{s.geography ?? "—"}</Td>
            <Td><TierBadge tier={s.sourceTier} /></Td>
            <Td className="text-xs">{s.accessMethod.toLowerCase()}</Td>
            <Td className={`text-xs font-medium ${SCRAPE_COLOR[s.scrapingStatus] ?? "text-slate-500"}`}>{s.scrapingStatus.toLowerCase()}</Td>
            <Td className="text-xs">{s.collectorType.toLowerCase()}</Td>
            <Td className="text-xs">{s.signalYield || "—"}</Td>
            <Td className="text-xs">{s.qualifiedYield || "—"}</Td>
          </tr>
        ))}
      </Table>
      <p className="mt-2 text-xs text-slate-400">
        Prohibited-scraping sources are monitored via search (Tavily) or official RSS only. Signal yield and qualified yield accumulate as the collectors run (Phase 5).
      </p>
    </div>
  );
}
