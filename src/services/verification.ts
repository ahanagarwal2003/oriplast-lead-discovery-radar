// Verification rules from the spec: hard-reject or flag leads before they can
// consume enrichment credits. Pure logic, no API calls.

import { engineConfig } from "@/lib/engines";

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
const STALE_ONLY = ["completed in 2019", "completed in 2020", "completed in 2021", "completed in 2022", "inaugurated in 2019", "inaugurated in 2020", "inaugurated in 2021", "inaugurated in 2022", "was built in"];
const FRESH_HINTS = ["2026", "2027", "announced", "upcoming", "will", "to be", "expansion", "tender", "seeking", "hiring", "new"];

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
  if (SELLER_JUNK.some((s) => text.includes(s))) {
    return { disposition: "REJECTED", reasons: ["Competitor / seller / marketplace page — sells pipes, does not buy them"] };
  }
  if (config.prequalKeywords.disqualify.some((k) => text.includes(k))) {
    return { disposition: "REJECTED", reasons: ["Engine disqualifier keyword matched"] };
  }

  const isStale = STALE_ONLY.some((s) => text.includes(s));
  const isFresh = FRESH_HINTS.some((s) => text.includes(s));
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
const STALE_SIGNALS = ["completed in 2019", "completed in 2020", "completed in 2021", "completed in 2022", "inaugurated in 2019", "inaugurated in 2020", "inaugurated in 2021", "inaugurated in 2022"];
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
  if (STALE_SIGNALS.some((s) => lower.includes(s))) {
    return { verdict: "REJECT", notes: ["Project appears old or already completed."] };
  }

  const govtHits = GOVT_ONLY_SIGNALS.some((s) => lower.includes(s));
  const privateRoute = PRIVATE_ROUTE_SIGNALS.some((s) => lower.includes(s));
  if (govtHits && !privateRoute) {
    return { verdict: "REJECT", notes: ["Government-only tender with no private contractor/EPC route."] };
  }
  if (govtHits && privateRoute) {
    notes.push("Government project but a private contractor/EPC route exists — kept.");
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
