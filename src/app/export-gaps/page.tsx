import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { ScorePill } from "@/components/badges";
import { PRIORITY_EXPORT_COUNTRIES } from "@/lib/constants";
import { ENGINE_REGISTRY } from "@/lib/engines";

export const dynamic = "force-dynamic";

// Product columns for the gap matrix: the export engine's category list.
const MATRIX_PRODUCTS = ENGINE_REGISTRY.EXPORT_BUYER.productCategories;

export default async function ExportGapAnalysisPage() {
  const leads = await prisma.discoveredLead.findMany({
    where: { leadType: "EXPORT", status: { not: "REJECTED" } },
    include: {
      company: true,
      productOpportunities: true,
      evidenceSignals: { where: { status: { not: "DISMISSED" } } },
    },
    orderBy: { score: "desc" },
    take: 500,
  });

  // country × product → leads
  const cell = new Map<string, typeof leads>();
  const key = (country: string, product: string) => `${country}::${product}`;
  for (const l of leads) {
    const country = l.country ?? "Unknown";
    for (const o of l.productOpportunities) {
      const k = key(country, o.productCategory);
      if (!cell.has(k)) cell.set(k, []);
      cell.get(k)!.push(l);
    }
  }

  const distributorLeads = leads.filter((l) =>
    l.evidenceSignals.some((s) => ["IMPORT_EVIDENCE", "DISTRIBUTOR_PRODUCT_LISTING", "COMPETITOR_BRAND_LISTING"].includes(s.signalType))
  );

  return (
    <div>
      <PageTitle
        title="Export Distributor Gap Analysis"
        subtitle="Coverage of priority export markets by product category. Empty cells are markets where Ori-Plast has no qualified distributor lead yet — target the next campaigns there."
      />

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              <th className="px-3 py-2 font-semibold uppercase tracking-wide text-slate-500">Country</th>
              {MATRIX_PRODUCTS.map((p) => (
                <th key={p} className="px-2 py-2 text-center font-semibold uppercase tracking-wide text-slate-500">{p.split(" ")[0]}<div className="font-normal normal-case text-slate-400">{p.split(" ").slice(1).join(" ")}</div></th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {PRIORITY_EXPORT_COUNTRIES.map((country) => (
              <tr key={country}>
                <td className="px-3 py-2 font-medium">{country}</td>
                {MATRIX_PRODUCTS.map((p) => {
                  const group = cell.get(key(country, p)) ?? [];
                  return (
                    <td key={p} className={`px-2 py-2 text-center ${group.length === 0 ? "bg-rose-50 text-rose-300" : "bg-emerald-50 font-bold text-emerald-700"}`}>
                      {group.length || "gap"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <SectionTitle>Distributor / importer leads with brand evidence ({distributorLeads.length})</SectionTitle>
      <Table headers={["Company", "Country", "Products sold", "Brands / competitor evidence", "Market gap Ori-Plast fills", "Score"]} empty={!distributorLeads.length}>
        {distributorLeads.map((l) => {
          const brandSignals = l.evidenceSignals.filter((s) => ["COMPETITOR_BRAND_LISTING", "DISTRIBUTOR_PRODUCT_LISTING", "IMPORT_EVIDENCE"].includes(s.signalType));
          const conversions = l.productOpportunities.filter((o) => o.conversionOpportunity || o.competitorBrand);
          return (
            <tr key={l.id} className="hover:bg-slate-50">
              <Td className="max-w-52">
                <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">{l.company?.name ?? "(unnamed)"}</Link>
              </Td>
              <Td className="text-xs">{l.country}</Td>
              <Td className="max-w-52 text-xs">{l.productOpportunities.map((o) => o.productCategory).slice(0, 4).join(", ") || "—"}</Td>
              <Td className="max-w-64 text-xs text-slate-600">{brandSignals.map((s) => s.title).slice(0, 2).join(" · ") || "—"}</Td>
              <Td className="max-w-64 text-xs text-slate-600">
                {conversions.length
                  ? conversions.map((o) => `${o.productCategory}${o.competitorBrand ? ` (vs ${o.competitorBrand})` : ""}`).slice(0, 3).join(", ")
                  : l.opportunityRationale?.slice(0, 100) ?? "—"}
              </Td>
              <Td><ScorePill score={l.score} /></Td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
