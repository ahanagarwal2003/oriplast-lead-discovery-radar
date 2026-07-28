import { prisma } from "../src/lib/prisma";
import { scoreLead } from "../src/services/leadScoring";
import { inputsFromPersisted } from "../src/services/qualificationInputs";

async function main() {
  const leads = await prisma.discoveredLead.findMany({
    where: { rawResult: { run: { campaign: { name: { contains: "LIVE-EVAL" } } } } },
    include: {
      evidenceSignals: true, decisionChain: true, productOpportunities: true,
      historicalRequirements: true, accountProfile: true,
      contacts: { where: { status: { not: "REJECTED" } } }, company: true,
      scores: { orderBy: { scoredAt: "asc" } },
    },
  });
  for (const lead of leads) {
    const stored = lead.scores[0];
    if (!stored?.scoreTrace) continue;
    const now = scoreLead(inputsFromPersisted(lead));
    if (now.overallPriority === lead.overallPriority) { console.log(`STABLE ${lead.company?.name?.slice(0,40)}`); continue; }
    console.log(`\nDRIFT ${lead.company?.name?.slice(0, 50)}: ${lead.overallPriority} -> ${now.overallPriority}`);
    console.log(`  fit ${lead.accountFitScore}->${now.accountFit}  intent ${lead.opportunityIntentScore}->${now.opportunityIntent}  action ${lead.actionabilityScore}->${now.actionability}  evid ${lead.evidenceConfidence}->${now.evidenceConfidence}`);
    const t = JSON.parse(stored.scoreTrace) as { subScores: Record<string, Record<string, {points:number;reason:string}>> };
    for (const dim of ["accountFit", "opportunityIntent", "actionability"] as const) {
      for (const [k, v] of Object.entries(t.subScores[dim] ?? {})) {
        const after = now.subScores[dim][k];
        if (after && after.points !== v.points) console.log(`    ${dim}.${k}: ${v.points} -> ${after.points}\n      was: ${v.reason}\n      now: ${after.reason}`);
      }
    }
  }
  await prisma.$disconnect();
}
main();
