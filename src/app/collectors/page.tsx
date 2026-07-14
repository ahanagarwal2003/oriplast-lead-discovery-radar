import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { ActionButton } from "@/components/ActionButton";
import { RiskBadge } from "@/components/badges";
import { CollectorCreateForm, CollectorIngestForm } from "@/components/CollectorForms";
import { COLLECTOR_TYPE_LABELS, type CollectorType } from "@/lib/constants";

export const dynamic = "force-dynamic";

const ROBOTS_COLOR: Record<string, string> = { ALLOWED: "text-emerald-600", DISALLOWED: "text-rose-600", UNKNOWN: "text-amber-600" };

export default async function CollectorsPage({ searchParams }: { searchParams: Promise<{ collector?: string }> }) {
  const { collector: collectorId } = await searchParams;

  const collectors = await prisma.webCollector.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { records: true, runs: true } } } });
  const selected = collectorId ?? collectors[0]?.id;
  const selectedCollector = collectors.find((c) => c.id === selected);
  const [records, runs] = selected
    ? await Promise.all([
        prisma.collectorRecord.findMany({ where: { collectorId: selected }, orderBy: { createdAt: "desc" }, take: 100 }),
        prisma.collectorRun.findMany({ where: { collectorId: selected }, orderBy: { startedAt: "desc" }, take: 8 }),
      ])
    : [[], []];

  return (
    <div>
      <PageTitle
        title="Web Collector Management"
        subtitle="Registry of compliant collectors (Scrapy / ParseHub / RSS / CSV). Spiders run externally; job outputs are imported here, deduped and promoted to Universe Records. Robots/terms/login are enforced; any collector can be shut off."
        actions={<CollectorCreateForm />}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Collectors" value={collectors.length} />
        <KpiCard label="Active" value={collectors.filter((c) => c.active).length} accent="text-emerald-600" />
        <KpiCard label="Records collected" value={collectors.reduce((s, c) => s + c.recordsCollected, 0)} />
        <KpiCard label="Promoted (qualified)" value={collectors.reduce((s, c) => s + c.qualifiedYield, 0)} accent="text-blue-600" />
      </div>

      <SectionTitle>Collectors</SectionTitle>
      <Table headers={["Collector", "Type", "Domain", "robots", "Login", "Terms", "Records", "Status", ""]} empty={!collectors.length}>
        {collectors.map((c) => (
          <tr key={c.id} className={`hover:bg-slate-50 ${c.id === selected ? "bg-blue-50/40" : ""}`}>
            <Td><Link href={`/collectors?collector=${c.id}`} className="font-medium text-blue-700 hover:underline">{c.name}</Link></Td>
            <Td className="text-xs">{COLLECTOR_TYPE_LABELS[c.collectorType as CollectorType] ?? c.collectorType}</Td>
            <Td className="text-xs">{c.domain ?? "—"}</Td>
            <Td className={`text-[11px] font-medium ${ROBOTS_COLOR[c.robotsStatus]}`}>{c.robotsStatus.toLowerCase()}</Td>
            <Td className="text-xs">{c.loginRequired ? "yes" : "no"}</Td>
            <Td className="text-xs">{c.termsReviewed ? "✓" : "—"}</Td>
            <Td className="text-xs">{c.recordsCollected}</Td>
            <Td className={`text-xs font-medium ${c.active ? "text-emerald-600" : "text-slate-400"}`}>{c.active ? "active" : "shut off"}</Td>
            <Td>
              <ActionButton url={`/api/collectors/${c.id}/ingest`} body={{ action: "toggle", active: !c.active }} label={c.active ? "Shut off" : "Reactivate"} variant={c.active ? "warn" : "success"} small />
            </Td>
          </tr>
        ))}
      </Table>

      {selectedCollector && (
        <>
          <SectionTitle>{selectedCollector.name} — ingest &amp; records</SectionTitle>
          <CollectorIngestForm collectorId={selectedCollector.id} />
          {runs.length > 0 && (
            <p className="mb-2 text-xs text-slate-500">
              Recent runs: {runs.map((r) => `${r.status.toLowerCase()} (${r.recordCount})`).join(" · ")}
            </p>
          )}
          <Table headers={["Company / Title", "Signal", "Source", "Geo", "Dup", "Status", ""]} empty={!records.length}>
            {records.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <Td className="max-w-56"><span className="font-medium text-slate-800">{r.company ?? r.title ?? "(item)"}</span>{r.snippet && <div className="max-w-56 truncate text-[11px] text-slate-400">{r.snippet}</div>}</Td>
                <Td className="text-[11px]">{r.signalType ?? "—"}</Td>
                <Td className="max-w-40 truncate text-[11px] text-blue-600">{r.sourceUrl ?? "—"}</Td>
                <Td className="text-xs">{r.geography ?? "—"}</Td>
                <Td>{r.duplicateRisk === "NONE" ? <span className="text-xs text-slate-400">—</span> : <RiskBadge risk={r.duplicateRisk} />}</Td>
                <Td className="text-[11px]">{r.status === "PROMOTED_ACCOUNT" ? <span className="text-emerald-600">promoted</span> : r.status.toLowerCase()}</Td>
                <Td>{r.status === "NEW" && r.duplicateRisk !== "HIGH" && <ActionButton url={`/api/collectors/record/${r.id}/promote`} label="Promote" variant="neutral" small />}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}
