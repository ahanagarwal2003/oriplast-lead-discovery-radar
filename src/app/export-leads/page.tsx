import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, Table, Td } from "@/components/Table";
import { ActionButton } from "@/components/ActionButton";
import { StatusBadge, PriorityBadge, ScorePill, EnrichBadge, WindowBadge } from "@/components/badges";
import { PRIORITY_EXPORT_COUNTRIES, PRIORITY_BAND_LABELS, type PriorityBand } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function ExportLeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ country?: string; band?: string }>;
}) {
  const { country, band } = await searchParams;

  const leads = await prisma.discoveredLead.findMany({
    where: {
      leadType: "EXPORT",
      ...(country ? { country } : {}),
      ...(band ? { priorityBand: band } : {}),
    },
    orderBy: { score: "desc" },
    take: 200,
    include: {
      company: true,
      contacts: { where: { status: { not: "REJECTED" } }, take: 1 },
      messageDrafts: { where: { messageType: "EXPORT_INTRO_EMAIL" }, take: 1 },
    },
  });

  return (
    <div>
      <PageTitle title="Export Leads" subtitle="Importers, distributors and wholesalers in priority export countries." />

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Country:</span>
        <Link href="/export-leads" className={`rounded-full px-2.5 py-1 ${!country ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>All</Link>
        {PRIORITY_EXPORT_COUNTRIES.slice(0, 10).map((c) => (
          <Link key={c} href={`/export-leads?country=${encodeURIComponent(c)}`} className={`rounded-full px-2.5 py-1 ${country === c ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
            {c}
          </Link>
        ))}
        <span className="ml-3 text-slate-500">Priority:</span>
        {(["IMMEDIATE_HOT", "HOT", "QUALIFIED_NURTURE", "WATCHLIST"] as PriorityBand[]).map((b) => (
          <Link key={b} href={`/export-leads?band=${b}`} className={`rounded-full px-2.5 py-1 ${band === b ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
            {PRIORITY_BAND_LABELS[b]}
          </Link>
        ))}
      </div>

      <Table
        headers={["Company", "Country", "Buyer type", "Product fit", "Why now / window", "Evidence", "Contact", "Enrichment", "Score", "Priority", "Status", "Approval"]}
        empty={!leads.length}
      >
        {leads.map((l) => {
          const products: string[] = l.productFit ? JSON.parse(l.productFit) : [];
          const contact = l.contacts[0];
          return (
            <tr key={l.id} className="hover:bg-slate-50">
              <Td className="max-w-52">
                <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
                  {l.company?.name ?? "(unnamed)"}
                </Link>
                {l.company?.website && (
                  <a href={l.company.website} target="_blank" rel="noreferrer" className="block truncate text-[11px] text-slate-400 hover:underline">
                    {l.company.website}
                  </a>
                )}
              </Td>
              <Td className="text-xs">{l.country}</Td>
              <Td className="text-xs">{l.buyerType ?? "—"}</Td>
              <Td className="max-w-44 text-xs">{products.slice(0, 3).join(", ") || "—"}</Td>
              <Td className="max-w-56 text-xs">
                <WindowBadge window={l.procurementWindow} />
                {l.whyNow && <div className="mt-0.5 text-slate-600">{l.whyNow.slice(0, 120)}</div>}
              </Td>
              <Td className="text-xs">{l.evidenceCount} sig · {l.independentSignalGroups} ind</Td>
              <Td className="text-xs">
                {contact?.name ?? l.relevantPerson ?? <span className="text-slate-400">none</span>}
                {(contact?.email ?? l.email) && <div className="text-slate-400">{contact?.email ?? l.email}</div>}
                {(contact?.phone ?? l.phone) && <div className="text-slate-400">📱 {contact?.phone ?? l.phone}</div>}
              </Td>
              <Td>
                <div className="flex flex-col gap-0.5">
                  <EnrichBadge status={l.clayStatus} label="Clay" />
                  <EnrichBadge status={l.apolloStatus} label="Apollo" />
                </div>
              </Td>
              <Td><ScorePill score={l.score} /></Td>
              <Td><PriorityBadge band={l.priorityBand} /></Td>
              <Td><StatusBadge status={l.status} /></Td>
              <Td>
                <div className="flex flex-col gap-1">
                  {!["APPROVED_FOR_OUTREACH", "EXPORTED", "REJECTED"].includes(l.status) && (
                    <>
                      <ActionButton url={`/api/leads/${l.id}/decision`} body={{ decision: "APPROVE" }} label="Approve" variant="success" small />
                      <ActionButton url={`/api/leads/${l.id}/decision`} body={{ decision: "REJECT" }} label="Reject" variant="danger" small />
                    </>
                  )}
                  {l.messageDrafts[0] && (
                    <Link href={`/leads/${l.id}`} className="text-xs text-blue-600 underline">
                      Suggested email
                    </Link>
                  )}
                </div>
              </Td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
