// Fuzzy deduplication across company name, domain, email, phone, city/state,
// source URL and product fit. HIGH-confidence matches block blind lead creation
// (sources get merged); MEDIUM/LOW go to the duplicate review queue.

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { blockingKeysFor } from "./entityResolution";

export interface DuplicateCheckInput {
  companyName?: string | null;
  domain?: string | null;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  sourceUrl?: string | null;
}

export interface DuplicateMatch {
  leadId: string;
  matchedFields: string[];
  confidence: "HIGH" | "MEDIUM" | "LOW";
}

export function normalizeCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|llc|llp|inc|co|company|corp|corporation|trading|group|industries|enterprises)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function normalizeDomain(urlOrDomain: string): string {
  return urlOrDomain
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];
}

function normalizePhone(phone: string): string {
  return phone.replace(/[^\d]/g, "").slice(-10);
}

// Token-overlap similarity (Jaccard on words) — good enough for company names.
export function nameSimilarity(a: string, b: string): number {
  const ta = new Set(normalizeCompanyName(a).split(" ").filter(Boolean));
  const tb = new Set(normalizeCompanyName(b).split(" ").filter(Boolean));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

export async function findDuplicates(input: DuplicateCheckInput): Promise<DuplicateMatch[]> {
  // Blocking: fetch only leads that share a key with the input rather than the
  // first 2000 leads in unspecified order. Past that ceiling the old version
  // silently stopped detecting duplicates altogether.
  const keys = blockingKeysFor({
    name: input.companyName,
    domain: input.domain,
    email: input.email,
    phone: input.phone,
  });
  const or: Prisma.DiscoveredLeadWhereInput[] = [];
  if (keys.nameKey) or.push({ company: { nameKey: keys.nameKey } });
  if (keys.domainKey) or.push({ company: { domainKey: keys.domainKey } });
  if (keys.emailKey) or.push({ OR: [{ email: input.email ?? undefined }, { company: { emailKey: keys.emailKey } }] });
  if (keys.phoneKey) or.push({ company: { phoneKey: keys.phoneKey } });
  if (input.sourceUrl) or.push({ sourceUrls: { contains: input.sourceUrl } });
  if (or.length === 0) return [];

  const candidates = await prisma.discoveredLead.findMany({
    where: { status: { not: "REJECTED" }, OR: or },
    include: { company: true },
    take: 200,
  });

  const matches: DuplicateMatch[] = [];
  const inDomain = input.domain ? normalizeDomain(input.domain) : null;
  const inPhone = input.phone ? normalizePhone(input.phone) : null;
  const inEmail = input.email?.toLowerCase() ?? null;
  const inUrl = input.sourceUrl ?? null;

  for (const lead of candidates) {
    const fields: string[] = [];
    let strong = 0;

    const leadDomain = lead.company?.domain ?? lead.company?.website;
    if (inDomain && leadDomain && normalizeDomain(leadDomain) === inDomain) {
      fields.push("domain");
      strong++;
    }
    if (inEmail && (lead.email?.toLowerCase() === inEmail || lead.company?.email?.toLowerCase() === inEmail)) {
      fields.push("email");
      strong++;
    }
    if (inPhone && (lead.phone && normalizePhone(lead.phone) === inPhone)) {
      fields.push("phone");
      strong++;
    }
    if (inUrl && lead.sourceUrls?.includes(inUrl)) {
      fields.push("sourceUrl");
      strong++;
    }

    let nameSim = 0;
    if (input.companyName && lead.company?.name) {
      nameSim = nameSimilarity(input.companyName, lead.company.name);
      if (nameSim >= 0.8) fields.push("companyName");
      else if (nameSim >= 0.5) fields.push("companyName~partial");
    }

    const sameCity = Boolean(input.city && lead.city && input.city.toLowerCase() === lead.city.toLowerCase());
    const sameRegion = Boolean(
      (input.state && lead.state && input.state.toLowerCase() === lead.state.toLowerCase()) ||
        (input.country && lead.country && input.country.toLowerCase() === lead.country.toLowerCase())
    );
    if (sameCity && fields.length) fields.push("city");
    if (sameRegion && fields.length) fields.push("region");

    let confidence: "HIGH" | "MEDIUM" | "LOW" | null = null;
    if (strong >= 1 || (nameSim >= 0.8 && sameRegion)) confidence = "HIGH";
    else if (nameSim >= 0.8 || (nameSim >= 0.5 && (sameCity || sameRegion))) confidence = "MEDIUM";
    else if (nameSim >= 0.5) confidence = "LOW";

    if (confidence) matches.push({ leadId: lead.id, matchedFields: fields, confidence });
  }

  const order = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;
  return matches.sort((a, b) => order[a.confidence] - order[b.confidence]);
}

export function highestRisk(matches: DuplicateMatch[]): "NONE" | "LOW" | "MEDIUM" | "HIGH" {
  if (matches.some((m) => m.confidence === "HIGH")) return "HIGH";
  if (matches.some((m) => m.confidence === "MEDIUM")) return "MEDIUM";
  if (matches.length) return "LOW";
  return "NONE";
}

/** Child tables re-parented by a merge, and how to move their rows back.
 *  Keyed by table name so the undo payload stays readable in the database. */
const MOVEABLE = {
  contact: (ids: string[], leadId: string) => prisma.contact.updateMany({ where: { id: { in: ids } }, data: { leadId } }),
  evidenceSignal: (ids: string[], leadId: string) => prisma.evidenceSignal.updateMany({ where: { id: { in: ids } }, data: { leadId } }),
  decisionChainMember: (ids: string[], leadId: string) => prisma.decisionChainMember.updateMany({ where: { id: { in: ids } }, data: { leadId } }),
  productOpportunity: (ids: string[], leadId: string) => prisma.productOpportunity.updateMany({ where: { id: { in: ids } }, data: { leadId } }),
  historicalRequirement: (ids: string[], leadId: string) => prisma.historicalRequirement.updateMany({ where: { id: { in: ids } }, data: { leadId } }),
  triggerEvent: (ids: string[], leadId: string) => prisma.triggerEvent.updateMany({ where: { id: { in: ids } }, data: { leadId } }),
  pilotOpportunity: (ids: string[], leadId: string) => prisma.pilotOpportunity.updateMany({ where: { id: { in: ids } }, data: { leadId } }),
  projectStageHistory: (ids: string[], leadId: string) => prisma.projectStageHistory.updateMany({ where: { id: { in: ids } }, data: { leadId } }),
} as const;

// Merge lead B (new/duplicate) into lead A (existing): union contact info and
// source URLs, re-parent all evidence/chain/opportunity child rows, keep the
// higher score, then reject B with an audit note.
export async function mergeLeads(keepId: string, mergeId: string) {
  const [keep, merge] = await Promise.all([
    prisma.discoveredLead.findUniqueOrThrow({ where: { id: keepId }, include: { accountProfile: true } }),
    prisma.discoveredLead.findUniqueOrThrow({ where: { id: mergeId }, include: { accountProfile: true } }),
  ]);

  // Capture which child rows belong to the loser BEFORE re-parenting. After the
  // merge they are indistinguishable from the survivor's own children, so undo
  // would have no way to know what to move back.
  const ids = async (rows: Promise<{ id: string }[]>) => (await rows).map((r) => r.id);
  const moved: Record<string, string[]> = {
    contact: await ids(prisma.contact.findMany({ where: { leadId: mergeId }, select: { id: true } })),
    evidenceSignal: await ids(prisma.evidenceSignal.findMany({ where: { leadId: mergeId }, select: { id: true } })),
    decisionChainMember: await ids(prisma.decisionChainMember.findMany({ where: { leadId: mergeId }, select: { id: true } })),
    productOpportunity: await ids(prisma.productOpportunity.findMany({ where: { leadId: mergeId }, select: { id: true } })),
    historicalRequirement: await ids(prisma.historicalRequirement.findMany({ where: { leadId: mergeId }, select: { id: true } })),
    triggerEvent: await ids(prisma.triggerEvent.findMany({ where: { leadId: mergeId }, select: { id: true } })),
    pilotOpportunity: await ids(prisma.pilotOpportunity.findMany({ where: { leadId: mergeId }, select: { id: true } })),
    projectStageHistory: await ids(prisma.projectStageHistory.findMany({ where: { leadId: mergeId }, select: { id: true } })),
  };

  const keepUrls: string[] = keep.sourceUrls ? JSON.parse(keep.sourceUrls) : [];
  const mergeUrls: string[] = merge.sourceUrls ? JSON.parse(merge.sourceUrls) : [];
  const sourceUrls = Array.from(new Set([...keepUrls, ...mergeUrls]));

  await prisma.$transaction([
    prisma.discoveredLead.update({
      where: { id: keepId },
      data: {
        sourceUrls: JSON.stringify(sourceUrls),
        email: keep.email ?? merge.email,
        phone: keep.phone ?? merge.phone,
        contactUrl: keep.contactUrl ?? merge.contactUrl,
        relevantPerson: keep.relevantPerson ?? merge.relevantPerson,
        score: Math.max(keep.score, merge.score),
        whyNow: keep.whyNow ?? merge.whyNow,
        verificationNotes: [keep.verificationNotes, `Merged duplicate lead ${mergeId}`].filter(Boolean).join(" | "),
      },
    }),
    prisma.contact.updateMany({ where: { leadId: mergeId }, data: { leadId: keepId } }),
    // Re-parent evidence and analysis child rows so no signal is lost.
    prisma.evidenceSignal.updateMany({ where: { leadId: mergeId }, data: { leadId: keepId } }),
    prisma.decisionChainMember.updateMany({ where: { leadId: mergeId }, data: { leadId: keepId } }),
    prisma.productOpportunity.updateMany({ where: { leadId: mergeId }, data: { leadId: keepId } }),
    prisma.historicalRequirement.updateMany({ where: { leadId: mergeId }, data: { leadId: keepId } }),
    prisma.triggerEvent.updateMany({ where: { leadId: mergeId }, data: { leadId: keepId } }),
    prisma.pilotOpportunity.updateMany({ where: { leadId: mergeId }, data: { leadId: keepId } }),
    prisma.projectStageHistory.updateMany({ where: { leadId: mergeId }, data: { leadId: keepId } }),
    // AccountDemandProfile is 1:1 — move B's profile only if A has none.
    ...(merge.accountProfile && !keep.accountProfile
      ? [prisma.accountDemandProfile.update({ where: { leadId: mergeId }, data: { leadId: keepId } })]
      : merge.accountProfile
        ? [prisma.accountDemandProfile.delete({ where: { leadId: mergeId } })]
        : []),
    prisma.discoveredLead.update({
      where: { id: mergeId },
      data: { status: "REJECTED", verificationNotes: `Merged into lead ${keepId}`, duplicateConfidence: "HIGH", evidenceCount: 0, independentSignalGroups: 0, tier12SignalCount: 0 },
    }),
  ]);

  // Record the merge so it can be reviewed and reversed. Previously a merge left
  // only a free-text note on the loser, so a wrong merge was unrecoverable and
  // nobody could see which child rows had moved.
  await prisma.mergeEvent.create({
    data: {
      entityType: "OPPORTUNITY",
      keepId,
      mergedId: mergeId,
      confidence: "HIGH",
      matchedFields: JSON.stringify(["manualMerge"]),
      undoPayload: JSON.stringify({
        // What the survivor looked like before, so undo can restore it.
        keepBefore: {
          sourceUrls: keep.sourceUrls,
          email: keep.email,
          phone: keep.phone,
          contactUrl: keep.contactUrl,
          relevantPerson: keep.relevantPerson,
          score: keep.score,
          whyNow: keep.whyNow,
          verificationNotes: keep.verificationNotes,
        },
        mergedBefore: {
          status: merge.status,
          verificationNotes: merge.verificationNotes,
          duplicateConfidence: merge.duplicateConfidence,
          evidenceCount: merge.evidenceCount,
          independentSignalGroups: merge.independentSignalGroups,
          tier12SignalCount: merge.tier12SignalCount,
        },
        movedChildRowIds: moved,
      }),
      note: `Merged lead ${mergeId} into ${keepId}`,
    },
  });

  // Recompute the survivor's evidence counters after re-parenting.
  const { recomputeEvidenceSummary } = await import("./llmInference");
  await recomputeEvidenceSummary(keepId);
}

/**
 * Reverse a merge. Restores the survivor's overwritten fields, moves the
 * re-parented child rows back, and un-rejects the loser.
 *
 * Only the rows this merge actually moved are returned, which is why the ids
 * are captured at merge time rather than inferred afterwards — by then the
 * survivor's children are indistinguishable from its original ones.
 */
export async function undoMerge(mergeEventId: string, undoneBy = "USER"): Promise<{ ok: true } | { ok: false; error: string }> {
  const event = await prisma.mergeEvent.findUnique({ where: { id: mergeEventId } });
  if (!event) return { ok: false, error: "Merge event not found." };
  if (event.undoneAt) return { ok: false, error: "This merge has already been undone." };
  if (!event.undoPayload) return { ok: false, error: "This merge has no undo payload recorded." };

  const payload = JSON.parse(event.undoPayload) as {
    keepBefore: Record<string, unknown>;
    mergedBefore: Record<string, unknown>;
    movedChildRowIds: Record<string, string[]>;
  };

  const moveBack = (table: keyof typeof MOVEABLE, ids: string[]) =>
    ids.length ? [MOVEABLE[table](ids, event.mergedId)] : [];

  await prisma.$transaction([
    prisma.discoveredLead.update({ where: { id: event.keepId }, data: payload.keepBefore }),
    prisma.discoveredLead.update({ where: { id: event.mergedId }, data: payload.mergedBefore }),
    ...Object.entries(payload.movedChildRowIds).flatMap(([table, ids]) =>
      table in MOVEABLE ? moveBack(table as keyof typeof MOVEABLE, ids) : []
    ),
    prisma.mergeEvent.update({ where: { id: mergeEventId }, data: { undoneAt: new Date(), undoneBy } }),
  ]);

  const { recomputeEvidenceSummary } = await import("./llmInference");
  await recomputeEvidenceSummary(event.keepId);
  await recomputeEvidenceSummary(event.mergedId);
  return { ok: true };
}
