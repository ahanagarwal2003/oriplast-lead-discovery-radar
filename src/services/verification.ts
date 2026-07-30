// Verification rules from the spec: hard-reject or flag leads before they can
// consume enrichment credits. Pure logic, no API calls.

import { engineConfig } from "@/lib/engines";
import { matchesCompetitorTerms, matchesHighIntent, signalPack, GENERIC_NEGATIVES } from "@/lib/signalPacks";
import { assessSource, isCompetitorDomain } from "@/lib/constants";

/**
 * Whole-word match.
 *
 * Substring matching rejected real leads on page furniture: a snippet
 * containing the nav item "Jobs" matched the negative term "job", so official
 * tender portals were being shelved because of their own menu bar.
 */
function containsWord(haystack: string, needle: string): boolean {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(haystack);
}

// ------------------------------------------------------- Prequalification
// Free rule-based filter applied to every raw search result BEFORE any credit
// is spent. Weak results are shelved as RESEARCH_RESULT / HISTORICAL_EVIDENCE
// (recoverable) or REJECTED (junk) instead of becoming lead candidates.

export type PrequalDisposition = "PREQUALIFIED" | "REJECTED" | "RESEARCH_RESULT" | "HISTORICAL_EVIDENCE";

const JUNK_DOMAINS = ["facebook.com", "instagram.com", "youtube.com", "pinterest.", "quora.com", "reddit.com", "tripadvisor"];
const DIRECTORY_DOMAINS = ["indiamart", "justdial", "tradeindia", "exportersindia", "yellowpages", "sulekha", "alibaba.com"];
const JUNK_CONTENT = ["top 10", "best restaurants", "tourist", "travel guide", "recipe", "things to do", "movie", "cricket"];
// Seller / competitor / marketplace pages: another company selling pipes is a
// competitor, not a buyer. These are pipe-seller-specific multiword phrases
// (never bare "manufacturer") so they don't reject genuine buyers/projects that
// merely mention a manufacturer. Applied to every engine.
const SELLER_JUNK = [
  "top 20", "top 5 ", "best pipe manufacturer", "leading manufacturer",
  "manufacturer & supplier", "manufacturers & suppliers", "manufacturer and supplier",
  "manufacturer & exporter", "pipe manufacturer", "pipes manufacturer", "fittings manufacturer",
  "for sale", "buy online", "price list", "wholesale price", "b2b marketplace", "made in china",
];
// Staleness is relative, never a hardcoded year list. The previous version
// enumerated "completed in 2019".."completed in 2022", so from 2023 onward it
// silently matched nothing and freshness filtering quietly stopped working.
const COMPLETION_VERBS = "completed|inaugurated|commissioned|opened|finished|delivered|handed over";
const STALE_YEAR_CUTOFF_YEARS = 3;

/** Text describing something finished more than `cutoffYears` ago. */
export function mentionsStaleCompletion(text: string, now = new Date(), cutoffYears = STALE_YEAR_CUTOFF_YEARS): boolean {
  const cutoff = now.getFullYear() - cutoffYears;
  const re = new RegExp(`\\b(?:${COMPLETION_VERBS})\\b[^.]{0,20}?\\b(19|20)(\\d{2})\\b`, "gi");
  for (const m of text.matchAll(re)) {
    if (Number(`${m[1]}${m[2]}`) <= cutoff) return true;
  }
  return /\bwas built in\b/i.test(text);
}

/** Forward-looking or current-activity language. */
export function mentionsFreshSignal(text: string, now = new Date()): boolean {
  const years = [now.getFullYear(), now.getFullYear() + 1].map(String);
  if (years.some((y) => text.includes(y))) return true;
  return /\b(announced|upcoming|will|to be|expansion|tender|seeking|hiring|new|underway|ongoing|invites?|due)\b/i.test(text);
}

export function prequalifyResult(input: {
  title: string;
  snippet?: string | null;
  url: string;
  engineType: string;
}): { disposition: PrequalDisposition; reasons: string[] } {
  const text = `${input.title} ${input.snippet ?? ""}`.toLowerCase();
  const url = input.url.toLowerCase();
  const config = engineConfig(input.engineType);

  if (JUNK_DOMAINS.some((d) => url.includes(d)) || JUNK_CONTENT.some((s) => text.includes(s))) {
    return { disposition: "REJECTED", reasons: ["Social/lifestyle/blog content — not a demand source"] };
  }

  // A competing manufacturer's own website, rejected on the domain before any
  // paid step. The keyword seller filter below misses these: a page titled
  // "PVC Pipe Manufacturers in Odisha" reads like a market listing, and one
  // titled "Find Authorized Finolex Dealers" reads like a dealer directory.
  // Both were prequalified in a live probe and would have spent extraction
  // credit on a competitor.
  //
  // Matched on the registrable domain only. A page that MENTIONS Supreme or
  // Astral is not a competitor page — a PHED approved-make list naming them is
  // among the strongest buying signals there is.
  if (isCompetitorDomain(input.url)) {
    return { disposition: "REJECTED", reasons: ["Competing manufacturer's own website — sells these products, does not buy them"] };
  }
  // An official portal is never a seller. Assam's Jal Jeevan Mission tender page
  // was being rejected as a "seller page" because its snippet read "notice
  // regarding de-empanelment of HDPE pipe manufacturer and dealer/distributor" —
  // that is a PHED approved-make notice, one of the strongest buying signals
  // there is, and the seller filter was deleting it.
  const source = assessSource(input.url);
  const isOfficialSource = source.role === "OFFICIAL" || source.role === "PROJECT_OWNER";

  if (!isOfficialSource && SELLER_JUNK.some((s) => containsWord(text, s))) {
    return { disposition: "REJECTED", reasons: ["Competitor / seller / marketplace page — sells pipes, does not buy them"] };
  }
  if (config.prequalKeywords.disqualify.some((k) => text.includes(k))) {
    return { disposition: "REJECTED", reasons: ["Engine disqualifier keyword matched"] };
  }

  // Engine-specific filtering from the signal pack, rather than one generic
  // keyword list shared by all nine engines.
  const pack = signalPack(input.engineType);
  const competitor = isOfficialSource ? null : matchesCompetitorTerms(input.engineType, text);
  if (competitor) {
    return { disposition: "REJECTED", reasons: [`Reads as a competitor/manufacturer for ${pack.engine} ("${competitor}") — sells rather than buys`] };
  }
  // Only ENGINE-SPECIFIC negatives are applied to page content. The shared
  // generic list ("job", "training", "course", "price list") earns its keep as a
  // search-query exclusion, but as a content filter it matches navigation and
  // boilerplate rather than subject matter — it was rejecting government tender
  // portals for having a careers link.
  const specificNegatives = pack.negativeTerms.filter((t) => !GENERIC_NEGATIVES.includes(t));
  const packNegative = specificNegatives.find((t) => containsWord(text, t));
  if (packNegative && !isOfficialSource) {
    return { disposition: "RESEARCH_RESULT", reasons: [`${pack.engine} negative term matched ("${packNegative}") — stored for research, not lead creation`] };
  }

  const isStale = mentionsStaleCompletion(text);
  const isFresh = mentionsFreshSignal(text);
  if (isStale && !isFresh) {
    return { disposition: "HISTORICAL_EVIDENCE", reasons: ["Past project with no current activity — kept as historical evidence"] };
  }

  // Bare directory listings without demand language are research, not leads.
  const isDirectory = DIRECTORY_DOMAINS.some((d) => url.includes(d));
  const demandHit = config.prequalKeywords.demand.some((k) => text.includes(k));
  if (isDirectory && !demandHit) {
    return { disposition: "RESEARCH_RESULT", reasons: ["Directory/aggregator listing without demand evidence"] };
  }
  if (!demandHit) {
    return { disposition: "RESEARCH_RESULT", reasons: [`No ${config.type} demand keywords — stored for research, not lead creation`] };
  }

  const reasons = ["Demand keywords matched"];
  if (isDirectory) reasons.push("Directory source — treat evidence as Tier 4");
  const intent = matchesHighIntent(input.engineType, text);
  if (intent.length) reasons.push(`High-intent phrase(s): ${intent.slice(0, 3).join("; ")}`);
  return { disposition: "PREQUALIFIED", reasons };
}

export interface VerificationInput {
  companyName?: string | null;
  sourceUrl?: string | null;
  productFitConfidence: "HIGH" | "MEDIUM" | "LOW";
  hasContactPath: boolean; // any email/phone/contact page found
  text: string; // all known text about the lead
  leadType: string;
  duplicateRisk: string;
}

export interface VerificationOutcome {
  verdict: "PASS" | "FLAG" | "REJECT";
  notes: string[];
}

const GOVT_ONLY_SIGNALS = ["government tender", "e-tender", "etender", "gem portal", "ministry of", "municipal tender", "nit no"];
const PRIVATE_ROUTE_SIGNALS = ["epc", "contractor", "developer", "private", "consultant", "awarded to"];
const IRRELEVANT_SIGNALS = ["tourist", "recipe", "movie", "cricket score", "top 10 places", "travel guide", "restaurant guide"];
const EXPORT_PRODUCT_SIGNALS = ["pipe", "pvc", "cpvc", "hdpe", "plumbing", "fitting", "sanitaryware", "irrigation", "building material", "hardware", "water tank", "construction material"];

export function verifyLead(input: VerificationInput): VerificationOutcome {
  const notes: string[] = [];
  const lower = input.text.toLowerCase();

  if (!input.companyName?.trim()) {
    return { verdict: "REJECT", notes: ["No company name identified."] };
  }
  if (!input.sourceUrl?.trim()) {
    return { verdict: "REJECT", notes: ["No source URL."] };
  }
  if (input.productFitConfidence === "LOW") {
    return { verdict: "REJECT", notes: ["No clear Ori-Plast product fit."] };
  }
  if (IRRELEVANT_SIGNALS.some((s) => lower.includes(s))) {
    return { verdict: "REJECT", notes: ["Content appears irrelevant (travel/lifestyle/blog category)."] };
  }
  if (input.leadType === "EXPORT" && !EXPORT_PRODUCT_SIGNALS.some((s) => lower.includes(s))) {
    return { verdict: "REJECT", notes: ["Export company does not appear to handle relevant product categories."] };
  }
  if (mentionsStaleCompletion(lower)) {
    return { verdict: "REJECT", notes: ["Project appears old or already completed."] };
  }

  // A government tender is an OPPORTUNITY, not a disqualifier. This previously
  // hard-rejected any public procurement lacking private-route keywords, which
  // deleted live official tenders — the single most valuable lead type — before
  // they could be scored. Ori-Plast can bid directly, register as an approved
  // vendor, or supply through the successful bidder. Route construction now
  // happens in scoring; verification only records which routes look available.
  const govtHits = GOVT_ONLY_SIGNALS.some((s) => lower.includes(s));
  const privateRoute = PRIVATE_ROUTE_SIGNALS.some((s) => lower.includes(s));
  if (govtHits) {
    notes.push(
      privateRoute
        ? "Government project with an identified private contractor/EPC route."
        : "Government procurement — route is direct bid or vendor registration; confirm the approved-make list."
    );
  }

  if (!input.hasContactPath) {
    notes.push("No reachable contact path found yet — flagged for enrichment or watchlist.");
  }
  if (input.duplicateRisk === "MEDIUM" || input.duplicateRisk === "HIGH") {
    notes.push(`Duplicate risk is ${input.duplicateRisk} — review merge candidates before approval.`);
  }

  const verdict = notes.length > 0 ? "FLAG" : "PASS";
  if (verdict === "PASS") notes.push("Passed all verification rules.");
  return { verdict, notes };
}
