import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, Table, Td } from "@/components/Table";
import { ActionButton } from "@/components/ActionButton";
import { RiskBadge, StatusBadge } from "@/components/badges";
import { AgentSuggestion } from "@/components/AgentSuggestion";
import { AgentTriageButton } from "@/components/AgentTriageButton";
import type { AgentAction } from "@/lib/constants";

export const dynamic = "force-dynamic";

function LeadCell({ lead }: { lead: { id: string; projectName: string | null; status: string; company: { name: string } | null } }) {
  return (
    <div>
      <Link href={`/leads/${lead.id}`} className="font-medium text-blue-700 hover:underline">
        {lead.projectName ?? lead.company?.name ?? "(unnamed)"}
      </Link>
      <div className="text-xs text-slate-400">{lead.company?.name}</div>
      <div className="mt-0.5"><StatusBadge status={lead.status} /></div>
    </div>
  );
}

export default async function DuplicatesPage() {
  const [pending, recs] = await Promise.all([
    prisma.duplicateCandidate.findMany({
      where: { resolution: "PENDING" },
      orderBy: { createdAt: "desc" },
      include: {
        leadA: { include: { company: true } },
        leadB: { include: { company: true } },
      },
    }),
    prisma.agentRecommendation.findMany({ where: { queue: "DUPLICATE", status: "PENDING" } }),
  ]);
  const recByTarget = new Map(recs.map((r) => [r.targetId, r]));

  return (
    <div>
      <PageTitle
        title="Duplicate Review"
        subtitle="Possible duplicate pairs found during discovery. Merging keeps the older lead and folds the newer one into it; dismissing marks the pair as not a duplicate."
        actions={<AgentTriageButton queue="DUPLICATE" />}
      />

      <Table headers={["New lead", "Existing lead", "Matched on", "Confidence", "Found", "Actions"]} empty={!pending.length}>
        {pending.map((d) => {
          const fields: string[] = JSON.parse(d.matchedFields);
          return (
            <tr key={d.id} className="hover:bg-slate-50">
              <Td className="max-w-52"><LeadCell lead={d.leadA} /></Td>
              <Td className="max-w-52"><LeadCell lead={d.leadB} /></Td>
              <Td className="text-xs">{fields.join(", ")}</Td>
              <Td><RiskBadge risk={d.confidence} /></Td>
              <Td className="text-xs text-slate-500">{d.createdAt.toLocaleDateString()}</Td>
              <Td>
                {recByTarget.get(d.id) && (
                  <AgentSuggestion
                    recId={recByTarget.get(d.id)!.id} queue="DUPLICATE" action={recByTarget.get(d.id)!.action as AgentAction}
                    confidence={recByTarget.get(d.id)!.confidence} reasoning={recByTarget.get(d.id)!.reasoning} source={recByTarget.get(d.id)!.source} targetId={d.id}
                  />
                )}
                <div className="flex flex-col gap-1">
                  <ActionButton
                    url={`/api/duplicates/${d.id}`}
                    body={{ resolution: "MERGED" }}
                    label="Merge into existing"
                    variant="success"
                    small
                    confirmText="Merge the new lead into the existing one? This keeps the older lead."
                  />
                  <ActionButton url={`/api/duplicates/${d.id}`} body={{ resolution: "DISMISSED" }} label="Not a duplicate" variant="neutral" small />
                </div>
              </Td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
