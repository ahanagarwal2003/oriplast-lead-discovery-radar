import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, Table, Td } from "@/components/Table";
import { ActionButton } from "@/components/ActionButton";
import { StatusBadge, PriorityBadge, ScorePill, EnrichBadge, WindowBadge, StageBadge } from "@/components/badges";
import { PRIORITY_STATES, PRIORITY_BAND_LABELS, type PriorityBand } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function DomesticLeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; status?: string; band?: string }>;
}) {
  const { state, status, band } = await searchParams;

  const leads = await prisma.discoveredLead.findMany({
    where: {
      leadType: "DOMESTIC",
      ...(state ? { state } : {}),
      ...(status ? { status } : {}),
      ...(band ? { priorityBand: band } : {}),
    },
    orderBy: { score: "desc" },
    take: 200,
    include: { company: true, contacts: { where: { status: { not: "REJECTED" } }, take: 1 } },
  });

  return (
    <div>
      <PageTitle title="Domestic Project Leads" subtitle="Private project leads in priority Indian states." />

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">State:</span>
        <Link href="/domestic" className={`rounded-full px-2.5 py-1 ${!state ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>All</Link>
        {PRIORITY_STATES.slice(0, 10).map((s) => (
          <Link key={s} href={`/domestic?state=${encodeURIComponent(s)}`} className={`rounded-full px-2.5 py-1 ${state === s ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
            {s}
          </Link>
        ))}
        <span className="ml-3 text-slate-500">Priority:</span>
        {(["IMMEDIATE_HOT", "HOT", "QUALIFIED_NURTURE", "WATCHLIST"] as PriorityBand[]).map((b) => (
          <Link key={b} href={`/domestic?band=${b}`} className={`rounded-full px-2.5 py-1 ${band === b ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
            {PRIORITY_BAND_LABELS[b]}
          </Link>
        ))}
      </div>

      <Table
        headers={["Project", "Company / EPC", "State", "Stage / Window", "Why now", "Evidence", "Contact", "Enrichment", "Score", "Priority", "Status", "Approval"]}
        empty={!leads.length}
      >
        {leads.map((l) => {
          const sourceUrls: string[] = l.sourceUrls ? JSON.parse(l.sourceUrls) : [];
          const contact = l.contacts[0];
          return (
            <tr key={l.id} className="hover:bg-slate-50">
              <Td className="max-w-56">
                <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
                  {l.projectName ?? "(unnamed project)"}
                </Link>
                {sourceUrls[0] && (
                  <a href={sourceUrls[0]} target="_blank" rel="noreferrer" className="block truncate text-[11px] text-slate-400 hover:underline">
                    {sourceUrls[0]}
                  </a>
                )}
              </Td>
              <Td className="text-xs">{l.company?.name}</Td>
              <Td className="text-xs">{l.state}{l.city ? `, ${l.city}` : ""}</Td>
              <Td className="text-xs">
                <div className="flex flex-col gap-0.5">
                  <StageBadge stage={l.projectStage} />
                  <WindowBadge window={l.procurementWindow} />
                </div>
              </Td>
              <Td className="max-w-56 text-xs text-slate-600">{l.whyNow ? l.whyNow.slice(0, 140) : "—"}</Td>
              <Td className="text-xs">{l.evidenceCount} sig · {l.independentSignalGroups} ind</Td>
              <Td className="text-xs">
                {contact?.name ?? l.relevantPerson ?? <span className="text-slate-400">none</span>}
                {(contact?.email ?? l.email) && <div className="text-slate-400">{contact?.email ?? l.email}</div>}
                {(contact?.phone ?? l.phone) && <div className="text-slate-400">{contact?.phone ?? l.phone}</div>}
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
                      <ActionButton url={`/api/leads/${l.id}/decision`} body={{ decision: "WATCHLIST" }} label="Watchlist" variant="neutral" small />
                    </>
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
