// Stage B (evidence verification) and Stage C (sales-route construction).
//
// v2 was a two-stage funnel: discover, then analyse whatever the first page
// happened to say. That is why an aggregator listing could carry a lead all the
// way to Hot — nothing ever went looking for the official source, and nothing
// ever asked who Ori-Plast should actually approach.
//
//   Stage A  discovery            (pipeline.runCampaign, unchanged)
//   Stage B  evidence verification (here) — go find the primary source
//   Stage C  route construction    (here) — work out who to call and how
//
// Stage B costs Tavily credits, so it runs only for candidates that could
// plausibly reach Tier A/B, and every call is budget-gated.

import { assessSource, registrableDomain, type SourceRole } from "@/lib/constants";
import { verificationQueriesFor, signalPack, officialSourceSearchFor, isEngineOfficialDomain } from "@/lib/signalPacks";
import { tavilySearch } from "./tavily";
import { checkCampaignBudget } from "./creditControl";
import { matchProducts } from "./productMatching";
import { findIndianStateInText } from "@/lib/geography";
import { buildFingerprint, type OpportunityFingerprint } from "./opportunityFingerprint";
import { matchOfficialCandidate, refineMatchSemantically, type OfficialMatchResult, type SemanticEventVerdict } from "./officialSourceMatch";
import type { AssertedEvidence, EvidenceSourceContext } from "./evidenceMapper";

// ------------------------------------------------------------------ Stage B

export interface VerificationFinding {
  query: string;
  url: string;
  title: string;
  snippet: string;
  role: SourceRole;
  tier: 1 | 2 | 3 | 4;
  isSearchOrCategoryPage: boolean;
}

export interface CandidateVerification {
  ran: boolean;
  /** Why it did not run, when it did not. */
  skippedReason?: string;
  findings: VerificationFinding[];
  /** An official/primary source found for this entity, if any. */
  officialSource: VerificationFinding | null;
  /** True once an official source has been MATCHED to this event — never merely
   *  because an official-looking domain appeared in the results. */
  hasOfficialConfirmation: boolean;
  /** Evidence Stage B recovered, ready to be persisted as real signals. A
   *  recovered official source is worth nothing as a boolean: the gate that
   *  needs it, GATE_CREDIBLE_EVIDENCE, reads evidence rows. */
  recoveredEvidence: { evidence: AssertedEvidence; source: EvidenceSourceContext }[];
  /** Every official candidate considered, accepted or not, with the reason.
   *  Rejections are retained — "we looked and it was a different tender" is a
   *  finding a reviewer needs. */
  matchAudit: OfficialMatchAudit[];
  /** The entity's own verified domain, once corroborated. */
  verifiedDomain: string | null;
  /** Independent origins found, for the corroboration count. */
  independentDomains: string[];
  queriesRun: number;
  notes: string[];
}

/** One official candidate considered, and why it was accepted or rejected. */
export interface OfficialMatchAudit {
  candidateUrl: string;
  candidateTitle: string;
  accepted: boolean;
  confidence: number;
  method: string;
  matchedFields: string[];
  conflicts: string[];
  reason: string;
}

export interface VerifyCandidateInput {
  campaignId: string;
  engineType: string;
  entityName: string;
  leadType: string;
  /** The URL the candidate was discovered on. */
  discoveryUrl?: string | null;
  /** Cap on follow-up searches for this candidate. */
  maxQueries?: number;
  /** Identity of the procurement event being verified. Without it an official
   *  page can only ever be "about this authority", never "about this tender",
   *  and no match can be accepted. */
  fingerprint?: OpportunityFingerprint;
  /** ISO date recorded on any evidence this recovers. */
  accessedDate?: string;
  /** Semantic tie-breaker for inconclusive candidates. Injected so the LLM
   *  budget gate stays at the call site and this stays testable offline. */
  compareEvents?: (a: OpportunityFingerprint, b: OpportunityFingerprint) => Promise<SemanticEventVerdict | null>;
}

/** Read an event fingerprint off a search result. Title and snippet are all a
 *  search API gives, so most attributes come back unknown — which is correct.
 *  Unknown is not a conflict, and it is not a match either. */
export function fingerprintFromFinding(finding: VerificationFinding, leadType: string): OpportunityFingerprint {
  const text = `${finding.title}\n${finding.snippet}`;
  const products = matchProducts(leadType, text);
  return buildFingerprint({
    title: finding.title,
    text,
    geography: findIndianStateInText(text),
    products: products.products,
  });
}

/**
 * Go looking for the primary source behind a candidate.
 *
 * The key behaviour is official-source recovery: when a lead was discovered on
 * an aggregator, this searches for the owner/authority's own publication of the
 * same opportunity. If none is found, that is recorded explicitly so
 * CAP_AGGREGATOR_UNVERIFIED fires — the system says "no official source found"
 * rather than quietly treating the aggregator as authoritative.
 */
export async function verifyCandidate(input: VerifyCandidateInput): Promise<CandidateVerification> {
  const empty: CandidateVerification = {
    ran: false,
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

  if (!input.entityName || input.entityName.trim().length < 3) {
    return { ...empty, skippedReason: "No resolvable entity name to verify." };
  }

  const budget = await checkCampaignBudget(input.campaignId, "TAVILY");
  if (!budget.allowed) {
    return { ...empty, skippedReason: `Tavily budget exhausted: ${budget.reason}` };
  }

  const maxQueries = Math.max(1, Math.min(input.maxQueries ?? 3, budget.remaining ?? 3));
  const queries = verificationQueriesFor(input.engineType, input.entityName.trim()).slice(0, maxQueries);

  const findings: VerificationFinding[] = [];
  const notes: string[] = [];
  let queriesRun = 0;

  /** Record a search's results, grading each by source and by engine. */
  const collect = (query: string, results: { url: string; title: string; content?: string }[]) => {
    for (const r of results) {
      const a = assessSource(r.url);
      // An engine's own authority is official even when the generic host
      // patterns miss it — `aai.aero` and `bsnl.co.in` are PSU project owners
      // with no `.gov.` in sight, and were being graded unknown Tier 4.
      const engineOfficial = isEngineOfficialDomain(input.engineType, r.url);
      findings.push({
        query,
        url: r.url,
        title: r.title,
        snippet: (r.content ?? "").slice(0, 400),
        role: engineOfficial && a.role === "UNKNOWN" ? "OFFICIAL" : a.role,
        tier: engineOfficial && a.tier > 1 ? 1 : a.tier,
        isSearchOrCategoryPage: a.isSearchOrCategoryPage,
      });
    }
  };

  // Search the issuing authority's own hosts first. The generic queries below
  // search the open web and hope an official page ranks; this one constrains
  // the result set to the bodies that actually publish this engine's work, so
  // "is there an official source?" becomes "is it on the issuer's own site?".
  const officialSearch = officialSourceSearchFor(input.engineType, input.entityName.trim());
  if (officialSearch && queriesRun < maxQueries) {
    const search = await tavilySearch({
      query: officialSearch.query,
      maxResults: 3,
      leadType: input.leadType,
      includeDomains: officialSearch.includeDomains,
    });
    queriesRun++;
    if (search.ok) {
      collect(officialSearch.query, search.data);
      if (search.data.length === 0) {
        notes.push(`No result on this engine's official hosts (${officialSearch.includeDomains.slice(0, 3).join(", ")}…).`);
      }
    } else {
      notes.push(`Official-host search failed: ${search.error}`);
    }
  }

  for (const query of queries) {
    if (queriesRun >= maxQueries) break;
    const search = await tavilySearch({ query, maxResults: 3, leadType: input.leadType });
    queriesRun++;
    if (!search.ok) {
      notes.push(`Verification query failed: ${search.error}`);
      if (search.notConfigured) break;
      continue;
    }
    collect(query, search.data);
  }

  // A search-results page is never confirmation, however official its host.
  const usable = findings.filter((f) => !f.isSearchOrCategoryPage);

  // Official-source recovery. Every official-looking candidate is tested against
  // the event's own identity — reference number first, corroborating attributes
  // second, a semantic comparison only when those are inconclusive. The old code
  // took `usable.find(role === OFFICIAL)`: the first governmental-looking host in
  // the results, matched to nothing, was enough to declare the lead confirmed.
  const officialCandidates = usable.filter((f) => f.role === "OFFICIAL" || f.role === "PROJECT_OWNER");
  const matchAudit: OfficialMatchAudit[] = [];
  const recoveredEvidence: { evidence: AssertedEvidence; source: EvidenceSourceContext }[] = [];
  const accessedDate = input.accessedDate ?? new Date().toISOString().slice(0, 10);
  let officialSource: VerificationFinding | null = null;
  let acceptedMatch: OfficialMatchResult | null = null;

  if (input.fingerprint) {
    for (const candidate of officialCandidates) {
      const candidateFp = fingerprintFromFinding(candidate, input.leadType);
      let result = matchOfficialCandidate(input.fingerprint, candidateFp);
      if (result.method === "INSUFFICIENT" && input.compareEvents) {
        result = await refineMatchSemantically(result, input.fingerprint, candidateFp, input.compareEvents);
      }

      matchAudit.push({
        candidateUrl: candidate.url,
        candidateTitle: candidate.title,
        accepted: result.accepted,
        confidence: result.confidence,
        method: result.method,
        matchedFields: result.matchedFields,
        conflicts: result.conflicts,
        reason: result.reason,
      });

      if (!result.accepted || officialSource) continue;

      officialSource = candidate;
      acceptedMatch = result;
      recoveredEvidence.push({
        evidence: {
          signalType: "PROCUREMENT_NOTICE",
          title: `Official source: ${candidate.title}`.slice(0, 200),
          description: candidate.snippet,
          whatItProves:
            "The issuing authority's own publication of this procurement event, matched to the discovered listing.",
          claimText: candidate.snippet || candidate.title,
          productRelevance: candidateFp.products.length ? "HIGH" : "MEDIUM",
          stageRelevance: "HIGH",
          timingRelevance: candidateFp.closingDate ? "HIGH" : "NONE",
          companyRelevance: "HIGH",
          confidence: result.confidence,
          // Its own group: the whole point is that this is a SECOND, independent
          // origin. Sharing the discovery listing's group would let a recovered
          // official source silently fail to count as corroboration.
          independentGroupKey: `official:${registrableDomain(candidate.url) ?? candidate.url}`,
          factOrInference: "FACT",
          eventDate: candidateFp.closingDate,
          publishedDate: candidateFp.publishedDate,
          dateCertainty: candidateFp.closingDate ? "EXACT" : "UNKNOWN",
          // Mirrors of one notice share the event key, so six reprints of the
          // same NIT count once.
          syndicationGroup: input.fingerprint.referenceKey ? `event:${input.fingerprint.referenceKey}` : null,
        },
        source: {
          sourceUrl: candidate.url,
          canonicalUrl: candidate.url,
          sourceTier: candidate.tier,
          sourceRole: candidate.role,
          accessedDate,
          extractedBy: "RECOVERED",
        },
      });
    }
  } else if (officialCandidates.length) {
    matchAudit.push({
      candidateUrl: officialCandidates[0].url,
      candidateTitle: officialCandidates[0].title,
      accepted: false,
      confidence: 0,
      method: "INSUFFICIENT",
      matchedFields: [],
      conflicts: [],
      reason: "No event fingerprint was supplied, so no candidate could be proven to describe this opportunity.",
    });
  }

  // The entity's own site: a non-aggregator domain whose name echoes the entity.
  const stem = input.entityName.toLowerCase().replace(/[^a-z]/g, "").slice(0, 8);
  const ownSite =
    stem.length >= 4
      ? usable.find((f) => {
          const host = registrableDomain(f.url) ?? "";
          return !assessSource(f.url).isAggregator && host.replace(/[^a-z]/g, "").includes(stem);
        })
      : undefined;

  const discoveryDomain = registrableDomain(input.discoveryUrl);
  const independentDomains = [
    ...new Set(
      usable
        .map((f) => registrableDomain(f.url))
        .filter((d): d is string => Boolean(d) && d !== discoveryDomain)
    ),
  ];

  const pack = signalPack(input.engineType);
  const discoveredOnAggregator = assessSource(input.discoveryUrl).isAggregator;

  if (discoveredOnAggregator && !officialSource) {
    notes.push(
      `Discovered on an aggregator and no official source was matched to "${input.entityName}" after ${queriesRun} verification search(es). Treat the listing as unconfirmed.`
    );
  }
  if (officialSource && acceptedMatch) {
    notes.push(`Official source matched (${acceptedMatch.method}, confidence ${acceptedMatch.confidence.toFixed(2)}): ${officialSource.url}. ${acceptedMatch.reason}`);
  }
  // An official page that turned out to be a different tender is a finding worth
  // recording: it is the difference between "unverified" and "checked and wrong".
  for (const rejected of matchAudit.filter((m) => !m.accepted)) {
    notes.push(`Official candidate not matched — ${rejected.candidateUrl}: ${rejected.reason}`);
  }
  if (!pack.validSourceRoles.includes("AGGREGATOR") && discoveredOnAggregator && !officialSource) {
    notes.push(`${pack.engine} does not accept an aggregator as a confirming source.`);
  }

  return {
    ran: true,
    findings,
    officialSource,
    // Confirmation means a MATCH was accepted, never that an official-looking
    // domain appeared in the results.
    hasOfficialConfirmation: Boolean(acceptedMatch?.accepted),
    recoveredEvidence,
    matchAudit,
    verifiedDomain: ownSite ? registrableDomain(ownSite.url) : null,
    independentDomains,
    queriesRun,
    notes,
  };
}

// ------------------------------------------------------------------ Stage C

export type RouteType =
  | "DIRECT_BID"
  | "VENDOR_REGISTRATION"
  | "VIA_SUCCESSFUL_BIDDER"
  | "CONSULTANT_SPECIFICATION"
  | "DEALER_APPOINTMENT"
  | "IMPORTER_TRIAL"
  | "PROJECT_QUOTATION"
  | "TECHNICAL_MEETING"
  | "NONE";

export interface SalesRoute {
  type: RouteType;
  /** Who Ori-Plast should actually approach — often NOT the project owner. */
  approachEntity: string | null;
  approachRole: string | null;
  /** The concrete step, specific to this entity. */
  action: string;
  requiredDocuments: string[];
  portalUrl: string | null;
  rationale: string;
}

export interface RouteConstructionInput {
  engineType: string;
  entityName: string;
  officialPortalUrl?: string | null;
  /** Decision-chain members already identified. */
  chain: { role: string; personName: string | null; orgName: string | null }[];
  hasVerifiedContact: boolean;
  accountType?: string | null;
  leadType: string;
  isTenderOpportunity: boolean;
  deadline?: string | null;
}

/**
 * Work out the shortest feasible path to revenue.
 *
 * The point the prompt insists on: discovery must not stop when the entity to
 * approach differs from the project owner. A government pipeline is not
 * un-actionable because it is government — it is a direct bid, a vendor
 * registration, or a supply deal with whoever won it.
 */
export function constructSalesRoute(input: RouteConstructionInput): SalesRoute {
  const pack = signalPack(input.engineType);
  const epc = input.chain.find((m) => ["EPC", "MAIN_CONTRACTOR"].includes(m.role));
  const consultant = input.chain.find((m) => ["MEP_CONSULTANT", "PMC", "ARCHITECT"].includes(m.role));
  const specialist = input.chain.find((m) => m.role === "SPECIALIST_CONTRACTOR");
  const deadlineNote = input.deadline ? ` before ${input.deadline}` : "";

  // A live tender with a portal is the most direct route there is.
  if (input.isTenderOpportunity && input.officialPortalUrl) {
    return {
      type: "DIRECT_BID",
      approachEntity: input.entityName,
      approachRole: "Tendering authority",
      action: `Download the NIT and BOQ for ${input.entityName} from the portal, confirm the approved-make list admits Ori-Plast, and decide bid/no-bid${deadlineNote}.`,
      requiredDocuments: ["NIT / BOQ", "EMD instrument", "ISO / IS certification", "Turnover and past-supply certificates"],
      portalUrl: input.officialPortalUrl,
      rationale: "Live tender with an official portal — Ori-Plast can bid directly.",
    };
  }

  // Someone else won it: sell to the winner rather than walking away.
  if (epc) {
    return {
      type: "VIA_SUCCESSFUL_BIDDER",
      approachEntity: epc.orgName ?? epc.personName,
      approachRole: epc.role,
      action: `Approach ${epc.orgName ?? "the appointed contractor"} — the package is theirs to source. Offer a rate for the pipe scope on ${input.entityName}${deadlineNote}.`,
      requiredDocuments: ["Product datasheet", "Rate schedule", "Test certificates"],
      portalUrl: null,
      rationale: "The project owner is not the buyer; the appointed contractor procures the material.",
    };
  }

  // Pre-BOQ, the specification is the leverage point.
  if (consultant) {
    return {
      type: "CONSULTANT_SPECIFICATION",
      approachEntity: consultant.orgName ?? consultant.personName,
      approachRole: consultant.role,
      action: `Book a technical presentation with ${consultant.orgName ?? "the consultant"} to get the Ori-Plast system written into the ${input.entityName} specification before the BOQ is frozen.`,
      requiredDocuments: ["Technical presentation", "Design/hydraulic calculation", "Reference project list", "Standards compliance pack"],
      portalUrl: null,
      rationale: "Specification conversion at design stage — highest leverage before the BOQ closes.",
    };
  }

  if (specialist) {
    return {
      type: "TECHNICAL_MEETING",
      approachEntity: specialist.orgName ?? specialist.personName,
      approachRole: specialist.role,
      action: `Arrange a technical meeting with ${specialist.orgName ?? "the specialist contractor"} covering the ${input.entityName} scope, with a sample section.`,
      requiredDocuments: ["Sample", "Installation guide", "Technical datasheet"],
      portalUrl: null,
      rationale: "A specialist contractor holds the installation scope and selects the system.",
    };
  }

  if (input.isTenderOpportunity) {
    return {
      type: "VENDOR_REGISTRATION",
      approachEntity: input.entityName,
      approachRole: "Procurement / registration cell",
      action: `Complete vendor registration and approved-make enlistment with ${input.entityName} so Ori-Plast is eligible for the next package.`,
      requiredDocuments: ["Vendor registration form", "GST and PAN", "ISO / IS certificates", "Past-supply record"],
      portalUrl: input.officialPortalUrl ?? null,
      rationale: "Public buyer with no currently open bid — registration secures eligibility for the next one.",
    };
  }

  if (input.leadType === "EXPORT") {
    return {
      type: "IMPORTER_TRIAL",
      approachEntity: input.entityName,
      approachRole: "Import / purchase manager",
      action: `Send ${input.entityName} the export price list, certification pack and a private-label proposal, and offer a trial container.`,
      requiredDocuments: ["Export price list", "Certification pack", "Private-label proposal", "Sample dispatch note"],
      portalUrl: null,
      rationale: "Overseas buyer — a trial order is the standard entry point before volume.",
    };
  }

  if (input.accountType && ["DEALER", "DISTRIBUTOR"].includes(input.accountType)) {
    return {
      type: "DEALER_APPOINTMENT",
      approachEntity: input.entityName,
      approachRole: "Proprietor / purchase head",
      action: `Open a dealership discussion with ${input.entityName}: territory, margin structure, and an opening consignment.`,
      requiredDocuments: ["Dealer margin structure", "Product catalogue", "Territory agreement"],
      portalUrl: null,
      rationale: "Channel account — appointment converts an existing customer base rather than one order.",
    };
  }

  if (input.hasVerifiedContact) {
    return {
      type: "PROJECT_QUOTATION",
      approachEntity: input.entityName,
      approachRole: "Procurement",
      action: `Send ${input.entityName} a quotation for the identified scope and confirm the procurement timeline${deadlineNote}.`,
      requiredDocuments: ["Quotation", "Product datasheet"],
      portalUrl: null,
      rationale: "Direct contact available and scope identified.",
    };
  }

  return {
    type: "NONE",
    approachEntity: null,
    approachRole: null,
    action: `No route yet. Next research step: ${pack.verificationQueries[0]?.replace(/\{entity\}/g, input.entityName) ?? "identify the procuring entity"}.`,
    requiredDocuments: [],
    portalUrl: null,
    rationale: "No portal, contractor, consultant or contact identified — the lead is not actionable until one is found.",
  };
}
