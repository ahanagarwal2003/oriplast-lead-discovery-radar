// Delete every lead, its dependent rows, and the accounts that exist only
// because of it.
//
//   npx tsx scripts/purge-leads.ts --dry-run     # show what would go
//   npx tsx scripts/purge-leads.ts --confirm     # actually delete
//
// Deliberately requires --confirm. A destructive script whose default is to
// destroy is one tab-completion away from an accident.
//
// What is KEPT:
//   * DiscoveryCampaign and its query variants — configuration, not leads.
//   * RawSearchResult / SourcePage / DiscoveryRun — the discovery history, and
//     the record of Tavily/Firecrawl credit already spent. Their `lead` relation
//     is optional, so they survive their lead's deletion cleanly.
//   * Accounts that were NOT created by a lead (universe records from directory
//     imports, collectors or events) — those have their own provenance.
//   * FieldVisit rows — detached from the deleted account, not deleted. A visit
//     is a record of real fieldwork.
//   * LookalikeSeedAccount — a standalone uploaded seed list with no account FK.
//
// AgentRecommendation rows for the deleted leads go too. They reference their
// target by a polymorphic id with no foreign key, so the database will happily
// let them outlive it.
//
// Order matters: children before parents, or foreign keys reject the delete.

import { prisma } from "../src/lib/prisma";

async function main() {
  const dryRun = !process.argv.includes("--confirm");

  const leads = await prisma.discoveredLead.findMany({ select: { id: true, companyId: true, status: true } });
  const leadIds = leads.map((l) => l.id);

  if (leadIds.length === 0) {
    console.log("No leads to remove.");
    return;
  }

  // Accounts to remove: referenced by a lead AND still at lifecycleStage LEAD.
  // An account promoted beyond LEAD (or sourced from a directory/collector/event)
  // has independent value and is left alone.
  const candidateCompanyIds = [...new Set(leads.map((l) => l.companyId).filter((id): id is string => Boolean(id)))];
  const companiesToDelete = await prisma.company.findMany({
    where: { id: { in: candidateCompanyIds }, lifecycleStage: "LEAD" },
    select: { id: true, name: true },
  });
  const companyIds = companiesToDelete.map((c) => c.id);

  const byStatus = leads.reduce<Record<string, number>>((acc, l) => {
    acc[l.status] = (acc[l.status] ?? 0) + 1;
    return acc;
  }, {});

  console.log(`Leads to delete: ${leadIds.length}`);
  for (const [status, n] of Object.entries(byStatus)) console.log(`  ${String(n).padStart(4)} ${status}`);
  console.log(`Accounts to delete: ${companyIds.length} (of ${candidateCompanyIds.length} referenced)`);
  const kept = candidateCompanyIds.length - companyIds.length;
  if (kept > 0) console.log(`  ${kept} kept — promoted beyond lifecycleStage LEAD`);

  if (dryRun) {
    console.log("\nDry run — nothing deleted. Re-run with --confirm to proceed.");
    return;
  }

  const lead = { leadId: { in: leadIds } };
  const results = await prisma.$transaction([
    // --- lead children, deepest first
    prisma.leadOutcome.deleteMany({ where: lead }),
    prisma.exportBatchItem.deleteMany({ where: lead }),
    prisma.recommendedAttachment.deleteMany({ where: lead }),
    prisma.messageDraft.deleteMany({ where: lead }),
    prisma.approvalDecision.deleteMany({ where: lead }),
    prisma.leadScore.deleteMany({ where: lead }),
    // EnrichmentResult hangs off EnrichmentRun, so it goes first.
    prisma.enrichmentResult.deleteMany({ where: { run: lead } }),
    prisma.enrichmentRun.deleteMany({ where: lead }),
    prisma.evidenceSignal.deleteMany({ where: lead }),
    prisma.decisionChainMember.deleteMany({ where: lead }),
    prisma.productOpportunity.deleteMany({ where: lead }),
    prisma.historicalRequirement.deleteMany({ where: lead }),
    // TriggerEvent carries BOTH a lead and an optional company FK; a row linked
    // only to a doomed account would otherwise block the account delete.
    prisma.triggerEvent.deleteMany({ where: { OR: [{ leadId: { in: leadIds } }, { companyId: { in: companyIds } }] } }),
    prisma.pilotOpportunity.deleteMany({ where: lead }),
    prisma.projectStageHistory.deleteMany({ where: lead }),
    prisma.accountDemandProfile.deleteMany({ where: lead }),
    // DuplicateCandidate points at two leads; either side qualifies.
    prisma.duplicateCandidate.deleteMany({ where: { OR: [{ leadAId: { in: leadIds } }, { leadBId: { in: leadIds } }] } }),
    // Contacts are attached to a lead and/or an account.
    prisma.contact.deleteMany({ where: { OR: [{ leadId: { in: leadIds } }, { companyId: { in: companyIds } }] } }),

    // AgentRecommendation uses a polymorphic targetId with no foreign key, so
    // nothing stops it outliving its target — it just becomes an orphan the
    // audit flags. The ENRICHMENT and LEAD_DECISION queues target leads.
    prisma.agentRecommendation.deleteMany({
      where: { queue: { in: ["ENRICHMENT", "LEAD_DECISION"] }, targetId: { in: leadIds } },
    }),

    // --- the leads themselves
    prisma.discoveredLead.deleteMany({ where: { id: { in: leadIds } } }),

    // --- account children, then the accounts
    prisma.accountIndustryCode.deleteMany({ where: { companyId: { in: companyIds } } }),
    prisma.sourceGovernance.deleteMany({ where: { companyId: { in: companyIds } } }),
    prisma.propensityScoreSnapshot.deleteMany({ where: { companyId: { in: companyIds } } }),
    prisma.accountRelationship.deleteMany({ where: { OR: [{ fromCompanyId: { in: companyIds } }, { toCompanyId: { in: companyIds } }] } }),
    // A field visit records that someone physically travelled to a place. That
    // happened whatever became of the lead, so the visit is kept and merely
    // detached — deleting it would erase real fieldwork.
    prisma.fieldVisit.updateMany({ where: { companyId: { in: companyIds } }, data: { companyId: null } }),
    prisma.company.deleteMany({ where: { id: { in: companyIds } } }),
  ]);

  const total = results.reduce((t, r) => t + r.count, 0);
  console.log(`\nDeleted ${total} row(s) across ${results.length} tables.`);

  // Raw results still point at deleted leads only through an optional relation,
  // but their processingStatus would lie about what happened to them.
  const reset = await prisma.rawSearchResult.updateMany({
    where: { processingStatus: "CONVERTED" },
    data: { processingStatus: "NEW" },
  });
  console.log(`Reset ${reset.count} raw search result(s) from CONVERTED back to NEW — their leads no longer exist.`);

  const remaining = {
    leads: await prisma.discoveredLead.count(),
    accounts: await prisma.company.count(),
    rawResults: await prisma.rawSearchResult.count(),
    campaigns: await prisma.discoveryCampaign.count(),
  };
  console.log("\nRemaining:", JSON.stringify(remaining));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
