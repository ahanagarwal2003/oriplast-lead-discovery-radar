import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { ExportButtons } from "@/components/ExportButtons";
import { ScorePill, PriorityBadge, StatusBadge } from "@/components/badges";

export const dynamic = "force-dynamic";

export default async function ApprovedExportPage() {
  const [leads, batches] = await Promise.all([
    prisma.discoveredLead.findMany({
      where: { status: { in: ["APPROVED_FOR_OUTREACH", "EXPORTED"] } },
      orderBy: { score: "desc" },
      include: { company: true, contacts: { where: { status: "KEPT" }, take: 1 } },
    }),
    prisma.exportBatch.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
  ]);

  const pending = leads.filter((l) => l.status === "APPROVED_FOR_OUTREACH");

  return (
    <div>
      <PageTitle
        title="Approved Leads Export"
        subtitle="Exports the 23-column file compatible with the Ori-Plast Lead Command Center. Exported leads change status automatically."
        actions={<ExportButtons />}
      />

      <div className="mb-4 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm text-slate-600">
        <b>{pending.length}</b> approved lead(s) ready to export · exports include approved + previously exported leads unless filtered.
      </div>

      <Table headers={["Lead", "Company", "Type", "Geography", "Contact", "Score", "Priority", "Status"]} empty={!leads.length}>
        {leads.map((l) => {
          const contact = l.contacts[0];
          return (
            <tr key={l.id} className="hover:bg-slate-50">
              <Td>
                <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
                  {l.projectName ?? l.company?.name ?? "(unnamed)"}
                </Link>
              </Td>
              <Td className="text-xs">{l.company?.name}</Td>
              <Td className="text-xs">{l.leadType === "EXPORT" ? "Export" : "Domestic"}</Td>
              <Td className="text-xs">{[l.city, l.state, l.country].filter(Boolean).join(", ")}</Td>
              <Td className="text-xs">
                {contact?.name ?? l.relevantPerson ?? "—"}
                {contact?.email && <div className="text-slate-400">{contact.email}</div>}
              </Td>
              <Td><ScorePill score={l.score} /></Td>
              <Td><PriorityBadge band={l.priorityBand} /></Td>
              <Td><StatusBadge status={l.status} /></Td>
            </tr>
          );
        })}
      </Table>

      <SectionTitle>Export history</SectionTitle>
      <Table headers={["File", "Format", "Leads", "When"]} empty={!batches.length}>
        {batches.map((b) => (
          <tr key={b.id}>
            <Td className="text-xs font-medium">{b.fileName}</Td>
            <Td className="text-xs">{b.format}</Td>
            <Td className="text-xs">{b.leadCount}</Td>
            <Td className="text-xs">{new Date(b.createdAt).toLocaleString()}</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
