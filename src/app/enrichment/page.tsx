import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSettingInt } from "@/lib/settings";
import { usedToday } from "@/services/creditControl";
import { isConfigured, isMocked } from "@/lib/env";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { ActionButton } from "@/components/ActionButton";
import { ScorePill, EnrichBadge, RiskBadge } from "@/components/badges";
import { AgentSuggestion } from "@/components/AgentSuggestion";
import { AgentTriageButton } from "@/components/AgentTriageButton";
import type { AgentAction } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function EnrichmentPage() {
  const [queue, minClay, minApollo, clayLimit, apolloLimit, clayUsed, apolloUsed, recs] = await Promise.all([
    prisma.discoveredLead.findMany({
      where: {
        status: { in: ["NEEDS_ENRICHMENT", "ENRICHMENT_IN_PROGRESS", "ENRICHED", "QUALIFIED", "NEEDS_VERIFICATION"] },
        enrichmentPriority: { not: "DO_NOT_ENRICH" },
      },
      orderBy: [{ score: "desc" }],
      take: 100,
      include: {
        company: true,
        contacts: true,
        enrichmentRuns: { orderBy: { createdAt: "desc" }, take: 3 },
        productOpportunities: { where: { confidence: { in: ["HIGH", "MEDIUM"] } }, take: 1 },
      },
    }),
    getSettingInt("minScoreForClay"),
    getSettingInt("minScoreForApollo"),
    getSettingInt("maxClayEnrichmentsPerDay"),
    getSettingInt("maxApolloEnrichmentsPerDay"),
    usedToday("CLAY"),
    usedToday("APOLLO"),
    prisma.agentRecommendation.findMany({ where: { queue: "ENRICHMENT", status: "PENDING" } }),
  ]);
  const recByTarget = new Map(recs.map((r) => [r.targetId, r]));

  const approvalQueue = queue.filter((l) => l.enrichmentStatus !== "ENRICHED");
  const enriched = queue.filter((l) => l.enrichmentStatus === "ENRICHED");

  return (
    <div>
      <PageTitle
        title="Enrichment Queue"
        subtitle={`Clay first (score ≥ ${minClay}), Apollo only for the best leads (score ≥ ${minApollo}) where Clay found too few decision-makers. Nothing runs without your approval — the agent only recommends.`}
        actions={<AgentTriageButton queue="ENRICHMENT" />}
      />

      <div className="mb-4 flex flex-wrap gap-3 text-sm">
        <span className={`rounded-lg px-3 py-1.5 ${clayUsed >= clayLimit ? "bg-rose-50 text-rose-700" : "bg-white border border-slate-200 text-slate-600"}`}>
          Clay today: <b>{clayUsed}/{clayLimit}</b> {!isConfigured("CLAY") && "· not configured"}
        </span>
        <span className={`rounded-lg px-3 py-1.5 ${apolloUsed >= apolloLimit ? "bg-rose-50 text-rose-700" : "bg-white border border-slate-200 text-slate-600"}`}>
          Apollo today: <b>{apolloUsed}/{apolloLimit}</b> {!isConfigured("APOLLO") && "· not configured"}
        </span>
        <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-600">Nimble: manual only</span>
      </div>

      <SectionTitle>Enrichment Approval Queue ({approvalQueue.length})</SectionTitle>
      <Table
        headers={["Lead", "Geography", "Score", "Why enrich", "Preconditions", "Dup risk", "Suggested tool", "Credit impact", "Actions"]}
        empty={!approvalQueue.length}
      >
        {approvalQueue.map((l) => {
          const clayUsable = isConfigured("CLAY") && !isMocked("CLAY");
          const clayEligible = l.score >= minClay && l.clayStatus === "NOT_RUN";
          const decisionMakers = l.contacts.filter((c) => (clayUsable || c.sourceTool !== "CLAY") && c.personaCategory !== "OTHER").length;
          const apolloEligible = l.score >= minApollo && (!clayUsable || l.clayStatus !== "NOT_RUN") && decisionMakers < 2;
          const suggestedTool = clayEligible ? "Clay" : apolloEligible ? "Apollo" : "—";
          // Spec preconditions before any Clay/Apollo credit (mirrors checkEnrichmentPreconditions)
          const checks: [string, boolean][] = [
            ["≥2 independent signals", l.independentSignalGroups >= 2],
            ["product fit", l.productOpportunities.length > 0],
            ["window known", l.procurementWindow !== "UNKNOWN"],
            ["no confirmed dup", l.duplicateConfidence !== "HIGH"],
            [`score ≥ ${minClay}`, l.score >= minClay],
          ];
          return (
            <tr key={l.id} className="hover:bg-slate-50">
              <Td className="max-w-52">
                <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
                  {l.projectName ?? l.company?.name ?? "(unnamed)"}
                </Link>
                <div className="text-xs text-slate-400">{l.company?.name}</div>
              </Td>
              <Td className="text-xs">{l.leadType === "EXPORT" ? l.country : l.state}</Td>
              <Td><ScorePill score={l.score} /></Td>
              <Td className="max-w-52 text-xs text-slate-500">{l.enrichmentReason}</Td>
              <Td className="max-w-44 text-xs">
                {checks.map(([label, ok]) => (
                  <div key={label} className={ok ? "text-emerald-600" : "text-rose-500"}>
                    {ok ? "✓" : "✗"} {label}
                  </div>
                ))}
              </Td>
              <Td><RiskBadge risk={l.duplicateConfidence} /></Td>
              <Td className="text-xs font-medium">{suggestedTool}</Td>
              <Td className="text-xs text-slate-500">{suggestedTool === "—" ? "—" : `1 ${suggestedTool} credit`}</Td>
              <Td>
                {recByTarget.get(l.id) && (
                  <AgentSuggestion
                    recId={recByTarget.get(l.id)!.id} queue="ENRICHMENT" action={recByTarget.get(l.id)!.action as AgentAction}
                    confidence={recByTarget.get(l.id)!.confidence} reasoning={recByTarget.get(l.id)!.reasoning} source={recByTarget.get(l.id)!.source} targetId={l.id}
                  />
                )}
                <div className="flex flex-col gap-1">
                  {clayEligible && <ActionButton url={`/api/leads/${l.id}/enrich`} body={{ tool: "CLAY" }} label="Approve Clay" variant="success" small />}
                  {apolloEligible && <ActionButton url={`/api/leads/${l.id}/enrich`} body={{ tool: "APOLLO" }} label="Approve Apollo" variant="warn" small />}
                  <ActionButton url={`/api/leads/${l.id}/skip-enrichment`} label="Skip" variant="neutral" small />
                  <ActionButton url={`/api/leads/${l.id}/decision`} body={{ decision: "REJECT" }} label="Reject lead" variant="danger" small />
                </div>
              </Td>
            </tr>
          );
        })}
      </Table>

      <SectionTitle>Enriched leads ({enriched.length})</SectionTitle>
      <Table headers={["Lead", "Clay", "Apollo", "Nimble", "Contacts found", "Last runs", "Next step"]} empty={!enriched.length}>
        {enriched.map((l) => (
          <tr key={l.id} className="hover:bg-slate-50">
            <Td>
              <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
                {l.projectName ?? l.company?.name ?? "(unnamed)"}
              </Link>
            </Td>
            <Td><EnrichBadge status={l.clayStatus} /></Td>
            <Td><EnrichBadge status={l.apolloStatus} /></Td>
            <Td><EnrichBadge status={l.nimbleStatus} /></Td>
            <Td>{l.contacts.length}</Td>
            <Td className="text-xs text-slate-500">
              {l.enrichmentRuns.map((r) => (
                <div key={r.id}>
                  {r.tool} · {r.success ? `${r.contactCount} contacts` : `failed: ${r.errorMessage?.slice(0, 60)}`}
                </div>
              ))}
            </Td>
            <Td className="text-xs text-slate-500">Review contacts → approve lead</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
