// Domain constants for the Ori-Plast Lead Discovery Radar.
// SQLite has no enums, so every status-like string in the DB is constrained here.

export const LEAD_TYPES = ["DOMESTIC", "EXPORT"] as const;
export type LeadType = (typeof LEAD_TYPES)[number];

export const LEAD_STATUSES = [
  "NEW_DISCOVERY",
  "NEEDS_SOURCE_EXTRACTION",
  "NEEDS_VERIFICATION",
  "NEEDS_ENRICHMENT",
  "ENRICHMENT_IN_PROGRESS",
  "ENRICHED",
  "QUALIFIED",
  "APPROVED_FOR_OUTREACH",
  "REJECTED",
  "WATCHLIST",
  "EXPORTED",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  NEW_DISCOVERY: "New Discovery",
  NEEDS_SOURCE_EXTRACTION: "Needs Source Extraction",
  NEEDS_VERIFICATION: "Needs Verification",
  NEEDS_ENRICHMENT: "Needs Enrichment",
  ENRICHMENT_IN_PROGRESS: "Enrichment In Progress",
  ENRICHED: "Enriched",
  QUALIFIED: "Qualified",
  APPROVED_FOR_OUTREACH: "Approved for Outreach",
  REJECTED: "Rejected",
  WATCHLIST: "Watchlist",
  EXPORTED: "Exported to Lead Command Center",
};

// ------------------------------------------------------------- Lead engines

export const LEAD_ENGINE_TYPES = [
  "DOMESTIC_PROJECT",
  "RECURRING_ACCOUNT",
  "EXPORT_BUYER",
  "HYDROPONICS",
  "PLANT_GUARD",
  "SIPHONIC_DRAINAGE",
  "SUCTION_HOSE",
  "TANKS",
  "PVCO",
  // --- Product lines that discovery could not previously hunt for. Each has a
  // materially different buyer, which is why they are engines rather than extra
  // keywords on an existing one: a telecom operator buying PLB duct and a
  // plumbing contractor buying SWR share no vocabulary, no route and no cycle.
  "PLB_DUCT",
  "BOREWELL_SYSTEMS",
  "SWR_DRAINAGE",
  "HDPE_MDPE",
  "EPC_CONTRACTOR",
] as const;
export type LeadEngineType = (typeof LEAD_ENGINE_TYPES)[number];

export const LEAD_ENGINE_LABELS: Record<LeadEngineType, string> = {
  DOMESTIC_PROJECT: "Domestic Live Projects",
  RECURRING_ACCOUNT: "Recurring-Demand Accounts",
  EXPORT_BUYER: "Export Buyers & Distributors",
  HYDROPONICS: "Hydroponics",
  PLANT_GUARD: "Plant & Sapling Guards",
  SIPHONIC_DRAINAGE: "Siphonic Roof Drainage",
  SUCTION_HOSE: "Suction Hose",
  TANKS: "Water Tanks",
  PVCO: "PVCO / O-PVC Pipes",
  PLB_DUCT: "PLB Ducts & Telecom Infrastructure",
  BOREWELL_SYSTEMS: "Borewell & Column Pipe Systems",
  SWR_DRAINAGE: "SWR Drainage Systems",
  HDPE_MDPE: "HDPE / MDPE Pipe Systems",
  EPC_CONTRACTOR: "EPC & Contractor Awards",
};

/**
 * Engines that web search cannot supply, and must therefore not run on a
 * schedule.
 *
 * Measured, not assumed. The fourteen-engine retrieval evaluation
 * (`reports/ENGINE_RETRIEVAL_EVAL.md`, 2026-07-29) ran each engine against the
 * geography and buyer its own signal pack names. These four returned **zero**
 * usable results from six each: everything retrieved was a competitor's
 * catalogue, a marketplace listing or a blog. The four newest engines, hunting
 * the same web with the same machinery, prequalified 60% — so this is a property
 * of what is published, not of the queries.
 *
 * They are NOT deleted, for two reasons. Ori-Plast sells these products, and a
 * missing engine type would read as "this product line does not matter" while
 * also orphaning every historical record that carries it. And the finding is
 * "the indexed web does not carry this demand", which a directory import, a
 * trade-association list, a field visit or a dealer locator can still answer.
 *
 * A human may still run one by hand. What stops is unattended spend: roughly 48
 * Tavily credits per sweep buying nothing but competitors' own websites.
 */
export const ENGINES_WITHOUT_WEB_SUPPLY: Partial<Record<LeadEngineType, string>> = {
  RECURRING_ACCOUNT: "0 of 6 usable. Dealers and distributors do not publish restocking; this demand is known from sales history and field visits, not search.",
  HYDROPONICS: "0 of 6 usable. Returns hobby growing kits and equipment sellers — commercial polyhouse procurement is not published on the indexed web.",
  PLANT_GUARD: "0 of 6 usable. Tea and afforestation guard procurement runs through estate and forest-department channels, not the open web.",
  SUCTION_HOSE: "0 of 6 usable. A dealer-stocked commodity — every result was a seller's own catalogue. Belongs to the dealer channel, not opportunity discovery.",
};

/** Should the scheduler run this engine unattended? */
export function hasWebSupply(engine: string | null | undefined): boolean {
  return !engine || !(engine in ENGINES_WITHOUT_WEB_SUPPLY);
}

// ------------------------------------------------------------- Priority bands

export const PRIORITY_BANDS = ["IMMEDIATE_HOT", "HOT", "QUALIFIED_NURTURE", "WATCHLIST", "REJECT"] as const;
export type PriorityBand = (typeof PRIORITY_BANDS)[number];

export const PRIORITY_BAND_LABELS: Record<PriorityBand, string> = {
  IMMEDIATE_HOT: "Immediate Hot",
  HOT: "Hot",
  QUALIFIED_NURTURE: "Qualified / Nurture",
  WATCHLIST: "Watchlist",
  REJECT: "Reject",
};

export function priorityBandForScore(score: number): PriorityBand {
  if (score >= 85) return "IMMEDIATE_HOT";
  if (score >= 75) return "HOT";
  if (score >= 60) return "QUALIFIED_NURTURE";
  if (score >= 45) return "WATCHLIST";
  return "REJECT";
}

// ------------------------------------------------------------- Project stages

export const PROJECT_STAGES = [
  "ANNOUNCED",
  "LAND_ACQUIRED",
  "APPROVAL_PENDING",
  "ENVIRONMENTAL_CLEARANCE",
  "DESIGN_STAGE",
  "CONSULTANT_APPOINTED",
  "TENDERING",
  "MAIN_CONTRACTOR_APPOINTED",
  "MOBILISATION",
  "FOUNDATION",
  "CIVIL_CONSTRUCTION",
  "SUPERSTRUCTURE",
  "ROOFING_ENVELOPE",
  "MEP_TENDERING",
  "MEP_CONTRACTOR_APPOINTED",
  "PLUMBING_DRAINAGE_INSTALLATION",
  "UTILITY_INSTALLATION",
  "FINISHING",
  "TESTING_COMMISSIONING",
  "OPERATIONAL_EXPANSION",
  "MAINTENANCE_REPLACEMENT",
  "UNKNOWN",
] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];

export const PROJECT_STAGE_LABELS: Record<ProjectStage, string> = {
  ANNOUNCED: "Announced",
  LAND_ACQUIRED: "Land Acquired",
  APPROVAL_PENDING: "Approval Pending",
  ENVIRONMENTAL_CLEARANCE: "Environmental Clearance",
  DESIGN_STAGE: "Design Stage",
  CONSULTANT_APPOINTED: "Consultant Appointed",
  TENDERING: "Tendering",
  MAIN_CONTRACTOR_APPOINTED: "Main Contractor Appointed",
  MOBILISATION: "Mobilisation",
  FOUNDATION: "Foundation",
  CIVIL_CONSTRUCTION: "Civil Construction",
  SUPERSTRUCTURE: "Superstructure",
  ROOFING_ENVELOPE: "Roofing & Envelope",
  MEP_TENDERING: "MEP Tendering",
  MEP_CONTRACTOR_APPOINTED: "MEP Contractor Appointed",
  PLUMBING_DRAINAGE_INSTALLATION: "Plumbing & Drainage Installation",
  UTILITY_INSTALLATION: "Utility Installation",
  FINISHING: "Finishing",
  TESTING_COMMISSIONING: "Testing & Commissioning",
  OPERATIONAL_EXPANSION: "Operational Expansion",
  MAINTENANCE_REPLACEMENT: "Maintenance & Replacement",
  UNKNOWN: "Unknown",
};

// Stages with the strongest procurement-timing scores (spec list).
export const STRONG_TIMING_STAGES: ProjectStage[] = [
  "MAIN_CONTRACTOR_APPOINTED",
  "MOBILISATION",
  "CIVIL_CONSTRUCTION",
  "SUPERSTRUCTURE",
  "ROOFING_ENVELOPE",
  "MEP_TENDERING",
  "MEP_CONTRACTOR_APPOINTED",
  "PLUMBING_DRAINAGE_INSTALLATION",
  "UTILITY_INSTALLATION",
  "OPERATIONAL_EXPANSION",
  "MAINTENANCE_REPLACEMENT",
];

// Keyword rules used by the free (non-LLM) stage-inference fallback.
export const STAGE_KEYWORD_RULES: { stage: ProjectStage; keywords: string[] }[] = [
  { stage: "PLUMBING_DRAINAGE_INSTALLATION", keywords: ["plumbing installation", "drainage installation", "plumbing work underway", "plumbing package awarded"] },
  { stage: "MEP_CONTRACTOR_APPOINTED", keywords: ["mep contractor appointed", "mep contract awarded", "mep package awarded"] },
  { stage: "MEP_TENDERING", keywords: ["mep tender", "mep tendering", "mep packages will be tendered", "plumbing package", "mep bids"] },
  { stage: "ROOFING_ENVELOPE", keywords: ["roofing work", "roof installation", "roofing package", "roof sheeting", "cladding work"] },
  { stage: "SUPERSTRUCTURE", keywords: ["superstructure", "structural work", "slab casting", "tower rising"] },
  { stage: "CIVIL_CONSTRUCTION", keywords: ["under construction", "construction underway", "civil work", "construction phase", "enters construction"] },
  { stage: "FOUNDATION", keywords: ["foundation work", "piling", "excavation started", "groundbreaking"] },
  { stage: "MOBILISATION", keywords: ["mobilisation", "mobilization", "site mobilised", "work to begin", "construction to begin"] },
  { stage: "MAIN_CONTRACTOR_APPOINTED", keywords: ["contractor appointed", "contract awarded", "epc awarded", "awarded to", "contractor selected", "contracts being finalised", "contracts being finalized"] },
  { stage: "TENDERING", keywords: ["tender floated", "tendering", "invited bids", "rfp issued", "bids invited"] },
  { stage: "CONSULTANT_APPOINTED", keywords: ["consultant appointed", "architect appointed", "pmc appointed", "design consultant", "mep consultant is"] },
  { stage: "DESIGN_STAGE", keywords: ["design stage", "design underway", "detailed design", "mep design"] },
  { stage: "ENVIRONMENTAL_CLEARANCE", keywords: ["environmental clearance", "ec granted", "environment ministry approval"] },
  { stage: "APPROVAL_PENDING", keywords: ["approval pending", "awaiting approval", "seeking clearance", "units approved", "project approved", "approval granted"] },
  { stage: "LAND_ACQUIRED", keywords: ["land acquired", "land allotted", "acquired land", "land parcel"] },
  { stage: "TESTING_COMMISSIONING", keywords: ["commissioning", "testing and commissioning", "trial run"] },
  { stage: "OPERATIONAL_EXPANSION", keywords: ["expansion of", "capacity expansion", "expanding its", "adding a new line", "brownfield expansion"] },
  { stage: "MAINTENANCE_REPLACEMENT", keywords: ["replacement of", "refurbishment", "retrofit", "maintenance contract"] },
  { stage: "ANNOUNCED", keywords: ["announced", "plans to build", "to set up", "proposed", "will build"] },
];

// ------------------------------------------------------- Procurement windows

export const PROCUREMENT_WINDOWS = [
  "IMMEDIATE",
  "NEAR_TERM",
  "MEDIUM_TERM",
  "FORWARD",
  "LONG_TERM",
  "RECURRING",
  "UNKNOWN",
] as const;
export type ProcurementWindow = (typeof PROCUREMENT_WINDOWS)[number];

export const PROCUREMENT_WINDOW_LABELS: Record<ProcurementWindow, string> = {
  IMMEDIATE: "Immediate (0–30 days)",
  NEAR_TERM: "Near term (31–90 days)",
  MEDIUM_TERM: "Medium term (3–6 months)",
  FORWARD: "Forward pipeline (6–12 months)",
  LONG_TERM: "Long term (12+ months)",
  RECURRING: "Recurring",
  UNKNOWN: "Unknown",
};

// Default window inferred from a project stage (rules fallback; LLM can override).
export const STAGE_TO_WINDOW: Record<ProjectStage, ProcurementWindow> = {
  ANNOUNCED: "LONG_TERM",
  LAND_ACQUIRED: "LONG_TERM",
  APPROVAL_PENDING: "LONG_TERM",
  ENVIRONMENTAL_CLEARANCE: "FORWARD",
  DESIGN_STAGE: "FORWARD",
  CONSULTANT_APPOINTED: "FORWARD",
  TENDERING: "MEDIUM_TERM",
  MAIN_CONTRACTOR_APPOINTED: "MEDIUM_TERM",
  MOBILISATION: "NEAR_TERM",
  FOUNDATION: "MEDIUM_TERM",
  CIVIL_CONSTRUCTION: "NEAR_TERM",
  SUPERSTRUCTURE: "NEAR_TERM",
  ROOFING_ENVELOPE: "IMMEDIATE",
  MEP_TENDERING: "NEAR_TERM",
  MEP_CONTRACTOR_APPOINTED: "IMMEDIATE",
  PLUMBING_DRAINAGE_INSTALLATION: "IMMEDIATE",
  UTILITY_INSTALLATION: "IMMEDIATE",
  FINISHING: "IMMEDIATE",
  TESTING_COMMISSIONING: "NEAR_TERM",
  OPERATIONAL_EXPANSION: "NEAR_TERM",
  MAINTENANCE_REPLACEMENT: "RECURRING",
  UNKNOWN: "UNKNOWN",
};

// ------------------------------------------------------------ Evidence model

export const SIGNAL_TYPES = [
  "PROJECT_ANNOUNCEMENT",
  "APPROVAL",
  "ENVIRONMENTAL_CLEARANCE",
  "LAND_ACQUISITION",
  "CONTRACTOR_AWARD",
  "CONSULTANT_APPOINTMENT",
  "CONSTRUCTION_PROGRESS",
  "ROOFING_PROGRESS",
  "MEP_AWARD",
  "PLUMBING_AWARD",
  "PROCUREMENT_NOTICE",
  "VENDOR_REGISTRATION",
  "JOB_POSTING",
  "COMPANY_EXPANSION",
  "NEW_BRANCH",
  "FUNDING",
  "IMPORT_EVIDENCE",
  "DISTRIBUTOR_PRODUCT_LISTING",
  "COMPETITOR_BRAND_LISTING",
  "PAST_PROJECT",
  "MAINTENANCE_CONTRACT",
  "PLANTATION_ACTIVITY",
  "SAPLING_PROCUREMENT",
  "GREENHOUSE_PROJECT",
  "HYDROPONIC_EXPANSION",
  "PUMP_IRRIGATION_ACTIVITY",
  "WATER_INFRASTRUCTURE_PROJECT",
  "PRODUCT_REQUIREMENT",
  "OTHER",
] as const;
export type SignalType = (typeof SIGNAL_TYPES)[number];

export const SIGNAL_TYPE_LABELS: Record<SignalType, string> = {
  PROJECT_ANNOUNCEMENT: "Project Announcement",
  APPROVAL: "Approval",
  ENVIRONMENTAL_CLEARANCE: "Environmental Clearance",
  LAND_ACQUISITION: "Land Acquisition",
  CONTRACTOR_AWARD: "Contractor Award",
  CONSULTANT_APPOINTMENT: "Consultant Appointment",
  CONSTRUCTION_PROGRESS: "Construction Progress",
  ROOFING_PROGRESS: "Roofing Progress",
  MEP_AWARD: "MEP Award",
  PLUMBING_AWARD: "Plumbing Award",
  PROCUREMENT_NOTICE: "Procurement Notice",
  VENDOR_REGISTRATION: "Vendor Registration",
  JOB_POSTING: "Job Posting",
  COMPANY_EXPANSION: "Company Expansion",
  NEW_BRANCH: "New Branch",
  FUNDING: "Funding",
  IMPORT_EVIDENCE: "Import Evidence",
  DISTRIBUTOR_PRODUCT_LISTING: "Distributor Product Listing",
  COMPETITOR_BRAND_LISTING: "Competitor Brand Listing",
  PAST_PROJECT: "Past Project",
  MAINTENANCE_CONTRACT: "Maintenance Contract",
  PLANTATION_ACTIVITY: "Plantation Activity",
  SAPLING_PROCUREMENT: "Sapling Procurement",
  GREENHOUSE_PROJECT: "Greenhouse Project",
  HYDROPONIC_EXPANSION: "Hydroponic Expansion",
  PUMP_IRRIGATION_ACTIVITY: "Pump/Irrigation Activity",
  WATER_INFRASTRUCTURE_PROJECT: "Water Infrastructure Project",
  PRODUCT_REQUIREMENT: "Product Requirement",
  OTHER: "Other",
};

// Signal types that count as an explicit product/project requirement.
//
// DISTRIBUTOR_PRODUCT_LISTING was removed here: a page listing products for
// sale proves the account stocks the category, never that it is buying now.
// Counting it as explicit demand is the defect that let dealer catalogues score
// like live tenders. It still contributes to Account Fit via
// `evidenceOfPurchasing` — which is the dimension it actually belongs in.
// IMPORT_EVIDENCE is a trigger: a recent or repeated shipment record is one of
// the qualifying buying triggers, since it proves the buyer is sourcing this
// category now. It is only as good as its date, which is why an undated import
// still fails the freshness gate and takes CAP_UNKNOWN_SIGNAL_DATE.
export const EXPLICIT_NEED_SIGNAL_TYPES: SignalType[] = [
  "PROCUREMENT_NOTICE",
  "VENDOR_REGISTRATION",
  "MEP_AWARD",
  "PLUMBING_AWARD",
  "PRODUCT_REQUIREMENT",
  "SAPLING_PROCUREMENT",
  "IMPORT_EVIDENCE",
];

/** Signals proving an active RFQ, tender, registration or repeat-buying
 *  pattern — someone is evaluating suppliers right now. */
export const ACTIVE_EVALUATION_SIGNAL_TYPES: SignalType[] = [
  "PROCUREMENT_NOTICE",
  "VENDOR_REGISTRATION",
  "MEP_AWARD",
  "PLUMBING_AWARD",
  "CONTRACTOR_AWARD",
  "IMPORT_EVIDENCE",
  "PRODUCT_REQUIREMENT",
];

/** Signals that establish the account but never current demand. */
export const LISTING_ONLY_SIGNAL_TYPES: SignalType[] = [
  "DISTRIBUTOR_PRODUCT_LISTING",
  "COMPETITOR_BRAND_LISTING",
];

export const RELEVANCE_LEVELS = ["HIGH", "MEDIUM", "LOW", "NONE"] as const;
export type RelevanceLevel = (typeof RELEVANCE_LEVELS)[number];

export const EVIDENCE_STATUSES = ["ACTIVE", "DISMISSED", "VERIFIED"] as const;

// ---------------------------------------------------------- Source reliability

// Source taxonomy v3.
//
//   Tier 1 — primary/authoritative: official portals, NIT/BOQ documents, project
//            owner and authority sites, filings, official customs/trade records
//   Tier 2 — strong secondary: credible trade press, recognised project
//            databases, reputable business news, trade associations
//   Tier 3 — discovery only: aggregators, directories, marketplaces, social,
//            dealer/product listings, search-result snippets
//   Tier 4 — weak/unverified: scraped mirrors, document hosts, content farms,
//            untraceable PDFs, anything with no URL or no date
//
// The critical change from v2: an UNKNOWN domain is Tier 4, not Tier 2. v2
// treated any unrecognised site as a trustworthy company website, which is how
// dealer pages and competitor sites carried full-weight evidence into Hot leads.
// A company's own site earns Tier 1 only once entity identity is verified
// (Stage B sets `verifiedOfficialDomain`), which is why `sourceTierForUrl`
// accepts that hint rather than guessing from the URL alone.

export const SOURCE_ROLES = [
  "OFFICIAL",
  "PROJECT_OWNER",
  "TRADE_PRESS",
  "AGGREGATOR",
  "DIRECTORY",
  "MARKETPLACE",
  "SOCIAL",
  "DOC_HOST",
  "UNKNOWN",
] as const;
export type SourceRole = (typeof SOURCE_ROLES)[number];

export interface SourceAssessment {
  tier: 1 | 2 | 3 | 4;
  baseReliability: number;
  role: SourceRole;
  /** Aggregators may DISCOVER a lead but never confirm it when an official
   *  source should exist. Drives CAP_AGGREGATOR_UNVERIFIED. */
  isAggregator: boolean;
  /** Content that is routinely syndicated verbatim; two such hits are one
   *  source, not independent corroboration. */
  isSyndicatable: boolean;
  /** A search-results or category listing rather than a specific opportunity.
   *  The prompt forbids these as the sole source for any scored claim. */
  isSearchOrCategoryPage: boolean;
}

const SOURCE_PATTERNS: { role: SourceRole; tier: 1 | 2 | 3 | 4; baseReliability: number; patterns: string[] }[] = [
  {
    role: "OFFICIAL",
    tier: 1,
    baseReliability: 90,
    // Host fragments only. Government TLD/SLD suffixes plus named official
    // procurement platforms. Deliberately does NOT include bare tender
    // vocabulary — every aggregator puts "tender" in its hostname too.
    patterns: [
      ".gov.", ".gov", ".nic.in", ".go.ke", ".go.tz", ".gob.", ".gouv.",
      "eprocure", "gem.gov", "etenders.", "e-tenders.", "tenderwizard", "nprocure",
      "bseindia", "nseindia", "environmentclearance", "parivesh", "rera.",
    ],
  },
  {
    role: "TRADE_PRESS",
    tier: 2,
    baseReliability: 65,
    patterns: [
      "economictimes", "business-standard", "livemint", "moneycontrol", "thehindu", "timesofindia",
      "hindustantimes", "financialexpress", "constructionworld", "constructionweek", "projectstoday",
      "themetrorailguy", "swarajyamag", "zawya", "gulfnews", "khaleejtimes", "arabianbusiness",
      "reuters", "bloomberg", "thedailystar", "thebusinessstandard", "kathmandupost", "dailynews.lk",
    ],
  },
  {
    role: "AGGREGATOR",
    tier: 3,
    baseReliability: 35,
    patterns: [
      "tenderkart", "tendertiger", "tenderdetail", "bidassist", "tendersontime", "biddetail",
      "railway-tenders", "tenderdetails", "globaltenders", "tendersinfo", "bidsinfo", "tender247",
      "volza", "seair", "importgenius", "panjiva", "exportgenius", "zauba",
    ],
  },
  {
    role: "DIRECTORY",
    tier: 3,
    baseReliability: 30,
    patterns: ["justdial", "yellowpages", "sulekha", "indiayellowpages", "kompass", "yelp", "tradeford"],
  },
  {
    role: "MARKETPLACE",
    tier: 3,
    baseReliability: 25,
    patterns: ["indiamart", "tradeindia", "alibaba", "exportersindia", "made-in-china", "amazon.", "flipkart", "udaan"],
  },
  {
    role: "SOCIAL",
    tier: 3,
    baseReliability: 25,
    patterns: ["linkedin.com", "facebook.com", "instagram.com", "youtube.com", "twitter.com", "x.com/", "pinterest", "quora", "reddit", "medium.com"],
  },
  {
    role: "DOC_HOST",
    tier: 4,
    baseReliability: 15,
    patterns: ["scribd.com", "slideshare.net", "docplayer", "issuu.com", "academia.edu", "researchgate", "coursehero", "studylib", "dokumen.pub", "vdocuments"],
  },
];

/** A results listing rather than a specific opportunity. Ranking these like
 *  real tenders is one of the workbook failures the prompt calls out by name
 *  ("an expired railway-tender search page scored 98"). */
const SEARCH_PAGE_PATTERNS = [
  "/search", "searchresult", "search-result", "/tenders/", "/tender-list", "/category/", "/categories/",
  "?q=", "&q=", "?st=", "?keyword", "/browse/", "/listing/", "/list/", "/tag/", "/s?",
];

export function isSearchOrCategoryUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (SEARCH_PAGE_PATTERNS.some((p) => lower.includes(p))) return true;
  // A bare aggregator domain with no path is a landing page, not an opportunity.
  try {
    const u = new URL(lower.startsWith("http") ? lower : `https://${lower}`);
    return u.pathname === "/" || u.pathname === "";
  } catch {
    return false;
  }
}

export function assessSource(
  url: string | null | undefined,
  opts?: {
    /** Set once Stage B has confirmed this domain really belongs to the named
     *  entity. Only then does a company's own site count as primary. */
    verifiedOfficialDomain?: boolean;
  }
): SourceAssessment {
  if (!url || !url.trim()) {
    // No URL means the claim is not traceable at all.
    return { tier: 4, baseReliability: 10, role: "UNKNOWN", isAggregator: false, isSyndicatable: false, isSearchOrCategoryPage: false };
  }
  const isSearchOrCategoryPage = isSearchOrCategoryUrl(url);

  // Match the HOSTNAME only, never the whole URL. Matching the full URL makes
  // path text decide authority: "e-tender" is a substring of the path segment
  // "state-tenders", so tenderdetail.com/State-tenders/... was being graded a
  // Tier-1 official portal. Aggregator paths are full of tender vocabulary;
  // only the host says who published the page.
  const host = registrableDomain(url) ?? url.toLowerCase();

  for (const rule of SOURCE_PATTERNS) {
    if (!rule.patterns.some((p) => host.includes(p))) continue;
    const isAggregator = rule.role === "AGGREGATOR" || rule.role === "DIRECTORY" || rule.role === "MARKETPLACE";
    return {
      tier: rule.tier,
      baseReliability: rule.baseReliability,
      role: rule.role,
      isAggregator,
      isSyndicatable: rule.role === "TRADE_PRESS" || rule.role === "SOCIAL" || isAggregator,
      isSearchOrCategoryPage,
    };
  }

  // Verified entity site → primary. Everything else unrecognised → Tier 4.
  // This default is deliberately pessimistic; v2's optimistic Tier-2 default is
  // what let unknown dealer and competitor pages carry full-weight evidence.
  return opts?.verifiedOfficialDomain
    ? { tier: 1, baseReliability: 80, role: "PROJECT_OWNER", isAggregator: false, isSyndicatable: false, isSearchOrCategoryPage }
    : { tier: 4, baseReliability: 30, role: "UNKNOWN", isAggregator: false, isSyndicatable: false, isSearchOrCategoryPage };
}

/** Back-compatible shim for callers that only need tier + reliability. */
export function sourceTierForUrl(
  url: string | null | undefined,
  opts?: { verifiedOfficialDomain?: boolean }
): { tier: 1 | 2 | 3 | 4; baseReliability: number } {
  const a = assessSource(url, opts);
  return { tier: a.tier, baseReliability: a.baseReliability };
}

/**
 * Domains belonging to pipe manufacturers who compete with Ori-Plast.
 *
 * A live target-account probe returned four results and every one was a
 * competitor: Finolex's dealer locator, Apollo's Odisha SEO page, Prince Pipes.
 * Two were prequalified and would have spent extraction credit. Search
 * "Odisha PVC pipe dealer" and manufacturers rank first, because they invest in
 * ranking for exactly those terms; the dealers themselves rarely have sites
 * that rank at all.
 *
 * Every domain verified to resolve. The stakes are the reverse of
 * `officialDomains`: a wrong entry here REJECTS a real buyer, so anything that
 * did not resolve was left out rather than guessed. `jains.com`, `dutron.com`
 * and `prakashpipes.com` were dropped on that basis.
 *
 * Note this blocks the manufacturer's own site — not pages that merely mention
 * the brand. A PHED approved-make list naming Supreme and Astral is one of the
 * strongest buying signals there is, and must never be caught by this.
 */
export const COMPETITOR_DOMAINS = [
  "finolexpipes.com",
  "apollopipes.com",
  "princeswr.com",
  "astralpipes.com",
  "supreme.co.in",
  "ashirvadpipes.com",
  "captainpipes.com",
  "kisangroup.com",
  // Added after a second live probe surfaced them in place of the first three.
  // That is the point worth noting: this list cannot be completed. India has
  // hundreds of pipe manufacturers, and general web search for "PVC pipe dealer
  // <state>" is saturated with them — three of five results in the second probe
  // were manufacturers not on this list. The list stops the known offenders
  // cheaply; it is not a substitute for a better channel.
  "kingpipe.in",
  "fusionpipes.com",
  "sudhakarind.com",
] as const;

/** Is this URL the website of a competing pipe manufacturer? */
export function isCompetitorDomain(url: string | null | undefined): boolean {
  if (!url?.trim()) return false;
  const host = registrableDomain(url);
  if (!host) return false;
  return COMPETITOR_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

/** Registrable domain, for grouping signals that share an origin. */
export function registrableDomain(url: string | null | undefined): string | null {
  if (!url || !url.trim()) return null;
  try {
    const u = new URL(url.trim().startsWith("http") ? url.trim() : `https://${url.trim()}`);
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------- Decision chain

export const DECISION_CHAIN_ROLES = [
  "OWNER_DEVELOPER",
  "ARCHITECT",
  "PMC",
  "MEP_CONSULTANT",
  "EPC",
  "MAIN_CONTRACTOR",
  "SPECIALIST_CONTRACTOR",
  "DISTRIBUTOR_DEALER",
  "PROCUREMENT_CONTACT",
] as const;
export type DecisionChainRole = (typeof DECISION_CHAIN_ROLES)[number];

export const DECISION_CHAIN_ROLE_LABELS: Record<DecisionChainRole, string> = {
  OWNER_DEVELOPER: "Owner / Developer",
  ARCHITECT: "Architect",
  PMC: "PMC",
  MEP_CONSULTANT: "MEP Consultant",
  EPC: "EPC Contractor",
  MAIN_CONTRACTOR: "Main Contractor",
  SPECIALIST_CONTRACTOR: "Specialist Contractor",
  DISTRIBUTOR_DEALER: "Distributor / Dealer",
  PROCUREMENT_CONTACT: "Procurement Contact",
};

export const ROUTE_TO_MARKET_VALUES = ["DIRECT", "DISTRIBUTOR", "DEALER", "EPC_PARTNER", "EXPORT_PARTNER", "CONSULTANT_SPEC", "UNKNOWN"] as const;
export type RouteToMarket = (typeof ROUTE_TO_MARKET_VALUES)[number];

export const ROUTE_TO_MARKET_LABELS: Record<RouteToMarket, string> = {
  DIRECT: "Direct to owner/project",
  DISTRIBUTOR: "Via distributor",
  DEALER: "Via dealer network",
  EPC_PARTNER: "Via EPC/contractor",
  EXPORT_PARTNER: "Via export partner",
  CONSULTANT_SPEC: "Consultant specification route",
  UNKNOWN: "Unknown",
};

// ------------------------------------------------------------- Dispositions

export const LEAD_DISPOSITIONS = ["LEAD_CANDIDATE", "RESEARCH_RESULT", "WATCHLIST_ONLY", "HISTORICAL_EVIDENCE"] as const;
export type LeadDisposition = (typeof LEAD_DISPOSITIONS)[number];

export const LLM_STATUSES = ["NOT_RUN", "ANALYZED", "RULES_ONLY", "FAILED", "SKIPPED"] as const;

// ------------------------------------------------------- Recurring accounts

export const ACCOUNT_TYPES = ["STRATEGIC", "PROJECT", "DEALER", "CONTRACTOR", "DISTRIBUTOR", "MAINTENANCE"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  STRATEGIC: "Strategic Account",
  PROJECT: "Project Account",
  DEALER: "Dealer Prospect",
  CONTRACTOR: "Contractor Account",
  DISTRIBUTOR: "Distributor Prospect",
  MAINTENANCE: "Maintenance Account",
};

export const DEMAND_FREQUENCIES = ["ONE_TIME", "PERIODIC", "CONTINUOUS", "SEASONAL", "UNKNOWN"] as const;
export type DemandFrequency = (typeof DEMAND_FREQUENCIES)[number];

export const OPPORTUNITY_SIZE_BANDS = ["HIGH", "MEDIUM", "LOW", "UNKNOWN"] as const;
export type OpportunitySizeBand = (typeof OPPORTUNITY_SIZE_BANDS)[number];

// -------------------------------------------------------- Campaign variants

export const QUERY_VARIANT_CLASSES = [
  "ANNOUNCEMENT",
  "APPROVAL",
  "CONSULTANT_APPOINTMENT",
  "CONTRACTOR_AWARD",
  "CONSTRUCTION_PROGRESS",
  "ROOFING_MEP",
  "PROCUREMENT",
  "HIRING",
  "VENDOR_REGISTRATION",
  "HISTORICAL",
  "PRODUCT_LISTING",
  "DISTRIBUTOR_BRANDS",
  "MAINTENANCE",
  "EXPANSION",
] as const;
export type QueryVariantClass = (typeof QUERY_VARIANT_CLASSES)[number];

// ------------------------------------------------------- discovery modes
//
// The audit's core discovery principle: two separate modes, never conflated.
//
//   OPPORTUNITY     — find a current buying EVENT. A tender, an award with an
//                     open package, a vendor-registration window, a shipment.
//   TARGET_ACCOUNT  — find structurally attractive ORGANISATIONS to qualify or
//                     canvass. A distributor, a stockist, an EPC contractor.
//
// Both are worth searching for. What must never happen is target-account
// evidence becoming a live opportunity: "this company sells pipes" is not "this
// company is buying pipes". That single conflation is what put dealer catalogue
// pages in the 90s in the original workbooks.
//
// The mode is a property of the QUERY, because it decides what the query is
// allowed to omit. An opportunity query with no intent term finds companies; a
// target-account query forced to carry "tender" finds the wrong companies.

export const DISCOVERY_MODES = ["OPPORTUNITY", "TARGET_ACCOUNT"] as const;
export type DiscoveryMode = (typeof DISCOVERY_MODES)[number];

export const DISCOVERY_MODE_LABELS: Record<DiscoveryMode, string> = {
  OPPORTUNITY: "Opportunity — a current buying event",
  TARGET_ACCOUNT: "Target account — an organisation to qualify",
};

/**
 * Which mode each variant class searches in.
 *
 * PRODUCT_LISTING, DISTRIBUTOR_BRANDS and HISTORICAL look for organisations and
 * past behaviour, not live demand. HIRING is deliberately TARGET_ACCOUNT too: a
 * job advert says a company is growing, which is an account signal, not a
 * purchase — treating it as intent is exactly the inference the audit rejects.
 */
export const DISCOVERY_MODE_BY_VARIANT_CLASS: Record<QueryVariantClass, DiscoveryMode> = {
  ANNOUNCEMENT: "OPPORTUNITY",
  APPROVAL: "OPPORTUNITY",
  CONSULTANT_APPOINTMENT: "OPPORTUNITY",
  CONTRACTOR_AWARD: "OPPORTUNITY",
  CONSTRUCTION_PROGRESS: "OPPORTUNITY",
  ROOFING_MEP: "OPPORTUNITY",
  PROCUREMENT: "OPPORTUNITY",
  VENDOR_REGISTRATION: "OPPORTUNITY",
  EXPANSION: "OPPORTUNITY",
  MAINTENANCE: "OPPORTUNITY",
  HIRING: "TARGET_ACCOUNT",
  HISTORICAL: "TARGET_ACCOUNT",
  PRODUCT_LISTING: "TARGET_ACCOUNT",
  DISTRIBUTOR_BRANDS: "TARGET_ACCOUNT",
};

export function discoveryModeFor(variantClass: string | null | undefined): DiscoveryMode {
  const mode = DISCOVERY_MODE_BY_VARIANT_CLASS[variantClass as QueryVariantClass];
  // An unrecognised class is treated as opportunity discovery, so a new class
  // must earn its intent terms rather than silently skipping them.
  return mode ?? "OPPORTUNITY";
}

// ------------------------------------------------- source role capability
//
// The audit's source table, encoded: what each family of source is FOR, and
// whether it can independently prove a live buying intent.
//
// This exists because the question was previously answered incidentally — by
// which signal type an extractor happened to assign. A directory page whose
// extraction labelled it PROCUREMENT_NOTICE slipped through, because nothing
// asked whether a directory can prove a procurement event at all. It cannot.

export type IntentCapability = "YES" | "CONDITIONAL" | "NO";

export interface SourceRoleCapability {
  /** What this family of source is legitimately used for. */
  use: string;
  /** Can it, on its own, establish that someone is buying now? */
  provesIntent: IntentCapability;
  /** When CONDITIONAL, what has to also be true. */
  condition?: string;
}

export const SOURCE_ROLE_CAPABILITY: Record<SourceRole, SourceRoleCapability> = {
  OFFICIAL: {
    use: "Opportunity evidence — official tender, NIT, BOQ, RFQ or award",
    provesIntent: "YES",
  },
  PROJECT_OWNER: {
    use: "Opportunity or route evidence — the buyer's or owner's own procurement page",
    provesIntent: "YES",
  },
  TRADE_PRESS: {
    use: "Discovery and corroboration",
    provesIntent: "CONDITIONAL",
    condition: "must establish an addressable scope and a procurement stage, not merely that a project exists",
  },
  AGGREGATOR: {
    use: "Discovery only",
    provesIntent: "NO",
  },
  DIRECTORY: {
    use: "Account universe and contact route",
    provesIntent: "NO",
  },
  MARKETPLACE: {
    use: "Account universe and contact route",
    provesIntent: "NO",
  },
  SOCIAL: {
    use: "Discovery and corroboration",
    provesIntent: "CONDITIONAL",
    condition: "only an explicit, verified buyer request counts",
  },
  DOC_HOST: {
    use: "Carries a document whose authority depends on who published it",
    provesIntent: "CONDITIONAL",
    condition: "the document's issuing authority must be established independently of the host",
  },
  UNKNOWN: {
    use: "Unclassified — treated as unable to support a claim",
    provesIntent: "NO",
  },
};

/** Roles that can never, alone, establish that someone is buying. */
export function canProveIntentAlone(role: SourceRole | null | undefined): boolean {
  if (!role) return false;
  return SOURCE_ROLE_CAPABILITY[role]?.provesIntent === "YES";
}

/** Roles whose entire contribution is account universe or contact route. */
export function isAccountUniverseRole(role: SourceRole | null | undefined): boolean {
  if (!role) return true;
  return SOURCE_ROLE_CAPABILITY[role]?.provesIntent === "NO";
}

/**
 * Roles POSITIVELY identified as account-universe sources.
 *
 * Deliberately excludes UNKNOWN, which is a different statement: "we could not
 * classify this host" is not "we know this is a directory". A live run made the
 * difference concrete — a WAPCOS tender PDF (a Jal Shakti PSU, on a `.co.in`
 * host the generic patterns do not recognise) was graded UNKNOWN and capped as
 * though it were a marketplace listing.
 *
 * An unclassified source is already handled, and more proportionately, by
 * CAP_SINGLE_WEAK_SOURCE and by its Tier-4 weighting. Conflating the two makes
 * the cap punish the wrong thing.
 */
export function isKnownAccountUniverseRole(role: SourceRole | null | undefined): boolean {
  return role === "DIRECTORY" || role === "MARKETPLACE" || role === "AGGREGATOR";
}

export const QUERY_VARIANT_CLASS_LABELS: Record<QueryVariantClass, string> = {
  ANNOUNCEMENT: "Project announcement",
  APPROVAL: "Approval / clearance",
  CONSULTANT_APPOINTMENT: "Consultant appointment",
  CONTRACTOR_AWARD: "Contractor award",
  CONSTRUCTION_PROGRESS: "Construction progress",
  ROOFING_MEP: "Roofing / MEP stage",
  PROCUREMENT: "Procurement",
  HIRING: "Hiring",
  VENDOR_REGISTRATION: "Vendor registration",
  HISTORICAL: "Historical project evidence",
  PRODUCT_LISTING: "Product listing",
  DISTRIBUTOR_BRANDS: "Distributor brands",
  MAINTENANCE: "Maintenance & replacement",
  EXPANSION: "Expansion",
};

// ------------------------------------------------------------------ Personas

export const ENRICHMENT_PRIORITIES = [
  "ENRICH_NOW",
  "ENRICH_LATER",
  "DO_NOT_ENRICH",
  "MANUAL_REVIEW",
] as const;
export type EnrichmentPriority = (typeof ENRICHMENT_PRIORITIES)[number];

export const PERSONA_CATEGORIES = [
  "PROCUREMENT",
  "PURCHASE",
  "PROJECT",
  "MEP",
  "IMPORT",
  "SALES_BD",
  "OWNER_DIRECTOR",
  "PLANT_OPERATIONS",
  "CONSULTANT",
  "OTHER",
] as const;
export type PersonaCategory = (typeof PERSONA_CATEGORIES)[number];

export const PERSONA_LABELS: Record<PersonaCategory, string> = {
  PROCUREMENT: "Procurement",
  PURCHASE: "Purchase",
  PROJECT: "Project",
  MEP: "MEP",
  IMPORT: "Import",
  SALES_BD: "Sales/Business Development",
  OWNER_DIRECTOR: "Owner/Director",
  PLANT_OPERATIONS: "Plant/Operations",
  CONSULTANT: "Consultant",
  OTHER: "Other",
};

// Personas Apollo is allowed to search for (spec-limited)
export const APOLLO_TARGET_TITLES = [
  "Procurement Manager",
  "Purchase Manager",
  "Project Manager",
  "MEP Head",
  "Import Manager",
  "Director",
  "Owner",
  "Plant Head",
  "Business Development Head",
  "Purchase Executive",
];

// ------------------------------------------------------------------ Products

export const PRODUCT_CATEGORIES = [
  "PVC/uPVC pipes",
  "CPVC pipes and fittings",
  "HDPE/MDPE pipes",
  "PE 63/80/100 pipes",
  "PVCO/O-PVC pipes",
  "PE-RT pipes",
  "SWR pipes and drainage",
  "Borewell/casing/column pipes",
  "Sprinkler pipes",
  "Garden/suction hose",
  "Solvent cement",
  "PTMT taps/fittings",
  "CP bath fittings",
  "Orange premium bath fittings",
  "Tanks and water management",
  "NFT hydroponic channels",
  "Plant and sapling guards",
  "Siphonic roof drainage systems",
  // Previously unrepresentable, so neither tender matching nor ProductOpportunity
  // rows could name them.
  "PLB ducts",
  "MDPE gas distribution pipes",
  "Column/casing pipes",
] as const;

export const PRIORITY_STATES = [
  "West Bengal",
  "Odisha",
  "Assam",
  "Arunachal Pradesh",
  "Meghalaya",
  "Manipur",
  "Mizoram",
  "Nagaland",
  "Tripura",
  "Sikkim",
  "Bihar",
  "Jharkhand",
  "Chhattisgarh",
  "Madhya Pradesh",
  "Andhra Pradesh",
  "Telangana",
  "Uttar Pradesh",
];

export const PRIORITY_EXPORT_COUNTRIES = [
  "UAE",
  "Saudi Arabia",
  "Qatar",
  "Oman",
  "Kuwait",
  "Bahrain",
  "Bangladesh",
  "Nepal",
  "Bhutan",
  "Sri Lanka",
  "Kenya",
  "Tanzania",
  "Uganda",
  "Ghana",
  "Nigeria",
];

// Domestic project type → Ori-Plast product fit
export const DOMESTIC_PRODUCT_RULES: { keywords: string[]; projectType: string; products: string[] }[] = [
  { projectType: "Factory / Warehouse", keywords: ["factory", "warehouse", "manufacturing plant", "logistics park", "industrial shed", "godown"], products: ["HDPE/MDPE pipes", "CPVC pipes and fittings", "PVC/uPVC pipes", "SWR pipes and drainage", "Tanks and water management", "Siphonic roof drainage systems"] },
  { projectType: "Data Center", keywords: ["data center", "data centre", "datacenter", "server farm", "hyperscale", "colocation"], products: ["PVCO/O-PVC pipes", "HDPE/MDPE pipes", "CPVC pipes and fittings", "SWR pipes and drainage", "Siphonic roof drainage systems"] },
  { projectType: "Hospital / Hotel", keywords: ["hospital", "hotel", "resort", "medical college", "healthcare", "hospitality"], products: ["CPVC pipes and fittings", "SWR pipes and drainage", "PVC/uPVC pipes", "Tanks and water management", "CP bath fittings", "Orange premium bath fittings"] },
  { projectType: "Township / Residential", keywords: ["township", "residential", "housing", "apartments", "villas", "real estate project", "condominium", "flats"], products: ["CPVC pipes and fittings", "SWR pipes and drainage", "PVC/uPVC pipes", "Tanks and water management", "Orange premium bath fittings", "PTMT taps/fittings"] },
  { projectType: "Industrial Plant", keywords: ["steel plant", "cement plant", "power plant", "industrial plant", "smelter", "refinery", "chemical plant"], products: ["HDPE/MDPE pipes", "PE 63/80/100 pipes", "PVC/uPVC pipes", "PVCO/O-PVC pipes", "Tanks and water management"] },
  { projectType: "Agriculture / Irrigation", keywords: ["irrigation", "agriculture", "farming", "drip", "sprinkler", "agri"], products: ["HDPE/MDPE pipes", "Sprinkler pipes", "PVC/uPVC pipes", "Garden/suction hose"] },
  { projectType: "Water Supply / Pumping", keywords: ["water supply", "pumping station", "water treatment", "pipeline project", "water infrastructure", "borewell"], products: ["HDPE/MDPE pipes", "PVCO/O-PVC pipes", "Borewell/casing/column pipes"] },
  { projectType: "Commercial Building", keywords: ["mall", "commercial building", "office complex", "shopping center", "shopping centre", "commercial tower", "it park"], products: ["CPVC pipes and fittings", "SWR pipes and drainage", "PVC/uPVC pipes", "Tanks and water management", "PTMT taps/fittings", "CP bath fittings"] },
  { projectType: "School / University", keywords: ["school", "university", "college", "campus", "institute"], products: ["CPVC pipes and fittings", "PVC/uPVC pipes", "SWR pipes and drainage", "Tanks and water management", "CP bath fittings"] },
  { projectType: "Pharma / Food Plant", keywords: ["pharma", "pharmaceutical", "food processing", "food park", "beverage plant", "dairy", "textile"], products: ["CPVC pipes and fittings", "HDPE/MDPE pipes", "PVC/uPVC pipes", "SWR pipes and drainage", "Tanks and water management"] },
  { projectType: "Hydroponics / Protected Cultivation", keywords: ["hydroponic", "hydroponics", "polyhouse", "greenhouse", "protected cultivation", "nft channel", "vertical farm"], products: ["NFT hydroponic channels", "PVC/uPVC pipes", "Tanks and water management", "Garden/suction hose"] },
  { projectType: "Plantation / Landscaping", keywords: ["tea estate", "plantation", "sapling", "nursery", "landscaping", "greenbelt", "agroforestry"], products: ["Plant and sapling guards", "Sprinkler pipes", "HDPE/MDPE pipes"] },
];

// Export country → default product fit
export const EXPORT_COUNTRY_RULES: { countries: string[]; products: string[] }[] = [
  { countries: ["UAE", "Qatar", "Saudi Arabia", "Oman", "Kuwait", "Bahrain"], products: ["CPVC pipes and fittings", "SWR pipes and drainage", "PVC/uPVC pipes", "HDPE/MDPE pipes", "PTMT taps/fittings"] },
  { countries: ["Bangladesh", "Nepal", "Bhutan"], products: ["PVC/uPVC pipes", "CPVC pipes and fittings", "HDPE/MDPE pipes", "Borewell/casing/column pipes", "PTMT taps/fittings"] },
  { countries: ["Kenya", "Tanzania", "Uganda", "Ghana", "Nigeria"], products: ["HDPE/MDPE pipes", "PVC/uPVC pipes", "Sprinkler pipes", "Borewell/casing/column pipes", "Tanks and water management"] },
  { countries: ["Sri Lanka"], products: ["PVC/uPVC pipes", "CPVC pipes and fittings", "PTMT taps/fittings", "CP bath fittings"] },
];

// Export buyer type → product fit
export const EXPORT_BUYER_RULES: { keywords: string[]; buyerType: string; products: string[] }[] = [
  { buyerType: "Plumbing Wholesaler", keywords: ["plumbing", "plumber", "pipe wholesaler", "pipe dealer", "pipes and fittings"], products: ["PVC/uPVC pipes", "CPVC pipes and fittings", "SWR pipes and drainage", "PTMT taps/fittings"] },
  { buyerType: "Building Material Distributor", keywords: ["building material", "construction material", "hardware", "building supplies"], products: ["PVC/uPVC pipes", "CPVC pipes and fittings", "HDPE/MDPE pipes", "Tanks and water management"] },
  { buyerType: "Irrigation Supplier", keywords: ["irrigation", "agricultural supplies", "farm supplies", "drip", "sprinkler"], products: ["HDPE/MDPE pipes", "Sprinkler pipes", "Garden/suction hose", "Borewell/casing/column pipes"] },
  { buyerType: "Sanitaryware Dealer", keywords: ["sanitaryware", "sanitary ware", "bath fittings", "bathroom", "faucet", "taps"], products: ["PTMT taps/fittings", "CP bath fittings", "Orange premium bath fittings"] },
  { buyerType: "Importer / Trader", keywords: ["importer", "import", "trading", "trader", "general trading"], products: ["PVC/uPVC pipes", "CPVC pipes and fittings", "HDPE/MDPE pipes"] },
  { buyerType: "EPC / MEP Contractor", keywords: ["epc", "mep", "contracting", "contractor", "engineering"], products: ["CPVC pipes and fittings", "HDPE/MDPE pipes", "PVC/uPVC pipes", "SWR pipes and drainage"] },
  { buyerType: "Water Project Contractor", keywords: ["water project", "water works", "pipeline", "water infrastructure"], products: ["HDPE/MDPE pipes", "PVCO/O-PVC pipes", "PE 63/80/100 pipes"] },
  { buyerType: "Hydroponic / Greenhouse Integrator", keywords: ["hydroponic", "greenhouse", "polyhouse", "protected cultivation"], products: ["NFT hydroponic channels", "PVC/uPVC pipes", "Tanks and water management"] },
  { buyerType: "Tank / Water Management Distributor", keywords: ["water tank", "tank distributor", "water storage"], products: ["Tanks and water management", "PVC/uPVC pipes"] },
];

export const CATALOGUES = [
  "Ori-Plast CPVC Systems Catalogue",
  "Ori-Plast PVC/uPVC Pipes Catalogue",
  "Ori-Plast HDPE/PE Pipes Catalogue",
  "Ori-Plast SWR & Drainage Catalogue",
  "Ori-Plast Borewell & Column Pipes Catalogue",
  "Ori-Plast Agriculture & Sprinkler Catalogue",
  "Orange Premium Bath Fittings Catalogue",
  "Ori-Plast PTMT & CP Fittings Catalogue",
  "Ori-Plast Tanks & Water Management Catalogue",
  "Ori-Plast PVCO Pressure Pipes Catalogue",
  "Ori-Plast Hydroponics & NFT Channels Catalogue",
  "Ori-Plast Plant Guard Catalogue",
  "Ori-Plast Siphonic Roof Drainage Catalogue",
];

export const CATALOGUE_BY_PRODUCT: Record<string, string> = {
  "PVC/uPVC pipes": "Ori-Plast PVC/uPVC Pipes Catalogue",
  "CPVC pipes and fittings": "Ori-Plast CPVC Systems Catalogue",
  "HDPE/MDPE pipes": "Ori-Plast HDPE/PE Pipes Catalogue",
  "PE 63/80/100 pipes": "Ori-Plast HDPE/PE Pipes Catalogue",
  "PVCO/O-PVC pipes": "Ori-Plast PVCO Pressure Pipes Catalogue",
  "PE-RT pipes": "Ori-Plast HDPE/PE Pipes Catalogue",
  "SWR pipes and drainage": "Ori-Plast SWR & Drainage Catalogue",
  "Borewell/casing/column pipes": "Ori-Plast Borewell & Column Pipes Catalogue",
  "Sprinkler pipes": "Ori-Plast Agriculture & Sprinkler Catalogue",
  "Garden/suction hose": "Ori-Plast Agriculture & Sprinkler Catalogue",
  "Solvent cement": "Ori-Plast PVC/uPVC Pipes Catalogue",
  "PTMT taps/fittings": "Ori-Plast PTMT & CP Fittings Catalogue",
  "CP bath fittings": "Ori-Plast PTMT & CP Fittings Catalogue",
  "Orange premium bath fittings": "Orange Premium Bath Fittings Catalogue",
  "Tanks and water management": "Ori-Plast Tanks & Water Management Catalogue",
  "NFT hydroponic channels": "Ori-Plast Hydroponics & NFT Channels Catalogue",
  "Plant and sapling guards": "Ori-Plast Plant Guard Catalogue",
  "Siphonic roof drainage systems": "Ori-Plast Siphonic Roof Drainage Catalogue",
};

export const MESSAGE_TYPES = [
  "INTERNAL_SALES_NOTE",
  "EXPORT_INTRO_EMAIL",
  "DOMESTIC_OUTREACH_EMAIL",
  "WHATSAPP_RSM_NOTE",
  "PROCUREMENT_REQUEST",
  "FOLLOW_UP",
] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const MESSAGE_TYPE_LABELS: Record<MessageType, string> = {
  INTERNAL_SALES_NOTE: "Internal Sales Assignment Note",
  EXPORT_INTRO_EMAIL: "Export Introduction Email",
  DOMESTIC_OUTREACH_EMAIL: "Domestic Project Outreach Email",
  WHATSAPP_RSM_NOTE: "WhatsApp Note to RSM",
  PROCUREMENT_REQUEST: "Procurement Contact Request",
  FOLLOW_UP: "Follow-up Message",
};

// TENDER_PORTAL is its own tool so tender fetches are not accounted as Tavily
// searches — that would inflate Tavily's call count and distort cost-per-lead.
export const CONNECTOR_TOOLS = ["TAVILY", "FIRECRAWL", "LLM", "CLAY", "APOLLO", "NIMBLE", "TENDER_PORTAL"] as const;
export type ConnectorTool = (typeof CONNECTOR_TOOLS)[number];

// Settings keys + defaults (spec-mandated credit controls)
export const SETTING_DEFAULTS: Record<string, string> = {
  maxTavilyResultsPerCampaign: "20",
  maxFirecrawlPagesPerCampaign: "8",
  maxLlmCallsPerDay: "25",
  maxClayEnrichmentsPerDay: "5",
  maxApolloEnrichmentsPerDay: "3",
  maxNimbleEnrichmentsPerDay: "0",
  // Pre-scores run on the strict v2 scale where real-world snippets rarely
  // exceed 25 (stage keywords seldom appear in one-line snippets). Junk is
  // already killed free at prequalification, so this gate only asks "worth
  // one Firecrawl credit?" — the LLM and Hot gates do the real qualification.
  minScoreForFirecrawl: "15",
  minScoreForLlm: "30",
  minScoreForClay: "75",
  minScoreForApollo: "85",
  maxQueryVariantsPerRun: "6",
  // LLM prequalification prefilter (Phase 1): a cheap Claude call on the Tavily
  // title+snippet of every keyword-prequalified result decides buyer-vs-seller /
  // demand-vs-mention before any Firecrawl credit is spent. It has its OWN daily
  // cap (separate from maxLlmCallsPerDay, which governs the deep analyze call) so
  // discovery-time prequal spend can never starve lead analysis. Set the cap to 0
  // to disable, or flip llmPrequalEnabled off to fall back to keyword-only prequal.
  llmPrequalEnabled: "true",
  maxPrequalLlmCallsPerDay: "60",
  // LLM query generation (Phase 2): an explicit, per-campaign call that authors
  // demand/why-now search queries per variant class, replacing static keyword-soup
  // templates. Own daily cap (separate from analyze) so it can't starve analysis;
  // falls back to engine templates when disabled/unconfigured/over budget.
  llmQueryGenEnabled: "true",
  maxQueryGenLlmCallsPerDay: "30",
  // Lead-review passes (Phase 3): at lead conversion, LLM follow-ups verify
  // evidence independence (triangulation), enforce the export buyer/2-of-9 test,
  // and run a final reject/demote audit. Shared daily cap, excluded from the
  // analyze cap. Disable to fall back to rules-only banding + Hot-gates.
  llmLeadReviewEnabled: "true",
  maxLeadReviewLlmCallsPerDay: "120",
  // NB: human approval before Clay/Apollo enrichment is UNCONDITIONAL and has no
  // setting — a lead can never spend enrichment credit without an explicit
  // ENRICH_APPROVE decision (enforced in creditControl.checkEnrichmentPreconditions).
  defaultDomesticGeographies: PRIORITY_STATES.slice(0, 5).join(", "),
  defaultExportGeographies: PRIORITY_EXPORT_COUNTRIES.slice(0, 5).join(", "),
  defaultMinScoreThreshold: "50",
  // Agentic triage (copilot): kill-switch for the LLM that proposes queue
  // decisions. Off by default — every agent capability is opt-in. The agent only
  // ever recommends; a human confirms through the normal approval path.
  agentTriageEnabled: "false",
};

// ===========================================================================
// v3 — Multi-channel prospecting layer
// The Company model is evolved into the Account entity (the durable "account
// universe" record). These constants constrain the new account-layer string
// fields the same way the v2 enums do — SQLite has no native enums.
// ===========================================================================

// --------------------------------------------------- Account lifecycle stages
// An Account (company that may fit) moves through this lifecycle. A structurally
// suitable Account may sit at PROSPECT indefinitely with NO DiscoveredLead — a
// lead only exists once there is a demand signal. IMMEDIATE_HOT still requires
// current evidence + a plausible window (enforced by scoring.ts enforceHotGates).
export const ACCOUNT_LIFECYCLE_STAGES = [
  "UNIVERSE_RECORD",
  "TARGET_ACCOUNT",
  "RESEARCHING",
  "PROSPECT",
  "DEMAND_SIGNAL_DETECTED",
  "LEAD",
  "QUALIFIED",
  "IMMEDIATE_HOT",
  "NURTURE",
  "WATCHLIST",
  "REJECTED",
  "EXPORTED",
] as const;
export type AccountLifecycleStage = (typeof ACCOUNT_LIFECYCLE_STAGES)[number];

export const ACCOUNT_LIFECYCLE_LABELS: Record<AccountLifecycleStage, string> = {
  UNIVERSE_RECORD: "Universe Record",
  TARGET_ACCOUNT: "Target Account",
  RESEARCHING: "Researching",
  PROSPECT: "Prospect",
  DEMAND_SIGNAL_DETECTED: "Demand Signal Detected",
  LEAD: "Lead",
  QUALIFIED: "Qualified",
  IMMEDIATE_HOT: "Immediate Hot",
  NURTURE: "Nurture",
  WATCHLIST: "Watchlist",
  REJECTED: "Rejected",
  EXPORTED: "Exported to Command Center",
};

// Where an Account first entered the universe (provenance / origin channel).
export const ACCOUNT_SOURCE_TYPES = [
  "WEB_SEARCH", // Tavily discovery (the v2 path)
  "INDUSTRY_CODE",
  "DIRECTORY",
  "PUBLICATION",
  "FIELD",
  "EVENT",
  "COLLECTOR",
  "REFERRAL",
  "LOOKALIKE",
  "MANUAL",
] as const;
export type AccountSourceType = (typeof ACCOUNT_SOURCE_TYPES)[number];

export const ACCOUNT_SOURCE_TYPE_LABELS: Record<AccountSourceType, string> = {
  WEB_SEARCH: "Web Search (Tavily)",
  INDUSTRY_CODE: "Industry-Code Universe",
  DIRECTORY: "Directory Import",
  PUBLICATION: "Publication Monitor",
  FIELD: "Field / Canvassing",
  EVENT: "Trade Fair / Event",
  COLLECTOR: "Web Collector",
  REFERRAL: "Referral Network",
  LOOKALIKE: "Lookalike Model",
  MANUAL: "Manual Entry",
};

// ---------------------------------------------------- Industry classification
export const INDUSTRY_SYSTEMS = ["NIC2025", "NIC2008", "ISIC", "NAICS", "SIC"] as const;
export type IndustrySystem = (typeof INDUSTRY_SYSTEMS)[number];

export const INDUSTRY_SYSTEM_LABELS: Record<IndustrySystem, string> = {
  NIC2025: "NIC 2025 (India)",
  NIC2008: "NIC 2008 (India, legacy)",
  ISIC: "ISIC (International)",
  NAICS: "NAICS (North America)",
  SIC: "SIC (Legacy)",
};

export const INDUSTRY_CODE_STATUSES = ["ACTIVE", "LEGACY"] as const;
export type IndustryCodeStatus = (typeof INDUSTRY_CODE_STATUSES)[number];

// Directed crosswalk relation between two industry codes.
export const CROSSWALK_RELATION_TYPES = ["EXACT", "BROADER", "NARROWER", "RELATED"] as const;
export type CrosswalkRelationType = (typeof CROSSWALK_RELATION_TYPES)[number];

// demandClass on a ProductIndustryFit row — project (one-off) vs recurring demand.
export const DEMAND_CLASSES = ["PROJECT", "RECURRING", "BOTH"] as const;
export type DemandClass = (typeof DEMAND_CLASSES)[number];

// ----------------------------------------------------------- Campaign types
// The v3 campaign catalogue. The v2 Tavily campaigns are TAVILY_DISCOVERY.
export const CAMPAIGN_TYPES = [
  "TAVILY_DISCOVERY", // the existing v2 web-search campaigns
  "INDUSTRY_CODE_UNIVERSE",
  "LOOKALIKE_ACCOUNTS",
  "REGRESSION_PROPENSITY",
  "PUBLICATION_MONITORING",
  "SALES_NAVIGATOR_SEARCH",
  "DIRECTORY_IMPORT",
  "UPLEAD_IMPORT",
  "TRADE_FAIR_PRE_EVENT",
  "TRADE_FAIR_POST_EVENT",
  "SCRAPY_COLLECTOR",
  "PARSEHUB_IMPORT",
  "COMPETITOR_CHANNEL_MAPPING",
  "REFERRAL_NETWORK",
  "TRIGGER_MONITORING",
  "PROJECT_STAGE",
  "PRODUCT_SPECIFIC",
  "GEOGRAPHIC_CLUSTER",
] as const;
export type CampaignType = (typeof CAMPAIGN_TYPES)[number];

export const CAMPAIGN_TYPE_LABELS: Record<CampaignType, string> = {
  TAVILY_DISCOVERY: "Tavily Discovery",
  INDUSTRY_CODE_UNIVERSE: "Industry-Code Universe",
  LOOKALIKE_ACCOUNTS: "Lookalike Accounts",
  REGRESSION_PROPENSITY: "Regression / Propensity",
  PUBLICATION_MONITORING: "Publication Monitoring",
  SALES_NAVIGATOR_SEARCH: "Sales Navigator Search",
  DIRECTORY_IMPORT: "Directory Import",
  UPLEAD_IMPORT: "UpLead Import / Connector",
  TRADE_FAIR_PRE_EVENT: "Trade Fair Pre-Event",
  TRADE_FAIR_POST_EVENT: "Trade Fair Post-Event",
  SCRAPY_COLLECTOR: "Scrapy Collector",
  PARSEHUB_IMPORT: "ParseHub Import",
  COMPETITOR_CHANNEL_MAPPING: "Competitor Channel Mapping",
  REFERRAL_NETWORK: "Referral Network",
  TRIGGER_MONITORING: "Trigger Monitoring",
  PROJECT_STAGE: "Project Stage",
  PRODUCT_SPECIFIC: "Product-Specific",
  GEOGRAPHIC_CLUSTER: "Geographic Cluster",
};

// ------------------------------------------------------- Source governance
// Consent / permitted-use status for any ingested record (compliance layer).
export const CONSENT_STATUSES = ["PUBLIC", "CONSENTED", "LEGITIMATE_INTEREST", "UNKNOWN", "OPTED_OUT"] as const;
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

// --------------------------------------------------- Account relationships
// Edge types for the referral / network-expansion graph (Engine 9).
export const ACCOUNT_RELATIONSHIP_TYPES = [
  "WORKED_WITH",
  "SUPPLIED_TO",
  "CONTRACTOR_FOR",
  "CONSULTANT_FOR",
  "DISTRIBUTOR_OF",
  "DEALER_OF",
  "CUSTOMER_OF",
  "PARTNER_OF",
  "SUBSIDIARY",
  "BRANCH",
  "MEMBER_OF",
  "EXHIBITED_WITH",
  "ATTENDED_SAME_EVENT",
  "SAME_CLUSTER",
] as const;
export type AccountRelationshipType = (typeof ACCOUNT_RELATIONSHIP_TYPES)[number];

// Structural account-fit band (need-independent suitability). Distinct from the
// opportunity PriorityBand — a HIGH-fit account can still have no live need.
export function accountFitBand(fitScore: number): "HIGH_FIT" | "MEDIUM_FIT" | "LOW_FIT" | "POOR_FIT" {
  if (fitScore >= 70) return "HIGH_FIT";
  if (fitScore >= 50) return "MEDIUM_FIT";
  if (fitScore >= 30) return "LOW_FIT";
  return "POOR_FIT";
}

// ------------------------------------------------ Directory imports (Phase 3)
// Where a directory batch came from. LinkedIn Sales Navigator is import-only
// (manual CSV/paste — never automated scraping, per compliance rules).
export const DIRECTORY_SOURCES = [
  "LINKEDIN_SN",
  "UPLEAD",
  "APOLLO",
  "CLAY",
  "TRADE_DIRECTORY",
  "CHAMBER_OF_COMMERCE",
  "EXPORTER_DIRECTORY",
  "CONSTRUCTION_DIRECTORY",
  "INDUSTRIAL_CORP_DIRECTORY",
  "CSV",
  "MANUAL",
] as const;
export type DirectorySource = (typeof DIRECTORY_SOURCES)[number];

export const DIRECTORY_SOURCE_LABELS: Record<DirectorySource, string> = {
  LINKEDIN_SN: "LinkedIn Sales Navigator",
  UPLEAD: "UpLead",
  APOLLO: "Apollo",
  CLAY: "Clay",
  TRADE_DIRECTORY: "Trade Directory",
  CHAMBER_OF_COMMERCE: "Chamber of Commerce",
  EXPORTER_DIRECTORY: "Exporter/Importer Directory",
  CONSTRUCTION_DIRECTORY: "Construction Directory",
  INDUSTRIAL_CORP_DIRECTORY: "Industrial Dev. Corp Directory",
  CSV: "Generic CSV",
  MANUAL: "Manual Entry",
};

export const DIRECTORY_IMPORT_STATUSES = ["DRAFT", "IMPORTED", "PROMOTED", "FAILED"] as const;
export type DirectoryImportStatus = (typeof DIRECTORY_IMPORT_STATUSES)[number];

// A directory record's qualification state. Directory results are a prospect
// pool — they become Universe Records, never auto-enriched or auto-exported.
export const QUALIFICATION_STATUSES = ["UNREVIEWED", "PROMOTED", "DUPLICATE", "REJECTED"] as const;
export type QualificationStatus = (typeof QUALIFICATION_STATUSES)[number];

// ------------------------------------------------ Publication sources (Phase 3)
export const PUBLICATION_ACCESS_METHODS = ["RSS", "SEARCH", "SCRAPE", "MANUAL", "API"] as const;
export type PublicationAccessMethod = (typeof PUBLICATION_ACCESS_METHODS)[number];

export const PUBLICATION_SCRAPING_STATUSES = ["PERMITTED", "UNCERTAIN", "PROHIBITED"] as const;
export type PublicationScrapingStatus = (typeof PUBLICATION_SCRAPING_STATUSES)[number];

// ------------------------------------------------ Cold canvassing / field (Phase 4)
export const FIELD_CLUSTER_TYPES = [
  "INDUSTRIAL_AREA",
  "CONSTRUCTION_CLUSTER",
  "DEALER_MARKET",
  "PLUMBING_SANITARYWARE_MARKET",
  "WAREHOUSING_CLUSTER",
  "HOSPITAL_HOTEL_CLUSTER",
  "RESIDENTIAL_ZONE",
  "IRRIGATION_PUMP_MARKET",
  "TEA_REGION",
  "NURSERY_CLUSTER",
  "GREENHOUSE_CLUSTER",
  "BOREWELL_MARKET",
  "ROOFING_PEB_CLUSTER",
  "INDUSTRIAL_PARK",
  "PROJECT_SITE",
] as const;
export type FieldClusterType = (typeof FIELD_CLUSTER_TYPES)[number];

export const FIELD_CLUSTER_TYPE_LABELS: Record<FieldClusterType, string> = {
  INDUSTRIAL_AREA: "Industrial Area",
  CONSTRUCTION_CLUSTER: "Construction Cluster",
  DEALER_MARKET: "Dealer Market",
  PLUMBING_SANITARYWARE_MARKET: "Plumbing / Sanitaryware Market",
  WAREHOUSING_CLUSTER: "Warehousing Cluster",
  HOSPITAL_HOTEL_CLUSTER: "Hospital / Hotel Cluster",
  RESIDENTIAL_ZONE: "New Residential Zone",
  IRRIGATION_PUMP_MARKET: "Irrigation / Pump Market",
  TEA_REGION: "Tea-Growing Region",
  NURSERY_CLUSTER: "Nursery Cluster",
  GREENHOUSE_CLUSTER: "Greenhouse Cluster",
  BOREWELL_MARKET: "Borewell Market",
  ROOFING_PEB_CLUSTER: "Roofing / PEB Cluster",
  INDUSTRIAL_PARK: "Industrial Park",
  PROJECT_SITE: "Project Site",
};

export const FIELD_CAMPAIGN_STATUSES = ["PLANNED", "ACTIVE", "COMPLETED", "ARCHIVED"] as const;
export type FieldCampaignStatus = (typeof FIELD_CAMPAIGN_STATUSES)[number];

export const FIELD_VISIT_OUTCOMES = [
  "PLANNED",
  "SITE_ACTIVE",
  "REQUIREMENT_CONFIRMED",
  "RIGHT_PERSON_IDENTIFIED",
  "CATALOGUE_SHARED",
  "SAMPLE_REQUESTED",
  "RATE_REQUESTED",
  "QUOTATION_REQUESTED",
  "DEALER_INTEREST",
  "NO_CURRENT_REQUIREMENT",
  "FUTURE_REQUIREMENT",
  "WRONG_LOCATION",
  "CLOSED_NOT_FOUND",
  "NOT_RELEVANT",
] as const;
export type FieldVisitOutcome = (typeof FIELD_VISIT_OUTCOMES)[number];

export const FIELD_VISIT_OUTCOME_LABELS: Record<FieldVisitOutcome, string> = {
  PLANNED: "Planned",
  SITE_ACTIVE: "Site exists & active",
  REQUIREMENT_CONFIRMED: "Requirement confirmed",
  RIGHT_PERSON_IDENTIFIED: "Right person identified",
  CATALOGUE_SHARED: "Catalogue shared",
  SAMPLE_REQUESTED: "Sample requested",
  RATE_REQUESTED: "Rate requested",
  QUOTATION_REQUESTED: "Quotation requested",
  DEALER_INTEREST: "Dealer interest",
  NO_CURRENT_REQUIREMENT: "No current requirement",
  FUTURE_REQUIREMENT: "Future requirement",
  WRONG_LOCATION: "Wrong location",
  CLOSED_NOT_FOUND: "Closed / not found",
  NOT_RELEVANT: "Not relevant",
};

// ------------------------------------------------ Trade fairs / events (Phase 4)
export const EVENT_PHASES = ["PRE", "POST"] as const;
export type EventPhase = (typeof EVENT_PHASES)[number];

// Only lawful, consented lead sources — no non-consented visitor databases.
export const EVENT_LEAD_SOURCES = [
  "EXHIBITOR",
  "SPONSOR",
  "SPEAKER",
  "PARTNER",
  "HOSTED_BUYER",
  "VISITOR_OPTIN",
  "CARD_SCAN",
  "BOOTH_ENQUIRY",
  "MEETING_BOOKING",
  "WEBINAR_ATTENDEE",
  "ASSOCIATION_EVENT",
] as const;
export type EventLeadSource = (typeof EVENT_LEAD_SOURCES)[number];

export const EVENT_LEAD_SOURCE_LABELS: Record<EventLeadSource, string> = {
  EXHIBITOR: "Exhibitor list",
  SPONSOR: "Sponsor list",
  SPEAKER: "Speaker list",
  PARTNER: "Conference partner",
  HOSTED_BUYER: "Hosted-buyer programme",
  VISITOR_OPTIN: "Opt-in visitor",
  CARD_SCAN: "Business-card scan",
  BOOTH_ENQUIRY: "Booth enquiry",
  MEETING_BOOKING: "Meeting booking",
  WEBINAR_ATTENDEE: "Webinar attendee",
  ASSOCIATION_EVENT: "Association event",
};

// ------------------------------------------------ Web collectors (Phase 5)
export const COLLECTOR_TYPES = ["TAVILY", "FIRECRAWL", "SCRAPY", "PARSEHUB", "RSS", "CSV_API", "MANUAL", "DEALER_LOCATOR"] as const;
export type CollectorType = (typeof COLLECTOR_TYPES)[number];

export const COLLECTOR_TYPE_LABELS: Record<CollectorType, string> = {
  TAVILY: "Tavily discovery",
  FIRECRAWL: "Firecrawl extract",
  SCRAPY: "Scrapy spider",
  PARSEHUB: "ParseHub job",
  RSS: "RSS feed",
  CSV_API: "CSV / API import",
  DEALER_LOCATOR: "Competitor dealer locator",
  MANUAL: "Manual submission",
};

export const ROBOTS_STATUSES = ["ALLOWED", "DISALLOWED", "UNKNOWN"] as const;
export type RobotsStatus = (typeof ROBOTS_STATUSES)[number];

export const COLLECTOR_RUN_STATUSES = ["RUNNING", "COMPLETED", "FAILED", "BLOCKED"] as const;
export type CollectorRunStatus = (typeof COLLECTOR_RUN_STATUSES)[number];

export const COLLECTOR_RECORD_STATUSES = ["NEW", "PROMOTED_ACCOUNT", "PROMOTED_SIGNAL", "DUPLICATE", "REJECTED"] as const;
export type CollectorRecordStatus = (typeof COLLECTOR_RECORD_STATUSES)[number];

// ------------------------------------------------ Competitor mapping (Phase 6)
// Competing pipe/fitting/tank/agri brands Ori-Plast displaces or complements.
// Used to detect what an account already carries and frame a switch/complement
// pitch. Not exhaustive — extend as the market map grows.
export const COMPETITOR_BRANDS = [
  "Astral", "Supreme", "Finolex", "Prince", "Ashirvad", "Ori-Plast", "Kisan",
  "Jain", "Ajay", "Dutron", "Captain", "Vectus", "Sudhakar", "Skipper",
  "Sintex", "Plasto", "Sheetal", "Penguin", "Nayara", "Apollo", "Utkarsh",
  "Kimplas", "Reliance", "Texmo", "Kirloskar", "Crompton", "Lubi", "Sameer",
] as const;

// Relationship strength buckets for the referral graph.
export const RELATIONSHIP_STRENGTHS = ["HIGH", "MEDIUM", "LOW"] as const;
export type RelationshipStrength = (typeof RELATIONSHIP_STRENGTHS)[number];

// ===========================================================================
// v3 — Autonomous discovery (scheduler)
// A campaign with a recurrence runs itself on an interval via /api/cron/tick.
// null recurrence = one-off (manual "Run now" only). Only discovery (Tavily)
// is automated; every downstream credit-spend stays human-gated.
// ===========================================================================
export const RECURRENCE_VALUES = ["WEEKLY", "MONTHLY"] as const;
export type Recurrence = (typeof RECURRENCE_VALUES)[number];

// Interval length per recurrence, in days (MONTHLY ≈ one month).
export const RECURRENCE_INTERVAL_DAYS: Record<Recurrence, number> = {
  WEEKLY: 7,
  MONTHLY: 30,
};

export const RECURRENCE_LABELS: Record<string, string> = {
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
};

// ===========================================================================
// v3 — Agentic triage (copilot)
// An LLM proposes the decision a human makes in each review queue. It writes an
// advisory AgentRecommendation only — nothing mutates until a human confirms,
// which routes through the existing decision endpoints (and their gates/audit).
// The agent NEVER spends Clay/Apollo credit; enrichment stays human-approved.
// ===========================================================================
export const AGENT_QUEUES = ["SOURCE_REVIEW", "DUPLICATE", "ENRICHMENT", "CONTACT", "LEAD_DECISION"] as const;
export type AgentQueue = (typeof AGENT_QUEUES)[number];

export const AGENT_ACTIONS = [
  "EXTRACT", "CONVERT", "REJECT", "WATCHLIST", // source review
  "MERGE", "DISMISS", // duplicate review
  "ENRICH_CLAY", "ENRICH_APOLLO", "SKIP_ENRICH", // enrichment (recommendation only)
  "KEEP", // contact review (REJECT reused)
  "APPROVE", "QUALIFY", // lead decision (REJECT / WATCHLIST reused)
] as const;
export type AgentAction = (typeof AGENT_ACTIONS)[number];

export const AGENT_REC_STATUSES = ["PENDING", "ACCEPTED", "OVERRIDDEN", "EXPIRED"] as const;
export type AgentRecStatus = (typeof AGENT_REC_STATUSES)[number];

// Which actions are legal for each queue (validation + schema enum scope).
export const AGENT_QUEUE_ACTIONS: Record<AgentQueue, readonly AgentAction[]> = {
  SOURCE_REVIEW: ["EXTRACT", "CONVERT", "REJECT", "WATCHLIST"],
  DUPLICATE: ["MERGE", "DISMISS"],
  ENRICHMENT: ["ENRICH_CLAY", "ENRICH_APOLLO", "SKIP_ENRICH"],
  CONTACT: ["KEEP", "REJECT"],
  LEAD_DECISION: ["APPROVE", "REJECT", "WATCHLIST", "QUALIFY"],
};

export const AGENT_ACTION_LABELS: Record<AgentAction, string> = {
  EXTRACT: "Extract (Firecrawl)",
  CONVERT: "Approve → Lead",
  REJECT: "Reject",
  WATCHLIST: "Watchlist",
  MERGE: "Merge duplicate",
  DISMISS: "Not a duplicate",
  ENRICH_CLAY: "Enrich with Clay",
  ENRICH_APOLLO: "Enrich with Apollo",
  SKIP_ENRICH: "Skip enrichment",
  KEEP: "Keep contact",
  APPROVE: "Approve for outreach",
  QUALIFY: "Qualify",
};

export const AGENT_QUEUE_LABELS: Record<AgentQueue, string> = {
  SOURCE_REVIEW: "Source Review",
  DUPLICATE: "Duplicate Review",
  ENRICHMENT: "Enrichment Approval",
  CONTACT: "Contact Review",
  LEAD_DECISION: "Lead Decision",
};

export const ACCOUNT_RELATIONSHIP_TYPE_LABELS: Record<string, string> = {
  WORKED_WITH: "Worked with",
  SUPPLIED_TO: "Supplied to",
  CONTRACTOR_FOR: "Contractor for",
  CONSULTANT_FOR: "Consultant for",
  DISTRIBUTOR_OF: "Distributor of",
  DEALER_OF: "Dealer of",
  CUSTOMER_OF: "Customer of",
  PARTNER_OF: "Partner of",
  SUBSIDIARY: "Subsidiary",
  BRANCH: "Branch",
  MEMBER_OF: "Member of",
  EXHIBITED_WITH: "Exhibited with",
  ATTENDED_SAME_EVENT: "Same event",
  SAME_CLUSTER: "Same cluster",
};
