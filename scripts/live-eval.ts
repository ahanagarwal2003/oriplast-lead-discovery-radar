// Live end-to-end verification of the repaired pipeline.
//
//   npm run eval:live
//
// Spends REAL Tavily, Firecrawl and Claude credit, inside a per-campaign budget
// this script sets explicitly. It exists because unit tests cannot answer the
// questions the audit actually asked:
//
//   * Does a real government tender now survive prequalification, where the old
//     predicate deleted it?
//   * Does official-source recovery reach a real official page, and does an
//     accepted match become a real evidence row rather than a boolean?
//   * Does a lead reload with exactly the score it was given, against the real
//     database rather than an in-memory fixture?
//   * What does one run cost, and where do results actually drop out?
//
// Everything it creates is tagged so it can be found and removed afterwards.

import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "../src/lib/prisma";
import { runCampaign } from "../src/services/pipeline";
import { qualifyRunResults } from "../src/services/scheduler";
import { generateVariantsForCampaign } from "../src/services/queryVariants";
import { scoreLead } from "../src/services/leadScoring";
import { inputsFromPersisted } from "../src/services/qualificationInputs";
import { SCORING_POLICY_VERSION } from "../src/lib/scoringPolicy";

const TAG = "LIVE-EVAL";
const OUT = join("reports", "LEAD_QUALITY_V4_LIVE_EVAL.md");

/** Deliberately small. This is a verification run, not a discovery run. */
const BUDGET = { tavily: 6, firecrawl: 6, llm: 60 };
const MAX_RESULTS = 8;

/**
 * Two campaigns, because they verify different things.
 *
 * PVCO's buyers are overwhelmingly public-sector, which is exactly the
 * population the old prequalification predicate deleted — it is the campaign
 * that proves the government fix on live data. Its sources are also mostly
 * government PDFs, which the extractor frequently cannot read, so it produces
 * few leads.
 *
 * DOMESTIC_PROJECT surfaces trade press and project announcements: ordinary
 * HTML that extracts reliably. That is the campaign that gets far enough to
 * exercise conversion, scoring and the round-trip invariant against real rows.
 */
const CAMPAIGNS = [
  {
    name: `${TAG} — West Bengal water tenders`,
    engineType: "PVCO",
    geography: "West Bengal",
    productCategory: "PVCO/O-PVC pipes",
    customerType: "Government / water utility",
    verifies: "government routing on live public-sector sources",
  },
  {
    name: `${TAG} — East India project pipeline`,
    engineType: "DOMESTIC_PROJECT",
    geography: "Odisha",
    productCategory: "PVC/uPVC pipes",
    customerType: "Developer / EPC contractor",
    verifies: "full conversion, scoring and round-trip stability",
  },
] as const;

type CampaignSpec = (typeof CAMPAIGNS)[number];

async function ensureCampaign(spec: CampaignSpec) {
  const existing = await prisma.discoveryCampaign.findUnique({ where: { name: spec.name } });
  if (existing) {
    return prisma.discoveryCampaign.update({
      where: { id: existing.id },
      data: { creditBudget: JSON.stringify(BUDGET), maxResults: MAX_RESULTS, status: "ACTIVE" },
    });
  }
  return prisma.discoveryCampaign.create({
    data: {
      name: spec.name,
      leadType: "DOMESTIC",
      engineType: spec.engineType,
      geography: spec.geography,
      productCategory: spec.productCategory,
      customerType: spec.customerType,
      queryTemplate: "{productCategory} tender {geography}",
      maxResults: MAX_RESULTS,
      creditBudget: JSON.stringify(BUDGET),
      status: "ACTIVE",
      notes: "Created by scripts/live-eval.ts. Safe to delete.",
    },
  });
}

interface StageCounts {
  stored: number;
  prequalified: number;
  prequalRejected: number;
  governmentIssuer: number;
  governmentKept: number;
}

async function stageCounts(runId: string): Promise<StageCounts> {
  const results = await prisma.rawSearchResult.findMany({ where: { runId } });
  return {
    stored: results.length,
    prequalified: results.filter((r) => r.prequalified).length,
    prequalRejected: results.filter((r) => !r.prequalified).length,
    governmentIssuer: results.filter((r) => r.issuerType === "GOVERNMENT" || r.issuerType === "PSU").length,
    governmentKept: results.filter((r) => (r.issuerType === "GOVERNMENT" || r.issuerType === "PSU") && r.prequalified).length,
  };
}

/** The audit's headline invariant, checked against the real database. */
async function checkRoundTrip(runId: string) {
  const leads = await prisma.discoveredLead.findMany({
    where: { rawResult: { runId } },
    include: {
      evidenceSignals: true,
      decisionChain: true,
      productOpportunities: true,
      historicalRequirements: true,
      accountProfile: true,
      contacts: { where: { status: { not: "REJECTED" } } },
      company: true,
    },
  });

  const asOfDate = new Date().toISOString().slice(0, 10);
  return leads.map((lead) => {
    const rescored = scoreLead(inputsFromPersisted(lead, { asOfDate }));
    return {
      entity: lead.company?.name ?? "(unnamed)",
      storedPriority: lead.overallPriority,
      reloadedPriority: rescored.overallPriority,
      storedClass: lead.leadClass,
      reloadedClass: rescored.leadClass,
      stable: lead.overallPriority === rescored.overallPriority && lead.leadClass === rescored.leadClass,
      caps: rescored.caps.map((c) => c.code),
      failedGates: rescored.gates.filter((g) => !g.passed).map((g) => g.code),
      nextAction: lead.nextAction,
    };
  });
}

async function runOne(spec: CampaignSpec) {
  const campaign = await ensureCampaign(spec);
  console.log(`\n=== ${campaign.name} — verifies ${spec.verifies}`);

  const variants = await generateVariantsForCampaign(campaign.id);
  const run = await runCampaign(campaign.id);
  if (!run.ok) {
    console.error(`  Discovery failed: ${run.error}`);
    return null;
  }
  console.log(`  Discovery: ${run.resultCount} result(s) from ${run.queriesRun} query/queries (${run.skippedDuplicates} duplicate(s) skipped)`);
  for (const note of run.queryNotes ?? []) console.log(`    ${note}`);

  const stages = await stageCounts(run.runId);
  console.log(`  Prequalification: ${stages.prequalified} kept, ${stages.prequalRejected} rejected. Public-sector issuers: ${stages.governmentIssuer}, kept: ${stages.governmentKept}`);

  const qualification = await qualifyRunResults(run.runId, { maxResults: BUDGET.firecrawl });
  console.log(`  Qualification: ${qualification.converted} lead(s) from ${qualification.extracted} extraction(s) — Tier A ${qualification.tierA}, Tier B ${qualification.tierB}, strategic ${qualification.strategicAccounts}, watchlist ${qualification.watchlist}, research ${qualification.researchOnly}, rejected ${qualification.rejected}`);
  for (const note of qualification.notes.slice(0, 6)) console.log(`    ${note.slice(0, 160)}`);

  const matches = await prisma.officialSourceMatch.findMany({ where: { lead: { rawResult: { runId: run.runId } } } });
  console.log(`  Official-source candidates: ${matches.length} considered, ${matches.filter((m) => m.accepted).length} accepted`);

  const roundTrip = await checkRoundTrip(run.runId);
  const unstable = roundTrip.filter((r) => !r.stable);
  console.log(`  Round-trip: ${roundTrip.length - unstable.length}/${roundTrip.length} leads reload with the same score and class`);

  const reservations = await prisma.creditReservation.findMany({ where: { campaignId: campaign.id } });

  return {
    campaign: { id: campaign.id, name: campaign.name, engineType: campaign.engineType, geography: campaign.geography, verifies: spec.verifies },
    variants: variants.count,
    run: { runId: run.runId, resultCount: run.resultCount, queriesRun: run.queriesRun, skippedDuplicates: run.skippedDuplicates, notes: run.queryNotes ?? [] },
    stages,
    qualification,
    matches: matches.map((m) => ({ url: m.candidateUrl, accepted: m.accepted, method: m.method, confidence: m.confidence, reason: m.reason })),
    roundTrip,
    reservations: reservations.map((r) => ({ tool: r.tool, action: r.action, status: r.status, estimated: r.estimatedUnits, actual: r.actualUnits })),
  };
}

export type CampaignOutcome = NonNullable<Awaited<ReturnType<typeof runOne>>>;

async function main() {
  const startedAt = new Date();
  const outcomes: CampaignOutcome[] = [];
  for (const spec of CAMPAIGNS) {
    const outcome = await runOne(spec);
    if (outcome) outcomes.push(outcome);
  }

  const spend = await prisma.connectorLog.groupBy({
    by: ["tool"],
    where: { createdAt: { gte: startedAt } },
    _count: { _all: true },
    _sum: { creditCost: true },
  });

  const finishedAt = new Date();
  mkdirSync("reports", { recursive: true });
  writeFileSync(
    OUT,
    renderReport({
      startedAt,
      finishedAt,
      budget: BUDGET,
      outcomes,
      spend: spend.map((s) => ({ tool: s.tool, calls: s._count._all, usd: s._sum.creditCost ?? 0 })),
    })
  );
  console.log(`\nWrote ${OUT}`);
  await prisma.$disconnect();
}

function renderReport(d: {
  startedAt: Date;
  finishedAt: Date;
  budget: typeof BUDGET;
  outcomes: CampaignOutcome[];
  spend: { tool: string; calls: number; usd: number }[];
}): string {
  const durationSec = Math.round((d.finishedAt.getTime() - d.startedAt.getTime()) / 1000);
  // ConnectorLog.creditCost means different things per provider: real dollars
  // for the LLM (computed from token usage), provider CREDITS for Tavily and
  // Firecrawl. Summing them would produce a confident-looking dollar figure that
  // is mostly credit counts — so they are reported separately and never added.
  const llmUsd = d.spend.filter((s) => s.tool === "LLM").reduce((t, s) => t + s.usd, 0);
  const providerCredits = d.spend.filter((s) => s.tool !== "LLM");
  const allRoundTrip = d.outcomes.flatMap((o) => o.roundTrip);
  const unstable = allRoundTrip.filter((r) => !r.stable);
  const totalConverted = d.outcomes.reduce((t, o) => t + o.qualification.converted, 0);
  const govSeen = d.outcomes.reduce((t, o) => t + o.stages.governmentIssuer, 0);
  const govKept = d.outcomes.reduce((t, o) => t + o.stages.governmentKept, 0);

  return `# Live retrieval evaluation \u2014 scoring policy ${SCORING_POLICY_VERSION}

Run at ${d.startedAt.toISOString()}, ${durationSec}s wall clock, against live
Tavily, Firecrawl and Claude inside a per-campaign budget of
\`${JSON.stringify(d.budget)}\`.

**What this is.** Two small campaigns, run end to end, to check that the repaired
path works against real sources. **What it is not:** the multi-engine retrieval
evaluation the audit's Phase 5 asks for. The sample is far too small to support
a precision figure, and none is offered below.

## Headline

| | |
| --- | --- |
| Campaigns | ${d.outcomes.length} |
| Results discovered | ${d.outcomes.reduce((t, o) => t + o.run.resultCount, 0)} |
| Leads scored | ${totalConverted} |
| Public-sector results kept through prequalification | ${govKept}/${govSeen} |
| Leads reloading with an identical score and class | ${allRoundTrip.length - unstable.length}/${allRoundTrip.length} |
| LLM spend | $${llmUsd.toFixed(4)} |
| Provider credits | ${providerCredits.map((s) => `${s.tool} ${s.usd}`).join(", ") || "none"} |

${
  govSeen === 0
    ? "_No public-sector results surfaced, so this run does not exercise the government fix._"
    : govKept === govSeen
      ? `**All ${govSeen} public-sector results survived prequalification.** Under the old predicate \`v.role === "GOVERNMENT"\` every one would have been deleted before tender qualification saw it.`
      : `${govSeen - govKept} public-sector result(s) were rejected \u2014 the per-campaign detail below shows whether the reason was scope or expiry rather than the issuer.`
}

${
  allRoundTrip.length === 0
    ? "**Round-trip stability was not exercised**: no lead reached the database in this run. The invariant is covered by `roundTrip.test.ts` against the production mappers."
    : unstable.length === 0
      ? `**Every lead reloaded identically.** This is the P0.2 invariant, checked against real persisted rows rather than an in-memory fixture.`
      : `**${unstable.length} lead(s) drifted on reload** \u2014 see the per-campaign detail.`
}

${d.outcomes.map(renderCampaign).join("\n\n---\n\n")}

## Cost

Two different units, kept apart. \`ConnectorLog.creditCost\` holds real dollars
for the LLM \u2014 computed from token usage \u2014 but provider CREDITS for Tavily
(2 per advanced search) and Firecrawl (1 per scrape). Adding them together would
produce a dollar figure that is mostly credit counts.

| Provider | Calls | Cost | Unit |
| --- | ---: | ---: | --- |
${d.spend.map((s) => `| ${s.tool} | ${s.calls} | ${s.tool === "LLM" ? `$${s.usd.toFixed(4)}` : s.usd} | ${s.tool === "LLM" ? "USD" : "provider credits"} |`).join("\n") || "| \u2014 | 0 | 0 | \u2014 |"}

LLM spend for the whole run: **$${llmUsd.toFixed(4)}**${totalConverted > 0 ? `, i.e. $${(llmUsd / totalConverted).toFixed(4)} of model cost per scored lead` : ""}.
Tavily and Firecrawl dollar cost depends on the plan and is not derivable from
the credit count, so it is not asserted here.

Cost per *verified* opportunity is deliberately not computed either. That needs
human review of these leads, which has not happened. Reporting
cost-per-scored-lead as cost-per-qualified-lead is the substitution this rebuild
exists to stop.

## Clean-up

\`npm run eval:live -- --cleanup\` removes every campaign tagged \`${TAG}\` and its
leads, evidence, matches and reservations.
`;
}

function renderCampaign(o: CampaignOutcome): string {
  const q = o.qualification;
  const unstable = o.roundTrip.filter((r) => !r.stable);

  return `## ${o.campaign.name}

Engine **${o.campaign.engineType}**, geography **${o.campaign.geography}**.
Verifies: ${o.campaign.verifies}.

${o.variants} query variants generated, ${o.run.queriesRun} issued.
${o.run.notes.length ? `\n${o.run.notes.map((n) => `- ${n}`).join("\n")}\n` : ""}
### Where results dropped out

| Stage | Count |
| --- | ---: |
| Stored by discovery | ${o.stages.stored} |
| Duplicates skipped before spend | ${o.run.skippedDuplicates} |
| Passed prequalification | ${o.stages.prequalified} |
| Rejected at prequalification | ${o.stages.prequalRejected} |
| Public-sector issuers seen | ${o.stages.governmentIssuer} |
| ...kept through prequalification | ${o.stages.governmentKept} |
| Page extraction succeeded | ${q.extracted} |
| Page extraction failed | ${q.extractionFailed} |
| Converted to scored leads | ${q.converted} |
| Conversion failed | ${q.conversionFailed} |

${q.notes.length ? `Diagnostics:\n\n${q.notes.slice(0, 8).map((n) => `- ${n.slice(0, 300)}`).join("\n")}` : ""}

### Classification

| Class | Count |
| --- | ---: |
| Tier A \u2014 live opportunity | ${q.tierA} |
| Tier B \u2014 qualified opportunity | ${q.tierB} |
| Strategic account to qualify | ${q.strategicAccounts} |
| Watchlist signal | ${q.watchlist} |
| Research only | ${q.researchOnly} |
| Rejected | ${q.rejected} |
| Evidence-uplift queue | ${q.evidenceUplift} |

${q.tierA === 0 && q.converted > 0 ? "Zero Tier A is a legitimate result rather than a failure: genuine opportunity supply varies, and the gate detail below says which verification stage each lead stopped at." : ""}

### Official-source recovery

${
  o.matches.length === 0
    ? "_No official candidates considered \u2014 no lead in this run cleared the verification threshold._"
    : `${o.matches.length} considered, ${o.matches.filter((m) => m.accepted).length} accepted.\n\n${o.matches
        .map((m) => `- ${m.accepted ? "**ACCEPTED**" : "rejected"} (${m.method}, ${m.confidence.toFixed(2)}) ${m.url}\n  - ${m.reason}`)
        .join("\n")}`
}

### Round-trip stability

${
  o.roundTrip.length === 0
    ? "_No leads produced, so nothing to reload._"
    : unstable.length === 0
      ? `${o.roundTrip.length}/${o.roundTrip.length} identical on reload.\n\n${o.roundTrip
          .map(
            (r) =>
              `- **${r.entity}** \u2014 ${r.reloadedClass} (${r.reloadedPriority})\n  - Failed gates: ${r.failedGates.join(", ") || "none"}\n  - Caps: ${r.caps.join(", ") || "none"}\n  - Next action: ${r.nextAction ?? "(none)"}`
          )
          .join("\n")}`
      : `**${unstable.length} drifted:**\n\n${unstable.map((r) => `- ${r.entity}: stored ${r.storedPriority}/${r.storedClass}, reloaded ${r.reloadedPriority}/${r.reloadedClass}`).join("\n")}`
}

### Credit reservations

| Provider | Action | Status | Estimated | Actual |
| --- | --- | --- | ---: | ---: |
${o.reservations.map((r) => `| ${r.tool} | ${r.action} | ${r.status} | ${r.estimated} | ${r.actual ?? "\u2014"} |`).join("\n") || "| \u2014 | \u2014 | \u2014 | \u2014 | \u2014 |"}

A RELEASED row is a call that failed and returned its budget. Estimated above
actual is a search that returned fewer results than it asked for.
`;
}

async function cleanup() {
  const campaigns = await prisma.discoveryCampaign.findMany({ where: { name: { contains: TAG } } });
  for (const c of campaigns) {
    const runs = await prisma.discoveryRun.findMany({ where: { campaignId: c.id }, select: { id: true } });
    const runIds = runs.map((r) => r.id);
    const leads = await prisma.discoveredLead.findMany({ where: { rawResult: { runId: { in: runIds } } }, select: { id: true } });
    const leadIds = leads.map((l) => l.id);

    await prisma.officialSourceMatch.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.evidenceSignal.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.leadScore.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.decisionChainMember.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.productOpportunity.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.historicalRequirement.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.triggerEvent.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.accountDemandProfile.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.projectStageHistory.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.pilotOpportunity.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.duplicateCandidate.deleteMany({ where: { OR: [{ leadAId: { in: leadIds } }, { leadBId: { in: leadIds } }] } });
    await prisma.contact.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.discoveredLead.deleteMany({ where: { id: { in: leadIds } } });
    await prisma.sourcePage.deleteMany({ where: { rawResult: { runId: { in: runIds } } } });
    await prisma.rawSearchResult.deleteMany({ where: { runId: { in: runIds } } });
    await prisma.discoveryRun.deleteMany({ where: { campaignId: c.id } });
    await prisma.campaignQueryVariant.deleteMany({ where: { campaignId: c.id } });
    await prisma.campaignMetric.deleteMany({ where: { campaignId: c.id } });
    await prisma.creditReservation.deleteMany({ where: { campaignId: c.id } });
    await prisma.discoveryCampaign.delete({ where: { id: c.id } });
    console.log(`Removed ${c.name} and ${leadIds.length} lead(s).`);
  }
  await prisma.$disconnect();
}

if (process.argv.includes("--cleanup")) {
  cleanup().catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
