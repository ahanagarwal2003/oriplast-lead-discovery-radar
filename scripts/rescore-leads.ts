// Re-score existing leads under the current scoring policy.
//
//   npx tsx scripts/rescore-leads.ts [--all] [--limit N] [--dry-run]
//
// The v3 and v4 migrations were additive: existing rows kept their old score and
// band, and the new qualification columns sat empty until something re-scored
// them. This is that something.
//
// It reads only persisted rows — evidence signals, decision chain, product
// opportunities, contacts — and runs the same deterministic scorer the pipeline
// uses. No Tavily, Firecrawl, Clay, Apollo or LLM call is made, so it spends
// nothing and is safe to re-run.
//
// `--dry-run` scores without writing, so a sample can be compared before any
// backfill commits. That ordering matters for v4 specifically: a lead written
// before the migration has empty qualification columns, so its FIRST re-score
// legitimately moves — the evidence feeding the score is now complete rather
// than partially dropped. Seeing that movement before it is persisted is the
// difference between a reviewed rollout and a surprise.

import { prisma } from "../src/lib/prisma";
import { rescoreLead } from "../src/services/pipeline";
import { scoreLead } from "../src/services/leadScoring";
import { inputsFromPersisted } from "../src/services/qualificationInputs";
import { SCORING_POLICY_VERSION, bandForClass } from "../src/lib/scoringPolicy";

function numericFlag(name: string): number | null {
  const i = process.argv.indexOf(name);
  if (i < 0) return null;
  const value = Number(process.argv[i + 1]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
}

async function main() {
  const all = process.argv.includes("--all");
  const dryRun = process.argv.includes("--dry-run");
  const limit = numericFlag("--limit");

  const leads = await prisma.discoveredLead.findMany({
    where: all ? {} : { scorePolicyVersion: { not: SCORING_POLICY_VERSION } },
    select: { id: true, score: true, priorityBand: true, leadClass: true },
    // Oldest first, so a limited sample is a stable prefix rather than a
    // different set of leads on every run.
    orderBy: { createdAt: "asc" },
    ...(limit ? { take: limit } : {}),
  });

  if (leads.length === 0) {
    console.log(`Nothing to do — every lead is already on policy ${SCORING_POLICY_VERSION}.`);
    return;
  }

  const remaining = all ? 0 : await prisma.discoveredLead.count({ where: { scorePolicyVersion: { not: SCORING_POLICY_VERSION } } });
  console.log(
    `${dryRun ? "Previewing" : "Re-scoring"} ${leads.length} lead(s) under ${SCORING_POLICY_VERSION}` +
      (limit && remaining > leads.length ? ` (${remaining - leads.length} more not in this batch)` : "") +
      "…\n"
  );

  const moved: string[] = [];
  let failed = 0;

  for (const lead of leads) {
    try {
      let total: number;
      let leadClass: string;

      if (dryRun) {
        // Score from the same persisted rows the real path reads, without the
        // write. Anything else would be previewing a different computation.
        const row = await prisma.discoveredLead.findUniqueOrThrow({
          where: { id: lead.id },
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
        const scored = scoreLead(inputsFromPersisted(row));
        total = scored.overallPriority;
        leadClass = scored.leadClass;
      } else {
        const result = await rescoreLead(lead.id, { reason: `Backfill to policy ${SCORING_POLICY_VERSION}` });
        total = result.total;
        leadClass = result.leadClass;
      }

      if (total !== lead.score || leadClass !== lead.leadClass) {
        moved.push(`  ${lead.id.slice(0, 8)}  ${lead.score} → ${total}  ${lead.leadClass} → ${leadClass}`);
      }
    } catch (e) {
      failed++;
      console.error(`  ${lead.id.slice(0, 8)}  FAILED: ${e instanceof Error ? e.message : e}`);
    }
  }

  console.log(moved.length ? `Changed (${moved.length}/${leads.length}):\n${moved.join("\n")}` : "No score changed.");
  if (failed) console.log(`\n${failed} lead(s) failed to re-score.`);

  if (dryRun) {
    console.log("\nDry run — nothing was written. Re-run without --dry-run to commit.");
    return;
  }

  const byClass = await prisma.discoveredLead.groupBy({ by: ["leadClass"], _count: { _all: true } });
  console.log("\nLead classes now:");
  for (const c of byClass.sort((a, b) => b._count._all - a._count._all)) {
    console.log(`  ${c.leadClass.padEnd(30)} ${c._count._all}`);
  }
  // bandForClass is what the display band is derived from; surfacing it here
  // makes a mismatch between class and band visible immediately.
  console.log(`\nDisplay bands derive from class (e.g. TIER_A → ${bandForClass("TIER_A_LIVE_OPPORTUNITY")}).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
