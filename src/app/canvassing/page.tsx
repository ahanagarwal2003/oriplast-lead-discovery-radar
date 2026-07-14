import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { FieldPlanForm } from "@/components/FieldPlanForm";
import {
  FIELD_CLUSTER_TYPES,
  FIELD_CLUSTER_TYPE_LABELS,
  FIELD_VISIT_OUTCOME_LABELS,
  type FieldClusterType,
  type FieldVisitOutcome,
} from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function CanvassingPage({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  const { campaign: campaignId } = await searchParams;

  const [campaigns, visitTotal] = await Promise.all([
    prisma.fieldCampaign.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { cluster: true, _count: { select: { visits: true } } } }),
    prisma.fieldVisit.count(),
  ]);

  const selected = campaignId ?? campaigns[0]?.id;
  const visits = selected
    ? await prisma.fieldVisit.findMany({ where: { campaignId: selected }, orderBy: { visitPriority: "desc" }, take: 100 })
    : [];
  const selectedCampaign = campaigns.find((c) => c.id === selected);

  const clusterTypeOptions = FIELD_CLUSTER_TYPES.map((t) => ({ value: t, label: FIELD_CLUSTER_TYPE_LABELS[t] }));

  return (
    <div>
      <PageTitle
        title="Cold-Canvassing Planner"
        subtitle="Ranked field-prospecting plans by geographic cluster. Each visit card carries the reason, likely product, opening questions and catalogues — maximising qualified-opportunity potential per visit."
        actions={<FieldPlanForm clusterTypes={clusterTypeOptions} />}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Campaigns" value={campaigns.length} />
        <KpiCard label="Planned visits" value={visitTotal} />
        <KpiCard label="High-priority plans" value={campaigns.filter((c) => c.priority === "HIGH").length} accent="text-rose-600" />
        <KpiCard label="Clusters mapped" value={new Set(campaigns.map((c) => c.clusterId).filter(Boolean)).size} />
      </div>

      <SectionTitle>Field campaigns</SectionTitle>
      <Table headers={["Campaign", "Cluster", "Geography", "Product", "Priority", "Opportunity", "Coverage gap", "Visits"]} empty={!campaigns.length}>
        {campaigns.map((c) => (
          <tr key={c.id} className={`hover:bg-slate-50 ${c.id === selected ? "bg-blue-50/40" : ""}`}>
            <Td><Link href={`/canvassing?campaign=${c.id}`} className="font-medium text-blue-700 hover:underline">{c.name}</Link></Td>
            <Td className="text-xs">{c.clusterType ? FIELD_CLUSTER_TYPE_LABELS[c.clusterType as FieldClusterType] : "—"}</Td>
            <Td className="text-xs">{c.geography}</Td>
            <Td className="text-xs">{c.product ?? "—"}</Td>
            <Td className={`text-xs font-medium ${c.priority === "HIGH" ? "text-rose-600" : c.priority === "MEDIUM" ? "text-amber-600" : "text-slate-500"}`}>{c.priority}</Td>
            <Td className="text-xs">{c.cluster?.opportunityScore ?? "—"}</Td>
            <Td className="text-xs">{c.cluster?.coverageGap ?? "—"}%</Td>
            <Td className="text-xs">{c._count.visits}</Td>
          </tr>
        ))}
      </Table>

      {selectedCampaign && (
        <>
          <SectionTitle>Visit plan — {selectedCampaign.name}</SectionTitle>
          {selectedCampaign.documentsToCarry && (
            <p className="mb-2 text-xs text-slate-500">
              📎 Carry: {(JSON.parse(selectedCampaign.documentsToCarry) as string[]).join(", ")}
              {selectedCampaign.priceListToCarry && " · price list"}
            </p>
          )}
          <Table headers={["#", "Site", "Reason", "Likely product", "Priority", "Ask for", "Opening questions", "Outcome"]} empty={!visits.length}>
            {visits.map((v, i) => (
              <tr key={v.id} className="hover:bg-slate-50">
                <Td className="text-xs text-slate-400">{i + 1}</Td>
                <Td className="max-w-48">
                  <span className="font-medium text-slate-800">{v.siteName}</span>
                  {v.address && <div className="text-[11px] text-slate-400">{v.address}</div>}
                  {v.contactAvailable && <span className="text-[10px] text-emerald-600">contact on file</span>}
                </Td>
                <Td className="max-w-52 text-[11px] text-slate-500">{v.reason}</Td>
                <Td className="text-xs">{v.likelyProduct}</Td>
                <Td className="text-xs font-semibold text-blue-600">{v.visitPriority}</Td>
                <Td className="text-[11px]">{v.personToAsk ?? "—"}</Td>
                <Td className="max-w-56 text-[11px] text-slate-500">
                  {v.openingQuestions ? (JSON.parse(v.openingQuestions) as string[]).slice(0, 2).map((q, k) => <div key={k}>• {q}</div>) : "—"}
                </Td>
                <Td className="text-[11px]">{FIELD_VISIT_OUTCOME_LABELS[v.outcome as FieldVisitOutcome] ?? v.outcome}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}
