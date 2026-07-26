import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { ActionButton } from "@/components/ActionButton";
import { AgentSuggestion } from "@/components/AgentSuggestion";
import type { AgentAction } from "@/lib/constants";
import { CopyButton } from "@/components/CopyButton";
import { QualificationPanel } from "@/components/QualificationPanel";
import { OutcomeRecorder } from "@/components/OutcomeRecorder";
import { StatusBadge, PriorityBadge, ScorePill, EnrichBadge, RiskBadge, WindowBadge, StageBadge, TierBadge } from "@/components/badges";
import {
  MESSAGE_TYPE_LABELS,
  PERSONA_LABELS,
  LEAD_ENGINE_LABELS,
  SIGNAL_TYPE_LABELS,
  DECISION_CHAIN_ROLE_LABELS,
  ROUTE_TO_MARKET_LABELS,
  PROCUREMENT_WINDOW_LABELS,
  PROJECT_STAGE_LABELS,
  type MessageType,
  type PersonaCategory,
  type LeadEngineType,
  type SignalType,
  type DecisionChainRole,
  type RouteToMarket,
  type ProcurementWindow,
  type ProjectStage,
} from "@/lib/constants";

export const dynamic = "force-dynamic";

type Sub = { points: number; max: number; reason: string };

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lead = await prisma.discoveredLead.findUnique({
    where: { id },
    include: {
      company: true,
      contacts: true,
      scores: { orderBy: { scoredAt: "desc" } },
      messageDrafts: true,
      enrichmentRuns: { orderBy: { createdAt: "desc" } },
      approvals: { orderBy: { decidedAt: "desc" } },
      rawResult: { include: { sourcePages: true } },
      evidenceSignals: { orderBy: { createdAt: "desc" } },
      decisionChain: true,
      productOpportunities: true,
      historicalRequirements: true,
      accountProfile: true,
      stageHistory: { orderBy: { changedAt: "desc" }, take: 5 },
      pilotOpportunities: true,
      outcomes: { orderBy: { occurredAt: "asc" } },
    },
  });
  if (!lead) notFound();

  const decisionRec = await prisma.agentRecommendation.findFirst({ where: { queue: "LEAD_DECISION", targetId: id, status: "PENDING" } });

  const sourceUrls: string[] = lead.sourceUrls ? JSON.parse(lead.sourceUrls) : [];
  const catalogues: string[] = lead.suggestedCatalogues ? JSON.parse(lead.suggestedCatalogues) : [];
  const engineData: Record<string, unknown> = lead.engineData ? JSON.parse(lead.engineData) : {};
  const latestScore = lead.scores[0];
  const rationale: string[] = latestScore?.rationale ? JSON.parse(latestScore.rationale) : [];
  const subcomponents: Record<string, Sub> = latestScore?.subcomponents ? JSON.parse(latestScore.subcomponents) : {};
  const demotions = rationale.filter((r) => r.startsWith("Hot-gate demotion"));
  const activeSignals = lead.evidenceSignals.filter((s) => s.status !== "DISMISSED");
  const techPresentation = lead.productOpportunities.some((o) => o.technicalRequirements) || lead.engineType === "SIPHONIC_DRAINAGE" || lead.engineType === "PVCO";

  const chainOrder = ["OWNER_DEVELOPER", "ARCHITECT", "PMC", "MEP_CONSULTANT", "EPC", "MAIN_CONTRACTOR", "SPECIALIST_CONTRACTOR", "DISTRIBUTOR_DEALER", "PROCUREMENT_CONTACT"];
  const sortedChain = [...lead.decisionChain].sort((a, b) => chainOrder.indexOf(a.role) - chainOrder.indexOf(b.role));

  return (
    <div>
      <PageTitle
        title={lead.projectName ?? lead.company?.name ?? "Lead"}
        subtitle={`${LEAD_ENGINE_LABELS[lead.engineType as LeadEngineType] ?? lead.engineType} · ${lead.leadType === "EXPORT" ? "Export" : "Domestic"} · ${[lead.city, lead.state, lead.country].filter(Boolean).join(", ")}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {!["APPROVED_FOR_OUTREACH", "EXPORTED", "REJECTED"].includes(lead.status) && (
              <>
                {decisionRec && (
                  <div className="w-full">
                    <AgentSuggestion
                      recId={decisionRec.id} queue="LEAD_DECISION" action={decisionRec.action as AgentAction}
                      confidence={decisionRec.confidence} reasoning={decisionRec.reasoning} source={decisionRec.source} targetId={lead.id}
                    />
                  </div>
                )}
                <ActionButton url={`/api/leads/${lead.id}/decision`} body={{ decision: "APPROVE" }} label="Approve for Outreach" variant="success" />
                <ActionButton url={`/api/leads/${lead.id}/decision`} body={{ decision: "REJECT" }} label="Reject" variant="danger" />
                <ActionButton url={`/api/leads/${lead.id}/decision`} body={{ decision: "WATCHLIST" }} label="Watchlist" variant="neutral" />
              </>
            )}
            <ActionButton url={`/api/leads/${lead.id}/analyze`} label={lead.llmStatus === "ANALYZED" ? "Re-analyze" : "Analyze"} variant="warn" />
            <ActionButton url={`/api/leads/${lead.id}/messages`} label="Generate messages" variant="primary" />
          </div>
        }
      />

      <OutcomeRecorder
        leadId={lead.id}
        recorded={lead.outcomes.map((o) => ({
          id: o.id,
          stage: o.stage,
          reason: o.reason,
          note: o.note,
          orderValue: o.orderValue,
          occurredAt: o.occurredAt.toISOString(),
        }))}
      />

      <QualificationPanel
        leadClass={lead.leadClass}
        overallPriority={lead.overallPriority || lead.score}
        accountFit={lead.accountFitScore}
        opportunityIntent={lead.opportunityIntentScore}
        actionability={lead.actionabilityScore}
        evidenceConfidence={lead.evidenceConfidence}
        tierAReason={lead.tierAReason}
        gateResults={lead.gateResults}
        capsApplied={lead.capsApplied}
        penaltiesApplied={lead.penaltiesApplied}
        missingFields={lead.missingFields}
        upliftEvidence={lead.upliftEvidence}
        policyVersion={lead.scorePolicyVersion}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ScorePill score={lead.score} />
        <PriorityBadge band={lead.priorityBand} />
        <StatusBadge status={lead.status} />
        <WindowBadge window={lead.procurementWindow} />
        <StageBadge stage={lead.projectStage} />
        <RiskBadge risk={lead.duplicateConfidence} />
        <EnrichBadge status={lead.clayStatus} label="Clay" />
        <EnrichBadge status={lead.apolloStatus} label="Apollo" />
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
          LLM: {lead.llmStatus.replace(/_/g, " ").toLowerCase()} · confidence {(lead.overallConfidence * 100).toFixed(0)}%
        </span>
      </div>

      {lead.whyNow && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <b>Why now:</b> {lead.whyNow}
        </div>
      )}
      {demotions.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <b>Held back from Hot:</b> {demotions.map((d) => d.replace("Hot-gate demotion: ", "")).join(" · ")}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Lead details</h3>
          <dl className="grid grid-cols-[130px_1fr] gap-y-1.5 text-sm">
            <dt className="text-slate-500">Company</dt><dd>{lead.company?.name ?? "—"}</dd>
            <dt className="text-slate-500">Website</dt>
            <dd>{lead.company?.website ? <a href={lead.company.website} className="text-blue-600 hover:underline" target="_blank" rel="noreferrer">{lead.company.website}</a> : "—"}</dd>
            <dt className="text-slate-500">Buyer type</dt><dd>{lead.buyerType ?? "—"}</dd>
            <dt className="text-slate-500">Route to market</dt><dd>{ROUTE_TO_MARKET_LABELS[lead.routeToMarket as RouteToMarket] ?? lead.routeToMarket}</dd>
            <dt className="text-slate-500">Email</dt><dd>{lead.email ?? "—"}</dd>
            <dt className="text-slate-500">Phone</dt><dd>{lead.phone ?? "—"}</dd>
            <dt className="text-slate-500">Next action</dt><dd className="font-medium">{lead.nextAction ?? "—"}</dd>
            <dt className="text-slate-500">Catalogues</dt><dd>{catalogues.join("; ") || "—"}</dd>
            <dt className="text-slate-500">Tech presentation</dt><dd>{techPresentation ? "Recommended" : "Not required"}</dd>
            <dt className="text-slate-500">Pilot / sample</dt><dd>{lead.pilotOpportunities.length ? lead.pilotOpportunities.map((p) => p.pilotType).join("; ") : "Not proposed"}</dd>
            <dt className="text-slate-500">Sources</dt>
            <dd className="space-y-0.5">
              {sourceUrls.map((u) => (
                <a key={u} href={u} target="_blank" rel="noreferrer" className="block truncate text-blue-600 hover:underline">{u}</a>
              ))}
            </dd>
          </dl>
          {Object.keys(engineData).filter((k) => k !== "duplicateConfidence").length > 0 && (
            <div className="mt-3 rounded-lg bg-sky-50 p-2 text-xs text-sky-900">
              <b>Engine data:</b>{" "}
              {Object.entries(engineData)
                .filter(([k]) => k !== "duplicateConfidence")
                .map(([k, v]) => `${k}: ${String(v)}`)
                .join(" · ")}
            </div>
          )}
          {lead.verificationNotes && (
            <div className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
              <b>Verification:</b> {lead.verificationNotes}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Timing & opportunity</h3>
          <dl className="grid grid-cols-[140px_1fr] gap-y-1.5 text-sm">
            <dt className="text-slate-500">Window</dt>
            <dd>{PROCUREMENT_WINDOW_LABELS[lead.procurementWindow as ProcurementWindow] ?? lead.procurementWindow} <span className="text-xs text-slate-400">({(lead.windowConfidence * 100).toFixed(0)}%)</span></dd>
            <dt className="text-slate-500">Window estimate</dt>
            <dd>{[lead.windowStartEstimate, lead.windowEndEstimate].filter(Boolean).join(" → ") || "—"}</dd>
            <dt className="text-slate-500">Stage</dt>
            <dd>{PROJECT_STAGE_LABELS[lead.projectStage as ProjectStage] ?? lead.projectStage} <span className="text-xs text-slate-400">({(lead.stageConfidence * 100).toFixed(0)}%)</span></dd>
            <dt className="text-slate-500">Opportunity size</dt><dd>{lead.opportunitySizeBand}{lead.opportunityValueText ? ` — ${lead.opportunityValueText}` : ""}</dd>
            <dt className="text-slate-500">Evidence</dt>
            <dd>{lead.evidenceCount} signal(s) · {lead.independentSignalGroups} independent · {lead.tier12SignalCount} Tier 1/2</dd>
          </dl>
          {lead.windowRationale && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600"><b>Window rationale:</b> {lead.windowRationale}</p>}
          {lead.opportunityRationale && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600"><b>Opportunity rationale:</b> {lead.opportunityRationale}</p>}
          {lead.accountProfile && (
            <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-900">
              <b>Account profile:</b> {lead.accountProfile.accountType} · demand {lead.accountProfile.demandFrequency.toLowerCase()} · repeat potential {lead.accountProfile.repeatPotential.toLowerCase()}
              {lead.accountProfile.rationale ? ` — ${lead.accountProfile.rationale}` : ""}
            </div>
          )}
          {lead.stageHistory.length > 0 && (
            <div className="mt-2 text-xs text-slate-500">
              <b>Stage history:</b>{" "}
              {lead.stageHistory.map((h) => `${h.previousStage ?? "?"} → ${h.stage} (${h.source})`).join("; ")}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="mb-2 text-sm font-semibold text-slate-800">
            Score breakdown {latestScore && <span className="font-normal text-slate-400">({latestScore.scoreType === "VERIFIED" ? "verified" : "pre-score"})</span>}
          </h3>
          {latestScore ? (
            <>
              <div className="grid grid-cols-2 gap-2 text-center text-xs">
                {[
                  ["Need likelihood", latestScore.needLikelihood, 35],
                  ["Procurement timing", latestScore.procurementTiming, 25],
                  ["Commercial", latestScore.commercialAttractiveness, 20],
                  ["Actionability", latestScore.actionability, 20],
                ].map(([label, val, max]) => (
                  <div key={label as string} className="rounded-lg bg-slate-50 p-2">
                    <div className="text-slate-500">{label}</div>
                    <div className="text-sm font-bold">{val}<span className="font-normal text-slate-400">/{max}</span></div>
                  </div>
                ))}
              </div>
              {subcomponents.evidenceQuality && (
                <div className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                  <b>Evidence quality {subcomponents.evidenceQuality.points}/{subcomponents.evidenceQuality.max}</b>{" "}
                  <span className="text-amber-700">(advisory — not added to the score)</span>
                  <div className="mt-0.5 text-amber-700">{subcomponents.evidenceQuality.reason}</div>
                </div>
              )}
              {latestScore.engineModifier !== 0 && (
                <div className="mt-2 rounded-lg bg-indigo-50 p-2 text-xs text-indigo-900">
                  <b>Engine modifier {latestScore.engineModifier > 0 ? "+" : ""}{latestScore.engineModifier}:</b> {latestScore.engineModifierRationale}
                </div>
              )}
              {Object.keys(subcomponents).length > 0 && (
                <details className="mt-2 text-xs text-slate-500">
                  <summary className="cursor-pointer font-medium text-slate-600">Subcomponents</summary>
                  <ul className="mt-1 space-y-0.5">
                    {Object.entries(subcomponents).map(([key, sub]) => (
                      <li key={key}><b>{key}</b> {sub.points}/{sub.max} — {sub.reason}</li>
                    ))}
                  </ul>
                </details>
              )}
              <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-slate-500">
                {rationale.filter((r) => !r.startsWith("Hot-gate demotion")).map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </>
          ) : (
            <p className="text-sm text-slate-400">Not scored yet.</p>
          )}
          {lead.enrichmentReason && (
            <div className="mt-3 rounded-lg bg-violet-50 p-2 text-xs text-violet-800">
              <b>Enrichment ({lead.enrichmentPriority.replace(/_/g, " ")}):</b> {lead.enrichmentReason}
              <div className="mt-1 text-violet-600">Credit estimate: Clay 1 enrichment{lead.score >= 85 ? " + Apollo 1 person search if the decision-maker is still missing" : ""} · LLM re-analysis ≈ $0.02</div>
            </div>
          )}
        </div>
      </div>

      <SectionTitle>Evidence signals ({activeSignals.length} active · {lead.independentSignalGroups} independent groups)</SectionTitle>
      <Table headers={["Type", "Signal", "Proves", "Relevance (product/stage/timing)", "Tier", "Confidence", "Group"]} empty={!lead.evidenceSignals.length}>
        {lead.evidenceSignals.map((s) => (
          <tr key={s.id} className={s.status === "DISMISSED" ? "opacity-40" : ""}>
            <Td className="text-xs font-medium">{SIGNAL_TYPE_LABELS[s.signalType as SignalType] ?? s.signalType}</Td>
            <Td className="max-w-72 text-xs">
              <div className="font-medium">{s.title}</div>
              {s.sourceDate && <div className="text-slate-400">{s.sourceDate}</div>}
            </Td>
            <Td className="max-w-72 text-xs text-slate-600">{s.whatItProves ?? s.description ?? "—"}</Td>
            <Td className="text-xs">{s.productRelevance}/{s.stageRelevance}/{s.timingRelevance}</Td>
            <Td><TierBadge tier={s.sourceTier} /></Td>
            <Td className="text-xs">{(s.confidence * 100).toFixed(0)}%</Td>
            <Td className="text-xs text-slate-400">{s.independentSignalGroup ?? "—"}</Td>
          </tr>
        ))}
      </Table>

      <SectionTitle>Decision chain ({sortedChain.length})</SectionTitle>
      <Table headers={["Role", "Organization", "Person", "Title", "Influence", "Identified"]} empty={!sortedChain.length}>
        {sortedChain.map((m) => (
          <tr key={m.id}>
            <Td className="text-xs font-medium">{DECISION_CHAIN_ROLE_LABELS[m.role as DecisionChainRole] ?? m.role}</Td>
            <Td className="text-xs">{m.orgName ?? "—"}</Td>
            <Td className="text-xs font-medium">{m.personName ?? "—"}</Td>
            <Td className="text-xs">{m.title ?? "—"}</Td>
            <Td className="text-xs">{m.influence}</Td>
            <Td className="text-xs">{m.identified ? "✓" : "—"}</Td>
          </tr>
        ))}
      </Table>
      {sortedChain.length > 0 && (
        <p className="mt-1 text-xs text-slate-500">
          <b>Recommended first contact:</b>{" "}
          {(() => {
            const first = sortedChain.find((m) => m.personName) ?? sortedChain.find((m) => m.influence === "HIGH") ?? sortedChain[0];
            return `${first.personName ?? first.orgName ?? "—"} (${DECISION_CHAIN_ROLE_LABELS[first.role as DecisionChainRole] ?? first.role})`;
          })()}
        </p>
      )}

      <SectionTitle>Product opportunities ({lead.productOpportunities.length})</SectionTitle>
      <Table headers={["Product", "Est. quantity", "Value band", "Timing", "Competitor", "Conversion?", "Confidence", "Catalogue"]} empty={!lead.productOpportunities.length}>
        {lead.productOpportunities.map((o) => (
          <tr key={o.id}>
            <Td className="text-xs font-medium">{o.productCategory}{o.subcategory ? ` — ${o.subcategory}` : ""}</Td>
            <Td className="text-xs">{o.estQuantityText ?? "—"}</Td>
            <Td className="text-xs">{o.estValueBand}</Td>
            <Td className="text-xs">{o.timing?.replace(/_/g, " ").toLowerCase() ?? "—"}</Td>
            <Td className="text-xs">{o.competitorBrand ?? "—"}</Td>
            <Td className="text-xs">{o.conversionOpportunity ? "✓ spec conversion" : "—"}</Td>
            <Td className="text-xs">{o.confidence}</Td>
            <Td className="text-xs text-slate-500">{o.catalogueName ?? "—"}</Td>
          </tr>
        ))}
      </Table>

      {lead.historicalRequirements.length > 0 && (
        <>
          <SectionTitle>Historical requirements ({lead.historicalRequirements.length})</SectionTitle>
          <Table headers={["Description", "Product", "Date", "Recurring"]} empty={false}>
            {lead.historicalRequirements.map((h) => (
              <tr key={h.id}>
                <Td className="max-w-96 text-xs">{h.description}</Td>
                <Td className="text-xs">{h.productCategory ?? "—"}</Td>
                <Td className="text-xs">{h.sourceDate ?? "—"}</Td>
                <Td className="text-xs">{h.isRecurring ? "✓" : "—"}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}

      <SectionTitle>Contacts ({lead.contacts.length})</SectionTitle>
      <Table headers={["Name", "Title", "Persona", "Email", "Phone", "Source", "Status"]} empty={!lead.contacts.length}>
        {lead.contacts.map((c) => (
          <tr key={c.id}>
            <Td className="font-medium">{c.name}</Td>
            <Td className="text-xs">{c.title}</Td>
            <Td className="text-xs">{PERSONA_LABELS[c.personaCategory as PersonaCategory] ?? c.personaCategory}</Td>
            <Td className="text-xs">{c.email ?? "—"}{c.emailConfidence ? ` (${c.emailConfidence})` : ""}</Td>
            <Td className="text-xs">{c.phone ?? "—"}</Td>
            <Td className="text-xs">{c.sourceTool}</Td>
            <Td className="text-xs">{c.status}</Td>
          </tr>
        ))}
      </Table>
      <p className="mt-1 text-xs text-slate-400">Keep/reject contacts on the <Link href="/contacts" className="text-blue-600 underline">Contact Review</Link> page.</p>

      <SectionTitle>Copy-ready messages ({lead.messageDrafts.length})</SectionTitle>
      {lead.messageDrafts.length === 0 && (
        <p className="text-sm text-slate-400">No drafts yet — click “Generate messages” above. Messages are never auto-sent.</p>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {lead.messageDrafts.map((m) => (
          <div key={m.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">{MESSAGE_TYPE_LABELS[m.messageType as MessageType] ?? m.messageType}</span>
              <CopyButton text={m.subject ? `Subject: ${m.subject}\n\n${m.body}` : m.body} />
            </div>
            {m.subject && <div className="text-xs font-medium text-slate-600">Subject: {m.subject}</div>}
            <pre className="mt-1 max-h-52 overflow-y-auto whitespace-pre-wrap font-sans text-xs text-slate-600">{m.body}</pre>
          </div>
        ))}
      </div>

      <SectionTitle>Enrichment log ({lead.enrichmentRuns.length})</SectionTitle>
      <Table headers={["Tool", "When", "Success", "Contacts", "Error"]} empty={!lead.enrichmentRuns.length}>
        {lead.enrichmentRuns.map((r) => (
          <tr key={r.id}>
            <Td className="text-xs font-medium">{r.tool}</Td>
            <Td className="text-xs">{new Date(r.createdAt).toLocaleString()}</Td>
            <Td className="text-xs">{r.success ? "✓" : "✗"}</Td>
            <Td className="text-xs">{r.contactCount}</Td>
            <Td className="max-w-72 text-xs text-rose-600">{r.errorMessage ?? ""}</Td>
          </tr>
        ))}
      </Table>

      <SectionTitle>Approval history ({lead.approvals.length})</SectionTitle>
      <Table headers={["Decision", "Reason", "When"]} empty={!lead.approvals.length}>
        {lead.approvals.map((a) => (
          <tr key={a.id}>
            <Td className="text-xs font-medium">{a.decision}</Td>
            <Td className="text-xs">{a.reason ?? ""}</Td>
            <Td className="text-xs">{new Date(a.decidedAt).toLocaleString()}</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
