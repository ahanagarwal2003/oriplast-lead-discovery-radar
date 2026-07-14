// Pipeline orchestration v2:
//   Discover (query variants) → Prequalify (free rules) → Pre-score → Extract
//   (Firecrawl, gated) → Analyze (LLM or rules fallback) → Evidence/Stage/
//   Window/Chain persistence → Verified score + Hot gates → Human review →
//   Enrich (preconditions + credits) → Approve → Export.
// Every external call is gated by creditControl before it runs.

import { prisma } from "@/lib/prisma";
import { getSettingInt } from "@/lib/settings";
import { MESSAGE_TYPES, sourceTierForUrl, type MessageType } from "@/lib/constants";
import { tavilySearch } from "./tavily";
import { firecrawlScrape, extractContactsFromText } from "./firecrawl";
import { clayEnrich } from "./clay";
import { apolloFindPeople } from "./apollo";
import { nimbleEnrich } from "./nimble";
import { scoreLeadV2, bandForScore, enrichmentPriorityFor, countIndependentGroups, type EngineScoreInputs } from "./scoring";
import { analyzeWithRules, analyzeLeadSource, applyAnalysis, type LeadAnalysis, type AnalysisInput } from "./llmInference";
import { verifyLead, prequalifyResult } from "./verification";
import { findDuplicates, highestRisk, normalizeDomain } from "./deduplication";
import { generateMessage } from "./messageGeneration";
import { pickVariantsForRun, substituteRunTimePlaceholders } from "./queryVariants";

export function classifyPersona(title?: string | null): string {
  const t = (title ?? "").toLowerCase();
  if (t.includes("procure")) return "PROCUREMENT";
  if (t.includes("purchas")) return "PURCHASE";
  if (t.includes("mep")) return "MEP";
  if (t.includes("import")) return "IMPORT";
  if (t.includes("project")) return "PROJECT";
  if (t.includes("plant") || t.includes("operations") || t.includes("factory")) return "PLANT_OPERATIONS";
  if (t.includes("business development") || t.includes("sales") || t.includes("bd ")) return "SALES_BD";
  if (t.includes("director") || t.includes("owner") || t.includes("founder") || t.includes("managing") || t.includes("md") || t.includes("ceo") || t.includes("chairman") || t.includes("proprietor")) return "OWNER_DIRECTOR";
  if (t.includes("consult")) return "CONSULTANT";
  return "OTHER";
}

// Convert an in-memory LeadAnalysis into deterministic score inputs.
function scoreInputsFromAnalysis(
  analysis: LeadAnalysis,
  extras: {
    engineType: string;
    leadType: string;
    geography?: string | null;
    url?: string | null;
    hasEmail: boolean;
    hasPhone: boolean;
    duplicateConfidence?: string;
  }
): EngineScoreInputs {
  const tier = sourceTierForUrl(extras.url).tier;
  const domain = extras.url ? normalizeDomain(extras.url) : null;
  return {
    engineType: extras.engineType,
    leadType: extras.leadType,
    procurementWindow: analysis.procurementWindow.window,
    projectStage: analysis.projectStage.stage,
    opportunitySizeBand: analysis.opportunityEstimate.sizeBand,
    geography: extras.geography,
    signals: analysis.evidenceSignals.map((s) => ({
      signalType: s.signalType,
      sourceTier: tier,
      confidence: s.confidence,
      independentSignalGroup: s.independentGroupKey ?? domain,
      status: "ACTIVE",
    })),
    chain: analysis.decisionChain.map((m) => ({
      role: m.role,
      personName: m.personName,
      orgName: m.orgName,
      influence: m.influence,
      identified: m.identified,
    })),
    opportunities: analysis.productOpportunities.map((o) => ({
      productCategory: o.productCategory,
      confidence: o.confidence,
      estValueBand: o.estValueBand,
      competitorBrand: o.competitorBrand,
    })),
    historical: analysis.historicalRequirements.map((h) => ({ isRecurring: h.isRecurring, productCategory: h.productCategory })),
    accountProfile: analysis.accountProfile
      ? { accountType: analysis.accountProfile.accountType, repeatPotential: analysis.accountProfile.repeatPotential, demandFrequency: analysis.accountProfile.demandFrequency }
      : null,
    contacts: { hasEmail: extras.hasEmail, hasPhone: extras.hasPhone },
    engineData: { ...(analysis.engineData ?? {}), duplicateConfidence: extras.duplicateConfidence ?? "NONE" },
  };
}

// ---------------------------------------------------------------- Stage 1+2
// Run a campaign: iterate query variants → Tavily → prequalify → pre-score.
export async function runCampaign(campaignId: string) {
  const campaign = await prisma.discoveryCampaign.findUniqueOrThrow({ where: { id: campaignId } });

  const maxGlobal = await getSettingInt("maxTavilyResultsPerCampaign");
  // Per-campaign Tavily budget (v3) further caps results below the global limit.
  const { checkCampaignBudget } = await import("./creditControl");
  const tavilyBudget = await checkCampaignBudget(campaignId, "TAVILY");
  const budgetCap = tavilyBudget.allowed ? tavilyBudget.remaining ?? Infinity : 0;
  const maxResults = Math.max(0, Math.min(campaign.maxResults, maxGlobal, budgetCap));
  if (maxResults === 0) {
    return { runId: "", ok: false as const, error: tavilyBudget.allowed ? "Result budget is 0." : tavilyBudget.reason };
  }
  const maxVariants = await getSettingInt("maxQueryVariantsPerRun");
  const minScore = await getSettingInt("minScoreForFirecrawl");

  // Variant classes describing time-bound events get Tavily's news mode.
  const NEWS_CLASSES = ["ANNOUNCEMENT", "APPROVAL", "CONSULTANT_APPOINTMENT", "CONTRACTOR_AWARD", "CONSTRUCTION_PROGRESS", "ROOFING_MEP", "HIRING", "EXPANSION"];
  const variants = await pickVariantsForRun(campaignId, maxVariants);
  const queries: { query: string; variantId: string | null; recentNews: boolean }[] = variants.length
    ? variants.map((v) => ({
        query: substituteRunTimePlaceholders(v.query),
        variantId: v.id,
        recentNews: NEWS_CLASSES.includes(v.variantClass),
      }))
    : [
        {
          query: campaign.queryTemplate
            .replace(/\{geography\}/g, campaign.geography)
            .replace(/\{productCategory\}/g, campaign.productCategory)
            .replace(/\{customerType\}/g, campaign.customerType),
          variantId: null,
          recentNews: false,
        },
      ];
  const perQueryBudget = Math.max(3, Math.floor(maxResults / queries.length));

  const run = await prisma.discoveryRun.create({ data: { campaignId, status: "RUNNING" } });

  let stored = 0;
  const errors: string[] = [];
  let notConfigured = false;

  for (const { query, variantId, recentNews } of queries) {
    const search = await tavilySearch({ query, maxResults: perQueryBudget, leadType: campaign.leadType, recentNews });
    if (!search.ok) {
      errors.push(search.error);
      if (search.notConfigured) {
        notConfigured = true;
        break;
      }
      continue;
    }

    let variantStored = 0;
    for (const r of search.data) {
      const prequal = prequalifyResult({ title: r.title, snippet: r.content, url: r.url, engineType: campaign.engineType });

      // Coarse pre-score from a rules analysis of the snippet — gates Firecrawl only.
      const rulesAnalysis = analyzeWithRules({
        engineType: campaign.engineType,
        leadType: campaign.leadType,
        geography: campaign.geography,
        title: r.title,
        snippet: r.content,
        url: r.url,
        pageText: null,
        contacts: { emails: [], phones: [] },
        preScore: 0,
      });
      const dupMatches = await findDuplicates({ companyName: r.title, sourceUrl: r.url, domain: r.url });
      const duplicateRisk = highestRisk(dupMatches);
      const preScoreBreakdown = scoreLeadV2(
        scoreInputsFromAnalysis(rulesAnalysis, {
          engineType: campaign.engineType,
          leadType: campaign.leadType,
          geography: campaign.geography,
          url: r.url,
          hasEmail: false,
          hasPhone: false,
          duplicateConfidence: duplicateRisk,
        })
      );

      const processingStatus =
        prequal.disposition === "REJECTED"
          ? "REJECTED"
          : prequal.disposition === "HISTORICAL_EVIDENCE"
            ? "HISTORICAL_EVIDENCE"
            : prequal.disposition === "RESEARCH_RESULT"
              ? "RESEARCH_RESULT"
              : preScoreBreakdown.total >= minScore
                ? "NEW"
                : "SKIPPED_LOW_SCORE";

      await prisma.rawSearchResult.create({
        data: {
          runId: run.id,
          variantId,
          query,
          tool: "TAVILY",
          title: r.title,
          url: r.url,
          snippet: r.content.slice(0, 1000),
          rawJson: JSON.stringify(r.raw),
          engineType: campaign.engineType,
          prequalified: prequal.disposition === "PREQUALIFIED",
          prequalReasons: JSON.stringify(prequal.reasons),
          sourceTier: sourceTierForUrl(r.url).tier,
          preScore: preScoreBreakdown.total,
          preScoreBreakdown: JSON.stringify(preScoreBreakdown.rationale),
          relevanceReason: prequal.reasons[0] ?? preScoreBreakdown.rationale[0],
          productMatch: JSON.stringify(rulesAnalysis.productOpportunities.map((o) => o.productCategory)),
          duplicateRisk,
          processingStatus,
        },
      });
      stored++;
      variantStored++;
    }

    if (variantId) {
      await prisma.campaignQueryVariant.update({
        where: { id: variantId },
        data: { lastRunAt: new Date(), timesRun: { increment: 1 }, resultCount: { increment: variantStored } },
      });
    }
  }

  if (stored === 0 && errors.length) {
    await prisma.discoveryRun.update({
      where: { id: run.id },
      data: { status: "FAILED", finishedAt: new Date(), error: errors.join(" | ").slice(0, 900) },
    });
    return { runId: run.id, ok: false as const, error: errors[0], notConfigured };
  }

  await prisma.$transaction([
    prisma.discoveryRun.update({
      where: { id: run.id },
      data: { status: "COMPLETED", finishedAt: new Date(), resultCount: stored, error: errors.length ? errors.join(" | ").slice(0, 900) : null },
    }),
    prisma.discoveryCampaign.update({ where: { id: campaignId }, data: { lastRunAt: new Date() } }),
  ]);

  const { recomputeCampaignMetrics } = await import("./campaignMetrics");
  await recomputeCampaignMetrics(campaignId).catch(() => {});

  return { runId: run.id, ok: true as const, resultCount: stored, queriesRun: queries.length };
}

// ---------------------------------------------------------------- Stage 3
// Firecrawl extraction for one raw result — gate on prequal, pre-score, dup risk, page cap.
export async function extractSource(rawResultId: string) {
  const raw = await prisma.rawSearchResult.findUniqueOrThrow({
    where: { id: rawResultId },
    include: { run: true, sourcePages: true },
  });

  if (!raw.prequalified) {
    return { ok: false as const, error: "Result did not pass prequalification — extract is blocked to protect Firecrawl credits. Re-classify it manually if this is wrong." };
  }
  const minScore = await getSettingInt("minScoreForFirecrawl");
  if (raw.preScore < minScore) {
    return { ok: false as const, error: `Pre-score ${raw.preScore} is below the Firecrawl minimum of ${minScore}.` };
  }
  if (raw.duplicateRisk === "HIGH") {
    return { ok: false as const, error: "High duplicate risk — resolve the duplicate before spending Firecrawl credits." };
  }
  if (!raw.url) return { ok: false as const, error: "No source URL." };

  const pageCap = await getSettingInt("maxFirecrawlPagesPerCampaign");
  const pagesThisRun = await prisma.sourcePage.count({
    where: { rawResult: { runId: raw.runId }, status: "EXTRACTED" },
  });
  if (pagesThisRun >= pageCap) {
    return { ok: false as const, error: `Firecrawl page cap reached for this run (${pagesThisRun}/${pageCap}).` };
  }

  const scrape = await firecrawlScrape(raw.url);
  if (!scrape.ok) {
    await prisma.sourcePage.create({
      data: { rawResultId, url: raw.url, status: "FAILED", error: scrape.error },
    });
    return { ok: false as const, error: scrape.error, notConfigured: scrape.notConfigured };
  }

  const contacts = extractContactsFromText(scrape.data.markdown);
  const page = await prisma.sourcePage.create({
    data: {
      rawResultId,
      url: raw.url,
      extractedText: scrape.data.markdown.slice(0, 20000),
      summary: scrape.data.markdown.slice(0, 600),
      extractedContacts: JSON.stringify(contacts),
      firecrawlRawJson: JSON.stringify(scrape.data.raw).slice(0, 50000),
    },
  });
  await prisma.rawSearchResult.update({ where: { id: rawResultId }, data: { processingStatus: "EXTRACTED" } });
  return { ok: true as const, pageId: page.id, contacts, mock: scrape.mock };
}

// ---------------------------------------------------------------- Stage 4
// Convert a raw result (+ extracted page) into a DiscoveredLead: LLM/rules
// analysis → evidence/stage/window/chain persistence → verified score + Hot
// gates → status decision.
export async function convertToLead(rawResultId: string, overrides?: { companyName?: string }) {
  const raw = await prisma.rawSearchResult.findUniqueOrThrow({
    where: { id: rawResultId },
    include: { run: { include: { campaign: true } }, sourcePages: true, lead: true },
  });
  if (raw.lead) return { ok: false as const, error: "This result was already converted to a lead." };

  const campaign = raw.run.campaign;
  const engineType = raw.engineType ?? campaign.engineType;
  const page = raw.sourcePages.find((p) => p.status === "EXTRACTED");
  const fullText = [raw.title, raw.snippet, page?.extractedText].filter(Boolean).join("\n");
  const pageContacts: { emails: string[]; phones: string[] } = page?.extractedContacts
    ? JSON.parse(page.extractedContacts)
    : { emails: [], phones: [] };
  const email = pageContacts.emails[0] ?? null;
  const phone = pageContacts.phones[0] ?? null;

  // Stage 3.5 — analysis (LLM when gated in, rules fallback otherwise)
  const analysisInput: AnalysisInput = {
    engineType,
    leadType: campaign.leadType,
    geography: campaign.geography,
    title: raw.title,
    snippet: raw.snippet,
    url: raw.url,
    pageText: page?.extractedText ?? null,
    contacts: pageContacts,
    preScore: raw.preScore,
  };
  const { analysis, llmStatus, llmError } = await analyzeLeadSource(analysisInput);

  // Company name: override > LLM > first markdown H1 > title before separator
  const h1 = page?.extractedText?.match(/^#\s+(.+)$/m)?.[1];
  const companyName = (overrides?.companyName ?? analysis.companyProfile.name ?? h1 ?? raw.title.split(/[—|:-]/)[0]).trim().slice(0, 120);
  const domain = analysis.companyProfile.likelyDomain ?? (email ? email.split("@")[1] : undefined);

  const productFitConfidence = analysis.productOpportunities.some((o) => o.confidence === "HIGH")
    ? ("HIGH" as const)
    : analysis.productOpportunities.length
      ? ("MEDIUM" as const)
      : ("LOW" as const);

  const verification = verifyLead({
    companyName,
    sourceUrl: raw.url,
    productFitConfidence,
    hasContactPath: Boolean(email || phone || fullText.toLowerCase().includes("contact")),
    text: fullText,
    leadType: campaign.leadType,
    duplicateRisk: raw.duplicateRisk,
  });

  const geoGuess = analysis.companyProfile.geographyGuess ?? campaign.geography;
  const dupMatches = await findDuplicates({
    companyName,
    domain: domain ?? raw.url,
    email,
    phone,
    sourceUrl: raw.url,
    ...(campaign.leadType === "EXPORT" ? { country: geoGuess } : { state: geoGuess }),
  });
  const duplicateRisk = highestRisk(dupMatches);

  const scoreInputs = scoreInputsFromAnalysis(analysis, {
    engineType,
    leadType: campaign.leadType,
    geography: geoGuess,
    url: raw.url,
    hasEmail: Boolean(email),
    hasPhone: Boolean(phone),
    duplicateConfidence: duplicateRisk,
  });
  const score = scoreLeadV2(scoreInputs);
  const banding = bandForScore(score.total, scoreInputs);

  const enrich = enrichmentPriorityFor({
    score: score.total,
    independentSignalGroups: countIndependentGroups(scoreInputs.signals),
    productFitConfirmed: productFitConfidence !== "LOW",
    windowKnown: analysis.procurementWindow.window !== "UNKNOWN",
    duplicateRisk,
    hasWebsiteOrDomain: Boolean(domain || raw.url),
    hasDecisionMakerContact: analysis.decisionChain.some((m) => m.personName) || Boolean(email || phone),
  });

  // Disposition: weak results shelved, never exported.
  const disposition =
    raw.processingStatus === "RESEARCH_RESULT"
      ? "RESEARCH_RESULT"
      : raw.processingStatus === "HISTORICAL_EVIDENCE"
        ? "HISTORICAL_EVIDENCE"
        : "LEAD_CANDIDATE";

  // REJECT-band leads that never got a real LLM analysis go to WATCHLIST
  // instead — a re-analyze can recover them; a hard reject cannot.
  const status =
    verification.verdict === "REJECT" || (banding.band === "REJECT" && llmStatus === "ANALYZED")
      ? "REJECTED"
      : disposition !== "LEAD_CANDIDATE" || banding.band === "WATCHLIST" || banding.band === "REJECT"
        ? "WATCHLIST"
        : banding.band === "QUALIFIED_NURTURE"
          ? "NEEDS_VERIFICATION"
          : "NEEDS_ENRICHMENT";

  // The Company IS the Account. A converted lead has a demand signal, so the
  // account enters the universe at lifecycle LEAD, sourced from web search.
  const company = await prisma.company.create({
    data: {
      name: companyName,
      domain: domain ?? null,
      website: domain ? `https://${normalizeDomain(domain)}` : null,
      country: campaign.leadType === "EXPORT" ? geoGuess : "India",
      state: campaign.leadType === "DOMESTIC" ? geoGuess : null,
      email,
      phone,
      lifecycleStage: "LEAD",
      originSource: "WEB_SEARCH",
      originCampaignId: campaign.id,
      accountType: analysis.accountProfile?.accountType ?? null,
    },
  });

  const verificationNotes = [...verification.notes, ...(llmError ? [`LLM: ${llmError}`] : [])].join(" | ");

  const lead = await prisma.discoveredLead.create({
    data: {
      rawResultId,
      companyId: company.id,
      leadType: campaign.leadType,
      engineType,
      projectName: campaign.leadType === "DOMESTIC" ? raw.title.slice(0, 150) : null,
      buyerType: analysis.companyProfile.buyerType ?? campaign.customerType,
      country: campaign.leadType === "EXPORT" ? geoGuess : "India",
      state: campaign.leadType === "DOMESTIC" ? geoGuess : null,
      sourceUrls: JSON.stringify([raw.url]),
      email,
      phone,
      extractedSummary: page?.summary ?? raw.snippet,
      verificationNotes,
      disposition,
      status,
      llmStatus,
      enrichmentPriority: enrich.priority,
      enrichmentReason: enrich.reason,
      score: score.total,
      priorityBand: banding.band,
      duplicateConfidence: duplicateRisk,
      rawData: JSON.stringify({ rawResultId, verification, hotGateDemotions: banding.demotions, scoreRationale: score.rationale }),
      nextAction:
        verification.verdict === "REJECT"
          ? "Rejected at verification"
          : analysis.nextAction,
    },
  });

  // Persist the analysis document as typed rows + lead columns.
  await applyAnalysis(lead.id, analysis, llmStatus === "ANALYZED" ? "LLM" : "RULES");

  await prisma.leadScore.create({
    data: {
      leadId: lead.id,
      scoreType: page ? "VERIFIED" : "PRE",
      total: score.total,
      needLikelihood: score.needLikelihood,
      procurementTiming: score.procurementTiming,
      commercialAttractiveness: score.commercialAttractiveness,
      actionability: score.actionability,
      engineModifier: score.engineModifier,
      engineModifierRationale: score.engineModifierRationale.join("; ") || null,
      subcomponents: JSON.stringify(score.subcomponents),
      confidence: score.confidence,
      rationale: JSON.stringify([...score.rationale, ...banding.demotions.map((d) => `Hot-gate demotion: ${d}`)]),
    },
  });

  for (const m of dupMatches) {
    if (m.leadId === lead.id) continue;
    await prisma.duplicateCandidate.create({
      data: { leadAId: lead.id, leadBId: m.leadId, matchedFields: JSON.stringify(m.matchedFields), confidence: m.confidence },
    });
  }

  await prisma.rawSearchResult.update({ where: { id: rawResultId }, data: { processingStatus: "CONVERTED" } });
  return { ok: true as const, leadId: lead.id, score: score.total, band: banding.band, status, verification, duplicateRisk, llmStatus };
}

// ------------------------------------------------------------- Re-analysis
// Re-run the LLM/rules analysis for an existing lead (Analyze button, evidence
// edits). Rebuilds child rows and rescores.
export async function reanalyzeLead(leadId: string) {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({
    where: { id: leadId },
    include: { rawResult: { include: { sourcePages: true } } },
  });
  if (!lead.rawResult) return { ok: false as const, error: "Lead has no raw search result to analyze." };
  const page = lead.rawResult.sourcePages.find((p) => p.status === "EXTRACTED");
  const pageContacts: { emails: string[]; phones: string[] } = page?.extractedContacts
    ? JSON.parse(page.extractedContacts)
    : { emails: [], phones: [] };

  const { analysis, llmStatus, llmError } = await analyzeLeadSource({
    engineType: lead.engineType,
    leadType: lead.leadType,
    geography: lead.state ?? lead.country ?? "",
    title: lead.rawResult.title,
    snippet: lead.rawResult.snippet,
    url: lead.rawResult.url,
    pageText: page?.extractedText ?? null,
    contacts: pageContacts,
    preScore: lead.rawResult.preScore,
  });

  await applyAnalysis(leadId, analysis, llmStatus === "ANALYZED" ? "LLM" : "RULES");
  await prisma.discoveredLead.update({ where: { id: leadId }, data: { llmStatus } });
  const rescored = await rescoreLead(leadId);
  return { ok: true as const, llmStatus, llmError, score: rescored.total, band: rescored.band };
}

// Deterministic rescore from persisted rows (used after evidence dismiss,
// manual chain edits, contact changes).
export async function rescoreLead(leadId: string) {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({
    where: { id: leadId },
    include: {
      evidenceSignals: true,
      decisionChain: true,
      productOpportunities: true,
      historicalRequirements: true,
      accountProfile: true,
      contacts: { where: { status: { not: "REJECTED" } } },
    },
  });

  const inputs: EngineScoreInputs = {
    engineType: lead.engineType,
    leadType: lead.leadType,
    procurementWindow: lead.procurementWindow,
    projectStage: lead.projectStage,
    opportunitySizeBand: lead.opportunitySizeBand,
    geography: lead.leadType === "EXPORT" ? lead.country : lead.state,
    signals: lead.evidenceSignals.map((s) => ({
      signalType: s.signalType,
      sourceTier: s.sourceTier,
      confidence: s.confidence,
      independentSignalGroup: s.independentSignalGroup,
      status: s.status,
    })),
    chain: lead.decisionChain.map((m) => ({ role: m.role, personName: m.personName, orgName: m.orgName, influence: m.influence, identified: m.identified })),
    opportunities: lead.productOpportunities.map((o) => ({ productCategory: o.productCategory, confidence: o.confidence, estValueBand: o.estValueBand, competitorBrand: o.competitorBrand })),
    historical: lead.historicalRequirements.map((h) => ({ isRecurring: h.isRecurring, productCategory: h.productCategory })),
    accountProfile: lead.accountProfile
      ? { accountType: lead.accountProfile.accountType, repeatPotential: lead.accountProfile.repeatPotential, demandFrequency: lead.accountProfile.demandFrequency }
      : null,
    contacts: {
      hasEmail: Boolean(lead.email || lead.contacts.some((c) => c.email)),
      hasPhone: Boolean(lead.phone || lead.contacts.some((c) => c.phone)),
    },
    engineData: { ...(lead.engineData ? JSON.parse(lead.engineData) : {}), duplicateConfidence: lead.duplicateConfidence },
  };

  const score = scoreLeadV2(inputs);
  const banding = bandForScore(score.total, inputs);
  const enrich = enrichmentPriorityFor({
    score: score.total,
    independentSignalGroups: countIndependentGroups(inputs.signals),
    productFitConfirmed: lead.productOpportunities.some((o) => o.confidence !== "LOW"),
    windowKnown: lead.procurementWindow !== "UNKNOWN",
    duplicateRisk: lead.duplicateConfidence,
    hasWebsiteOrDomain: true,
    hasDecisionMakerContact: lead.decisionChain.some((m) => m.personName) || inputs.contacts.hasEmail || inputs.contacts.hasPhone,
  });

  await prisma.$transaction([
    prisma.discoveredLead.update({
      where: { id: leadId },
      data: { score: score.total, priorityBand: banding.band, enrichmentPriority: enrich.priority, enrichmentReason: enrich.reason },
    }),
    prisma.leadScore.create({
      data: {
        leadId,
        scoreType: "VERIFIED",
        total: score.total,
        needLikelihood: score.needLikelihood,
        procurementTiming: score.procurementTiming,
        commercialAttractiveness: score.commercialAttractiveness,
        actionability: score.actionability,
        engineModifier: score.engineModifier,
        engineModifierRationale: score.engineModifierRationale.join("; ") || null,
        subcomponents: JSON.stringify(score.subcomponents),
        confidence: score.confidence,
        rationale: JSON.stringify([...score.rationale, ...banding.demotions.map((d) => `Hot-gate demotion: ${d}`)]),
      },
    }),
  ]);

  return { total: score.total, band: banding.band, demotions: banding.demotions };
}

// ---------------------------------------------------------------- Stage 5/6/7
async function saveEnrichedContacts(
  leadId: string,
  companyId: string | null,
  tool: string,
  contacts: { name: string; title?: string | null; email?: string | null; emailConfidence?: string | null; phone?: string | null; linkedinUrl?: string | null }[]
) {
  for (const c of contacts) {
    await prisma.contact.create({
      data: {
        leadId,
        companyId,
        name: c.name,
        title: c.title ?? null,
        personaCategory: classifyPersona(c.title),
        email: c.email ?? null,
        emailConfidence: c.emailConfidence ?? null,
        phone: c.phone ?? null,
        linkedinUrl: c.linkedinUrl ?? null,
        sourceTool: tool,
        outreachType: c.email ? "Email" : c.phone ? "Phone/WhatsApp" : "LinkedIn",
      },
    });
  }
}

export async function enrichWithClay(leadId: string) {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({ where: { id: leadId }, include: { company: true } });

  const { checkScoreGate, checkDailyLimit, checkEnrichmentPreconditions } = await import("./creditControl");
  const preconditions = await checkEnrichmentPreconditions(leadId, "CLAY");
  if (!preconditions.allowed) return { ok: false as const, error: preconditions.reason };
  const scoreGate = await checkScoreGate("CLAY", lead.score);
  if (!scoreGate.allowed) return { ok: false as const, error: scoreGate.reason };
  const limitGate = await checkDailyLimit("CLAY");
  if (!limitGate.allowed) return { ok: false as const, error: limitGate.reason };
  if (lead.clayStatus === "ENRICHED") return { ok: false as const, error: "Clay already enriched this lead — no need to spend another credit." };

  await prisma.discoveredLead.update({
    where: { id: leadId },
    data: { status: "ENRICHMENT_IN_PROGRESS", enrichmentStatus: "IN_PROGRESS" },
  });

  const result = await clayEnrich({
    leadId,
    companyName: lead.company!.name,
    domain: lead.company?.domain ?? undefined,
    country: lead.country ?? undefined,
    targetPersonas: ["Procurement", "Purchase", "Project", "Import", "Owner/Director"],
  });

  const run = await prisma.enrichmentRun.create({
    data: {
      leadId,
      tool: "CLAY",
      inputPayload: JSON.stringify({ company: lead.company?.name, domain: lead.company?.domain }),
      outputJson: result.ok ? JSON.stringify(result.data.raw).slice(0, 50000) : null,
      contactCount: result.ok ? result.data.contacts.length : 0,
      success: result.ok,
      errorMessage: result.ok ? null : result.error,
    },
  });

  if (!result.ok) {
    await prisma.discoveredLead.update({
      where: { id: leadId },
      data: { clayStatus: "FAILED", enrichmentStatus: "FAILED", status: "NEEDS_ENRICHMENT" },
    });
    return { ok: false as const, error: result.error, notConfigured: result.notConfigured };
  }

  if (result.data.status === "PENDING_CALLBACK") {
    await prisma.discoveredLead.update({
      where: { id: leadId },
      data: { clayStatus: "PENDING_CALLBACK" },
    });
    return { ok: true as const, pending: true, contactsFound: 0, runId: run.id };
  }

  await saveEnrichedContacts(leadId, lead.companyId, "CLAY", result.data.contacts);
  await prisma.enrichmentResult.create({
    data: { runId: run.id, resultType: "CONTACT", data: JSON.stringify(result.data.contacts) },
  });
  await prisma.discoveredLead.update({
    where: { id: leadId },
    data: {
      clayStatus: "ENRICHED",
      enrichmentStatus: "ENRICHED",
      status: "ENRICHED",
      relevantPerson: result.data.contacts[0]?.name ?? lead.relevantPerson,
      nextAction: "Review contacts, then approve for outreach",
    },
  });
  await rescoreLead(leadId);
  return { ok: true as const, pending: false, contactsFound: result.data.contacts.length, runId: run.id, mock: result.mock };
}

export async function enrichWithApollo(leadId: string) {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({
    where: { id: leadId },
    include: { company: true, contacts: true, decisionChain: true },
  });

  const { checkScoreGate, checkDailyLimit, checkEnrichmentPreconditions } = await import("./creditControl");
  const preconditions = await checkEnrichmentPreconditions(leadId, "APOLLO");
  if (!preconditions.allowed) return { ok: false as const, error: preconditions.reason };
  const scoreGate = await checkScoreGate("APOLLO", lead.score);
  if (!scoreGate.allowed) return { ok: false as const, error: scoreGate.reason };
  const limitGate = await checkDailyLimit("APOLLO");
  if (!limitGate.allowed) return { ok: false as const, error: limitGate.reason };

  // Spec: Apollo only when a named decision-maker is still missing after Clay.
  // If Clay is mocked or unconfigured its contacts are placeholders, so the
  // Clay-first rule is waived and mock-Clay contacts don't count.
  const { isConfigured, isMocked } = await import("@/lib/env");
  const clayUsable = isConfigured("CLAY") && !isMocked("CLAY");
  const decisionMakers = lead.contacts.filter(
    (c) =>
      (clayUsable || c.sourceTool !== "CLAY") &&
      ["PROCUREMENT", "PURCHASE", "PROJECT", "MEP", "IMPORT", "OWNER_DIRECTOR", "PLANT_OPERATIONS", "SALES_BD"].includes(c.personaCategory)
  );
  const identifiedChainDm = lead.decisionChain.some((m) => m.identified && m.personName && m.contactId);
  if (clayUsable && lead.clayStatus === "NOT_RUN") {
    return { ok: false as const, error: "Run Clay first — Apollo is only for leads where Clay found too few decision-makers." };
  }
  if (decisionMakers.length >= 2 || identifiedChainDm) {
    return { ok: false as const, error: `Decision-maker contact already available — Apollo not needed.` };
  }

  const result = await apolloFindPeople({ companyName: lead.company!.name, domain: lead.company?.domain ?? undefined });

  const run = await prisma.enrichmentRun.create({
    data: {
      leadId,
      tool: "APOLLO",
      inputPayload: JSON.stringify({ company: lead.company?.name, domain: lead.company?.domain }),
      outputJson: result.ok ? JSON.stringify(result.data).slice(0, 50000) : null,
      contactCount: result.ok ? result.data.length : 0,
      success: result.ok,
      errorMessage: result.ok ? null : result.error,
    },
  });

  if (!result.ok) {
    await prisma.discoveredLead.update({ where: { id: leadId }, data: { apolloStatus: "FAILED" } });
    return { ok: false as const, error: result.error, notConfigured: result.notConfigured };
  }

  await saveEnrichedContacts(
    leadId,
    lead.companyId,
    "APOLLO",
    result.data.map((p) => ({
      name: p.name,
      title: p.title,
      email: p.email,
      emailConfidence: p.emailStatus === "verified" ? "HIGH" : p.emailStatus === "guessed" ? "LOW" : "MEDIUM",
      phone: p.phone,
      linkedinUrl: p.linkedinUrl,
    }))
  );
  await prisma.discoveredLead.update({
    where: { id: leadId },
    data: { apolloStatus: "ENRICHED", enrichmentStatus: "ENRICHED", status: "ENRICHED" },
  });
  await rescoreLead(leadId);
  return { ok: true as const, contactsFound: result.data.length, runId: run.id, mock: result.mock };
}

export async function enrichWithNimble(leadId: string) {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({ where: { id: leadId }, include: { company: true } });
  const { checkDailyLimit } = await import("./creditControl");
  const limitGate = await checkDailyLimit("NIMBLE");
  if (!limitGate.allowed) return { ok: false as const, error: limitGate.reason };
  if (!lead.company?.name) return { ok: false as const, error: "Lead has no company." };

  const result = await nimbleEnrich({ companyName: lead.company.name, domain: lead.company.domain ?? undefined });
  await prisma.enrichmentRun.create({
    data: {
      leadId,
      tool: "NIMBLE",
      inputPayload: JSON.stringify({ company: lead.company.name }),
      outputJson: result.ok ? JSON.stringify(result.data.raw).slice(0, 20000) : null,
      contactCount: result.ok ? result.data.contacts.length : 0,
      success: result.ok,
      errorMessage: result.ok ? null : result.error,
    },
  });
  if (!result.ok) {
    await prisma.discoveredLead.update({ where: { id: leadId }, data: { nimbleStatus: "FAILED" } });
    return { ok: false as const, error: result.error };
  }
  await saveEnrichedContacts(leadId, lead.companyId, "NIMBLE", result.data.contacts);
  await prisma.discoveredLead.update({ where: { id: leadId }, data: { nimbleStatus: "ENRICHED" } });
  return { ok: true as const, contactsFound: result.data.contacts.length };
}

// ---------------------------------------------------------------- Messages
export async function generateAllMessages(leadId: string) {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({
    where: { id: leadId },
    include: { company: true, contacts: { where: { status: { not: "REJECTED" } } } },
  });
  const contact = lead.contacts.find((c) => c.status === "KEPT") ?? lead.contacts[0];
  const ctx = {
    leadType: lead.leadType,
    companyName: lead.company?.name ?? "(company)",
    projectName: lead.projectName,
    country: lead.country,
    state: lead.state,
    city: lead.city,
    products: lead.productFit ? JSON.parse(lead.productFit) : [],
    contactName: contact?.name ?? null,
    contactTitle: contact?.title ?? null,
    buyerType: lead.buyerType,
    score: lead.score,
    priorityBand: lead.priorityBand,
    sourceUrl: lead.sourceUrls ? (JSON.parse(lead.sourceUrls)[0] ?? null) : null,
    whyNow: lead.whyNow,
    procurementWindow: lead.procurementWindow,
    projectStage: lead.projectStage,
  };

  await prisma.messageDraft.deleteMany({ where: { leadId } });
  const drafts = [];
  for (const type of MESSAGE_TYPES) {
    const msg = generateMessage(type as MessageType, ctx);
    drafts.push(
      await prisma.messageDraft.create({
        data: { leadId, messageType: msg.messageType, subject: msg.subject ?? null, body: msg.body },
      })
    );
  }
  return drafts;
}
