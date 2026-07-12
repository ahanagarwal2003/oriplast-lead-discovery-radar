import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { PriorityBadge, ScorePill, StageBadge } from "@/components/badges";
import { PROCUREMENT_WINDOWS, PROCUREMENT_WINDOW_LABELS, LEAD_ENGINE_LABELS, type ProcurementWindow, type LeadEngineType } from "@/lib/constants";

export const dynamic = "force-dynamic";

const WINDOW_ORDER: ProcurementWindow[] = ["IMMEDIATE", "NEAR_TERM", "MEDIUM_TERM", "FORWARD", "LONG_TERM", "RECURRING", "UNKNOWN"];
const WINDOW_ACCENTS: Record<string, string> = {
  IMMEDIATE: "text-red-600",
  NEAR_TERM: "text-orange-600",
  MEDIUM_TERM: "text-amber-600",
  FORWARD: "text-sky-600",
  LONG_TERM: "text-slate-500",
  RECURRING: "text-emerald-600",
  UNKNOWN: "text-slate-400",
};

export default async function ProcurementWindowsPage() {
  const leads = await prisma.discoveredLead.findMany({
    where: {
      status: { notIn: ["REJECTED", "EXPORTED"] },
      disposition: "LEAD_CANDIDATE",
      priorityBand: { not: "REJECT" },
    },
    orderBy: { score: "desc" },
    take: 500,
    include: { company: true },
  });

  const byWindow = new Map<string, typeof leads>();
  for (const w of PROCUREMENT_WINDOWS) byWindow.set(w, []);
  for (const l of leads) byWindow.get(byWindow.has(l.procurementWindow) ? l.procurementWindow : "UNKNOWN")!.push(l);

  return (
    <div>
      <PageTitle
        title="Procurement Window Dashboard"
        subtitle="Every active lead grouped by when it is likely to buy. Unknown-timing leads need research before credits are spent."
      />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
        {WINDOW_ORDER.map((w) => (
          <KpiCard key={w} label={PROCUREMENT_WINDOW_LABELS[w]} value={byWindow.get(w)!.length} accent={WINDOW_ACCENTS[w]} />
        ))}
      </div>

      {WINDOW_ORDER.map((w) => {
        const group = byWindow.get(w)!;
        if (!group.length) return null;
        return (
          <div key={w}>
            <SectionTitle>
              {PROCUREMENT_WINDOW_LABELS[w]} ({group.length})
            </SectionTitle>
            <Table headers={["Lead", "Engine", "Stage", "Window estimate", "Why now", "Score", "Priority"]} empty={false}>
              {group.slice(0, 25).map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <Td className="max-w-56">
                    <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
                      {l.projectName ?? l.company?.name ?? "(lead)"}
                    </Link>
                    <div className="text-[11px] text-slate-400">{[l.city, l.state, l.country].filter(Boolean).join(", ")}</div>
                  </Td>
                  <Td className="text-xs">{LEAD_ENGINE_LABELS[l.engineType as LeadEngineType] ?? l.engineType}</Td>
                  <Td><StageBadge stage={l.projectStage} /></Td>
                  <Td className="text-xs">{[l.windowStartEstimate, l.windowEndEstimate].filter(Boolean).join(" → ") || "—"}</Td>
                  <Td className="max-w-72 text-xs text-slate-600">{l.whyNow?.slice(0, 160) ?? "—"}</Td>
                  <Td><ScorePill score={l.score} /></Td>
                  <Td><PriorityBadge band={l.priorityBand} /></Td>
                </tr>
              ))}
            </Table>
            {group.length > 25 && <p className="mt-1 text-xs text-slate-400">Showing top 25 of {group.length} by score.</p>}
          </div>
        );
      })}
    </div>
  );
}
