import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { ScorePill } from "@/components/badges";
import {
  ACCOUNT_LIFECYCLE_STAGES,
  ACCOUNT_LIFECYCLE_LABELS,
  ACCOUNT_SOURCE_TYPE_LABELS,
  type AccountLifecycleStage,
  type AccountSourceType,
} from "@/lib/constants";

export const dynamic = "force-dynamic";

const FIT_BAND_COLOR: Record<string, string> = {
  HIGH_FIT: "text-emerald-600",
  MEDIUM_FIT: "text-blue-600",
  LOW_FIT: "text-amber-600",
  POOR_FIT: "text-slate-400",
};

export default async function AccountUniversePage({ searchParams }: { searchParams: Promise<{ stage?: string; source?: string }> }) {
  const { stage, source } = await searchParams;

  const where = {
    ...(stage ? { lifecycleStage: stage } : {}),
    ...(source ? { originSource: source } : {}),
  };

  const [accounts, byStage, bySource, total, prospectsNoLead] = await Promise.all([
    prisma.company.findMany({
      where,
      include: {
        _count: { select: { leads: true, industryCodes: true } },
        industryCodes: { include: { industryCode: true }, take: 2 },
      },
      orderBy: [{ fitScore: "desc" }, { updatedAt: "desc" }],
      take: 200,
    }),
    prisma.company.groupBy({ by: ["lifecycleStage"], _count: { _all: true } }),
    prisma.company.groupBy({ by: ["originSource"], _count: { _all: true } }),
    prisma.company.count(),
    prisma.company.count({ where: { leads: { none: {} }, fitBand: { in: ["HIGH_FIT", "MEDIUM_FIT"] } } }),
  ]);

  const stageCounts = new Map(byStage.map((g) => [g.lifecycleStage, g._count._all]));
  const sourceCounts = new Map(bySource.map((g) => [g.originSource, g._count._all]));

  return (
    <div>
      <PageTitle
        title="Account Universe"
        subtitle="The durable account pool across every channel. A structurally-suitable account can sit at Prospect indefinitely with no live requirement — a lead is only created once a demand signal appears."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Total accounts" value={total} />
        <KpiCard label="High/medium-fit prospects" value={prospectsNoLead} hint="structurally suitable, no live lead yet" accent="text-blue-600" />
        <KpiCard label="Universe records" value={stageCounts.get("UNIVERSE_RECORD") ?? 0} hint="no enrichment spent" />
        <KpiCard label="Became leads" value={stageCounts.get("LEAD") ?? 0} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Lifecycle:</span>
        <Link href="/accounts/universe" className={`rounded-full px-2.5 py-1 ${!stage ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>All</Link>
        {ACCOUNT_LIFECYCLE_STAGES.map((s) => (
          <Link key={s} href={`/accounts/universe?stage=${s}${source ? `&source=${source}` : ""}`} className={`rounded-full px-2.5 py-1 ${stage === s ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
            {ACCOUNT_LIFECYCLE_LABELS[s as AccountLifecycleStage]} ({stageCounts.get(s) ?? 0})
          </Link>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Origin:</span>
        <Link href={`/accounts/universe${stage ? `?stage=${stage}` : ""}`} className={`rounded-full px-2.5 py-1 ${!source ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>All</Link>
        {[...sourceCounts.keys()].map((s) => (
          <Link key={s} href={`/accounts/universe?source=${s}${stage ? `&stage=${stage}` : ""}`} className={`rounded-full px-2.5 py-1 ${source === s ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
            {ACCOUNT_SOURCE_TYPE_LABELS[s as AccountSourceType] ?? s} ({sourceCounts.get(s) ?? 0})
          </Link>
        ))}
      </div>

      <SectionTitle>Accounts</SectionTitle>
      <Table headers={["Account", "Lifecycle", "Fit", "Origin", "Industry", "Geography", "Leads"]} empty={!accounts.length}>
        {accounts.map((a) => (
          <tr key={a.id} className="hover:bg-slate-50">
            <Td className="max-w-56">
              <span className="font-medium text-slate-800">{a.name}</span>
              {a.website && <div className="text-[11px] text-slate-400">{a.domain ?? a.website}</div>}
            </Td>
            <Td className="text-xs font-medium">{ACCOUNT_LIFECYCLE_LABELS[a.lifecycleStage as AccountLifecycleStage] ?? a.lifecycleStage}</Td>
            <Td>
              <span className={`text-sm font-bold ${FIT_BAND_COLOR[a.fitBand] ?? "text-slate-500"}`}>{a.fitScore}</span>
              <div className="text-[10px] text-slate-400">{a.fitBand.replace("_", " ").toLowerCase()}</div>
            </Td>
            <Td className="text-[11px] text-slate-500">{ACCOUNT_SOURCE_TYPE_LABELS[a.originSource as AccountSourceType] ?? a.originSource}</Td>
            <Td className="max-w-44 text-[11px] text-slate-500">
              {a.industryCodes.length ? a.industryCodes.map((ic) => ic.industryCode.code).join(", ") : "—"}
            </Td>
            <Td className="text-xs">{[a.state, a.city, a.country].filter(Boolean).join(", ") || "—"}</Td>
            <Td className="text-xs">{a._count.leads || "—"}</Td>
          </tr>
        ))}
      </Table>
      <p className="mt-2 text-xs text-slate-400">
        Fit is structural (need-independent). It never sets an opportunity priority band — <ScorePill score={0} /> and Hot status still require current evidence + a plausible procurement window.
      </p>
    </div>
  );
}
