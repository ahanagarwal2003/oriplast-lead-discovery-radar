import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { NetworkLinkForm } from "@/components/NetworkLinkForm";
import { getNeighbors, suggestAdjacentAccounts } from "@/services/referralNetwork";
import { ACCOUNT_RELATIONSHIP_TYPE_LABELS } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function NetworkPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company: companyId } = await searchParams;

  const [edgeCount, topAccounts] = await Promise.all([
    prisma.accountRelationship.count(),
    prisma.company.findMany({ orderBy: { fitScore: "desc" }, take: 40, select: { id: true, name: true } }),
  ]);

  const seedId = companyId ?? topAccounts[0]?.id;
  const seed = seedId ? await prisma.company.findUnique({ where: { id: seedId }, select: { id: true, name: true, state: true, fitScore: true } }) : null;
  const neighbors = seed ? await getNeighbors(seed.id) : [];
  const suggestions = seed ? await suggestAdjacentAccounts(seed.id) : [];

  return (
    <div>
      <PageTitle
        title="Referral Network Explorer"
        subtitle="Walk the account relationship graph and expand from a seed account into its contractors, consultants, dealers, cluster peers and industry neighbours — high-confidence adjacent candidates."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <KpiCard label="Relationship edges" value={edgeCount} />
        <KpiCard label="Seed neighbours" value={neighbors.length} />
        <KpiCard label="Expansion candidates" value={suggestions.length} accent="text-blue-600" />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Seed account:</span>
        {topAccounts.slice(0, 12).map((a) => (
          <Link key={a.id} href={`/network?company=${a.id}`} className={`rounded-full px-2.5 py-1 ${seed?.id === a.id ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>{a.name.slice(0, 24)}</Link>
        ))}
      </div>

      {!seed && <p className="text-sm text-slate-400">No accounts yet — build the universe first (Account Universe / Directory Imports).</p>}

      {seed && (
        <>
          <NetworkLinkForm fromCompanyId={seed.id} options={topAccounts.filter((a) => a.id !== seed.id)} />

          <SectionTitle>{seed.name} — relationships</SectionTitle>
          <Table headers={["Direction", "Relation", "Account", "Strength", "Fit"]} empty={!neighbors.length}>
            {neighbors.map((n) => (
              <tr key={n.relationshipId} className="hover:bg-slate-50">
                <Td className="text-[11px]">{n.direction === "OUT" ? "→" : "←"}</Td>
                <Td className="text-xs">{ACCOUNT_RELATIONSHIP_TYPE_LABELS[n.relationType] ?? n.relationType}</Td>
                <Td><Link href={`/network?company=${n.otherId}`} className="text-sm text-blue-700 hover:underline">{n.otherName}</Link></Td>
                <Td className="text-xs">{n.strength}</Td>
                <Td className="text-xs">{n.otherFitScore}</Td>
              </tr>
            ))}
          </Table>

          <SectionTitle>Expansion candidates</SectionTitle>
          <Table headers={["Candidate", "Via", "Reason", "Fit"]} empty={!suggestions.length}>
            {suggestions.map((c, i) => (
              <tr key={`${c.name}-${i}`} className="hover:bg-slate-50">
                <Td className="max-w-56">
                  {c.companyId ? <Link href={`/network?company=${c.companyId}`} className="font-medium text-blue-700 hover:underline">{c.name}</Link> : <span className="font-medium text-slate-700">{c.name}</span>}
                </Td>
                <Td className="text-[11px]">{c.kind.replace(/_/g, " ").toLowerCase()}</Td>
                <Td className="text-[11px] text-slate-500">{c.reason}</Td>
                <Td className="text-xs">{c.fitScore ?? "—"}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}
