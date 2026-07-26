// Trade-fair / event workflow (v3, Phase 4). PRE: import an exhibitor/visitor
// list and identify relevant companies. POST: import scanned cards / authorised
// lead files, dedupe, classify product interest, score, assign owner, set a
// follow-up. Consent is enforced — OPTED_OUT records are never ingested and
// never receive outreach; non-consented visitor databases are rejected.

import { prisma } from "@/lib/prisma";
import { accountKeyColumns } from "./entityResolution";
import { resolveGeography } from "@/lib/geography";
import { parseCsv, normalizeRow, findAccountDuplicate } from "./directoryImport";
import { matchProducts } from "./productMatching";
import { EVENT_LEAD_SOURCES, CONSENT_STATUSES } from "@/lib/constants";

// Consent gate: visitor-derived sources must be explicitly consented; exhibitor/
// speaker/partner lists are public/legitimate-interest and always allowed.
const VISITOR_SOURCES = new Set(["VISITOR_OPTIN", "CARD_SCAN", "BOOTH_ENQUIRY", "MEETING_BOOKING", "WEBINAR_ATTENDEE"]);

export function consentAllowed(source: string, consentStatus: string): boolean {
  if (consentStatus === "OPTED_OUT") return false;
  // Visitor-derived data must be explicitly consented.
  if (VISITOR_SOURCES.has(source)) return consentStatus === "CONSENTED";
  // Exhibitor/sponsor/speaker/partner/hosted-buyer/association lists are public.
  return true;
}

// Import a batch of event leads from a CSV. Rejects the whole batch if the
// source/consent combination is not lawful.
export async function importEventLeads(params: {
  eventCampaignId: string;
  source: string;
  consentStatus: string;
  csv?: string;
  owner?: string;
}): Promise<{ ok: true; imported: number; skipped: number; relevant: number } | { ok: false; error: string }> {
  if (!(EVENT_LEAD_SOURCES as readonly string[]).includes(params.source)) return { ok: false, error: `Unknown event lead source '${params.source}'.` };
  if (!(CONSENT_STATUSES as readonly string[]).includes(params.consentStatus)) return { ok: false, error: `Unknown consent status '${params.consentStatus}'.` };
  if (!consentAllowed(params.source, params.consentStatus)) {
    return { ok: false, error: `Consent check failed: ${params.source} leads require explicit consent (got ${params.consentStatus}). Non-consented visitor data is not ingested.` };
  }

  const rows = params.csv ? parseCsv(params.csv).map(normalizeRow).filter((r): r is NonNullable<ReturnType<typeof normalizeRow>> => r !== null) : [];
  let imported = 0;
  let relevant = 0;

  for (const row of rows) {
    const text = [row.company, row.industry, row.productsServices, row.role].filter(Boolean).join(" ");
    const match = matchProducts("DOMESTIC", text);
    const isRelevant = match.products.length > 0;
    if (isRelevant) relevant++;
    // Simple event-lead score: product relevance + contactability.
    const score = (isRelevant ? 40 : 0) + (row.email ? 20 : 0) + (row.phone ? 10 : 0) + (match.confidence === "HIGH" ? 20 : match.confidence === "MEDIUM" ? 10 : 0);

    await prisma.eventLead.create({
      data: {
        eventCampaignId: params.eventCampaignId,
        company: row.company,
        contactName: row.contactName ?? null,
        role: row.role ?? null,
        email: row.email ?? null,
        phone: row.phone ?? null,
        source: params.source,
        consentStatus: params.consentStatus,
        productInterest: JSON.stringify(match.products),
        score,
        owner: params.owner ?? null,
      },
    });
    imported++;
  }

  await prisma.eventCampaign.update({
    where: { id: params.eventCampaignId },
    data: { companiesFound: { increment: imported }, relevantCompanies: { increment: relevant }, contactsFound: { increment: rows.filter((r) => r.email || r.phone).length } },
  });

  return { ok: true, imported, skipped: rows.length - imported, relevant };
}

// POST-event: assign owner + follow-up date to every non-opted-out lead, ordered
// by score. Returns how many were scheduled.
export async function schedulePostEventFollowups(eventCampaignId: string, params: { owner?: string; followUpInDays?: number }): Promise<number> {
  const leads = await prisma.eventLead.findMany({
    where: { eventCampaignId, consentStatus: { not: "OPTED_OUT" }, followUpDone: false },
    orderBy: { score: "desc" },
  });
  const due = new Date();
  due.setDate(due.getDate() + (params.followUpInDays ?? 7));

  for (const l of leads) {
    await prisma.eventLead.update({
      where: { id: l.id },
      data: { owner: params.owner ?? l.owner, followUpDate: due },
    });
  }
  return leads.length;
}

// Promote a high-value event lead to an Account (Universe Record). No enrichment.
export async function promoteEventLead(eventLeadId: string): Promise<{ ok: true; companyId: string; created: boolean } | { ok: false; error: string }> {
  const lead = await prisma.eventLead.findUniqueOrThrow({ where: { id: eventLeadId } });
  if (lead.consentStatus === "OPTED_OUT") return { ok: false, error: "Lead is opted out — cannot promote or contact." };
  if (lead.companyId) return { ok: false, error: "Already promoted to an account." };

  const campaign = await prisma.eventCampaign.findUnique({ where: { id: lead.eventCampaignId }, select: { location: true } });
  const eventGeo = resolveGeography({ geography: campaign?.location });
  const dup = await findAccountDuplicate({ company: lead.company, email: lead.email, phone: lead.phone, country: eventGeo.country, state: eventGeo.state });
  let companyId: string;
  let created = false;
  if (dup.confidence === "HIGH" && dup.companyId) {
    companyId = dup.companyId;
  } else {
    const company = await prisma.company.create({
      data: {
        name: lead.company,
        email: lead.email ?? null,
        phone: lead.phone ?? null,
        // An event lead carries no geography of its own, so fall back to the
        // event's location. A trade fair in Dubai must not stamp India on its
        // attendees, and an unresolvable location leaves country null rather
        // than asserting one.
        country: eventGeo.country,
        state: eventGeo.state,
        city: eventGeo.city,
        lifecycleStage: "UNIVERSE_RECORD",
        originSource: "EVENT",
        ...accountKeyColumns({ name: lead.company, email: lead.email, phone: lead.phone }),
      },
    });
    companyId = company.id;
    created = true;
  }

  await prisma.sourceGovernance.create({
    data: {
      companyId,
      sourceType: "EVENT",
      sourceName: lead.source,
      consentStatus: lead.consentStatus,
      publicOrPrivate: "PRIVATE",
      permittedUse: "Consented event lead — B2B follow-up permitted.",
    },
  });

  const { recomputeAccountFit } = await import("./industryCodes");
  await recomputeAccountFit(companyId).catch(() => {});
  await prisma.eventLead.update({ where: { id: eventLeadId }, data: { companyId } });
  return { ok: true, companyId, created };
}
