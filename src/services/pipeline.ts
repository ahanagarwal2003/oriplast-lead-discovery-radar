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
import { extractPdfFromUrl, looksLikePdfUrl } from "./pdfExtract";
import { clayEnrich } from "./clay";
import { apolloFindPeople } from "./apollo";
import { nimbleEnrich } from "./nimble";
import { enrichmentPriorityFor, countIndependentGroups } from "./scoring";
import { scoreLead, type LeadScoreResult } from "./leadScoring";
import { inputsFromAnalysis, inputsFromPersisted, qualificationColumns, normaliseDate } from "./qualificationInputs";
import { bandForClass } from "@/lib/scoringPolicy";
import { buildFingerprint, opportunityKeyFor } from "./opportunityFingerprint";
import {
  analyzeWithRules,
  analyzeLeadSource,
  applyAnalysis,
  prequalifyResultLLM,
  reviewLeadAnalysis,
  compareEventIdentity,
  type AnalysisInput,
} from "./llmInference";
import { verifyLead, prequalifyResult } from "./verification";
import { findDuplicates, highestRisk, normalizeDomain } from "./deduplication";
import { findAccountDuplicate } from "./directoryImport";
import { accountKeyColumns } from "./entityResolution";
import { resolveGeography } from "@/lib/geography";
import { generateMessage } from "./messageGeneration";
import { pickVariantsForRun, substituteRunTimePlaceholders } from "./queryVariants";
import { validateQueries, queryFingerprint } from "./queryValidator";
import { reserveCampaignCredit, settleCredit } from "./creditControl";
import { verifyCandidate, constructSalesRoute } from "./verificationFunnel";

/** Stage-C route type → the existing RouteToMarket vocabulary the UI renders. */
const ROUTE_TYPE_TO_MARKET: Record<string, string> = {
  DIRECT_BID: "DIRECT",
  VENDOR_REGISTRATION: "DIRECT",
  VIA_SUCCESSFUL_BIDDER: "EPC_PARTNER",
  CONSULTANT_SPECIFICATION: "CONSULTANT_SPEC",
  DEALER_APPOINTMENT: "DEALER",
  IMPORTER_TRIAL: "EXPORT_PARTNER",
  PROJECT_QUOTATION: "DIRECT",
  TECHNICAL_MEETING: "EPC_PARTNER",
  NONE: "UNKNOWN",
};

/** The v3 columns written alongside every LeadScore row. Centralised so the
 *  discovery path and the re-score path can never drift apart. */
function v3ScoreColumns(v3: LeadScoreResult) {
  return {
    accountFit: v3.accountFit,
    opportunityIntent: v3.opportunityIntent,
    actionabilityScore: v3.actionability,
    evidenceConfidence: v3.evidenceConfidence,
    overallPriority: v3.overallPriority,
    uncappedPriority: v3.uncappedPriority,
    leadClass: v3.leadClass,
    scorePolicyVersion: v3.policyVersion,
    scoreTrace: JSON.stringify({
      gates: v3.gates,
      caps: v3.caps,
      penalties: v3.penalties,
      subScores: v3.subScores,
      evidenceComponents: v3.evidenceComponents,
      missingFields: v3.missingFields,
      tierAReason: v3.tierAReason,
      upliftEvidence: v3.upliftEvidence,
      rationale: v3.rationale,
    }),
  };
}

/** The v3 qualification columns mirrored onto the lead itself, so list pages and
 *  filters can query them without unpacking the trace JSON. */
function v3LeadColumns(v3: LeadScoreResult) {
  return {
    leadClass: v3.leadClass,
    accountFitScore: v3.accountFit,
    opportunityIntentScore: v3.opportunityIntent,
    actionabilityScore: v3.actionability,
    evidenceConfidence: v3.evidenceConfidence,
    overallPriority: v3.overallPriority,
    gateResults: JSON.stringify(v3.gates),
    capsApplied: JSON.stringify(v3.caps),
    penaltiesApplied: JSON.stringify(v3.penalties),
    missingFields: JSON.stringify(v3.missingFields),
    tierAReason: v3.tierAReason,
    upliftEvidence: JSON.stringify(v3.upliftEvidence),
    scorePolicyVersion: v3.policyVersion,
  };
}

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
  const rawQueries: { query: string; variantId: string | null; recentNews: boolean; variantClass: string | null }[] = variants.length
    ? variants.map((v) => ({
        query: substituteRunTimePlaceholders(v.query),
        variantId: v.id,
        recentNews: NEWS_CLASSES.includes(v.variantClass),
        variantClass: v.variantClass,
      }))
    : [
        {
          // The manual fallback used to go straight to Tavily unvalidated: no
          // geography requirement, no product vocabulary, no negatives. It is
          // the query a user typed by hand, which is precisely the one most
          // likely to be "PVC companies".
          query: campaign.queryTemplate
            .replace(/\{geography\}/g, campaign.geography)
            .replace(/\{productCategory\}/g, campaign.productCategory)
            .replace(/\{customerType\}/g, campaign.customerType),
          variantId: null,
          recentNews: false,
          variantClass: null,
        },
      ];

  const validation = validateQueries(rawQueries, {
    engineType: campaign.engineType,
    leadType: campaign.leadType,
    geography: campaign.geography,
    productCategory: campaign.productCategory,
    source: variants.length ? "TEMPLATE" : "CAMPAIGN_TEMPLATE",
  });
  const queries = validation.accepted;
  const queryNotes = [
    ...validation.rejected.map((r) => `Query rejected: ${r.rejectedReason}`),
    ...validation.duplicates.map((d) => `Duplicate query dropped: ${d.query.slice(0, 80)}`),
  ];

  if (queries.length === 0) {
    return {
      runId: "",
      ok: false as const,
      error: `No valid queries for this campaign. ${queryNotes.join(" | ") || "Generate query variants first."}`,
    };
  }

  const run = await prisma.discoveryRun.create({ data: { campaignId, status: "RUNNING" } });
  // One access date for every row this run writes.
  const discoveredDate = new Date().toISOString().slice(0, 10);

  // URLs this campaign has already stored. Without this a re-run re-inserts
  // every result it finds again: one URL had accumulated NINE copies in a single
  // campaign, and reviewers were judging the same page more than once — five
  // URLs ended up with copies in conflicting states. Scoped to the campaign, so
  // a different campaign legitimately finding the same page still records it.
  const seenUrls = new Set(
    (
      await prisma.rawSearchResult.findMany({
        where: { run: { campaignId } },
        select: { url: true },
      })
    ).map((r) => r.url)
  );

  let stored = 0;
  let skippedDuplicates = 0;
  const errors: string[] = [];
  let notConfigured = false;

  for (const [index, { query, variantId, recentNews }] of queries.entries()) {
    // Allocate from what is LEFT, not from a fixed per-query share. The old
    // `Math.max(3, floor(maxResults / queries.length))` had a floor above the
    // ceiling: a campaign capped at 5 results running 4 queries asked for 3
    // each and could store 12. Requesting the remainder, spread over the
    // queries still to run, keeps the global cap true whatever the arithmetic.
    const remaining = maxResults - stored;
    if (remaining <= 0) {
      queryNotes.push(`Global result cap of ${maxResults} reached; ${queries.length - index} query/queries not run.`);
      break;
    }
    const queriesLeft = queries.length - index;
    const perQueryBudget = Math.max(1, Math.min(remaining, Math.ceil(remaining / queriesLeft)));

    // Reserve before the call, not after. The campaign budget used to be a
    // read-only check, so two runs of one campaign both saw budget remaining
    // and both spent it. The idempotency key is the (run, query) pair: a retry
    // of this exact query in this exact run reuses the reservation rather than
    // taking a second slot.
    const reservation = await reserveCampaignCredit(campaignId, "TAVILY", {
      action: "search",
      runId: run.id,
      subjectId: variantId,
      estimatedUnits: perQueryBudget,
      idempotencyKey: `tavily:${run.id}:${queryFingerprint(query)}`,
    });
    if (!reservation.allowed) {
      errors.push(reservation.reason);
      queryNotes.push(`Tavily budget exhausted before "${query.slice(0, 60)}": ${reservation.reason}`);
      break;
    }

    const search = await tavilySearch({ query, maxResults: perQueryBudget, leadType: campaign.leadType, recentNews });
    if (!search.ok) {
      // A failed call must not burn the budget.
      await settleCredit(reservation.reservationId, false);
      errors.push(search.error);
      if (search.notConfigured) {
        notConfigured = true;
        break;
      }
      continue;
    }
    await settleCredit(reservation.reservationId, true, search.data.length);

    let variantStored = 0;
    for (const r of search.data) {
      // Deduplicate BEFORE the result consumes any of the remaining allowance:
      // a page this campaign already holds must not cost a slot a new page
      // could have used.
      if (seenUrls.has(r.url)) {
        skippedDuplicates++;
        continue;
      }
      if (stored >= maxResults) {
        queryNotes.push(`Global result cap of ${maxResults} reached mid-query; remaining results discarded.`);
        break;
      }
      seenUrls.add(r.url);

      const prequal = prequalifyResult({ title: r.title, snippet: r.content, url: r.url, engineType: campaign.engineType });

      // Free keyword prequal decides the disposition; for the results it lets
      // through, a cheap LLM prefilter (title+snippet only, no Firecrawl) is the
      // semantic second gate that catches sellers/competitors/listicles keyword
      // rules miss. It can only demote a PREQUALIFIED result to REJECTED — never
      // rescue a keyword-rejected one — protecting Firecrawl credits.
      let prequalified = prequal.disposition === "PREQUALIFIED";
      let sourceTier: number = sourceTierForUrl(r.url).tier;
      const prequalReasons = [...prequal.reasons];
      let relevanceReason: string | null = null;
      let issuerType: string | null = null;
      let addressableRoute: string | null = null;
      if (prequalified) {
        const llmPrequal = await prequalifyResultLLM({
          engineType: campaign.engineType,
          leadType: campaign.leadType,
          geography: campaign.geography,
          title: r.title,
          snippet: r.content,
          url: r.url,
        });
        if (llmPrequal.verdict) {
          const v = llmPrequal.verdict;
          sourceTier = v.sourceTier;
          issuerType = v.issuerType;
          addressableRoute = v.addressableRoute;
          // A public-sector buyer is not a rejection reason. This predicate used
          // to include `v.role === "GOVERNMENT"`, which deleted live PHED, water
          // board, JJM, AMRUT, railway and PSU tenders — the most valuable lead
          // type there is — before tender qualification ever saw them. Who is
          // buying and whether there is business are separate questions, and
          // only the second one belongs here.
          const rejected = !v.relevant || v.role === "SELLER" || v.role === "DIRECTORY" || !v.firecrawlRecommended;
          if (rejected) {
            prequalified = false;
            relevanceReason = v.rejectionReason ?? v.reason;
            prequalReasons.push(`LLM prefilter rejected (${v.role}/${v.issuerType}): ${v.rejectionReason ?? v.reason}`);
          } else {
            relevanceReason = v.reason;
            prequalReasons.push(`LLM prefilter kept (${v.role}/${v.entityType}, issuer ${v.issuerType}, route ${v.addressableRoute}): ${v.reason}`);
          }
        }
      }

      // Coarse pre-score from a rules analysis of the snippet — gates Firecrawl
      // only. It uses the SAME scorer as everything downstream, on its uncapped
      // reading: at discovery time there is no route, no product-level evidence
      // and usually no date, so the caps that will rightly hold the final score
      // down have not been earned or refuted yet. Judging extraction on the
      // capped score would refuse to look at almost every page.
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
      const preScoreBreakdown = scoreLead(
        inputsFromAnalysis(rulesAnalysis, {
          engineType: campaign.engineType,
          leadType: campaign.leadType,
          geography: campaign.geography,
          url: r.url,
          hasEmail: false,
          hasPhone: false,
          duplicateConfidence: duplicateRisk,
          accessedDate: discoveredDate,
          extractedBy: "RULES",
        })
      );

      const processingStatus =
        prequal.disposition === "REJECTED"
          ? "REJECTED"
          : prequal.disposition === "HISTORICAL_EVIDENCE"
            ? "HISTORICAL_EVIDENCE"
            : prequal.disposition === "RESEARCH_RESULT"
              ? "RESEARCH_RESULT"
              : !prequalified
                ? "REJECTED" // LLM prefilter demoted a keyword-prequalified result
                : preScoreBreakdown.uncappedPriority >= minScore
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
          prequalified,
          prequalReasons: JSON.stringify(prequalReasons),
          sourceTier,
          preScore: preScoreBreakdown.uncappedPriority,
          preScoreBreakdown: JSON.stringify(preScoreBreakdown.rationale),
          relevanceReason: relevanceReason ?? prequal.reasons[0] ?? preScoreBreakdown.rationale[0],
          productMatch: JSON.stringify(rulesAnalysis.productOpportunities.map((o) => o.productCategory)),
          duplicateRisk,
          issuerType,
          addressableRoute,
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

  return {
    runId: run.id,
    ok: true as const,
    resultCount: stored,
    queriesRun: queries.length,
    skippedDuplicates,
    // What the validator refused, what it de-duplicated, and where the global
    // cap bit. Silent truncation reads as "we covered everything".
    queryNotes,
  };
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

  // A PDF is fetched and parsed directly rather than handed to the scraper.
  // Firecrawl renders pages in a headless browser, and a government tender PDF
  // does not render inside a scrape timeout — every one of them failed in the
  // live evaluation. Fetching the bytes reads the same document in under two
  // seconds and spends no scraper credit, so no reservation is taken.
  if (looksLikePdfUrl(raw.url)) {
    const pdf = await extractPdfFromUrl(raw.url);
    if (!pdf.ok) {
      await prisma.sourcePage.create({
        data: { rawResultId, url: raw.url, status: "FAILED", error: pdf.error, extractor: "PDF_DIRECT" },
      });
      return { ok: false as const, error: pdf.error };
    }

    const pdfContacts = extractContactsFromText(pdf.data.text);
    const pdfPage = await prisma.sourcePage.create({
      data: {
        rawResultId,
        url: raw.url,
        extractedText: pdf.data.text.slice(0, 20000),
        summary: pdf.data.text.slice(0, 600),
        extractedContacts: JSON.stringify(pdfContacts),
        extractor: "PDF_DIRECT",
        firecrawlRawJson: JSON.stringify({
          pageCount: pdf.data.pageCount,
          bytes: pdf.data.bytes,
          truncated: pdf.data.truncated,
          extractedChars: pdf.data.text.length,
        }),
      },
    });
    await prisma.rawSearchResult.update({ where: { id: rawResultId }, data: { processingStatus: "EXTRACTED" } });
    return { ok: true as const, pageId: pdfPage.id, contacts: pdfContacts, mock: false, extractor: "PDF_DIRECT" as const };
  }

  // Reserve the campaign's Firecrawl budget before scraping. Two reviewers
  // clicking Extract on different results at the same moment both used to pass
  // the read-only check and both spend. Keyed on the raw result, so re-clicking
  // Extract for the same page reuses the reservation instead of taking a second.
  const firecrawlReservation = await reserveCampaignCredit(raw.run.campaignId, "FIRECRAWL", {
    action: "scrape",
    subjectId: rawResultId,
    runId: raw.runId,
    idempotencyKey: `firecrawl:${rawResultId}`,
  });
  if (!firecrawlReservation.allowed) {
    return { ok: false as const, error: firecrawlReservation.reason };
  }

  const scrape = await firecrawlScrape(raw.url);
  if (!scrape.ok) {
    await settleCredit(firecrawlReservation.reservationId, false);
    await prisma.sourcePage.create({
      data: { rawResultId, url: raw.url, status: "FAILED", error: scrape.error, extractor: "FIRECRAWL" },
    });
    return { ok: false as const, error: scrape.error, notConfigured: scrape.notConfigured };
  }
  await settleCredit(firecrawlReservation.reservationId, true, 1);

  // A URL with no .pdf extension can still serve one — several portals hand out
  // documents from an extensionless path. The scraper reports that rather than
  // rendering it, and the retry costs nothing because the credit is already
  // settled and the direct path is free.
  if (scrape.data.servedPdf) {
    const pdf = await extractPdfFromUrl(raw.url);
    if (pdf.ok) {
      const pdfContacts = extractContactsFromText(pdf.data.text);
      const recovered = await prisma.sourcePage.create({
        data: {
          rawResultId,
          url: raw.url,
          extractedText: pdf.data.text.slice(0, 20000),
          summary: pdf.data.text.slice(0, 600),
          extractedContacts: JSON.stringify(pdfContacts),
          extractor: "PDF_DIRECT",
          firecrawlRawJson: JSON.stringify({ pageCount: pdf.data.pageCount, bytes: pdf.data.bytes, recoveredAfterScrape: true }),
        },
      });
      await prisma.rawSearchResult.update({ where: { id: rawResultId }, data: { processingStatus: "EXTRACTED" } });
      return { ok: true as const, pageId: recovered.id, contacts: pdfContacts, mock: false, extractor: "PDF_DIRECT" as const };
    }
  }

  const contacts = extractContactsFromText(scrape.data.markdown);
  const page = await prisma.sourcePage.create({
    data: {
      rawResultId,
      url: raw.url,
      extractedText: scrape.data.markdown.slice(0, 20000),
      summary: scrape.data.markdown.slice(0, 600),
      extractedContacts: JSON.stringify(contacts),
      extractor: "FIRECRAWL",
      firecrawlRawJson: JSON.stringify(scrape.data.raw).slice(0, 50000),
    },
  });
  await prisma.rawSearchResult.update({ where: { id: rawResultId }, data: { processingStatus: "EXTRACTED" } });
  return { ok: true as const, pageId: page.id, contacts, mock: scrape.mock, extractor: "FIRECRAWL" as const };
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

  // One access date for the whole conversion, recorded on every evidence row.
  // It says when the page was read — never that the event it describes is
  // current, which is what `eventDate` and `publishedDate` are for.
  const accessedDate = new Date().toISOString().slice(0, 10);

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

  // Evidence-quality review: verify triangulation/independence, enforce the
  // export buyer/2-of-9 test, and run a final reject/demote audit. Its evidence
  // corrections feed scoring + persistence; its verdicts gate band/status below.
  const review = await reviewLeadAnalysis(analysis, {
    engineType,
    leadType: campaign.leadType,
    companyName,
    geography: geoGuess,
    sourceUrl: raw.url,
  });
  const reviewedAnalysis = review.analysis;

  // ---- Stage B: evidence verification.
  // Only for candidates that could plausibly reach Tier A/B — verification
  // spends Tavily credits, so a weak candidate is not worth confirming. The
  // provisional score below is computed from the discovery evidence alone.
  const provisional = scoreLead(
    inputsFromAnalysis(reviewedAnalysis, {
      engineType,
      leadType: campaign.leadType,
      geography: geoGuess,
      url: raw.url,
      companyName,
      hasEmail: Boolean(email),
      hasPhone: Boolean(phone),
      duplicateConfidence: duplicateRisk,
      pageText: fullText,
    })
  );

  const worthVerifying =
    provisional.leadClass !== "REJECTED" &&
    provisional.uncappedPriority >= 45 &&
    reviewedAnalysis.productOpportunities.length > 0;

  // The identity of the procurement event itself, as distinct from the company.
  // Without it Stage B can only ask "is there an official page about this
  // authority?", which is not the question — and answering it was what let an
  // unrelated NIT lift the aggregator cap.
  const eventFingerprint = buildFingerprint({
    issuer: companyName,
    title: raw.title,
    text: fullText,
    geography: geoGuess,
    products: reviewedAnalysis.productOpportunities.map((o) => o.productCategory),
    closingDate: normaliseDate(reviewedAnalysis.procurementWindow.endEstimate).date,
  });

  const verification2 = worthVerifying
    ? await verifyCandidate({
        campaignId: campaign.id,
        engineType,
        entityName: companyName,
        leadType: campaign.leadType,
        discoveryUrl: raw.url,
        fingerprint: eventFingerprint,
        accessedDate,
        compareEvents: compareEventIdentity,
      })
    : {
        ran: false,
        skippedReason: `Provisional priority ${provisional.uncappedPriority} — not worth verification credits.`,
        findings: [],
        officialSource: null,
        hasOfficialConfirmation: false,
        recoveredEvidence: [],
        matchAudit: [],
        verifiedDomain: null,
        independentDomains: [],
        queriesRun: 0,
        notes: [],
      };

  // ---- Stage C: sales-route construction.
  const isTender = reviewedAnalysis.evidenceSignals.some((s) => ["PROCUREMENT_NOTICE", "VENDOR_REGISTRATION"].includes(s.signalType));
  const salesRoute = constructSalesRoute({
    engineType,
    entityName: companyName,
    officialPortalUrl: verification2.officialSource?.url ?? (sourceTierForUrl(raw.url).tier === 1 ? raw.url : null),
    chain: reviewedAnalysis.decisionChain,
    hasVerifiedContact: Boolean(email || phone),
    accountType: reviewedAnalysis.accountProfile?.accountType ?? null,
    leadType: campaign.leadType,
    isTenderOpportunity: isTender,
    deadline: reviewedAnalysis.procurementWindow.endEstimate,
  });

  // Re-score with what Stage B and Stage C established. Official-source recovery
  // and a constructed route both change the answer, so the score must reflect
  // them rather than the discovery snapshot.
  //
  // Everything Stage B/C found is passed INTO the builder rather than spliced on
  // afterwards. The old `{...inputsFromAnalysis(...), route: {...}, action:
  // {...}}` shape was a divergence the re-score path could never reproduce: it
  // set `isEntitySpecific` from the route type, passed a raw un-normalised due
  // date, and overrode three route fields — none of which were persisted, so a
  // reload rebuilt all of them differently.
  const qualificationInputs = inputsFromAnalysis(reviewedAnalysis, {
    engineType,
    leadType: campaign.leadType,
    geography: geoGuess,
    url: raw.url,
    companyName,
    hasEmail: Boolean(email),
    hasPhone: Boolean(phone),
    duplicateConfidence: duplicateRisk,
    pageText: fullText,
    verifiedOfficialDomain: Boolean(verification2.verifiedDomain),
    officialMatchAccepted: verification2.hasOfficialConfirmation,
    extraEvidence: verification2.recoveredEvidence,
    accessedDate: accessedDate,
    extractedBy: llmStatus === "ANALYZED" ? "LLM" : "RULES",
    salesRoute: {
      type: salesRoute.type,
      portalUrl: salesRoute.portalUrl,
      epcRoute: salesRoute.type === "VIA_SUCCESSFUL_BIDDER" ? salesRoute.approachEntity : null,
      registrationPath: salesRoute.type === "VENDOR_REGISTRATION" ? salesRoute.action : null,
      enquiryRoute: reviewedAnalysis.companyProfile.likelyDomain,
      actionText: salesRoute.action,
      actionOwner: null,
      actionChannel: salesRoute.type,
      requiredDocuments: salesRoute.requiredDocuments,
    },
  });
  const v3 = scoreLead(qualificationInputs);

  // Apply the review verdicts on top: DEMOTE caps the band below Hot; REJECT
  // forces the lead to REJECTED (like a verification reject).
  const reviewDemotions = [...review.reasons];
  let band = bandForClass(v3.leadClass);
  if (review.demote && (band === "IMMEDIATE_HOT" || band === "HOT")) {
    band = "QUALIFIED_NURTURE";
  }

  // Priced off the score that is actually persisted. This used to read the v2
  // total while the v4 score was written to the row, so enrichment credit was
  // being allocated by a number no other part of the system agreed with.
  const enrich = enrichmentPriorityFor({
    score: v3.overallPriority,
    independentSignalGroups: countIndependentGroups(qualificationInputs.signals),
    productFitConfirmed: productFitConfidence !== "LOW",
    windowKnown: reviewedAnalysis.procurementWindow.window !== "UNKNOWN",
    duplicateRisk,
    hasWebsiteOrDomain: Boolean(domain || raw.url),
    hasDecisionMakerContact: reviewedAnalysis.decisionChain.some((m) => m.personName) || Boolean(email || phone),
  });

  // Disposition: weak results shelved, never exported.
  const disposition =
    raw.processingStatus === "RESEARCH_RESULT"
      ? "RESEARCH_RESULT"
      : raw.processingStatus === "HISTORICAL_EVIDENCE"
        ? "HISTORICAL_EVIDENCE"
        : "LEAD_CANDIDATE";

  // A verification reject or a review REJECT verdict forces the lead to REJECTED.
  const forcedReject = verification.verdict === "REJECT" || review.reject;

  // REJECT-band leads that never got a real LLM analysis go to WATCHLIST
  // instead — a re-analyze can recover them; a hard reject cannot.
  const status =
    forcedReject || (band === "REJECT" && llmStatus === "ANALYZED")
      ? "REJECTED"
      : disposition !== "LEAD_CANDIDATE" || band === "WATCHLIST" || band === "REJECT"
        ? "WATCHLIST"
        : band === "QUALIFIED_NURTURE"
          ? "NEEDS_VERIFICATION"
          : "NEEDS_ENRICHMENT";

  // The Company IS the Account. Canonicalize at the account layer so two leads
  // for the same real-world company attach to ONE account instead of forking a
  // duplicate — the same account dedup the directory/collector/event promotion
  // paths already use. Only reuse on a HIGH-confidence match; otherwise create.
  const accountDup = await findAccountDuplicate({
    company: companyName,
    website: domain ?? undefined,
    email: email ?? undefined,
    state: campaign.leadType === "DOMESTIC" ? geoGuess : undefined,
    country: campaign.leadType === "EXPORT" ? geoGuess : undefined,
  });
  const website = domain ? `https://${normalizeDomain(domain)}` : null;

  // One resolution, used for both the account and the lead. They previously
  // disagreed: the account went through resolveGeography while the lead took a
  // hardcoded branch, so the same record could be Kenyan as an account and
  // Indian as a lead.
  //
  // The lead's geography is the OPPORTUNITY's location; the account's is the
  // organisation's. They are the same here only because a web-discovered lead
  // has one place to go on — a tender's authority location and a company's
  // headquarters are separate fields on the models and must stay separate.
  const accountGeo = resolveGeography(
    campaign.leadType === "EXPORT" ? { country: geoGuess, geography: geoGuess } : { state: geoGuess, geography: geoGuess }
  );
  const leadGeo = accountGeo;
  let company;
  if (accountDup.confidence === "HIGH" && accountDup.companyId) {
    // Attach to the canonical account: backfill missing contact fields (never
    // overwrite) and promote a pre-LEAD account to LEAD (a demand signal now
    // exists), preserving its original provenance and any higher lifecycle stage.
    const existing = await prisma.company.findUniqueOrThrow({ where: { id: accountDup.companyId } });
    const PRE_LEAD_STAGES = ["UNIVERSE_RECORD", "TARGET_ACCOUNT", "RESEARCHING", "PROSPECT", "DEMAND_SIGNAL_DETECTED"];
    company = await prisma.company.update({
      where: { id: existing.id },
      data: {
        domain: existing.domain ?? domain ?? null,
        website: existing.website ?? website,
        email: existing.email ?? email,
        phone: existing.phone ?? phone,
        accountType: existing.accountType ?? reviewedAnalysis.accountProfile?.accountType ?? null,
        lifecycleStage: PRE_LEAD_STAGES.includes(existing.lifecycleStage) ? "LEAD" : existing.lifecycleStage,
        // Backfilling a domain or email changes the blocking keys; stale keys
        // would hide this account from every future duplicate check.
        ...accountKeyColumns({
          name: existing.name,
          domain: existing.domain ?? domain,
          website: existing.website ?? website,
          email: existing.email ?? email,
          phone: existing.phone ?? phone,
        }),
      },
    });
  } else {
    company = await prisma.company.create({
      data: {
        name: companyName,
        domain: domain ?? null,
        website,
        // Resolve the geography rather than assuming the campaign's lead type
        // settles it: an EXPORT campaign can surface an Indian trader and a
        // DOMESTIC one an overseas buyer.
        // Never fall back to "India". An unrecognised place is unknown, and
        // unknown scores differently from India — stamping the default on it
        // was how a Nairobi distributor became an Indian account and then
        // failed every export filter silently.
        country: accountGeo.country,
        state: accountGeo.state ?? (campaign.leadType === "DOMESTIC" ? geoGuess : null),
        city: accountGeo.city,
        email,
        phone,
        ...accountKeyColumns({ name: companyName, domain, website, email, phone }),
        lifecycleStage: "LEAD",
        originSource: "WEB_SEARCH",
        originCampaignId: campaign.id,
        accountType: reviewedAnalysis.accountProfile?.accountType ?? null,
      },
    });
  }

  const verificationNotes = [...verification.notes, ...review.reasons, ...(llmError ? [`LLM: ${llmError}`] : [])].join(" | ");

  const lead = await prisma.discoveredLead.create({
    data: {
      rawResultId,
      companyId: company.id,
      leadType: campaign.leadType,
      engineType,
      projectName: campaign.leadType === "DOMESTIC" ? raw.title.slice(0, 150) : null,
      buyerType: reviewedAnalysis.companyProfile.buyerType ?? campaign.customerType,
      // Resolved, not assumed. `country: "India"` was hardcoded for every
      // domestic campaign, so a domestic campaign that surfaced an overseas
      // buyer recorded it as Indian — and an export campaign whose geography
      // did not resolve recorded a country nobody had established.
      country: leadGeo.country,
      state: leadGeo.state,
      city: leadGeo.city,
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
      score: v3.overallPriority,
      priorityBand: band,
      ...v3LeadColumns(v3),
      // Everything Stage B/C established, stored rather than left in rawData.
      // A re-score reads these back, which is what makes it reproduce this
      // score instead of rebuilding a different set of inputs.
      ...qualificationColumns(qualificationInputs, {
        salesRouteType: salesRoute.type,
        verifiedOfficialDomain: Boolean(verification2.verifiedDomain),
      }),
      opportunityKey: opportunityKeyFor(eventFingerprint),
      duplicateConfidence: duplicateRisk,
      rawData: JSON.stringify({
        rawResultId,
        verification,
        reviewReasons: review.reasons,
        reviewReject: review.reject,
        reviewDemote: review.demote,
        scoreRationale: v3.rationale,
        // Research trace: what Stage B searched, what it found, what it cost.
        stageB: {
          ran: verification2.ran,
          skippedReason: verification2.skippedReason ?? null,
          queriesRun: verification2.queriesRun,
          officialSource: verification2.officialSource?.url ?? null,
          independentDomains: verification2.independentDomains,
          notes: verification2.notes,
          findings: verification2.findings.map((f) => ({ query: f.query, url: f.url, role: f.role, tier: f.tier })),
        },
        stageC: salesRoute,
        officialMatches: verification2.matchAudit,
      }),
      nextAction:
        verification.verdict === "REJECT"
          ? "Rejected at verification"
          : review.reject
            ? "Rejected at quality-review audit"
            : salesRoute.action,
      routeToMarket: ROUTE_TYPE_TO_MARKET[salesRoute.type] ?? reviewedAnalysis.routeToMarket,
    },
  });

  // Persist the analysis document as typed rows + lead columns. The Stage B
  // context travels with it so the rows written are the rows that were scored —
  // including any official source Stage B matched, which becomes a real evidence
  // signal here rather than a boolean that lifted a cap and vanished.
  await applyAnalysis(lead.id, reviewedAnalysis, llmStatus === "ANALYZED" ? "LLM" : "RULES", {
    verifiedOfficialDomain: Boolean(verification2.verifiedDomain),
    accessedDate,
    extraEvidence: verification2.recoveredEvidence,
  });

  // Every official candidate considered, accepted or not. A rejection is a
  // finding: "checked and it was a different NIT" is not the same state as
  // "never checked", and CAP_AGGREGATOR_UNVERIFIED cannot tell them apart.
  for (const audit of verification2.matchAudit) {
    await prisma.officialSourceMatch.create({
      data: {
        leadId: lead.id,
        candidateUrl: audit.candidateUrl,
        candidateTitle: audit.candidateTitle.slice(0, 300),
        accepted: audit.accepted,
        method: audit.method,
        confidence: audit.confidence,
        matchedFields: JSON.stringify(audit.matchedFields),
        conflicts: JSON.stringify(audit.conflicts),
        reason: audit.reason.slice(0, 1000),
      },
    });
  }

  await prisma.leadScore.create({
    data: {
      leadId: lead.id,
      scoreType: page ? "VERIFIED" : "PRE",
      // `total` is the operational score. The v2 sub-columns beside it are
      // legacy: they keep their historical values on old rows and are no longer
      // written, because computing a second, differently-scaled number that
      // nothing acts on is how the returned score and the stored score drifted
      // apart in the first place.
      total: v3.overallPriority,
      confidence: v3.evidenceConfidence,
      rationale: JSON.stringify([...v3.rationale, ...reviewDemotions.map((d) => `Review demotion: ${d}`)]),
      ...v3ScoreColumns(v3),
    },
  });

  for (const m of dupMatches) {
    if (m.leadId === lead.id) continue;
    await prisma.duplicateCandidate.create({
      data: { leadAId: lead.id, leadBId: m.leadId, matchedFields: JSON.stringify(m.matchedFields), confidence: m.confidence },
    });
  }

  await prisma.rawSearchResult.update({ where: { id: rawResultId }, data: { processingStatus: "CONVERTED" } });
  return {
    ok: true as const,
    leadId: lead.id,
    // The score returned is the score persisted, by construction.
    score: v3.overallPriority,
    leadClass: v3.leadClass,
    band,
    status,
    verification,
    duplicateRisk,
    llmStatus,
    reviewReject: review.reject,
    reviewDemote: review.demote,
  };
}

// ------------------------------------------------------------- Re-analysis
// Re-run the LLM/rules analysis for an existing lead (Analyze button, evidence
// edits). Rebuilds child rows and rescores.
export async function reanalyzeLead(leadId: string) {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({
    where: { id: leadId },
    include: { rawResult: { include: { sourcePages: true } }, company: true },
  });
  if (!lead.rawResult) return { ok: false as const, error: "Lead has no raw search result to analyze." };
  const page = lead.rawResult.sourcePages.find((p) => p.status === "EXTRACTED");
  const pageContacts: { emails: string[]; phones: string[] } = page?.extractedContacts
    ? JSON.parse(page.extractedContacts)
    : { emails: [], phones: [] };
  const geography = lead.state ?? lead.country ?? "";

  const { analysis, llmStatus, llmError } = await analyzeLeadSource({
    engineType: lead.engineType,
    leadType: lead.leadType,
    geography,
    title: lead.rawResult.title,
    snippet: lead.rawResult.snippet,
    url: lead.rawResult.url,
    pageText: page?.extractedText ?? null,
    contacts: pageContacts,
    preScore: lead.rawResult.preScore,
  });

  // Same evidence-quality review as first conversion. Triangulation corrections
  // persist via applyAnalysis (so rescore reflects them); reject/demote verdicts
  // are applied on top of the deterministic rescore.
  const review = await reviewLeadAnalysis(analysis, {
    engineType: lead.engineType,
    leadType: lead.leadType,
    companyName: lead.company?.name ?? lead.rawResult.title,
    geography,
    sourceUrl: lead.rawResult.url,
  });

  await applyAnalysis(leadId, review.analysis, llmStatus === "ANALYZED" ? "LLM" : "RULES");
  await prisma.discoveredLead.update({ where: { id: leadId }, data: { llmStatus } });
  const rescored = await rescoreLead(leadId, { reason: `Re-analysis (${llmStatus})` });

  let band = rescored.band;
  if (review.reject || review.demote) {
    const data: { status?: string; priorityBand?: string } = {};
    if (review.reject) data.status = "REJECTED";
    if (review.demote && (band === "IMMEDIATE_HOT" || band === "HOT")) {
      band = "QUALIFIED_NURTURE";
      data.priorityBand = band;
    }
    if (Object.keys(data).length) await prisma.discoveredLead.update({ where: { id: leadId }, data });
  }
  return { ok: true as const, llmStatus, llmError, score: rescored.total, band, reviewReject: review.reject, reviewDemote: review.demote };
}

/**
 * Deterministic rescore from persisted rows.
 *
 * Called after anything that changes what the lead knows: an evidence dismiss or
 * correction, a manual chain edit, a Clay or Apollo callback landing contacts.
 * `reason` is recorded on the score-history row, so a number that moved can
 * always be traced to the event that moved it — "contacts arrived" and "an
 * official source was matched" produce very different, and legitimately
 * different, movements.
 */
export async function rescoreLead(leadId: string, opts?: { asOfDate?: string; reason?: string }) {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({
    where: { id: leadId },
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

  // Same model as first conversion, fed from the persisted rows. Both paths
  // share the inputsFrom* derivations so a re-score cannot move a lead without
  // new evidence.
  const persistedInputs = inputsFromPersisted(lead, { asOfDate: opts?.asOfDate });
  const v3 = scoreLead(persistedInputs);
  const v3Band = bandForClass(v3.leadClass);

  const enrich = enrichmentPriorityFor({
    score: v3.overallPriority,
    independentSignalGroups: countIndependentGroups(persistedInputs.signals),
    productFitConfirmed: lead.productOpportunities.some((o) => o.confidence !== "LOW"),
    windowKnown: lead.procurementWindow !== "UNKNOWN",
    duplicateRisk: lead.duplicateConfidence,
    hasWebsiteOrDomain: true,
    hasDecisionMakerContact: lead.decisionChain.some((m) => m.personName) || persistedInputs.contacts.hasEmail || persistedInputs.contacts.hasPhone,
  });

  await prisma.$transaction([
    prisma.discoveredLead.update({
      where: { id: leadId },
      data: {
        score: v3.overallPriority,
        priorityBand: v3Band,
        ...v3LeadColumns(v3),
        // Re-write the qualification columns from the inputs that produced this
        // score. Idempotent for a lead converted under v4; for one written
        // before the migration it backfills the columns from the same
        // derivations, so its NEXT re-score is stable too.
        ...qualificationColumns(persistedInputs, {
          salesRouteType: lead.salesRouteType,
          verifiedOfficialDomain: lead.verifiedOfficialDomain,
        }),
        enrichmentPriority: enrich.priority,
        enrichmentReason: enrich.reason,
      },
    }),
    prisma.leadScore.create({
      data: {
        leadId,
        scoreType: "VERIFIED",
        total: v3.overallPriority,
        confidence: v3.evidenceConfidence,
        changeReason: opts?.reason ?? "Deterministic re-score",
        rationale: JSON.stringify(v3.rationale),
        ...v3ScoreColumns(v3),
      },
    }),
  ]);

  return { total: v3.overallPriority, band: v3Band, leadClass: v3.leadClass, demotions: [] as string[] };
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

  const { checkScoreGate, checkEnrichmentPreconditions, reserveDailyCredit, settleCredit } = await import("./creditControl");
  const preconditions = await checkEnrichmentPreconditions(leadId, "CLAY");
  if (!preconditions.allowed) return { ok: false as const, error: preconditions.reason };
  const scoreGate = await checkScoreGate("CLAY", lead.score);
  if (!scoreGate.allowed) return { ok: false as const, error: scoreGate.reason };
  if (lead.clayStatus === "ENRICHED") return { ok: false as const, error: "Clay already enriched this lead — no need to spend another credit." };

  // Reserve BEFORE the call. A read-only limit check lets two concurrent
  // requests both pass and both spend, so a cap of 5 could spend 6.
  const reservation = await reserveDailyCredit("CLAY", { subjectId: leadId });
  if (!reservation.allowed) return { ok: false as const, error: reservation.reason };
  const reservationId = reservation.reservationId;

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
    // Release the reservation: a failed call must not burn the day's budget.
    await settleCredit(reservationId, false);
    await prisma.discoveredLead.update({
      where: { id: leadId },
      data: { clayStatus: "FAILED", enrichmentStatus: "FAILED", status: "NEEDS_ENRICHMENT" },
    });
    return { ok: false as const, error: result.error, notConfigured: result.notConfigured };
  }
  await settleCredit(reservationId, true);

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
  await rescoreLead(leadId, { reason: "Clay enrichment: contacts stored" });
  return { ok: true as const, pending: false, contactsFound: result.data.contacts.length, runId: run.id, mock: result.mock };
}

export async function enrichWithApollo(leadId: string) {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({
    where: { id: leadId },
    include: { company: true, contacts: true, decisionChain: true },
  });

  const { checkScoreGate, checkEnrichmentPreconditions, reserveDailyCredit, settleCredit } = await import("./creditControl");
  const preconditions = await checkEnrichmentPreconditions(leadId, "APOLLO");
  if (!preconditions.allowed) return { ok: false as const, error: preconditions.reason };
  const scoreGate = await checkScoreGate("APOLLO", lead.score);
  if (!scoreGate.allowed) return { ok: false as const, error: scoreGate.reason };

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

  // Reserved only after every free precondition has passed, so a rejected
  // request never consumes a slot.
  const reservation = await reserveDailyCredit("APOLLO", { subjectId: leadId });
  if (!reservation.allowed) return { ok: false as const, error: reservation.reason };
  const reservationId = reservation.reservationId;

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
    await settleCredit(reservationId, false);
    await prisma.discoveredLead.update({ where: { id: leadId }, data: { apolloStatus: "FAILED" } });
    return { ok: false as const, error: result.error, notConfigured: result.notConfigured };
  }
  await settleCredit(reservationId, true);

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
  await rescoreLead(leadId, { reason: "Apollo enrichment: contacts stored" });
  return { ok: true as const, contactsFound: result.data.length, runId: run.id, mock: result.mock };
}

export async function enrichWithNimble(leadId: string) {
  const lead = await prisma.discoveredLead.findUniqueOrThrow({ where: { id: leadId }, include: { company: true } });
  if (!lead.company?.name) return { ok: false as const, error: "Lead has no company." };

  // Reserved, not merely checked — the last provider still using the read-only
  // gate that two concurrent callers can both pass.
  const { reserveDailyCredit } = await import("./creditControl");
  const reservation = await reserveDailyCredit("NIMBLE", { subjectId: leadId });
  if (!reservation.allowed) return { ok: false as const, error: reservation.reason };

  const result = await nimbleEnrich({ companyName: lead.company.name, domain: lead.company.domain ?? undefined });
  await settleCredit(reservation.reservationId, result.ok);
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
  // Same reason as Clay and Apollo: new contacts are a better route, and a
  // better route is a different actionability score.
  const rescored = await rescoreLead(leadId, { reason: `Nimble enrichment: ${result.data.contacts.length} contact(s)` });
  return { ok: true as const, contactsFound: result.data.contacts.length, score: rescored.total, leadClass: rescored.leadClass };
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
