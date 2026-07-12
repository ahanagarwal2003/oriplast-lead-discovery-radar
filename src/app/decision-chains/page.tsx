import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, Table, Td } from "@/components/Table";
import { DecisionChainForm } from "@/components/DecisionChainForm";
import { PriorityBadge, ScorePill } from "@/components/badges";
import { DECISION_CHAIN_ROLES, DECISION_CHAIN_ROLE_LABELS, type DecisionChainRole } from "@/lib/constants";

export const dynamic = "force-dynamic";

// Chain order defines "first contact" preference: closest to the purchase wins.
const CONTACT_PREFERENCE: DecisionChainRole[] = [
  "PROCUREMENT_CONTACT",
  "MEP_CONSULTANT",
  "SPECIALIST_CONTRACTOR",
  "MAIN_CONTRACTOR",
  "EPC",
  "DISTRIBUTOR_DEALER",
  "OWNER_DEVELOPER",
  "PMC",
  "ARCHITECT",
];

export default async function DecisionChainsPage() {
  const leads = await prisma.discoveredLead.findMany({
    where: {
      status: { notIn: ["REJECTED", "EXPORTED"] },
      disposition: "LEAD_CANDIDATE",
      priorityBand: { in: ["IMMEDIATE_HOT", "HOT", "QUALIFIED_NURTURE"] },
    },
    orderBy: { score: "desc" },
    take: 100,
    include: { company: true, decisionChain: true, contacts: { where: { status: { not: "REJECTED" } } } },
  });

  return (
    <div>
      <PageTitle
        title="Decision Chain Mapping"
        subtitle="Owner → Architect → PMC → MEP Consultant → EPC → Main Contractor → Specialist → Distributor → Procurement. Missing links show where enrichment or manual research should focus."
      />

      <Table
        headers={["Lead", "Chain completeness", "Mapped roles", "Missing links", "Recommended first contact", "Add member", "Score", "Priority"]}
        empty={!leads.length}
      >
        {leads.map((l) => {
          const rolesPresent = new Set(l.decisionChain.map((m) => m.role));
          const completeness = Math.round((rolesPresent.size / DECISION_CHAIN_ROLES.length) * 100);
          const missing = DECISION_CHAIN_ROLES.filter((r) => !rolesPresent.has(r));
          const firstContactRole = CONTACT_PREFERENCE.find((r) => l.decisionChain.some((m) => m.role === r));
          const firstContact = firstContactRole ? l.decisionChain.find((m) => m.role === firstContactRole) : undefined;
          return (
            <tr key={l.id} className="align-top hover:bg-slate-50">
              <Td className="max-w-52">
                <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
                  {l.projectName ?? l.company?.name ?? "(lead)"}
                </Link>
                <div className="text-[11px] text-slate-400">{[l.state, l.country].filter(Boolean).join(", ")}</div>
              </Td>
              <Td>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-20 overflow-hidden rounded bg-slate-100">
                    <div className={`h-full ${completeness >= 50 ? "bg-emerald-500" : completeness >= 25 ? "bg-amber-500" : "bg-rose-400"}`} style={{ width: `${completeness}%` }} />
                  </div>
                  <span className="text-xs text-slate-500">{rolesPresent.size}/9</span>
                </div>
              </Td>
              <Td className="max-w-56 text-xs">
                {l.decisionChain.length
                  ? l.decisionChain.map((m) => (
                      <div key={m.id}>
                        <b>{DECISION_CHAIN_ROLE_LABELS[m.role as DecisionChainRole] ?? m.role}:</b> {m.personName ?? m.orgName ?? "—"}
                      </div>
                    ))
                  : "—"}
              </Td>
              <Td className="max-w-44 text-xs text-slate-400">{missing.slice(0, 4).map((r) => DECISION_CHAIN_ROLE_LABELS[r]).join(", ")}{missing.length > 4 ? "…" : ""}</Td>
              <Td className="max-w-44 text-xs">
                {firstContact ? (
                  <>
                    <div className="font-medium">{firstContact.personName ?? firstContact.orgName}</div>
                    <div className="text-slate-400">{DECISION_CHAIN_ROLE_LABELS[firstContact.role as DecisionChainRole]}</div>
                  </>
                ) : (
                  <span className="text-slate-400">No chain mapped — analyze or add manually</span>
                )}
              </Td>
              <Td><DecisionChainForm leadId={l.id} /></Td>
              <Td><ScorePill score={l.score} /></Td>
              <Td><PriorityBadge band={l.priorityBand} /></Td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
