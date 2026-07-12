import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, Table, Td } from "@/components/Table";
import { ActionButton } from "@/components/ActionButton";
import { PERSONA_LABELS, type PersonaCategory } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function ContactsPage() {
  const contacts = await prisma.contact.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { company: true, lead: { select: { id: true, projectName: true, leadType: true } } },
  });

  return (
    <div>
      <PageTitle title="Contact Review" subtitle="Contacts found by enrichment. Keep the useful ones — kept contacts flow into exports and messages." />

      <Table
        headers={["Contact", "Company", "Persona", "Email", "Phone", "Profile", "Source", "Lead", "Outreach", "Decision"]}
        empty={!contacts.length}
      >
        {contacts.map((c) => (
          <tr key={c.id} className={`hover:bg-slate-50 ${c.status === "REJECTED" ? "opacity-40" : ""}`}>
            <Td>
              <div className="font-medium text-slate-800">{c.name}</div>
              <div className="text-xs text-slate-400">{c.title}</div>
            </Td>
            <Td className="text-xs">{c.company?.name}</Td>
            <Td className="text-xs">{PERSONA_LABELS[c.personaCategory as PersonaCategory] ?? c.personaCategory}</Td>
            <Td className="text-xs">
              {c.email ?? "—"}
              {c.emailConfidence && <div className={`text-[10px] ${c.emailConfidence === "HIGH" ? "text-emerald-600" : c.emailConfidence === "LOW" ? "text-rose-500" : "text-amber-600"}`}>confidence: {c.emailConfidence}</div>}
            </Td>
            <Td className="text-xs">{c.phone ?? "—"}</Td>
            <Td className="text-xs">
              {c.linkedinUrl ? (
                <a href={c.linkedinUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">Profile</a>
              ) : "—"}
            </Td>
            <Td className="text-xs">{c.sourceTool}</Td>
            <Td className="text-xs">
              {c.lead && (
                <Link href={`/leads/${c.lead.id}`} className="text-blue-600 hover:underline">
                  {c.lead.projectName ?? c.company?.name ?? "Lead"}
                </Link>
              )}
            </Td>
            <Td className="text-xs">{c.outreachType ?? "—"}</Td>
            <Td>
              <div className="flex gap-1">
                {c.status !== "KEPT" && <ActionButton url={`/api/contacts/${c.id}`} method="PATCH" body={{ status: "KEPT" }} label="Keep" variant="success" small />}
                {c.status !== "REJECTED" && <ActionButton url={`/api/contacts/${c.id}`} method="PATCH" body={{ status: "REJECTED" }} label="Reject" variant="danger" small />}
                {c.status === "KEPT" && <span className="text-xs font-medium text-emerald-600">Kept ✓</span>}
              </div>
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
