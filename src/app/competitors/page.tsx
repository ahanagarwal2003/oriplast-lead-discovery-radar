import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { ActionButton } from "@/components/ActionButton";

export const dynamic = "force-dynamic";

export default async function CompetitorsPage() {
  const [withBrands, withGap, accounts] = await Promise.all([
    prisma.company.count({ where: { competitorBrands: { not: null } } }),
    prisma.company.count({ where: { missingCategories: { not: null } } }),
    prisma.company.findMany({
      where: { OR: [{ competitorBrands: { not: null } }, { gapOpportunity: { not: null } }] },
      orderBy: { fitScore: "desc" },
      take: 200,
      select: { id: true, name: true, state: true, country: true, fitScore: true, competitorBrands: true, missingCategories: true, gapOpportunity: true, switchPitch: true },
    }),
  ]);

  return (
    <div>
      <PageTitle
        title="Competitor Channel Mapping"
        subtitle="Accounts carrying competitor brands, the Ori-Plast categories they're missing, and the recommended switch or complementary pitch. Surfaces dealers with incomplete ranges and conversion targets."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <KpiCard label="Accounts with competitor brands" value={withBrands} />
        <KpiCard label="Accounts with a mapped gap" value={withGap} accent="text-blue-600" />
        <KpiCard label="Shown" value={accounts.length} />
      </div>

      <SectionTitle>Gap & switch opportunities</SectionTitle>
      <Table headers={["Account", "Fit", "Competitor brands", "Missing categories", "Switch / complement pitch", ""]} empty={!accounts.length}>
        {accounts.map((a) => {
          const brands: string[] = a.competitorBrands ? JSON.parse(a.competitorBrands) : [];
          const missing: string[] = a.missingCategories ? JSON.parse(a.missingCategories) : [];
          return (
            <tr key={a.id} className="hover:bg-slate-50">
              <Td className="max-w-48">
                <span className="font-medium text-slate-800">{a.name}</span>
                <div className="text-[11px] text-slate-400">{[a.state, a.country].filter(Boolean).join(", ")}</div>
              </Td>
              <Td className="text-xs font-semibold text-blue-600">{a.fitScore}</Td>
              <Td className="max-w-40 text-[11px]">{brands.length ? brands.map((b) => <span key={b} className="mr-1 inline-block rounded bg-rose-50 px-1 text-rose-600">{b}</span>) : "—"}</Td>
              <Td className="max-w-52 text-[11px] text-slate-600">{missing.slice(0, 4).join(", ") || "—"}</Td>
              <Td className="max-w-56 text-[11px] text-emerald-700">{a.switchPitch ?? "—"}</Td>
              <Td><ActionButton url={`/api/competitors/${a.id}/profile`} method="PATCH" label="Recompute" variant="neutral" small /></Td>
            </tr>
          );
        })}
      </Table>
      <p className="mt-2 text-xs text-slate-400">
        Competitor brands are auto-detected from an account&apos;s products/description; the gap is the difference between its industry-relevant Ori-Plast categories and what it already carries.
      </p>
    </div>
  );
}
