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

  console.log(failures === 0 ? "\nAUDIT CLEAN" : `\nAUDIT FAILED: ${failures} check(s)`);
  if (failures > 0) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
