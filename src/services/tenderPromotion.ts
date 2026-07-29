// Promote a tender notice into a scored lead.
//
// This is the path that finally makes Tier A reachable. A web search result
// gave the scorer an unknown-tier page with no date; a tender notice gives it an
// official issuing authority, a reference number and a hard closing date — which
// is exactly what GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE and GATE_CURRENT_TRIGGER
// were failing on for every one of the 150 benchmark cases.
//
// Nothing here bypasses the scoring policy. The tender supplies better evidence;
// the same deterministic scorer decides what that evidence is worth, and an
// expired or product-less tender is capped exactly as before.

import { prisma } from "@/lib/prisma";
import { scoreLead } from "./leadScoring";
import { constructSalesRoute } from "./verificationFunnel";
import { bandForClass } from "@/lib/scoringPolicy";
import { assessSource } from "@/lib/constants";
import { accountKeyColumns, findAccountMatch } from "./entityResolution";
import { tenderSource } from "./tenderPortal";
import { resolveGeography } from "@/lib/geography";
import { toEvidenceCreateInput } from "./evidenceMapper";
import { qualificationColumns, isEntitySpecificAction } from "./qualificationInputs";
import type { LeadQualificationInputs, ScoringSignal } from "./leadScoring";

export type PromoteResult =
  | { ok: true; leadId: string; leadClass: string; overallPriority: number }
  | { ok: false; error: string };

/**
 * Build scorer inputs from a tender notice.
 *
 * Exported so the tender page can preview what a notice would score before
 * anyone promotes it — a reviewer should be able to see that a tender closing
 * last month will be capped at 25 without having to create the lead first.
 */
export function tenderScoringInputs(notice: {
  title: string;
  authority: string | null;
  url: string | null;
  description: string | null;
  closingDate: string | null;
  publishedDate: string | null;
  valueText: string | null;
  emdText: string | null;
  state: string | null;
  country: string;
  engineType: string | null;
  productMatch: string | null;
  referenceRaw: string | null;
  referenceKey: string;
  sourceKey?: string | null;
}, opts?: { asOfDate?: string }): LeadQualificationInputs {
  const products: string[] = notice.productMatch ? JSON.parse(notice.productMatch) : [];
  const source = assessSource(notice.url);
  const geo = resolveGeography({ country: notice.country, state: notice.state });
  const portal = notice.sourceKey ? tenderSource(notice.sourceKey) : undefined;

  // An official portal URL is the authoritative primary source the evidence gate
  // has been asking for. A tender on a non-government URL is not treated as
  // official just because it is called a tender.
  const isOfficial = source.role === "OFFICIAL";

  // Portal exports frequently omit a URL column while still carrying the
  // official reference number. That tender is NOT untraceable — a reviewer looks
  // the reference up on the issuing portal — so it must not be judged
  // "reconstructed", which is reserved for claims with no source at all.
  // It is still weaker than a verifiable link: the host cannot be confirmed, so
  // it earns Tier 2 rather than Tier 1.
  const citableReference = Boolean(notice.referenceRaw && portal);
  const sourceTier = isOfficial ? 1 : citableReference ? 2 : 3;

  // With no link but a reference, the actionable step is to look it up on the
  // portal. That is a real instruction, not a placeholder.
  const lookupRoute =
    !notice.url && citableReference && portal
      ? `Look up ${notice.referenceRaw} on ${portal.homepage}`
      : null;

  const signal: ScoringSignal = {
    signalType: "PROCUREMENT_NOTICE",
    sourceTier,
    sourceRole: isOfficial ? "OFFICIAL" : source.role,
    confidence: isOfficial ? 0.95 : citableReference ? 0.8 : 0.6,
    independentSignalGroup: notice.authority ?? notice.referenceKey,
    status: "ACTIVE",
    factOrInference: "FACT",
    sourceUrl: notice.url,
    claimText: [notice.referenceRaw, notice.title, notice.valueText].filter(Boolean).join(" — ").slice(0, 500),
    // The closing date IS the event date: it is when the opportunity ends.
    eventDate: notice.closingDate,
    publishedDate: notice.publishedDate,
    dateCertainty: notice.closingDate ? "EXACT" : "UNKNOWN",
  };

  const asOf = opts?.asOfDate ?? new Date().toISOString().slice(0, 10);
  const open = Boolean(notice.closingDate && notice.closingDate >= asOf);

  return {
    engineType: notice.engineType ?? "DOMESTIC_PROJECT",
    leadType: geo.isExport ? "EXPORT" : "DOMESTIC",
    procurementWindow: open ? "IMMEDIATE" : "UNKNOWN",
    projectStage: "TENDERING",
    opportunitySizeBand: notice.valueText ? "MEDIUM" : "UNKNOWN",
    geography: geo.state ?? geo.country,
    asOfDate: opts?.asOfDate,

    signals: [signal],
    chain: notice.authority
      ? [{ role: "OWNER_DEVELOPER", personName: null, orgName: notice.authority, influence: "HIGH", identified: true }]
      : [],
    opportunities: products.length
      ? [{ productCategory: products.join(", ").slice(0, 60), confidence: "HIGH", estValueBand: "UNKNOWN" }]
      : [],
    historical: [],
    accountProfile: null,
    contacts: { hasEmail: false, hasPhone: false },
    engineData: {},

    entity: {
      name: notice.authority ?? notice.title,
      role: "BUYER",
      // The issuing authority is a real organisation. Without one, all we have
      // is a document, which must not clear the named-entity gate.
      isNamedEntity: Boolean(notice.authority),
      certainty: notice.authority ? 0.9 : 0.3,
    },
    route: {
      officialPortalUrl: isOfficial ? notice.url : null,
      namedPerson: null,
      verifiedContact: false,
      epcOrContractorRoute: null,
      enquiryRoute: notice.url ?? portal?.homepage ?? null,
      registrationPath: isOfficial ? "Bid directly on the issuing portal" : lookupRoute,
    },
    action: { text: null, isEntitySpecific: false, owner: null, channel: null, dueDate: notice.closingDate, requiredDocuments: [] },
    timing: { deadline: notice.closingDate, verifiedExtension: false, nextMilestone: null },
    evidence: {
      isProductListingOnly: false,
      isGenericProjectNews: false,
      hasOfficialConfirmation: isOfficial,
      hasProductLevelEvidence: products.length > 0,
      hasQuantityEvidence: Boolean(notice.valueText),
      // Reconstructed means "no source at all", not "no URL column in the export".
      isReconstructed: !notice.url && !notice.referenceRaw,
    },
  };
}

/** Score a tender without persisting anything. */
export async function previewTenderScore(tenderId: string) {
  const notice = await prisma.tenderNotice.findUnique({ where: { id: tenderId } });
  if (!notice) return null;
  return scoreLead(tenderScoringInputs({ ...notice, sourceKey: notice.sourceKey }));
}

/**
 * Promote a tender notice into a scored lead.
 *
 * `owner` is required, not defaulted.
 *
 * Be precise about what it buys, because it is easy to overstate:
 * GATE_CONCRETE_ACTION is `isEntitySpecific && text && (owner || dueDate)` —
 * owner OR deadline. A tender always has a closing date, so on this path the
 * gate is already clear and the owner adds only the `assignedOwnerAndChannel`
 * sub-score: 10 of Actionability's 100, weighted 0.25, so roughly two points.
 *
 * It is required regardless. Most opportunities are not tenders and carry no
 * deadline, and there the owner is the only half of that condition available.
 * And a lead nobody owns is not actionable whatever it scores — the audit's
 * actionability anchors ask for an assigned sales owner by name.
 *
 * Defaulting it to the acting user would satisfy both without anyone accepting
 * the work, which is the kind of unearned pass this rebuild exists to remove.
 */
export async function promoteTenderToLead(
  tenderId: string,
  opts: { owner: string; accessedDate?: string }
): Promise<PromoteResult> {
  const accessedDate = opts.accessedDate ?? new Date().toISOString().slice(0, 10);

  const owner = (opts.owner ?? "").trim();
  if (!owner) {
    return { ok: false, error: "An owner is required to promote a tender — a lead nobody owns is not actionable, and the concrete-action gate will refuse it." };
  }

  // Match against real accounts where any exist, so the owner is a person who
  // can be handed the work rather than a free-text label that drifts. A fresh
  // install with no users yet accepts any non-empty string.
  const users = await prisma.appUser.findMany({ where: { active: true }, select: { email: true, name: true } });
  if (users.length > 0) {
    const match = users.find((u) => u.email.toLowerCase() === owner.toLowerCase() || u.name.toLowerCase() === owner.toLowerCase());
    if (!match) {
      return {
        ok: false,
        error: `"${owner}" is not an active user. Choose one of: ${users.map((u) => u.email).join(", ")}.`,
      };
    }
  }

  const notice = await prisma.tenderNotice.findUnique({ where: { id: tenderId } });
  if (!notice) return { ok: false, error: "Tender not found." };
  if (notice.leadId) return { ok: false, error: "This tender has already been promoted to a lead." };
  if (!notice.relevant) {
    return { ok: false, error: "Tender was not matched to any Ori-Plast product scope. Review it before promoting." };
  }

  const inputs = tenderScoringInputs({ ...notice, sourceKey: notice.sourceKey });

  // Route first, then score once. Route construction reads the inputs, not the
  // score, so scoring before it would just be thrown away.
  const route = constructSalesRoute({
    engineType: inputs.engineType,
    entityName: notice.authority ?? notice.title,
    officialPortalUrl: inputs.route?.officialPortalUrl ?? null,
    chain: inputs.chain.map((c) => ({ role: c.role, personName: c.personName, orgName: c.orgName })),
    hasVerifiedContact: false,
    leadType: inputs.leadType,
    isTenderOpportunity: true,
    deadline: notice.closingDate,
  });

  // Score with the constructed route in place, so actionability reflects the
  // real bid path rather than an empty placeholder. The action is judged by the
  // same entity-specificity test every other path uses: a route type is not by
  // itself proof that the generated instruction says anything concrete.
  const scoredInputs: LeadQualificationInputs = {
    ...inputs,
    action: {
      text: route.action,
      isEntitySpecific: route.type !== "NONE" && isEntitySpecificAction(route.action, notice.authority ?? notice.title),
      owner,
      channel: route.type,
      dueDate: notice.closingDate,
      requiredDocuments: route.requiredDocuments,
    },
    route: { ...inputs.route, officialPortalUrl: route.portalUrl ?? inputs.route?.officialPortalUrl ?? null },
  };
  const finalScore = scoreLead(scoredInputs);

  const geo = resolveGeography({ country: notice.country, state: notice.state });
  const authority = notice.authority ?? notice.title.slice(0, 120);

  // The issuing authority is an account like any other — the same buyer floats
  // repeated tenders, and they must land on one account rather than many.
  const match = await findAccountMatch({ company: authority, state: geo.state, country: geo.country });
  const company =
    match.confidence === "HIGH" && match.companyId
      ? await prisma.company.findUniqueOrThrow({ where: { id: match.companyId } })
      : await prisma.company.create({
          data: {
            name: authority.slice(0, 120),
            country: geo.country,
            state: geo.state,
            city: geo.city,
            lifecycleStage: "LEAD",
            originSource: "WEB_SEARCH",
            accountType: "PROJECT",
            ...accountKeyColumns({ name: authority }),
          },
        });

  const lead = await prisma.discoveredLead.create({
    data: {
      companyId: company.id,
      leadType: inputs.leadType,
      engineType: inputs.engineType,
      projectName: notice.title.slice(0, 150),
      opportunityKey: notice.referenceKey,
      country: geo.country,
      state: geo.state,
      sourceUrls: JSON.stringify([notice.url].filter(Boolean)),
      extractedSummary: notice.description?.slice(0, 2000) ?? notice.title,
      whyNow: notice.closingDate ? `Tender closes ${notice.closingDate}` : "Tender notice published",
      procurementWindow: inputs.procurementWindow,
      projectStage: "TENDERING",
      opportunitySizeBand: inputs.opportunitySizeBand,
      opportunityValueText: notice.valueText,
      windowEndEstimate: notice.closingDate,
      routeToMarket: "DIRECT",
      nextAction: route.action,
      disposition: "LEAD_CANDIDATE",
      status: finalScore.leadClass === "REJECTED" ? "REJECTED" : "NEEDS_VERIFICATION",
      llmStatus: "SKIPPED",
      score: finalScore.overallPriority,
      priorityBand: bandForClass(finalScore.leadClass),
      leadClass: finalScore.leadClass,
      accountFitScore: finalScore.accountFit,
      opportunityIntentScore: finalScore.opportunityIntent,
      actionabilityScore: finalScore.actionability,
      evidenceConfidence: finalScore.evidenceConfidence,
      overallPriority: finalScore.overallPriority,
      gateResults: JSON.stringify(finalScore.gates),
      capsApplied: JSON.stringify(finalScore.caps),
      penaltiesApplied: JSON.stringify(finalScore.penalties),
      missingFields: JSON.stringify(finalScore.missingFields),
      tierAReason: finalScore.tierAReason,
      upliftEvidence: JSON.stringify(finalScore.upliftEvidence),
      scorePolicyVersion: finalScore.policyVersion,
      // The route and evidence facts this score was computed from, stored as
      // columns so a re-score rebuilds the same inputs instead of re-deriving a
      // weaker set from `nextAction` alone.
      ...qualificationColumns(scoredInputs, { salesRouteType: route.type }),
      rawData: JSON.stringify({ tenderId: notice.id, sourceKey: notice.sourceKey, acquisition: notice.acquisition, route }),
    },
  });

  // Persist the tender as claim-level evidence, not just a score input, through
  // the same mapper every other writer uses. Hand-writing the columns here is
  // how `accessedDate`, `contentHash` and `syndicationGroup` used to go missing
  // on this path while being present on others.
  const signal = inputs.signals[0];
  await prisma.evidenceSignal.create({
    data: toEvidenceCreateInput(
      lead.id,
      {
        signalType: "PROCUREMENT_NOTICE",
        title: notice.referenceRaw ? `Tender ${notice.referenceRaw}` : "Tender notice",
        description: notice.title.slice(0, 1000),
        sourceDateText: notice.publishedDate,
        whatItProves: "An official body has invited bids for this scope, with a stated closing date.",
        productRelevance: inputs.opportunities.length ? "HIGH" : "NONE",
        stageRelevance: "HIGH",
        timingRelevance: notice.closingDate ? "HIGH" : "NONE",
        companyRelevance: notice.authority ? "HIGH" : "LOW",
        confidence: signal.confidence,
        independentGroupKey: signal.independentSignalGroup,
        factOrInference: "FACT",
        claimText: signal.claimText,
        // The closing date IS the event date: it is when the opportunity ends.
        eventDate: notice.closingDate,
        publishedDate: notice.publishedDate,
        dateCertainty: signal.dateCertainty ?? "UNKNOWN",
        // Mirrors of one notice across portals share the reference, so the same
        // tender synced from two sources counts once.
        syndicationGroup: `event:${notice.referenceKey}`,
      },
      {
        sourceUrl: notice.url,
        canonicalUrl: notice.url,
        sourceTier: signal.sourceTier,
        sourceRole: signal.sourceRole ?? "UNKNOWN",
        accessedDate,
        extractedBy: "MANUAL",
      }
    ),
  });

  const products: string[] = notice.productMatch ? JSON.parse(notice.productMatch) : [];
  for (const p of products.slice(0, 5)) {
    await prisma.productOpportunity.create({
      data: { leadId: lead.id, productCategory: p.slice(0, 60), confidence: "HIGH", estValueBand: "UNKNOWN" },
    });
  }

  // Refresh the lead's denormalised evidence counters. They are what the
  // enrichment preconditions and the Hot gates read, so leaving them at zero
  // would silently block a lead that does have evidence.
  const { recomputeEvidenceSummary } = await import("./llmInference");
  await recomputeEvidenceSummary(lead.id);

  await prisma.tenderNotice.update({ where: { id: notice.id }, data: { status: "PROMOTED", leadId: lead.id } });

  return { ok: true, leadId: lead.id, leadClass: finalScore.leadClass, overallPriority: finalScore.overallPriority };
}
