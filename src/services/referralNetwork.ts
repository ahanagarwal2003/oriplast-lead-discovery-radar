// Referral / network expansion (v3, Engine 9, Phase 6). Maintains a directed
// graph of AccountRelationship edges and, from a seed account, surfaces
// high-confidence adjacent account candidates — the contractors/consultants/
// dealers in its decision chains, accounts in the same cluster, and accounts
// sharing an industry code.

import { prisma } from "@/lib/prisma";
import { ACCOUNT_RELATIONSHIP_TYPES, RELATIONSHIP_STRENGTHS } from "@/lib/constants";

export async function addRelationship(params: {
  fromCompanyId: string;
  toCompanyId: string;
  relationType: string;
  strength?: string;
  sourceEvidence?: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (params.fromCompanyId === params.toCompanyId) return { ok: false, error: "An account cannot relate to itself." };
  if (!(ACCOUNT_RELATIONSHIP_TYPES as readonly string[]).includes(params.relationType)) return { ok: false, error: `Unknown relation type '${params.relationType}'.` };
  const strength = params.strength ?? "MEDIUM";
  if (!(RELATIONSHIP_STRENGTHS as readonly string[]).includes(strength)) return { ok: false, error: `Unknown strength '${strength}'.` };

  const rel = await prisma.accountRelationship.upsert({
    where: { fromCompanyId_toCompanyId_relationType: { fromCompanyId: params.fromCompanyId, toCompanyId: params.toCompanyId, relationType: params.relationType } },
    update: { strength, sourceEvidence: params.sourceEvidence ?? undefined },
    create: { fromCompanyId: params.fromCompanyId, toCompanyId: params.toCompanyId, relationType: params.relationType, strength, sourceEvidence: params.sourceEvidence ?? null },
  });
  return { ok: true, id: rel.id };
}

export interface NeighborEdge {
  relationshipId: string;
  direction: "OUT" | "IN";
  relationType: string;
  strength: string;
  otherId: string;
  otherName: string;
  otherFitScore: number;
}

export async function getNeighbors(companyId: string): Promise<NeighborEdge[]> {
  const [out, inc] = await Promise.all([
    prisma.accountRelationship.findMany({ where: { fromCompanyId: companyId }, include: { toCompany: true } }),
    prisma.accountRelationship.findMany({ where: { toCompanyId: companyId }, include: { fromCompany: true } }),
  ]);
  return [
    ...out.map((r) => ({ relationshipId: r.id, direction: "OUT" as const, relationType: r.relationType, strength: r.strength, otherId: r.toCompanyId, otherName: r.toCompany.name, otherFitScore: r.toCompany.fitScore })),
    ...inc.map((r) => ({ relationshipId: r.id, direction: "IN" as const, relationType: r.relationType, strength: r.strength, otherId: r.fromCompanyId, otherName: r.fromCompany.name, otherFitScore: r.fromCompany.fitScore })),
  ];
}

export interface ExpansionCandidate {
  kind: "SAME_INDUSTRY" | "SAME_CLUSTER" | "DECISION_CHAIN";
  companyId?: string;
  name: string;
  reason: string;
  fitScore?: number;
}

// Surface adjacent-account candidates for a seed account (not auto-linked).
export async function suggestAdjacentAccounts(companyId: string, limit = 25): Promise<ExpansionCandidate[]> {
  const seed = await prisma.company.findUniqueOrThrow({
    where: { id: companyId },
    include: { industryCodes: true, leads: { include: { decisionChain: true } } },
  });

  // Accounts already linked — exclude from suggestions.
  const linked = new Set<string>([companyId]);
  for (const e of await getNeighbors(companyId)) linked.add(e.otherId);

  const candidates: ExpansionCandidate[] = [];

  // 1. Same industry code(s)
  const codeIds = seed.industryCodes.map((c) => c.industryCodeId);
  if (codeIds.length) {
    const sameIndustry = await prisma.company.findMany({
      where: { id: { notIn: [...linked] }, industryCodes: { some: { industryCodeId: { in: codeIds } } } },
      orderBy: { fitScore: "desc" },
      take: limit,
      select: { id: true, name: true, fitScore: true },
    });
    for (const a of sameIndustry) candidates.push({ kind: "SAME_INDUSTRY", companyId: a.id, name: a.name, reason: "Shares an industry classification", fitScore: a.fitScore });
  }

  // 2. Same geographic cluster (same state)
  if (seed.state) {
    const sameCluster = await prisma.company.findMany({
      where: { id: { notIn: [...linked, ...candidates.map((c) => c.companyId!).filter(Boolean)] }, state: seed.state },
      orderBy: { fitScore: "desc" },
      take: 10,
      select: { id: true, name: true, fitScore: true },
    });
    for (const a of sameCluster) candidates.push({ kind: "SAME_CLUSTER", companyId: a.id, name: a.name, reason: `Same cluster (${seed.state})`, fitScore: a.fitScore });
  }

  // 3. Decision-chain organisations named in this account's leads (may be new accounts)
  const seenOrg = new Set<string>();
  for (const lead of seed.leads) {
    for (const m of lead.decisionChain) {
      if (m.orgName && !seenOrg.has(m.orgName.toLowerCase())) {
        seenOrg.add(m.orgName.toLowerCase());
        candidates.push({ kind: "DECISION_CHAIN", name: m.orgName, reason: `${m.role.replace(/_/g, " ").toLowerCase()} in a live project` });
      }
    }
  }

  return candidates.slice(0, limit);
}
