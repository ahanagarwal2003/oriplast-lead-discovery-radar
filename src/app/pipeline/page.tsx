import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { PriorityBadge, ScorePill, WindowBadge } from "@/components/badges";
import { PROJECT_STAGES, PROJECT_STAGE_LABELS, STRONG_TIMING_STAGES, LEAD_ENGINE_LABELS, type ProjectStage, type LeadEngineType } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function ProjectStagePipelinePage() {
  const leads = await prisma.discoveredLead.findMany({
    where: {
      status: { notIn: ["REJECTED", "EXPORTED"] },
      disposition: "LEAD_CANDIDATE",
      priorityBand: { not: "REJECT" },
    },
    orderBy: { score: "desc" },
    take: 500,
    include: { company: true, productOpportunities: { where: { confidence: { in: ["HIGH", "MEDIUM"] } } } },
  });

  const byStage = new Map<string, typeof leads>();
  for (const s of PROJECT_STAGES) byStage.set(s, []);
  for (const l of leads) byStage.get(byStage.has(l.projectStage) ? l.projectStage : "UNKNOWN")!.push(l);

  return (
    <div>
      <PageTitle
        title="Project Stage Pipeline"
        subtitle="Projects by stage in build order. Highlighted stages are the strongest procurement windows for pipes, drainage and water products."
      />

      <div className="mb-6 flex flex-wrap gap-1.5">
        {PROJECT_STAGES.map((s) => {
          const count = byStage.get(s)!.length;
          const strong = (STRONG_TIMING_STAGES as string[]).includes(s);
          return (
            <div
              key={s}
              className={`rounded-lg border px-2 py-1 text-center text-[11px] ${
                count === 0
                  ? "border-slate-100 bg-slate-50 text-slate-300"
                  : strong
                    ? "border-red-200 bg-red-50 text-red-800"
                    : "border-slate-200 bg-white text-slate-600"
              }`}
            >
              <div className="font-semibold">{count}</div>
              {PROJECT_STAGE_LABELS[s]}
            </div>
          );
        })}
      </div>

      {PROJECT_STAGES.filter((s) => byStage.get(s)!.length > 0).map((s) => {
        const group = byStage.get(s)!;
        const strong = (STRONG_TIMING_STAGES as string[]).includes(s);
        return (
          <div key={s}>
            <SectionTitle>
              {PROJECT_STAGE_LABELS[s as ProjectStage]} ({group.length}){strong ? " · 🔥 strong buying window" : ""}
            </SectionTitle>
            <Table headers={["Lead", "Engine", "Stage confidence", "Window", "Product opportunities", "Next action", "Score", "Priority"]} empty={false}>
              {group.slice(0, 20).map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <Td className="max-w-56">
                    <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
                      {l.projectName ?? l.company?.name ?? "(lead)"}
                    </Link>
                    <div className="text-[11px] text-slate-400">{[l.state, l.country].filter(Boolean).join(", ")}</div>
                  </Td>
                  <Td className="text-xs">{LEAD_ENGINE_LABELS[l.engineType as LeadEngineType] ?? l.engineType}</Td>
                  <Td className="text-xs">{(l.stageConfidence * 100).toFixed(0)}%</Td>
                  <Td><WindowBadge window={l.procurementWindow} /></Td>
                  <Td className="max-w-56 text-xs">{l.productOpportunities.map((o) => o.productCategory).slice(0, 3).join(", ") || "—"}</Td>
                  <Td className="max-w-44 text-xs text-slate-500">{l.nextAction ?? "—"}</Td>
                  <Td><ScorePill score={l.score} /></Td>
                  <Td><PriorityBadge band={l.priorityBand} /></Td>
                </tr>
              ))}
            </Table>
          </div>
        );
      })}
    </div>
  );
}
