import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { ActionButton } from "@/components/ActionButton";
import { StatusBadge, PriorityBadge, ScorePill, WindowBadge, StageBadge } from "@/components/badges";
import { ENGINE_REGISTRY, ENGINE_PAGE_SLUGS } from "@/lib/engines";

export const dynamic = "force-dynamic";

// Engine-specific engineData keys surfaced as a column, per engine.
const ENGINE_DATA_KEYS: Record<string, string[]> = {
  HYDROPONICS: ["farmAreaSqm", "growingMethod", "channelCount", "plannedCapacity"],
  PLANT_GUARD: ["plantationType", "areaHa", "saplingCount", "species", "brushCutterRelevance"],
  SIPHONIC_DRAINAGE: ["roofAreaSqm", "buildingType", "roofType", "buildingCount", "rainfallZone"],
  SUCTION_HOSE: ["customerType", "hoseBrandsCarried", "commonSizes", "monthlyVolumePotential"],
  TANKS: ["buildingType", "unitCount", "requiredCapacityLitres", "tankType", "replacementOrNew"],
  PVCO: ["pipelineLengthKm", "diameterRangeMm", "pressureClass", "competingMaterial", "specificationStatus"],
};

export default async function EnginePage({ params }: { params: Promise<{ engine: string }> }) {
  const { engine: slug } = await params;
  const engineType = ENGINE_PAGE_SLUGS[slug];
  if (!engineType) notFound();
  const config = ENGINE_REGISTRY[engineType];
  const dataKeys = ENGINE_DATA_KEYS[engineType] ?? [];

  const leads = await prisma.discoveredLead.findMany({
    where: {
      OR: [{ engineType }, { engineTypes: { contains: engineType } }],
      status: { not: "REJECTED" },
    },
    orderBy: { score: "desc" },
    take: 200,
    include: {
      company: true,
      productOpportunities: { where: { confidence: { in: ["HIGH", "MEDIUM"] } } },
      pilotOpportunities: true,
      decisionChain: true,
    },
  });

  const bandCount = (band: string) => leads.filter((l) => l.priorityBand === band).length;
  const pilots = leads.flatMap((l) => l.pilotOpportunities.map((p) => ({ ...p, lead: l })));

  return (
    <div>
      <PageTitle title={`${config.label} Leads`} subtitle={config.briefing.split(".")[0] + "."} />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        <KpiCard label="Total leads" value={leads.length} />
        <KpiCard label="Immediate Hot" value={bandCount("IMMEDIATE_HOT")} accent="text-red-600" />
        <KpiCard label="Hot" value={bandCount("HOT")} accent="text-orange-600" />
        <KpiCard label="Qualified / Nurture" value={bandCount("QUALIFIED_NURTURE")} accent="text-amber-600" />
        <KpiCard label="Pilot opportunities" value={pilots.length} accent="text-emerald-600" />
      </div>

      <Table
        headers={["Lead", "Geography", "Stage / Window", "Product opportunities", "Engine data", "Chain", "Why now", "Score", "Priority", "Status", "Actions"]}
        empty={!leads.length}
      >
        {leads.map((l) => {
          const engineData: Record<string, unknown> = l.engineData ? JSON.parse(l.engineData) : {};
          const dataBits = dataKeys.filter((k) => engineData[k] !== undefined && engineData[k] !== null).map((k) => `${k}: ${String(engineData[k])}`);
          return (
            <tr key={l.id} className="hover:bg-slate-50">
              <Td className="max-w-52">
                <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
                  {l.projectName ?? l.company?.name ?? "(lead)"}
                </Link>
              </Td>
              <Td className="text-xs">{[l.state, l.country].filter(Boolean).join(", ")}</Td>
              <Td className="text-xs">
                <div className="flex flex-col gap-0.5">
                  <StageBadge stage={l.projectStage} />
                  <WindowBadge window={l.procurementWindow} />
                </div>
              </Td>
              <Td className="max-w-48 text-xs">{l.productOpportunities.map((o) => o.productCategory).slice(0, 3).join(", ") || "—"}</Td>
              <Td className="max-w-48 text-xs text-slate-600">{dataBits.slice(0, 3).join(" · ") || "—"}</Td>
              <Td className="text-xs">{l.decisionChain.length ? `${l.decisionChain.length} role(s)` : "—"}</Td>
              <Td className="max-w-56 text-xs text-slate-600">{l.whyNow?.slice(0, 120) ?? "—"}</Td>
              <Td><ScorePill score={l.score} /></Td>
              <Td><PriorityBadge band={l.priorityBand} /></Td>
              <Td><StatusBadge status={l.status} /></Td>
              <Td>
                {!["APPROVED_FOR_OUTREACH", "EXPORTED", "REJECTED"].includes(l.status) && (
                  <div className="flex flex-col gap-1">
                    <ActionButton url={`/api/leads/${l.id}/decision`} body={{ decision: "APPROVE" }} label="Approve" variant="success" small />
                    <ActionButton url={`/api/leads/${l.id}/decision`} body={{ decision: "WATCHLIST" }} label="Watchlist" variant="neutral" small />
                  </div>
                )}
              </Td>
            </tr>
          );
        })}
      </Table>

      <SectionTitle>Pilot / sample opportunities ({pilots.length})</SectionTitle>
      <Table headers={["Lead", "Pilot type", "Description", "Status"]} empty={!pilots.length}>
        {pilots.map((p) => (
          <tr key={p.id}>
            <Td className="max-w-52">
              <Link href={`/leads/${p.lead.id}`} className="font-medium text-blue-700 hover:underline">
                {p.lead.projectName ?? p.lead.company?.name ?? "(lead)"}
              </Link>
            </Td>
            <Td className="text-xs font-medium">{p.pilotType}</Td>
            <Td className="max-w-96 text-xs text-slate-600">{p.description ?? "—"}</Td>
            <Td className="text-xs">{p.status}</Td>
          </tr>
        ))}
      </Table>

      <div className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 shadow-sm">
        <b>Engine playbook:</b> {config.briefing}
        <div className="mt-2">
          <b>Strategic products:</b> {config.strategicProducts.join(", ")} · <b>Priority personas:</b> {config.personaPriorities.join(", ")}
        </div>
      </div>
    </div>
  );
}
