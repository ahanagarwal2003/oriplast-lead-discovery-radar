// Re-score existing leads under the current scoring policy.
//
//   npx tsx scripts/rescore-leads.ts [--all]
//
// The v3 migration was additive: existing rows kept their v2 score and band, and
// `leadClass` sat at its schema default until something re-scored them. This is
// that something.
//
// It reads only persisted rows — evidence signals, decision chain, product
// opportunities, contacts — and runs the same deterministic scorer the pipeline
// uses. No Tavily, Firecrawl, Clay, Apollo or LLM call is made, so it spends
// nothing and is safe to re-run.

import { prisma } from "../src/lib/prisma";
import { rescoreLead } from "../src/services/pipeline";
import { SCORING_POLICY_VERSION } from "../src/lib/scoringPolicy";

async function main() {
  const all = process.argv.includes("--all");
  const leads = await prisma.discoveredLead.findMany({
    where: all ? {} : { scorePolicyVersion: { not: SCORING_POLICY_VERSION } },
    select: { id: true, score: true, priorityBand: true },
  });

  if (leads.length === 0) {
    console.log(`Nothing to do — every lead is already on policy ${SCORING_POLICY_VERSION}.`);
    return;
  }

  console.log(`Re-scoring ${leads.length} lead(s) under ${SCORING_POLICY_VERSION}…\n`);
  const moved: string[] = [];
  let failed = 0;

  for (const lead of leads) {
    try {
      const result = await rescoreLead(lead.id);
      if (result.total !== lead.score || result.band !== lead.priorityBand) {
        moved.push(`  ${lead.id.slice(0, 8)}  ${lead.score} → ${result.total}  ${lead.priorityBand} → ${result.leadClass}`);
      }
    } catch (e) {
      failed++;
      console.error(`  ${lead.id.slice(0, 8)}  FAILED: ${e instanceof Error ? e.message : e}`);
    }
  }

  console.log(moved.length ? `Changed (${moved.length}):\n${moved.join("\n")}` : "No score changed.");
  if (failed) console.log(`\n${failed} lead(s) failed to re-score.`);

  const byClass = await prisma.discoveredLead.groupBy({ by: ["leadClass"], _count: { _all: true } });
  console.log("\nLead classes now:");
  for (const c of byClass.sort((a, b) => b._count._all - a._count._all)) {
    console.log(`  ${c.leadClass.padEnd(30)} ${c._count._all}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
