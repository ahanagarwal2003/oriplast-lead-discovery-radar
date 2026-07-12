import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { PriorityBadge, ScorePill, StatusBadge } from "@/components/badges";
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABELS, type AccountType } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function RecurringAccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const { type } = await searchParams;

  const profiles = await prisma.accountDemandProfile.findMany({
    where: {
      ...(type ? { accountType: type } : {}),
      lead: { status: { notIn: ["REJECTED"] } },
    },
    include: { lead: { include: { company: true, historicalRequirements: true, evidenceSignals: { where: { status: { not: "DISMISSED" } } } } } },
    orderBy: { lead: { score: "desc" } },
    take: 200,
  });

  const counts = new Map<string, number>();
  const allProfiles = await prisma.accountDemandProfile.groupBy({ by: ["accountType"], _count: { _all: true } });
  for (const g of allProfiles) counts.set(g.accountType, g._count._all);

  return (
    <div>
      <PageTitle
        title="Recurring Buyer Accounts"
        subtitle="Companies whose business model repeatedly consumes Ori-Plast products — dealers, distributors, contractors, maintenance accounts."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-6">
        {ACCOUNT_TYPES.map((t) => (
          <KpiCard key={t} label={ACCOUNT_TYPE_LABELS[t]} value={counts.get(t) ?? 0} accent={type === t ? "text-blue-600" : undefined} />
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Account type:</span>
        <Link href="/accounts" className={`rounded-full px-2.5 py-1 ${!type ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>All</Link>
        {ACCOUNT_TYPES.map((t) => (
          <Link key={t} href={`/accounts?type=${t}`} className={`rounded-full px-2.5 py-1 ${type === t ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
            {ACCOUNT_TYPE_LABELS[t as AccountType]}
          </Link>
        ))}
      </div>

      <Table
        headers={["Account", "Type", "Demand frequency", "Product breadth", "Repeat potential", "Historical evidence", "Current signals", "Score", "Priority", "Status"]}
        empty={!profiles.length}
      >
        {profiles.map((p) => {
          const breadth: string[] = p.productBreadth ? JSON.parse(p.productBreadth) : [];
          return (
            <tr key={p.id} className="hover:bg-slate-50">
              <Td className="max-w-56">
                <Link href={`/leads/${p.lead.id}`} className="font-medium text-blue-700 hover:underline">
                  {p.lead.company?.name ?? "(account)"}
                </Link>
                <div className="text-[11px] text-slate-400">{[p.lead.state, p.lead.country].filter(Boolean).join(", ")}</div>
              </Td>
              <Td className="text-xs font-medium">{ACCOUNT_TYPE_LABELS[p.accountType as AccountType] ?? p.accountType}</Td>
              <Td className="text-xs">{p.demandFrequency.replace(/_/g, " ").toLowerCase()}</Td>
              <Td className="max-w-52 text-xs">{breadth.slice(0, 4).join(", ") || "—"}</Td>
              <Td className="text-xs">{p.repeatPotential}</Td>
              <Td className="text-xs">
                {p.lead.historicalRequirements.length ? `${p.lead.historicalRequirements.length} past requirement(s)` : "—"}
                {p.lead.historicalRequirements.some((h) => h.isRecurring) && <span className="text-emerald-600"> · recurring</span>}
              </Td>
              <Td className="text-xs">{p.lead.evidenceSignals.length} active signal(s)</Td>
              <Td><ScorePill score={p.lead.score} /></Td>
              <Td><PriorityBadge band={p.lead.priorityBand} /></Td>
              <Td><StatusBadge status={p.lead.status} /></Td>
            </tr>
          );
        })}
      </Table>
      {!profiles.length && (
        <p className="mt-2 text-xs text-slate-400">
          Accounts appear here once a lead is analyzed and the LLM (or a manual edit) fills its demand profile. Run a Recurring-Demand campaign from the Campaigns page.
        </p>
      )}
    </div>
  );
}
