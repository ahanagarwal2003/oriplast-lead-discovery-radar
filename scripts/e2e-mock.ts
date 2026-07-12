// Mock-mode end-to-end pipeline exercise: run a campaign, extract prequalified
// results, convert them to leads, and print what the demand-signal engine
// produced. Run with: MOCK_CONNECTORS=true npx tsx scripts/e2e-mock.ts [engine]
// Requires MOCK_CONNECTORS=true (or per-tool mocks) so no credits are spent.

import { prisma } from "../src/lib/prisma";
import { runCampaign, extractSource, convertToLead } from "../src/services/pipeline";

async function main() {
  const engineFilter = process.argv[2]; // e.g. DOMESTIC_PROJECT
  const geography = process.argv[3]; // optional, e.g. Odisha
  const campaign = await prisma.discoveryCampaign.findFirst({
    where: {
      engineType: engineFilter || "DOMESTIC_PROJECT",
      ...(geography ? { geography } : {}),
    },
    orderBy: { name: "asc" },
  });
  if (!campaign) throw new Error("No campaign found — run `npx prisma db seed` first.");
  console.log(`\n▶ Campaign: ${campaign.name} (${campaign.engineType})`);

  const run = await runCampaign(campaign.id);
  if (!run.ok) throw new Error(`runCampaign failed: ${run.error}`);
  console.log(`  Discovery run ${run.runId}: ${run.resultCount} results from ${run.queriesRun} query variant(s)`);

  const results = await prisma.rawSearchResult.findMany({ where: { runId: run.runId } });
  for (const r of results) {
    console.log(`  - [${r.processingStatus}] tier=${r.sourceTier} pre=${r.preScore} ${r.title.slice(0, 70)}`);
  }

  const convertible = results
    .filter((r) => r.processingStatus === "NEW")
    .sort((a, b) => b.preScore - a.preScore)
    .filter((r, i, arr) => arr.findIndex((x) => x.url === r.url) === i)
    .slice(0, 3);
  for (const r of convertible) {
    const ext = await extractSource(r.id);
    console.log(`\n▶ Extract ${r.title.slice(0, 50)}: ${ext.ok ? "ok" : `BLOCKED — ${ext.error}`}`);
    const conv = await convertToLead(r.id);
    if (!conv.ok) {
      console.log(`  Convert failed: ${conv.error}`);
      continue;
    }
    const lead = await prisma.discoveredLead.findUniqueOrThrow({
      where: { id: conv.leadId },
      include: { evidenceSignals: true, decisionChain: true, productOpportunities: true, company: true, scores: { orderBy: { scoredAt: "desc" }, take: 1 } },
    });
    console.log(`  Lead ${lead.id} — ${lead.company?.name}`);
    console.log(`    engine=${lead.engineType} llm=${lead.llmStatus} disposition=${lead.disposition}`);
    console.log(`    score=${lead.score} band=${lead.priorityBand} status=${lead.status}`);
    console.log(`    stage=${lead.projectStage} window=${lead.procurementWindow} sizeBand=${lead.opportunitySizeBand}`);
    console.log(`    evidence=${lead.evidenceCount} independent=${lead.independentSignalGroups} tier12=${lead.tier12SignalCount}`);
    console.log(`    chain=${lead.decisionChain.map((m) => m.role).join(",") || "none"}`);
    console.log(`    products=${lead.productOpportunities.map((o) => o.productCategory).join(", ") || "none"}`);
    console.log(`    whyNow=${(lead.whyNow ?? "").slice(0, 140)}`);
    console.log(`    enrich=${lead.enrichmentPriority} (${lead.enrichmentReason?.slice(0, 90)})`);
  }

  const llmCalls = await prisma.connectorLog.count({ where: { tool: "LLM" } });
  console.log(`\n▶ ConnectorLog LLM rows: ${llmCalls}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
