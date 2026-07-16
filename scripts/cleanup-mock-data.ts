// Remove all mock/demo data from the database while preserving real records.
// Mock data is identifiable by fixture ".example" domains and the mock flag
// on connector logs. Run: npx tsx scripts/cleanup-mock-data.ts

import { prisma } from "../src/lib/prisma";

async function main() {
  // 1. Mock raw search results (fixture URLs) and their source pages
  const mockRaws = await prisma.rawSearchResult.findMany({
    where: { url: { contains: ".example" } },
    select: { id: true },
  });
  const mockRawIds = mockRaws.map((r) => r.id);

  // 2. Mock leads: linked to a mock raw result, or company/sources on .example
  const mockLeads = await prisma.discoveredLead.findMany({
    where: {
      OR: [
        { rawResultId: { in: mockRawIds } },
        { sourceUrls: { contains: ".example" } },
        { company: { OR: [{ domain: { contains: ".example" } }, { website: { contains: ".example" } }] } },
      ],
    },
    select: { id: true, companyId: true },
  });
  const leadIds = mockLeads.map((l) => l.id);
  const companyIds = mockLeads.map((l) => l.companyId).filter((c): c is string => Boolean(c));

  console.log(`Removing ${leadIds.length} mock lead(s), ${mockRawIds.length} mock raw result(s)…`);

  // 3. Cascade-delete lead children, then leads, in FK-safe order
  const byLead = { leadId: { in: leadIds } };
  await prisma.$transaction([
    prisma.exportBatchItem.deleteMany({ where: byLead }),
    prisma.messageDraft.deleteMany({ where: byLead }),
    prisma.recommendedAttachment.deleteMany({ where: byLead }),
    prisma.enrichmentResult.deleteMany({ where: { run: byLead } }),
    prisma.enrichmentRun.deleteMany({ where: byLead }),
    prisma.leadScore.deleteMany({ where: byLead }),
    prisma.approvalDecision.deleteMany({ where: byLead }),
    prisma.contact.deleteMany({ where: byLead }),
    prisma.duplicateCandidate.deleteMany({ where: { OR: [{ leadAId: { in: leadIds } }, { leadBId: { in: leadIds } }] } }),
    prisma.evidenceSignal.deleteMany({ where: byLead }),
    prisma.decisionChainMember.deleteMany({ where: byLead }),
    prisma.productOpportunity.deleteMany({ where: byLead }),
    prisma.historicalRequirement.deleteMany({ where: byLead }),
    prisma.projectStageHistory.deleteMany({ where: byLead }),
    prisma.pilotOpportunity.deleteMany({ where: byLead }),
    prisma.accountDemandProfile.deleteMany({ where: byLead }),
    prisma.triggerEvent.deleteMany({ where: { OR: [{ leadId: { in: leadIds } }, { companyId: { in: companyIds } }] } }),
    prisma.discoveredLead.deleteMany({ where: { id: { in: leadIds } } }),
    prisma.contact.deleteMany({ where: { companyId: { in: companyIds } } }),
    prisma.company.deleteMany({ where: { id: { in: companyIds } } }),
  ]);

  // 4. Mock raw results + their pages
  await prisma.$transaction([
    prisma.sourcePage.deleteMany({ where: { rawResultId: { in: mockRawIds } } }),
    prisma.rawSearchResult.deleteMany({ where: { id: { in: mockRawIds } } }),
  ]);

  // 5. Discovery runs left with zero results (mock-only runs)
  const emptyRuns = await prisma.discoveryRun.findMany({
    where: { results: { none: {} } },
    select: { id: true },
  });
  await prisma.discoveryRun.deleteMany({ where: { id: { in: emptyRuns.map((r) => r.id) } } });

  // 6. Empty export batches + mock connector-log rows
  const emptyBatches = await prisma.exportBatch.findMany({ where: { items: { none: {} } }, select: { id: true } });
  await prisma.exportBatch.deleteMany({ where: { id: { in: emptyBatches.map((b) => b.id) } } });
  const mockLogs = await prisma.connectorLog.deleteMany({ where: { mock: true } });

  // 7. Agent recommendations orphaned by the deletions above. A recommendation
  // targets a row in its queue's source table (rawResult / duplicate / lead /
  // contact); once that row is gone the rec is dangling and would fail the
  // audit's "target a live row" check. Drop any rec whose target no longer exists.
  const [liveRaws, liveDups, liveLeads, liveContacts] = await Promise.all([
    prisma.rawSearchResult.findMany({ select: { id: true } }),
    prisma.duplicateCandidate.findMany({ select: { id: true } }),
    prisma.discoveredLead.findMany({ select: { id: true } }),
    prisma.contact.findMany({ select: { id: true } }),
  ]);
  const liveByQueue: Record<string, Set<string>> = {
    SOURCE_REVIEW: new Set(liveRaws.map((r) => r.id)),
    DUPLICATE: new Set(liveDups.map((r) => r.id)),
    ENRICHMENT: new Set(liveLeads.map((r) => r.id)),
    LEAD_DECISION: new Set(liveLeads.map((r) => r.id)),
    CONTACT: new Set(liveContacts.map((r) => r.id)),
  };
  const recs = await prisma.agentRecommendation.findMany({ select: { id: true, queue: true, targetId: true } });
  const orphanRecIds = recs.filter((r) => !liveByQueue[r.queue]?.has(r.targetId)).map((r) => r.id);
  await prisma.agentRecommendation.deleteMany({ where: { id: { in: orphanRecIds } } });

  console.log(`Removed ${emptyRuns.length} empty run(s), ${emptyBatches.length} empty export batch(es), ${mockLogs.count} mock connector log(s), ${orphanRecIds.length} orphaned agent rec(s).`);

  const remaining = {
    leads: await prisma.discoveredLead.count(),
    rawResults: await prisma.rawSearchResult.count(),
    companies: await prisma.company.count(),
    runs: await prisma.discoveryRun.count(),
    logs: await prisma.connectorLog.count(),
  };
  console.log("Remaining (real) data:", remaining);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
