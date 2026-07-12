import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { ActionButton } from "@/components/ActionButton";
import { SIGNAL_TYPE_LABELS, LEAD_ENGINE_LABELS, type SignalType, type LeadEngineType } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function TriggerMonitoringPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; engine?: string }>;
}) {
  const { status, engine } = await searchParams;

  const triggers = await prisma.triggerEvent.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(engine ? { engineType: engine } : {}),
    },
    orderBy: { detectedAt: "desc" },
    take: 200,
    include: { lead: { include: { company: true } }, company: true },
  });

  const statusCounts = await prisma.triggerEvent.groupBy({ by: ["status"], _count: { _all: true } });
  const count = (s: string) => statusCounts.find((c) => c.status === s)?._count._all ?? 0;
  const engines = Array.from(new Set(triggers.map((t) => t.engineType)));

  return (
    <div>
      <PageTitle
        title="Trigger Monitoring"
        subtitle="Time-based events on discovered accounts — new contracts, branches, funding, plantation drives, procurement notices. Review and action them while they are fresh."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="New" value={count("NEW")} accent="text-red-600" />
        <KpiCard label="Reviewed" value={count("REVIEWED")} accent="text-amber-600" />
        <KpiCard label="Actioned" value={count("ACTIONED")} accent="text-emerald-600" />
        <KpiCard label="Dismissed" value={count("DISMISSED")} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Status:</span>
        <Link href="/triggers" className={`rounded-full px-2.5 py-1 ${!status ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>All</Link>
        {["NEW", "REVIEWED", "ACTIONED", "DISMISSED"].map((s) => (
          <Link key={s} href={`/triggers?status=${s}`} className={`rounded-full px-2.5 py-1 ${status === s ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
            {s.toLowerCase()}
          </Link>
        ))}
        {engines.length > 1 && (
          <>
            <span className="ml-3 text-slate-500">Engine:</span>
            {engines.map((e) => (
              <Link key={e} href={`/triggers?engine=${e}`} className={`rounded-full px-2.5 py-1 ${engine === e ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
                {LEAD_ENGINE_LABELS[e as LeadEngineType] ?? e}
              </Link>
            ))}
          </>
        )}
      </div>

      <Table headers={["Trigger", "Type", "Account / Lead", "Engine", "Event date", "Detected", "Status", "Actions"]} empty={!triggers.length}>
        {triggers.map((t) => (
          <tr key={t.id} className={`hover:bg-slate-50 ${t.status === "DISMISSED" ? "opacity-50" : ""}`}>
            <Td className="max-w-72 text-xs">
              <div className="font-medium">{t.title}</div>
              {t.description && <div className="text-slate-500">{t.description.slice(0, 120)}</div>}
              {t.sourceUrl && (
                <a href={t.sourceUrl} target="_blank" rel="noreferrer" className="block truncate text-[11px] text-slate-400 hover:underline">{t.sourceUrl}</a>
              )}
            </Td>
            <Td className="text-xs">{SIGNAL_TYPE_LABELS[t.triggerType as SignalType] ?? t.triggerType}</Td>
            <Td className="max-w-44 text-xs">
              {t.lead ? (
                <Link href={`/leads/${t.lead.id}`} className="text-blue-700 hover:underline">
                  {t.lead.projectName ?? t.lead.company?.name ?? "(lead)"}
                </Link>
              ) : (
                t.company?.name ?? "—"
              )}
            </Td>
            <Td className="text-xs">{LEAD_ENGINE_LABELS[t.engineType as LeadEngineType] ?? t.engineType}</Td>
            <Td className="text-xs">{t.eventDate ?? "—"}</Td>
            <Td className="text-xs">{new Date(t.detectedAt).toLocaleDateString()}</Td>
            <Td className="text-xs font-medium">{t.status}</Td>
            <Td>
              {t.status === "NEW" && (
                <div className="flex flex-col gap-1">
                  <ActionButton url={`/api/triggers/${t.id}`} method="PATCH" body={{ status: "REVIEWED" }} label="Reviewed" variant="neutral" small />
                  <ActionButton url={`/api/triggers/${t.id}`} method="PATCH" body={{ status: "ACTIONED" }} label="Actioned" variant="success" small />
                  <ActionButton url={`/api/triggers/${t.id}`} method="PATCH" body={{ status: "DISMISSED" }} label="Dismiss" variant="danger" small />
                </div>
              )}
              {t.status === "REVIEWED" && (
                <ActionButton url={`/api/triggers/${t.id}`} method="PATCH" body={{ status: "ACTIONED" }} label="Actioned" variant="success" small />
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
