import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { INDUSTRY_SYSTEMS, INDUSTRY_SYSTEM_LABELS, type IndustrySystem } from "@/lib/constants";

export const dynamic = "force-dynamic";

function fitColor(score: number): string {
  if (score >= 85) return "text-emerald-600";
  if (score >= 70) return "text-blue-600";
  if (score >= 50) return "text-amber-600";
  return "text-slate-500";
}

export default async function IndustryCodesPage({ searchParams }: { searchParams: Promise<{ system?: string }> }) {
  const { system } = await searchParams;

  const [bySystem, codes, fitCount, crosswalkCount, accountLinks] = await Promise.all([
    prisma.industryCode.groupBy({ by: ["system"], _count: { _all: true } }),
    prisma.industryCode.findMany({
      where: { ...(system ? { system } : { system: "NIC2025" }) },
      include: {
        productFits: { orderBy: { fitScore: "desc" } },
        crosswalksFrom: { include: { toCode: true } },
        _count: { select: { accounts: true } },
      },
      orderBy: [{ code: "asc" }],
      take: 300,
    }),
    prisma.productIndustryFit.count(),
    prisma.industryCrosswalk.count(),
    prisma.accountIndustryCode.count(),
  ]);

  const systemCounts = new Map(bySystem.map((g) => [g.system, g._count._all]));
  const activeSystem = system ?? "NIC2025";

  return (
    <div>
      <PageTitle
        title="Industry-Code Targeting"
        subtitle="The classification universe (NIC 2025 / NIC 2008 legacy / ISIC / NAICS / SIC) and the Ori-Plast product-fit map that turns industry classes into an account prospect pool. This is a prospect pool — not qualified leads."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Industry codes" value={codes.length ? systemCounts.get(activeSystem) ?? 0 : 0} hint={INDUSTRY_SYSTEM_LABELS[activeSystem as IndustrySystem] ?? activeSystem} />
        <KpiCard label="Product-fit rules" value={fitCount} />
        <KpiCard label="Crosswalks" value={crosswalkCount} />
        <KpiCard label="Accounts tagged" value={accountLinks} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">System:</span>
        {INDUSTRY_SYSTEMS.map((s) => (
          <a
            key={s}
            href={`/industry-codes?system=${s}`}
            className={`rounded-full px-2.5 py-1 ${activeSystem === s ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}
          >
            {s} ({systemCounts.get(s) ?? 0})
          </a>
        ))}
      </div>

      <SectionTitle>{INDUSTRY_SYSTEM_LABELS[activeSystem as IndustrySystem] ?? activeSystem} — classes &amp; product fit</SectionTitle>
      <Table headers={["Code", "Description", "Best fit", "Ori-Plast products (fit)", "Crosswalks", "Accounts"]} empty={!codes.length}>
        {codes.map((c) => {
          const best = c.productFits[0]?.fitScore ?? 0;
          return (
            <tr key={c.id} className="hover:bg-slate-50">
              <Td className="whitespace-nowrap font-mono text-xs font-medium text-slate-700">
                {c.code}
                {c.status === "LEGACY" && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-500">legacy</span>}
              </Td>
              <Td className="max-w-72 text-xs">{c.description}</Td>
              <Td className={`text-xs font-semibold ${fitColor(best)}`}>{best || "—"}</Td>
              <Td className="max-w-80 text-xs">
                {c.productFits.length
                  ? c.productFits.slice(0, 4).map((f) => (
                      <span key={f.id} className="mr-1 inline-block whitespace-nowrap">
                        {f.product} <span className={fitColor(f.fitScore)}>({f.fitScore})</span>
                        {f.demandClass === "RECURRING" && <span className="text-emerald-600">↻</span>}
                      </span>
                    ))
                  : "—"}
              </Td>
              <Td className="max-w-52 text-[11px] text-slate-500">
                {c.crosswalksFrom.length ? c.crosswalksFrom.map((x) => `${x.toCode.system} ${x.toCode.code}`).join(", ") : "—"}
              </Td>
              <Td className="text-xs">{c._count.accounts || "—"}</Td>
            </tr>
          );
        })}
      </Table>
      <p className="mt-2 text-xs text-slate-400">
        Industry-Code Universe campaigns (Campaigns page) create Account <strong>Universe Records</strong> from high-fit classes — no enrichment is spent at this stage.
      </p>
    </div>
  );
}
