// Data-integrity audit for the demand-signal engine. Run: npx tsx scripts/audit.ts
// Checks: orphaned child rows, Hot-band leads violating evidence gates, weak
// dispositions leaked into export batches, evidence-counter drift, and
// enum values outside constants.

import { prisma } from "../src/lib/prisma";
import {
  LEAD_ENGINE_TYPES,
  PROJECT_STAGES,
  PROCUREMENT_WINDOWS,
  SIGNAL_TYPES,
  DECISION_CHAIN_ROLES,
  PRIORITY_BANDS,
  ACCOUNT_LIFECYCLE_STAGES,
  ACCOUNT_SOURCE_TYPES,
  INDUSTRY_SYSTEMS,
  CAMPAIGN_TYPES,
  DIRECTORY_SOURCES,
  QUALIFICATION_STATUSES,
  PUBLICATION_SCRAPING_STATUSES,
  FIELD_VISIT_OUTCOMES,
  FIELD_CLUSTER_TYPES,
  EVENT_LEAD_SOURCES,
  COLLECTOR_TYPES,
  ACCOUNT_RELATIONSHIP_TYPES,
  RECURRENCE_VALUES,
  AGENT_QUEUES,
  AGENT_REC_STATUSES,
  AGENT_QUEUE_ACTIONS,
  type AgentQueue,
} from "../src/lib/constants";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

async function main() {
  const leadIds = new Set((await prisma.discoveredLead.findMany({ select: { id: true } })).map((l) => l.id));

  // 1. Orphaned child rows
  for (const [name, rows] of [
    ["EvidenceSignal", await prisma.evidenceSignal.findMany({ select: { leadId: true } })],
    ["DecisionChainMember", await prisma.decisionChainMember.findMany({ select: { leadId: true } })],
    ["ProductOpportunity", await prisma.productOpportunity.findMany({ select: { leadId: true } })],
    ["HistoricalRequirement", await prisma.historicalRequirement.findMany({ select: { leadId: true } })],
    ["PilotOpportunity", await prisma.pilotOpportunity.findMany({ select: { leadId: true } })],
    ["ProjectStageHistory", await prisma.projectStageHistory.findMany({ select: { leadId: true } })],
  ] as const) {
    const orphans = (rows as { leadId: string }[]).filter((r) => !leadIds.has(r.leadId)).length;
    check(`${name}: no orphaned rows`, orphans === 0, orphans ? `${orphans} orphan(s)` : undefined);
  }

  // 2. Hot-band leads must satisfy evidence gates
  const hotLeads = await prisma.discoveredLead.findMany({
    where: { priorityBand: { in: ["IMMEDIATE_HOT", "HOT"] }, status: { not: "REJECTED" } },
    include: { productOpportunities: true },
  });
  const hotViolations = hotLeads.filter(
    (l) =>
      l.independentSignalGroups < 2 ||
      l.tier12SignalCount < 1 ||
      l.procurementWindow === "UNKNOWN" ||
      l.duplicateConfidence === "HIGH" ||
      !l.productOpportunities.some((o) => o.confidence !== "LOW")
  );
  check("Hot/Immediate-Hot leads all pass evidence gates", hotViolations.length === 0, hotViolations.map((l) => l.id).join(", ") || undefined);

  // 3. Export batches contain only LEAD_CANDIDATE dispositions
  const exportedItems = await prisma.exportBatchItem.findMany({ include: { lead: true } });
  const leaked = exportedItems.filter((i) => i.lead.disposition !== "LEAD_CANDIDATE");
  check("No weak dispositions in export batches", leaked.length === 0, leaked.length ? `${leaked.length} leaked` : undefined);

  // 4. Evidence counters match actual signal rows
  const allLeads = await prisma.discoveredLead.findMany({ include: { evidenceSignals: true } });
  const drift = allLeads.filter((l) => {
    const active = l.evidenceSignals.filter((s) => s.status !== "DISMISSED");
    const groups = new Set<string>();
    let singles = 0;
    for (const s of active) {
      if (s.independentSignalGroup) groups.add(s.independentSignalGroup);
      else singles++;
    }
    return l.evidenceCount !== active.length || l.independentSignalGroups !== groups.size + singles;
  });
  check("Evidence counters match signal rows", drift.length === 0, drift.length ? `${drift.length} drifted` : undefined);

  // 5. Enum values within constants
  const badEngine = allLeads.filter((l) => !(LEAD_ENGINE_TYPES as readonly string[]).includes(l.engineType)).length;
  const badStage = allLeads.filter((l) => !(PROJECT_STAGES as readonly string[]).includes(l.projectStage)).length;
  const badWindow = allLeads.filter((l) => !(PROCUREMENT_WINDOWS as readonly string[]).includes(l.procurementWindow)).length;
  const badBand = allLeads.filter((l) => !(PRIORITY_BANDS as readonly string[]).includes(l.priorityBand)).length;
  check("Lead enum fields valid", badEngine + badStage + badWindow + badBand === 0, `engine:${badEngine} stage:${badStage} window:${badWindow} band:${badBand}`);
  const signals = await prisma.evidenceSignal.findMany({ select: { signalType: true } });
  check("Signal types valid", signals.every((s) => (SIGNAL_TYPES as readonly string[]).includes(s.signalType)));
  const chain = await prisma.decisionChainMember.findMany({ select: { role: true } });
  check("Decision-chain roles valid", chain.every((m) => (DECISION_CHAIN_ROLES as readonly string[]).includes(m.role)));

  // 6. Merged (rejected duplicate) leads hold no evidence rows
  const mergedLeads = await prisma.discoveredLead.findMany({
    where: { status: "REJECTED", verificationNotes: { contains: "Merged into" } },
    include: { evidenceSignals: true },
  });
  check("Merged leads carry no evidence rows", mergedLeads.every((l) => l.evidenceSignals.length === 0));

  // 7. v3 — Account universe integrity
  const accounts = await prisma.company.findMany({
    select: { id: true, lifecycleStage: true, originSource: true, fitScore: true, fitBand: true, _count: { select: { leads: true } } },
  });
  const badLifecycle = accounts.filter((a) => !(ACCOUNT_LIFECYCLE_STAGES as readonly string[]).includes(a.lifecycleStage)).length;
  const badOrigin = accounts.filter((a) => !(ACCOUNT_SOURCE_TYPES as readonly string[]).includes(a.originSource)).length;
  check("Account lifecycle/origin enums valid", badLifecycle + badOrigin === 0, `lifecycle:${badLifecycle} origin:${badOrigin}`);

  const badFit = accounts.filter((a) => a.fitScore < 0 || a.fitScore > 100).length;
  check("Account fit scores within 0–100", badFit === 0, badFit ? `${badFit} out of range` : undefined);

  // Universe Records must not have spent paid enrichment (spec core rule): they
  // should have no linked lead that reached an enriched state.
  const universeRecords = await prisma.company.findMany({
    where: { lifecycleStage: "UNIVERSE_RECORD" },
    include: { leads: { select: { clayStatus: true, apolloStatus: true } } },
  });
  const enrichedUniverse = universeRecords.filter((a) =>
    a.leads.some((l) => l.clayStatus === "ENRICHED" || l.apolloStatus === "ENRICHED")
  );
  check("Universe Records spent no enrichment", enrichedUniverse.length === 0, enrichedUniverse.length ? `${enrichedUniverse.length} violated` : undefined);

  // 8. v3 — Industry codes valid + product fits reference live codes
  const codes = await prisma.industryCode.findMany({ select: { id: true, system: true } });
  const codeIds = new Set(codes.map((c) => c.id));
  const badSystem = codes.filter((c) => !(INDUSTRY_SYSTEMS as readonly string[]).includes(c.system)).length;
  check("Industry-code systems valid", badSystem === 0, badSystem ? `${badSystem} invalid` : undefined);
  const fits = await prisma.productIndustryFit.findMany({ select: { industryCodeId: true, fitScore: true } });
  const orphanFits = fits.filter((f) => !codeIds.has(f.industryCodeId)).length;
  const badFitScore = fits.filter((f) => f.fitScore < 0 || f.fitScore > 100).length;
  check("Product-industry fits reference live codes, scores in range", orphanFits + badFitScore === 0, `orphans:${orphanFits} badScore:${badFitScore}`);

  // 9. v3 Phase 2 — campaign framework + metrics
  const campaigns = await prisma.discoveryCampaign.findMany({ select: { id: true, campaignType: true, sourceType: true } });
  const campaignIds = new Set(campaigns.map((c) => c.id));
  const badCampaignType = campaigns.filter((c) => !(CAMPAIGN_TYPES as readonly string[]).includes(c.campaignType)).length;
  const badCampaignSource = campaigns.filter((c) => !(ACCOUNT_SOURCE_TYPES as readonly string[]).includes(c.sourceType)).length;
  check("Campaign type/source enums valid", badCampaignType + badCampaignSource === 0, `type:${badCampaignType} source:${badCampaignSource}`);

  const metrics = await prisma.campaignMetric.findMany({ select: { campaignId: true, duplicateRate: true, falsePositiveRate: true } });
  const orphanMetrics = metrics.filter((m) => !campaignIds.has(m.campaignId)).length;
  const badRates = metrics.filter((m) => m.duplicateRate < 0 || m.duplicateRate > 1 || m.falsePositiveRate < 0 || m.falsePositiveRate > 1).length;
  check("Campaign metrics reference live campaigns, rates in 0–1", orphanMetrics + badRates === 0, `orphans:${orphanMetrics} badRates:${badRates}`);

  // 10. v3 Phase 3 — directory imports + publications
  const imports = await prisma.directoryImport.findMany({ select: { id: true, source: true } });
  const importIds = new Set(imports.map((i) => i.id));
  const badImportSource = imports.filter((i) => !(DIRECTORY_SOURCES as readonly string[]).includes(i.source)).length;
  check("Directory import sources valid", badImportSource === 0, badImportSource ? `${badImportSource} invalid` : undefined);

  const dirRecords = await prisma.directoryRecord.findMany({ select: { importId: true, qualificationStatus: true, companyId: true } });
  const orphanRecords = dirRecords.filter((r) => !importIds.has(r.importId)).length;
  const badQual = dirRecords.filter((r) => !(QUALIFICATION_STATUSES as readonly string[]).includes(r.qualificationStatus)).length;
  // Promoted records must link to an Account.
  const promotedNoAccount = dirRecords.filter((r) => r.qualificationStatus === "PROMOTED" && !r.companyId).length;
  check("Directory records: valid, promoted ones link an account", orphanRecords + badQual + promotedNoAccount === 0, `orphans:${orphanRecords} badStatus:${badQual} promotedNoAccount:${promotedNoAccount}`);

  // Accounts promoted from directories must be Universe/Prospect (never auto-enriched).
  const dirAccounts = await prisma.company.findMany({ where: { originSource: "DIRECTORY" }, include: { leads: { select: { clayStatus: true, apolloStatus: true } } } });
  const dirEnriched = dirAccounts.filter((a) => a.leads.some((l) => l.clayStatus === "ENRICHED" || l.apolloStatus === "ENRICHED")).length;
  check("Directory-origin accounts spent no enrichment", dirEnriched === 0, dirEnriched ? `${dirEnriched} enriched` : undefined);

  const pubs = await prisma.publicationSource.findMany({ select: { scrapingStatus: true } });
  const badScrape = pubs.filter((p) => !(PUBLICATION_SCRAPING_STATUSES as readonly string[]).includes(p.scrapingStatus)).length;
  check("Publication scraping-status enums valid", badScrape === 0, badScrape ? `${badScrape} invalid` : undefined);

  // 11. v3 Phase 4 — field & event workflows
  const fieldCampaignIds = new Set((await prisma.fieldCampaign.findMany({ select: { id: true } })).map((c) => c.id));
  const fieldVisits = await prisma.fieldVisit.findMany({ select: { campaignId: true, outcome: true } });
  const orphanVisits = fieldVisits.filter((v) => !fieldCampaignIds.has(v.campaignId)).length;
  const badOutcome = fieldVisits.filter((v) => !(FIELD_VISIT_OUTCOMES as readonly string[]).includes(v.outcome)).length;
  check("Field visits: valid campaign + outcome", orphanVisits + badOutcome === 0, `orphans:${orphanVisits} badOutcome:${badOutcome}`);
  const clusters = await prisma.fieldCluster.findMany({ select: { clusterType: true } });
  const badClusterType = clusters.filter((c) => !(FIELD_CLUSTER_TYPES as readonly string[]).includes(c.clusterType)).length;
  check("Field cluster types valid", badClusterType === 0, badClusterType ? `${badClusterType} invalid` : undefined);

  const eventLeads = await prisma.eventLead.findMany({ select: { source: true, consentStatus: true, followUpDate: true, followUpDone: true } });
  const badEventSource = eventLeads.filter((l) => !(EVENT_LEAD_SOURCES as readonly string[]).includes(l.source)).length;
  check("Event lead sources valid", badEventSource === 0, badEventSource ? `${badEventSource} invalid` : undefined);
  // Opted-out event leads must never carry a follow-up (no outreach to opt-outs).
  const optOutWithFollowup = eventLeads.filter((l) => l.consentStatus === "OPTED_OUT" && l.followUpDate).length;
  check("No follow-ups scheduled for opted-out event leads", optOutWithFollowup === 0, optOutWithFollowup ? `${optOutWithFollowup} violated` : undefined);

  // 12. v3 Phase 5 — web collectors
  const collectors = await prisma.webCollector.findMany({ select: { id: true, collectorType: true, robotsStatus: true } });
  const collectorIds = new Set(collectors.map((c) => c.id));
  const badCollectorType = collectors.filter((c) => !(COLLECTOR_TYPES as readonly string[]).includes(c.collectorType)).length;
  check("Web collector types valid", badCollectorType === 0, badCollectorType ? `${badCollectorType} invalid` : undefined);

  const collectorRecords = await prisma.collectorRecord.findMany({ select: { collectorId: true, runId: true } });
  const runIds = new Set((await prisma.collectorRun.findMany({ select: { id: true } })).map((r) => r.id));
  const orphanCollectorRecords = collectorRecords.filter((r) => !collectorIds.has(r.collectorId) || !runIds.has(r.runId)).length;
  check("Collector records reference live collector + run", orphanCollectorRecords === 0, orphanCollectorRecords ? `${orphanCollectorRecords} orphans` : undefined);

  // Disallowed-robots collectors must hold no ingested records (guard worked).
  const disallowed = collectors.filter((c) => c.robotsStatus === "DISALLOWED").map((c) => c.id);
  const disallowedWithRecords = disallowed.length ? await prisma.collectorRecord.count({ where: { collectorId: { in: disallowed } } }) : 0;
  check("Robots-disallowed collectors hold no records", disallowedWithRecords === 0, disallowedWithRecords ? `${disallowedWithRecords} leaked` : undefined);

  // Collector-origin accounts must not have spent enrichment.
  const collectorAccounts = await prisma.company.findMany({ where: { originSource: "COLLECTOR" }, include: { leads: { select: { clayStatus: true, apolloStatus: true } } } });
  const collectorEnriched = collectorAccounts.filter((a) => a.leads.some((l) => l.clayStatus === "ENRICHED" || l.apolloStatus === "ENRICHED")).length;
  check("Collector-origin accounts spent no enrichment", collectorEnriched === 0, collectorEnriched ? `${collectorEnriched} enriched` : undefined);

  // 13. v3 Phase 6 — competitor mapping + referral network
  const companyIdSet = new Set((await prisma.company.findMany({ select: { id: true } })).map((c) => c.id));
  const rels = await prisma.accountRelationship.findMany({ select: { fromCompanyId: true, toCompanyId: true, relationType: true } });
  const badRelType = rels.filter((r) => !(ACCOUNT_RELATIONSHIP_TYPES as readonly string[]).includes(r.relationType)).length;
  const selfLoops = rels.filter((r) => r.fromCompanyId === r.toCompanyId).length;
  const orphanRels = rels.filter((r) => !companyIdSet.has(r.fromCompanyId) || !companyIdSet.has(r.toCompanyId)).length;
  check("Account relationships: valid type, no self-loops, live endpoints", badRelType + selfLoops + orphanRels === 0, `badType:${badRelType} selfLoops:${selfLoops} orphans:${orphanRels}`);

  // 14. v3 Phase 7 — propensity & lookalike
  const companyIds2 = new Set((await prisma.company.findMany({ select: { id: true } })).map((c) => c.id));
  const snaps = await prisma.propensityScoreSnapshot.findMany({ select: { companyId: true, propensityScore: true, confidence: true } });
  const orphanSnaps = snaps.filter((s) => !companyIds2.has(s.companyId)).length;
  const badPropScore = snaps.filter((s) => s.propensityScore < 0 || s.propensityScore > 100).length;
  const badConf = snaps.filter((s) => s.confidence < 0 || s.confidence > 1).length;
  check("Propensity snapshots: live account, score 0–100, conf 0–1", orphanSnaps + badPropScore + badConf === 0, `orphans:${orphanSnaps} badScore:${badPropScore} badConf:${badConf}`);

  const propAccounts = await prisma.company.findMany({ where: { propensityScore: { not: null } }, select: { propensityScore: true } });
  const badAccountProp = propAccounts.filter((a) => a.propensityScore! < 0 || a.propensityScore! > 100).length;
  check("Account propensity scores within 0–100", badAccountProp === 0, badAccountProp ? `${badAccountProp} out of range` : undefined);

  // 15. v3 Phase 8 — regression model gate
  // Two invariants, deliberately separate. More than one active model makes a
  // propensity score ambiguous about which model produced it, so that is always
  // a defect. Zero active models is NOT — a freshly migrated database has none
  // until `ensureRuleModel` upserts the rule model on the first recompute, and
  // asserting otherwise fails any unseeded database (CI's, for one) for holding
  // a state the code is designed to reach. It becomes a defect only once a
  // score exists that no active model can account for.
  const activeModels = await prisma.propensityModel.count({ where: { isActive: true } });
  check("At most one active propensity model", activeModels <= 1, `${activeModels} active`);
  check(
    "Scored accounts have an active propensity model",
    propAccounts.length === 0 || activeModels === 1,
    `${propAccounts.length} scored account(s), ${activeModels} active`,
  );
  // A LOGISTIC model must never be active without an adequate training set.
  const activeLogistic = await prisma.propensityModel.findFirst({ where: { isActive: true, modelType: "LOGISTIC" } });
  const logisticUndertrained = activeLogistic && activeLogistic.trainingRecordCount < 200;
  check("No active LOGISTIC model trained on <200 records", !logisticUndertrained, logisticUndertrained ? `${activeLogistic!.trainingRecordCount} records` : undefined);

  // 16. v3 — Autonomous discovery (scheduler)
  const recurring = await prisma.discoveryCampaign.findMany({
    where: { recurrence: { not: null } },
    select: { id: true, recurrence: true, queryTemplate: true, _count: { select: { variants: true } } },
  });
  const badRecurrence = recurring.filter((c) => !(RECURRENCE_VALUES as readonly string[]).includes(c.recurrence!)).length;
  check("Recurring campaigns have valid recurrence values", badRecurrence === 0, badRecurrence ? `${badRecurrence} invalid` : undefined);
  // A scheduled campaign must have something to run: variants or a query template.
  const noSource = recurring.filter((c) => c._count.variants === 0 && !c.queryTemplate?.trim()).length;
  check("Recurring campaigns have a query source", noSource === 0, noSource ? `${noSource} missing variants + template` : undefined);

  // 17. v3 — Agentic triage (copilot)
  const agentRecs = await prisma.agentRecommendation.findMany({ select: { queue: true, targetId: true, action: true, status: true } });
  const badQueue = agentRecs.filter((r) => !(AGENT_QUEUES as readonly string[]).includes(r.queue)).length;
  const badRecStatus = agentRecs.filter((r) => !(AGENT_REC_STATUSES as readonly string[]).includes(r.status)).length;
  check("Agent recommendations have valid queue + status", badQueue + badRecStatus === 0, `badQueue:${badQueue} badStatus:${badRecStatus}`);

  const badAgentAction = agentRecs.filter((r) => {
    const allowed = AGENT_QUEUE_ACTIONS[r.queue as AgentQueue] as readonly string[] | undefined;
    return !allowed || !allowed.includes(r.action);
  }).length;
  check("Agent recommendation actions are valid for their queue", badAgentAction === 0, badAgentAction ? `${badAgentAction} invalid` : undefined);

  // Every recommendation must point at a live row in the queue's source table.
  const arRawIds = new Set((await prisma.rawSearchResult.findMany({ select: { id: true } })).map((r) => r.id));
  const arDupIds = new Set((await prisma.duplicateCandidate.findMany({ select: { id: true } })).map((r) => r.id));
  const arLeadIds = new Set((await prisma.discoveredLead.findMany({ select: { id: true } })).map((r) => r.id));
  const arContactIds = new Set((await prisma.contact.findMany({ select: { id: true } })).map((r) => r.id));
  const targetTable: Record<string, Set<string>> = { SOURCE_REVIEW: arRawIds, DUPLICATE: arDupIds, ENRICHMENT: arLeadIds, LEAD_DECISION: arLeadIds, CONTACT: arContactIds };
  const orphanRecs = agentRecs.filter((r) => !targetTable[r.queue]?.has(r.targetId)).length;
  check("Agent recommendations target a live row", orphanRecs === 0, orphanRecs ? `${orphanRecs} orphans` : undefined);

  // Copilot-never-spends: any ACCEPTED enrich recommendation must correspond to
  // a human ENRICH_APPROVE decision — proof the credit was spent via the human
  // approval path, never by the agent.
  const acceptedEnrich = agentRecs.filter((r) => r.status === "ACCEPTED" && (r.action === "ENRICH_CLAY" || r.action === "ENRICH_APOLLO"));
  let unapprovedEnrich = 0;
  for (const r of acceptedEnrich) {
    const approved = await prisma.approvalDecision.count({ where: { leadId: r.targetId, decision: "ENRICH_APPROVE" } });
    if (approved === 0) unapprovedEnrich++;
  }
  check("No accepted enrich recommendation bypassed human approval", unapprovedEnrich === 0, unapprovedEnrich ? `${unapprovedEnrich} unapproved` : undefined);

  // 18. LLM quality-layer invariants (Phase 1-5 of the lead-quality upgrade)

  // Firecrawl gate: a page is only extracted after prequalification. The LLM
  // prefilter demotes seller/listicle results to prequalified=false → REJECTED,
  // which blocks extractSource — so no extracted page may sit on a non-prequalified result.
  const extractedPages = await prisma.sourcePage.findMany({
    where: { status: "EXTRACTED" },
    select: { rawResult: { select: { prequalified: true } } },
  });
  const ungatedExtractions = extractedPages.filter((p) => !p.rawResult.prequalified).length;
  check("Firecrawl extractions only on prequalified results", ungatedExtractions === 0, ungatedExtractions ? `${ungatedExtractions} un-prequalified extractions` : undefined);

  // factOrInference is populated and valid on every evidence signal.
  const allSignals = await prisma.evidenceSignal.findMany({ select: { factOrInference: true } });
  const badFactInference = allSignals.filter((s) => s.factOrInference !== "FACT" && s.factOrInference !== "INFERENCE").length;
  check("Evidence signals have a valid factOrInference label", badFactInference === 0, badFactInference ? `${badFactInference} invalid` : undefined);

  // Unconditional enrichment approval: any lead that actually spent Clay/Apollo
  // enrichment must carry a human ENRICH_APPROVE decision — no off-switch.
  const enrichedLeads = await prisma.discoveredLead.findMany({
    where: { OR: [{ clayStatus: "ENRICHED" }, { apolloStatus: "ENRICHED" }] },
    select: { id: true },
  });
  let enrichedWithoutApproval = 0;
  for (const l of enrichedLeads) {
    const approved = await prisma.approvalDecision.count({ where: { leadId: l.id, decision: "ENRICH_APPROVE" } });
    if (approved === 0) enrichedWithoutApproval++;
  }
  check("Every enriched lead has a human ENRICH_APPROVE decision", enrichedWithoutApproval === 0, enrichedWithoutApproval ? `${enrichedWithoutApproval} enriched w/o approval` : undefined);

  // ---- Phase 4: entity resolution integrity.
  // An account with no nameKey is invisible to every duplicate check, because
  // blocking matches on shared keys and NULL shares nothing. This is the safety
  // net for a future create-site that forgets accountKeyColumns().
  const accountsWithoutKeys = await prisma.company.count({ where: { nameKey: null, NOT: { name: "" } } });
  check("Every account has a name blocking key", accountsWithoutKeys === 0, accountsWithoutKeys ? `${accountsWithoutKeys} account(s) invisible to dedup — run scripts/backfill-keys.ts` : undefined);

  // The India-default bug: a foreign city/state stamped as an Indian account.
  const indianWithForeignState = await prisma.company.count({
    where: { country: "India", state: { in: ["Kenya", "Bangladesh", "UAE", "Nigeria", "Oman", "Qatar", "Sri Lanka", "Nepal", "Tanzania", "Ghana", "Uganda"] } },
  });
  check("No account has India as country with a foreign state", indianWithForeignState === 0, indianWithForeignState ? `${indianWithForeignState} mis-localised account(s)` : undefined);

  // Merges must remain reversible.
  const merges = await prisma.mergeEvent.count({ where: { undoneAt: null, undoPayload: null } });
  check("Every live merge has an undo payload", merges === 0, merges ? `${merges} irreversible merge(s)` : undefined);

  // runCampaign used to insert a row per Tavily hit with no dedup, so re-running
  // a campaign re-stored every URL it found — one had nine copies, and reviewers
  // were judging the same page more than once. Guard against the regression.
  const dupRaw = await prisma.$queryRawUnsafe<{ c: bigint }[]>(
    `SELECT COALESCE(SUM(n-1),0) c FROM (
       SELECT COUNT(*) n FROM RawSearchResult r
       JOIN DiscoveryRun run ON run.id = r.runId
       GROUP BY r.url, run.campaignId HAVING n > 1)`
  );
  const dupRawCount = Number(dupRaw[0]?.c ?? 0);
  check(
    "No duplicate raw results within a campaign",
    dupRawCount === 0,
    dupRawCount ? `${dupRawCount} redundant row(s) — run scripts/dedupe-raw-results.ts` : undefined
  );

  console.log(failures === 0 ? "\nAUDIT CLEAN" : `\nAUDIT FAILED: ${failures} check(s)`);
  if (failures > 0) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
