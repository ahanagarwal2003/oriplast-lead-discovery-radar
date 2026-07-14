import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { ActionButton } from "@/components/ActionButton";
import { DirectoryImportForm } from "@/components/DirectoryImportForm";
import { RiskBadge } from "@/components/badges";
import { DIRECTORY_SOURCE_LABELS, type DirectorySource } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function DirectoriesPage({ searchParams }: { searchParams: Promise<{ import?: string }> }) {
  const { import: importId } = await searchParams;

  const [imports, totals] = await Promise.all([
    prisma.directoryImport.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.directoryImport.aggregate({ _sum: { recordCount: true, promotedCount: true, duplicateCount: true } }),
  ]);

  const selected = importId ?? imports[0]?.id;
  const records = selected
    ? await prisma.directoryRecord.findMany({ where: { importId: selected }, orderBy: [{ qualificationStatus: "asc" }, { dataConfidence: "desc" }], take: 200 })
    : [];

  return (
    <div>
      <PageTitle
        title="Directory & Database Imports"
        subtitle="Import company/contact records from LinkedIn Sales Navigator, UpLead, Apollo and trade directories. Records become Account Universe Records — a prospect pool. No enrichment is spent on import."
        actions={<DirectoryImportForm />}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Imports" value={imports.length} />
        <KpiCard label="Records imported" value={totals._sum.recordCount ?? 0} />
        <KpiCard label="Promoted to accounts" value={totals._sum.promotedCount ?? 0} accent="text-emerald-600" />
        <KpiCard label="Possible duplicates" value={totals._sum.duplicateCount ?? 0} accent="text-amber-600" />
      </div>

      <SectionTitle>Import batches</SectionTitle>
      <Table headers={["Import", "Source", "Records", "Promoted", "Dupes", "Status", "When", ""]} empty={!imports.length}>
        {imports.map((im) => (
          <tr key={im.id} className={`hover:bg-slate-50 ${im.id === selected ? "bg-blue-50/40" : ""}`}>
            <Td><Link href={`/directories?import=${im.id}`} className="font-medium text-blue-700 hover:underline">{im.name}</Link></Td>
            <Td className="text-xs">{DIRECTORY_SOURCE_LABELS[im.source as DirectorySource] ?? im.source}</Td>
            <Td className="text-xs">{im.recordCount}</Td>
            <Td className="text-xs text-emerald-600">{im.promotedCount}</Td>
            <Td className="text-xs text-amber-600">{im.duplicateCount}</Td>
            <Td className="text-xs">{im.status}</Td>
            <Td className="text-[11px] text-slate-400">{new Date(im.createdAt).toLocaleString()}</Td>
            <Td>
              <ActionButton url={`/api/directories/${im.id}/promote`} body={{ all: true }} label="Promote all (non-dup)" variant="success" small />
            </Td>
          </tr>
        ))}
      </Table>

      {selected && (
        <>
          <SectionTitle>Records</SectionTitle>
          <Table headers={["Company", "Contact", "Industry", "Geography", "Confidence", "Dup", "Status", ""]} empty={!records.length}>
            {records.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <Td className="max-w-56">
                  <span className="font-medium text-slate-800">{r.company}</span>
                  {r.website && <div className="text-[11px] text-slate-400">{r.website}</div>}
                </Td>
                <Td className="text-xs">{[r.contactName, r.role].filter(Boolean).join(" · ") || "—"}</Td>
                <Td className="text-xs">{r.industryCode ?? "—"}</Td>
                <Td className="text-xs">{r.geography ?? "—"}</Td>
                <Td className="text-xs">{r.dataConfidence}</Td>
                <Td>{r.duplicateRisk === "NONE" ? <span className="text-xs text-slate-400">—</span> : <RiskBadge risk={r.duplicateRisk} />}</Td>
                <Td className="text-xs">{r.qualificationStatus === "PROMOTED" && r.companyId ? <span className="text-emerald-600">promoted</span> : r.qualificationStatus.toLowerCase()}</Td>
                <Td>
                  {r.qualificationStatus !== "PROMOTED" && (
                    <ActionButton url={`/api/directories/${r.id}/promote`} label="Promote" variant="neutral" small />
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}
