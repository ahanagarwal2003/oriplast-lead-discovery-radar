// Signal packs — the engine-specific domain knowledge that discovery, filtering
// and verification all read from.
//
// v2 gave every engine the same handful of demand keywords and a one-paragraph
// briefing, so nine engines searched nine slightly different ways for the same
// generic thing. A pack states what the product actually is, what a real buying
// signal for it looks like, what must never be mistaken for one, and what
// evidence a Tier-A claim requires. The prompt is explicit that one generic
// prompt must not be copied across all engines.

import type { LeadEngineType, SourceRole } from "./constants";

export interface SignalPack {
  engine: LeadEngineType;

  /** What the product is called, including trade and tender vocabulary. */
  productAliases: string[];
  /** Names used outside India — export search misses buyers without these. */
  internationalTerms: string[];
  applications: string[];
  /** Standards, classes and pressure ratings that appear in a real BOQ. */
  standards: string[];

  buyerPersonas: string[];
  targetSectors: string[];

  /** Phrases that indicate someone is buying NOW, not merely in the market. */
  highIntentPhrases: string[];
  /** Phrases that locate the opportunity in its procurement lifecycle. */
  stagePhrases: string[];
  /** Suppress catalogues, jobs, training, old PDFs and educational content. */
  negativeTerms: string[];
  /** Language identifying a manufacturer/competitor rather than a buyer. */
  competitorTerms: string[];

  /**
   * How long a signal stays meaningful for THIS engine.
   *
   * The audit is explicit that engines must not share freshness assumptions,
   * and a single 365-day rule applied to all fourteen was exactly that: a
   * six-month-old import shipment is stale intent, while a six-month-old tender
   * with an open deadline is a live opportunity. `staleAfterDays` is the age at
   * which the newest supporting signal stops counting as current — it is not
   * the deadline test, which is separate and absolute.
   */
  freshnessWindow: { staleAfterDays: number; note: string };

  geographyRules: { priority: string[]; excluded: string[]; note: string };
  /** Typical deal size, to sanity-check an opportunity estimate. */
  typicalValue: { band: string; note: string };

  /** Source roles that can carry a Tier-A claim for THIS engine. */
  validSourceRoles: SourceRole[];
  /**
   * Hosts that publish THIS engine's opportunities authoritatively — the
   * ministry, mission, authority or PSU that actually issues the work.
   *
   * Two jobs. It aims Stage-B official-source recovery at the right hosts
   * instead of hoping a generic search surfaces one; and it recognises official
   * bodies the generic `.gov.` pattern misses, which is how a PSU project owner
   * like `aai.aero` or `bsnl.co.in` was being graded an unknown Tier-4 source.
   *
   * Registrable domains only, every one verified to resolve. A wrong domain
   * here would promote an unrelated page to Tier 1, so guesses are worse than
   * omissions — several plausible candidates were dropped for not resolving.
   */
  officialDomains: string[];
  /** What must be true before a lead from this engine can be Tier A. */
  evidenceRequirements: string[];

  /** Stage-B follow-up searches, run per candidate. {entity} is substituted. */
  verificationQueries: string[];
  contactPersonas: string[];
  /** The shortest realistic paths to revenue, best first. */
  salesPlaybook: string[];
}

// Shared vocabulary. Repeating these per pack would guarantee they drift.
// Exported because prequalification must be able to tell these apart from an
// engine's own negatives: these work as query exclusions but match navigation
// chrome when applied to page content.
export const GENERIC_NEGATIVES = [
  "job", "vacancy", "recruitment", "salary", "internship", "course", "training",
  "wikipedia", "definition", "what is", "how to", "tutorial", "price list",
  "buy online", "for sale", "wholesale price", "b2b marketplace",
];

const GENERIC_COMPETITORS = [
  "we manufacture", "our manufacturing facility", "manufacturer & exporter",
  "leading manufacturer", "pipe manufacturing company", "our factory produces",
];

const INDIAN_COMPETITOR_BRANDS = [
  "supreme", "astral", "finolex", "prince", "ashirvad", "captain", "kisan",
  "jain irrigation", "dutron", "ori-plast",
];

const TENDER_STAGE_PHRASES = [
  "notice inviting tender", "NIT", "bid submission", "pre-bid meeting", "corrigendum",
  "technical bid", "financial bid", "EMD", "earnest money", "approved make",
  "letter of award", "work order", "LOA issued",
];

export const SIGNAL_PACKS: Record<LeadEngineType, SignalPack> = {
  PVCO: {
    engine: "PVCO",
    productAliases: ["PVC-O", "PVCO", "O-PVC", "oriented PVC", "molecularly oriented PVC", "bi-axially oriented PVC"],
    internationalTerms: ["PVC-O pipe", "Molecor", "TOM pipe", "oriented PVC pressure pipe"],
    applications: [
      "bulk water transmission", "raw water rising main", "clear water rising main",
      "pumping main", "irrigation modernisation", "smart city water", "WTP inlet/outlet",
      "distribution network", "pipeline replacement",
    ],
    standards: ["ISO 16422", "IS 16647", "PN 12.5", "PN 16", "PN 20", "DN 110-630", "AWWA C909"],
    buyerPersonas: ["PHE/PHED engineer", "water board executive engineer", "irrigation department", "water EPC contractor", "design consultant"],
    targetSectors: ["municipal water supply", "rural water supply", "irrigation", "industrial water", "smart cities"],
    highIntentPhrases: [
      "notice inviting tender water supply", "supply of PVC-O pipes", "pumping main tender",
      "rising main procurement", "approved make PVC-O", "material substitution approval",
      "DPR approved water supply", "BOQ pressure pipe", "AMRUT 2.0 package", "Jal Jeevan Mission package",
    ],
    stagePhrases: [...TENDER_STAGE_PHRASES, "DPR sanctioned", "administrative approval", "consultant appointed", "EPC awarded"],
    negativeTerms: [...GENERIC_NEGATIVES, "presentation", "seminar", "webinar", "case study", "brochure", "market report"],
    competitorTerms: [...GENERIC_COMPETITORS, "molecor", "PVC-O manufacturer"],
    freshnessWindow: { staleAfterDays: 270, note: "A pressure-pipe package runs for months between DPR and award; what dates it is the deadline, not the publication." },
    geographyRules: {
      priority: ["Odisha", "West Bengal", "Bihar", "Jharkhand", "Uttar Pradesh", "Madhya Pradesh", "Rajasthan", "Andhra Pradesh", "Telangana"],
      excluded: [],
      note: "Large-diameter pressure pipe is freight-sensitive; prioritise states within economic road distance of the plant.",
    },
    typicalValue: { band: "HIGH", note: "Pipeline packages usually run to crores; a sub-lakh value suggests a small repair order, not a main." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS"],
    officialDomains: [
      "wapcos.co.in",
      "jaljeevanmission.gov.in",
      "jjm.gov.in",
      "jalshakti-ddws.gov.in",
      "amrut.mohua.gov.in",
      "nwda.gov.in",
      "wbphed.gov.in",
      "phed.rajasthan.gov.in",
    ],
    evidenceRequirements: [
      "An official NIT, BOQ or DPR naming pressure pipe, with diameter or pressure class.",
      "A future bid deadline or a verified extension.",
      "A named authority, EPC or consultant to approach.",
      "Where the spec names a competing material (DI/HDPE), the specification stage must still be influenceable.",
    ],
    verificationQueries: [
      "{entity} notice inviting tender water supply pipe BOQ",
      "{entity} approved make list pressure pipe",
      "{entity} DPR water supply scheme consultant",
      "{entity} EPC contractor awarded water pipeline",
    ],
    contactPersonas: ["Executive Engineer", "Superintending Engineer", "Procurement Head", "Design Consultant"],
    salesPlaybook: [
      "Direct bid where Ori-Plast meets the approved-make and turnover criteria.",
      "Approved-vendor registration ahead of the next package when this one is closed.",
      "Supply through the successful bidder once the LOA is public.",
      "Specification conversion via the consultant at pre-BOQ/design stage — the highest-leverage play for PVC-O.",
    ],
  },

  SIPHONIC_DRAINAGE: {
    engine: "SIPHONIC_DRAINAGE",
    productAliases: ["siphonic roof drainage", "siphonic rainwater system", "UV drainage", "syphonic drainage", "HDPE downpipe"],
    internationalTerms: ["siphonic roof drainage", "UV system", "Geberit Pluvia", "Fullflow", "vacuum roof drainage"],
    applications: ["warehouse roof", "logistics park", "PEB shed", "data centre", "mall", "airport terminal", "stadium", "factory shed", "hangar"],
    standards: ["EN 12056-3", "BS 8490", "ASPE 45", "IS 15797"],
    buyerPersonas: ["MEP consultant", "drainage consultant", "roofing contractor", "PEB manufacturer", "warehouse developer", "plumbing contractor"],
    targetSectors: ["logistics and warehousing", "industrial", "data centres", "retail", "aviation", "sports infrastructure"],
    highIntentPhrases: [
      "roof drainage package tender", "rainwater disposal system design", "siphonic system specification",
      "MEP package tender warehouse", "roofing package awarded", "drainage consultant appointed",
      "roof waterlogging retrofit", "lakh sq ft warehouse construction",
    ],
    stagePhrases: ["design stage", "specification stage", "roofing underway", "envelope package", "MEP tendering", "structure complete"],
    negativeTerms: [...GENERIC_NEGATIVES, "gutter cleaning", "residential downpipe", "home improvement", "roof repair service"],
    competitorTerms: [...GENERIC_COMPETITORS, "geberit", "fullflow", "capcon", "siphonic system manufacturer"],
    freshnessWindow: { staleAfterDays: 300, note: "Roof drainage is specified long before it is bought; a design-stage signal stays live through the build." },
    geographyRules: {
      priority: ["West Bengal", "Odisha", "Assam", "Maharashtra", "Gujarat", "Tamil Nadu", "Karnataka"],
      excluded: [],
      note: "Value concentrates where large roof area meets high rainfall; low-rainfall zones rarely justify siphonic over gravity.",
    },
    typicalValue: { band: "MEDIUM", note: "Scales with roof area. Below roughly 5,000 sqm the economics usually favour a gravity system." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS"],
    officialDomains: [
      "aai.aero",
      "cpwd.gov.in",
    ],
    evidenceRequirements: [
      "A specific project with a stated or inferable roof area, not merely a large building.",
      "Roof or drainage relevance — a roofing/MEP/envelope package, not just 'construction underway'.",
      "A stage where the system can still be specified: design, specification or pre-MEP-tender.",
      "A route to the specifier — MEP/drainage consultant, PEB erector or roofing contractor.",
    ],
    verificationQueries: [
      "{entity} MEP consultant appointed drainage",
      "{entity} roofing package contractor awarded",
      "{entity} warehouse roof area sq ft specification",
      "{entity} rainwater drainage system tender",
    ],
    contactPersonas: ["MEP Consultant", "Project Manager", "Roofing Contractor", "Procurement Manager"],
    salesPlaybook: [
      "Technical presentation to the drainage/MEP consultant to get siphonic written into the spec.",
      "Approach the PEB erector or roofing contractor holding the envelope package.",
      "Design-assist offer to the developer: free hydraulic calculation for the roof layout.",
      "Retrofit pitch where an existing roof floods — the fastest cycle of the four.",
    ],
  },

  EXPORT_BUYER: {
    engine: "EXPORT_BUYER",
    productAliases: ["PVC pipes", "CPVC pipes", "uPVC fittings", "HDPE pipes", "SWR", "solvent cement", "water tank", "suction hose"],
    internationalTerms: ["PPR pipe", "plumbing materials", "sanitary ware", "building materials importer", "pipe fittings distributor", "waterworks supplies"],
    applications: ["plumbing", "drainage", "water supply", "irrigation", "borewell", "housing projects"],
    standards: ["ISO 15877", "ISO 4422", "ASTM D2846", "BS 3505", "SASO", "ESMA", "KEBS", "SONCAP", "BSTI"],
    buyerPersonas: ["importer", "distributor", "wholesaler", "project supplier", "private-label buyer", "MEP contractor"],
    targetSectors: ["building materials trade", "plumbing wholesale", "construction contracting", "government housing"],
    highIntentPhrases: [
      "import shipment pipe fittings", "seeking supplier CPVC", "distributor wanted",
      "new warehouse opening", "tender housing project pipes", "private label manufacturer wanted",
      "OEM supplier required", "expanding product range plumbing",
    ],
    stagePhrases: ["shipment recorded", "container arrived", "supplier evaluation", "sample requested", "LC opened"],
    negativeTerms: [...GENERIC_NEGATIVES, "alibaba", "made-in-china", "trade fair listing", "company directory"],
    competitorTerms: [...GENERIC_COMPETITORS, "local pipe manufacturer", "our production plant", "we produce pipes"],
    freshnessWindow: { staleAfterDays: 180, note: "Import intent decays fast — shipment recency and frequency are the signal, and a half-year-old manifest says little about now." },
    geographyRules: {
      priority: [
        "Bangladesh", "Nepal", "Bhutan", "Sri Lanka", "UAE", "Saudi Arabia", "Oman", "Qatar", "Bahrain", "Kuwait",
        "Kenya", "Tanzania", "Ghana", "Nigeria", "Uganda", "Ethiopia", "Rwanda", "Mozambique", "Maldives", "Mauritius",
      ],
      excluded: ["China", "Vietnam", "Thailand"],
      note: "Excluded markets are net exporters of the same categories; they compete rather than buy.",
    },
    typicalValue: { band: "MEDIUM", note: "Judge by container volume and reorder frequency, not by a one-off shipment." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS", "AGGREGATOR"],
    officialDomains: [],
    evidenceRequirements: [
      "A DATED import or shipment record, or an explicit sourcing request. An undated trade-data profile is not a trigger.",
      "The buyer's status distinguished: confirmed recent importer / historic importer / distributor with unverified imports / stockist / project supplier.",
      "Product overlap with an Ori-Plast category, not just 'building materials'.",
      "A procurement contact or a named import/purchase role.",
    ],
    verificationQueries: [
      "{entity} import shipment records pipes fittings",
      "{entity} official website contact procurement",
      "{entity} distributor brands carried plumbing",
      "{entity} tender project supply pipes",
    ],
    contactPersonas: ["Import Manager", "Purchase Manager", "Managing Director", "Category Head"],
    salesPlaybook: [
      "Private-label / OEM trial order where the buyer already imports the category.",
      "Distributor appointment for a market with a supply gap.",
      "Project supply through a named housing or infrastructure contract.",
      "Sample shipment plus certification pack where a local standard gates entry.",
    ],
  },

  DOMESTIC_PROJECT: {
    engine: "DOMESTIC_PROJECT",
    productAliases: ["CPVC pipes", "uPVC pipes", "SWR drainage", "HDPE pipes", "water tank", "PTMT fittings"],
    internationalTerms: [],
    applications: ["plumbing", "drainage", "water supply", "firefighting riser", "sewerage", "rainwater"],
    standards: ["IS 15778", "IS 13592", "IS 4985", "IS 12818", "NBC 2016"],
    buyerPersonas: ["developer", "main contractor", "MEP contractor", "plumbing contractor", "project procurement manager", "MEP consultant"],
    targetSectors: ["residential township", "commercial", "hospital", "hotel", "industrial plant", "warehouse", "campus", "data centre"],
    highIntentPhrases: [
      "MEP package tender", "plumbing package awarded", "procurement plumbing materials",
      "contractor appointed project", "construction underway", "capacity expansion approved",
    ],
    stagePhrases: ["foundation complete", "superstructure", "finishing stage", "MEP tendering", "handover", "commissioning"],
    negativeTerms: [...GENERIC_NEGATIVES, "property listing", "flats for sale", "real estate investment", "home loan"],
    competitorTerms: GENERIC_COMPETITORS,
    freshnessWindow: { staleAfterDays: 365, note: "A project award leaves material procurement open for a year or more." },
    geographyRules: {
      priority: ["West Bengal", "Odisha", "Assam", "Jharkhand", "Bihar", "Chhattisgarh"],
      excluded: [],
      note: "Project supply is service-intensive; prioritise states where a sales engineer can attend site.",
    },
    typicalValue: { band: "MEDIUM", note: "Only the plumbing/drainage package is addressable — never the total project value." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS"],
    officialDomains: [
      "wapcos.co.in",
      "cpwd.gov.in",
      "nhai.gov.in",
      "mohua.gov.in",
    ],
    evidenceRequirements: [
      "A specific named project with an owner or developer.",
      "Plumbing/drainage scope identified separately from total project value.",
      "A stage where the package has not yet been placed.",
      "A route: the developer, the main contractor, the MEP contractor or the consultant.",
    ],
    verificationQueries: [
      "{entity} MEP contractor appointed plumbing package",
      "{entity} project procurement tender materials",
      "{entity} construction progress stage {year}",
      "{entity} consultant architect appointed",
    ],
    contactPersonas: ["Procurement Manager", "Project Manager", "MEP Engineer", "Purchase Head"],
    salesPlaybook: [
      "Quote the MEP/plumbing contractor once the package is awarded.",
      "Get specified with the consultant before the BOQ is frozen.",
      "Approach the developer's procurement cell for a multi-project rate contract.",
      "Appoint or route through the local dealer already serving the site.",
    ],
  },

  RECURRING_ACCOUNT: {
    engine: "RECURRING_ACCOUNT",
    productAliases: ["PVC pipes", "CPVC pipes", "SWR", "HDPE", "borewell casing", "solvent cement", "tanks"],
    internationalTerms: [],
    applications: ["plumbing trade", "irrigation trade", "borewell", "building materials retail", "facility maintenance"],
    standards: ["IS 15778", "IS 4985", "IS 12818"],
    buyerPersonas: ["dealer", "distributor", "stockist", "wholesaler", "plumbing contractor", "facility manager"],
    targetSectors: ["building material trade", "plumbing trade", "irrigation trade", "facility management"],
    highIntentPhrases: [
      "dealership enquiry", "distributor wanted", "new branch opened", "expanding product range",
      "supplier change", "annual maintenance contract awarded", "stock shortage",
    ],
    stagePhrases: ["new showroom", "warehouse opened", "appointed distributor", "hiring purchase manager"],
    negativeTerms: [...GENERIC_NEGATIVES, "franchise investment", "business opportunity blog"],
    competitorTerms: GENERIC_COMPETITORS,
    freshnessWindow: { staleAfterDays: 540, note: "A distributor listed 18 months ago is almost certainly still a distributor; what ages is the trigger, not the account." },
    geographyRules: {
      priority: ["West Bengal", "Assam", "Odisha", "Bihar", "Jharkhand", "Tripura", "Meghalaya"],
      excluded: [],
      note: "Channel appointment needs a servicing depot within reach; the Northeast is under-served and strategically open.",
    },
    typicalValue: { band: "MEDIUM", note: "Judge on monthly offtake potential and repeat rate, not on a single order." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS", "DIRECTORY"],
    officialDomains: [],
    evidenceRequirements: [
      "A CHANGE, not merely existence: new branch, new category, supplier search, or a won contract.",
      "Evidence the account moves relevant volume — brands carried, project list or depot footprint.",
      "A named owner or purchase contact.",
      "A product catalogue alone proves account fit only, never current intent.",
    ],
    verificationQueries: [
      "{entity} new branch warehouse opened {year}",
      "{entity} brands distributor dealership pipes",
      "{entity} contract awarded plumbing project",
      "{entity} owner proprietor contact",
    ],
    contactPersonas: ["Proprietor", "Managing Director", "Purchase Manager", "Branch Head"],
    salesPlaybook: [
      "Dealer/distributor appointment where the territory is open.",
      "Brand-conversion pitch where a competitor's brand is carried and margins are thin.",
      "Rate contract for a contractor with a visible project pipeline.",
      "Trial consignment against a named upcoming project.",
    ],
  },

  TANKS: {
    engine: "TANKS",
    productAliases: ["water storage tank", "overhead tank", "underground tank", "loft tank", "sintex-type tank", "roto-moulded tank"],
    internationalTerms: ["water storage tank", "PE water tank"],
    applications: ["building water storage", "firefighting reserve", "industrial process water", "rural water scheme", "farm storage"],
    standards: ["IS 12701", "IS 12818"],
    buyerPersonas: ["developer", "plumbing contractor", "facility manager", "tank dealer", "institution procurement"],
    targetSectors: ["residential", "hospital", "hostel", "school", "factory", "housing society", "rural water"],
    highIntentPhrases: [
      "water storage tank procurement", "tank replacement tender", "handover commissioning water storage",
      "hostel block water tank", "society tank replacement",
    ],
    stagePhrases: ["commissioning", "occupancy", "handover", "finishing stage", "plumbing installation"],
    negativeTerms: [...GENERIC_NEGATIVES, "aquarium", "septic tank cleaning", "fuel tank", "water tanker service"],
    competitorTerms: [...GENERIC_COMPETITORS, "sintex", "vectus", "plasto"],
    freshnessWindow: { staleAfterDays: 300, note: "Tank procurement trails the civil work it sits on top of." },
    geographyRules: {
      priority: ["Odisha", "West Bengal", "Assam", "Bihar", "Jharkhand"],
      excluded: [],
      note: "Tanks are bulky and low-value-density; freight economics limit the serviceable radius sharply.",
    },
    typicalValue: { band: "LOW", note: "Individual orders are small; the value is in institutional volume or dealer offtake." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS", "DIRECTORY"],
    officialDomains: [
      "wapcos.co.in",
      "jaljeevanmission.gov.in",
      "amrut.mohua.gov.in",
    ],
    evidenceRequirements: [
      "A building at commissioning/occupancy stage, or a stated replacement requirement.",
      "Capacity or unit count, so the order size is real rather than assumed.",
      "A procurement or plumbing-contractor route.",
    ],
    verificationQueries: [
      "{entity} water storage tank requirement capacity",
      "{entity} building handover occupancy {year}",
      "{entity} plumbing contractor appointed",
    ],
    contactPersonas: ["Purchase Manager", "Facility Manager", "Plumbing Contractor", "Society Secretary"],
    salesPlaybook: [
      "Quote the plumbing contractor at commissioning stage, when tanks are actually bought.",
      "Institutional rate contract for a campus or hospital group.",
      "Dealer appointment where tank brands are already stocked.",
      "Replacement pitch to societies with visibly ageing tanks.",
    ],
  },

  SUCTION_HOSE: {
    engine: "SUCTION_HOSE",
    productAliases: ["suction hose", "delivery hose", "PVC suction hose", "spiral hose", "layflat hose", "garden hose"],
    internationalTerms: ["PVC suction hose", "layflat discharge hose", "agricultural hose"],
    applications: ["pump suction", "dewatering", "irrigation", "aquaculture", "tank cleaning", "quarry dewatering"],
    standards: ["IS 7654", "IS 12585"],
    buyerPersonas: ["pump dealer", "irrigation dealer", "pump OEM", "dewatering contractor", "aquaculture farm", "equipment rental"],
    targetSectors: ["agriculture", "pumps and motors", "mining and quarrying", "fisheries", "construction dewatering", "municipal"],
    highIntentPhrases: [
      "pump dealership opened", "dewatering contract awarded", "hose procurement tender",
      "aquaculture farm expansion", "irrigation scheme pumps supplied", "pump rental fleet",
    ],
    stagePhrases: ["dealership appointed", "contract awarded", "season starting", "fleet expansion"],
    negativeTerms: [...GENERIC_NEGATIVES, "vacuum cleaner hose", "fire hose reel", "medical suction", "car wash"],
    competitorTerms: GENERIC_COMPETITORS,
    freshnessWindow: { staleAfterDays: 365, note: "Hose is a repeat consumable; a buyer from last year is still a buyer." },
    geographyRules: {
      priority: ["Assam", "Bihar", "West Bengal", "Odisha", "Uttar Pradesh", "Andhra Pradesh"],
      excluded: [],
      note: "Demand tracks irrigation intensity and pump density; it is strongly seasonal.",
    },
    typicalValue: { band: "LOW", note: "Low unit value; qualify on monthly coil volume and repeat purchase, not a single order." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS", "DIRECTORY"],
    officialDomains: [],
    evidenceRequirements: [
      "A recurring consumption pattern or a specific contract, not just 'sells pumps'.",
      "Sizes and monthly volume indicated.",
      "An owner or purchase contact.",
    ],
    verificationQueries: [
      "{entity} pump dealer hose brands stocked",
      "{entity} dewatering contract awarded {year}",
      "{entity} aquaculture irrigation expansion",
    ],
    contactPersonas: ["Proprietor", "Purchase Manager", "Operations Head"],
    salesPlaybook: [
      "Stock-and-sell appointment with a pump or irrigation dealer.",
      "OEM supply into a pump manufacturer's packaged offering.",
      "Direct supply to a dewatering or aquaculture operator with a live contract.",
      "Seasonal pre-stocking offer ahead of the irrigation cycle.",
    ],
  },

  HYDROPONICS: {
    engine: "HYDROPONICS",
    productAliases: ["NFT channel", "hydroponic growing channel", "gully", "grow pipe", "PVC hydroponic channel"],
    internationalTerms: ["NFT gully", "hydroponic channel", "growing gutter"],
    applications: ["NFT systems", "DWC", "vertical farming", "polyhouse", "greenhouse", "nursery"],
    standards: ["food-grade PVC", "IS 4985"],
    buyerPersonas: ["hydroponic farm owner", "greenhouse integrator", "protected-cultivation contractor", "agri-tech company", "agricultural university"],
    targetSectors: ["commercial hydroponics", "protected cultivation", "agri-tech", "institutional research"],
    highIntentPhrases: [
      "hydroponic farm setup", "polyhouse project subsidy approved", "NFT system installation",
      "greenhouse expansion funding", "turnkey hydroponic contract",
    ],
    stagePhrases: ["subsidy sanctioned", "construction started", "commissioning", "expansion announced"],
    negativeTerms: [...GENERIC_NEGATIVES, "home hydroponics kit", "hobby", "diy", "grow light review"],
    competitorTerms: GENERIC_COMPETITORS,
    freshnessWindow: { staleAfterDays: 240, note: "Farm build-outs are seasonal and fast-moving; an older expansion has already been fitted out." },
    geographyRules: {
      priority: ["West Bengal", "Maharashtra", "Karnataka", "Telangana", "UAE", "Qatar"],
      excluded: [],
      note: "Commercial-scale protected cultivation clusters near metros and in Gulf controlled-environment agriculture.",
    },
    typicalValue: { band: "LOW", note: "Channel quantity scales with farm area; below ~1,000 sqm the order rarely justifies a direct sale." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS"],
    officialDomains: [],
    evidenceRequirements: [
      "A commercial-scale farm or integrator, not a hobby installation.",
      "Farm area, channel count or planned capacity stated.",
      "A build or expansion actually underway.",
    ],
    verificationQueries: [
      "{entity} hydroponic farm area capacity expansion",
      "{entity} polyhouse greenhouse subsidy project",
      "{entity} system integrator turnkey contract",
    ],
    contactPersonas: ["Founder", "Farm Manager", "Project Head", "Agronomist"],
    salesPlaybook: [
      "Direct channel supply to a farm under construction.",
      "Supply agreement with the turnkey integrator building several farms.",
      "Sample and trial section for an institutional demonstration project.",
    ],
  },

  PLANT_GUARD: {
    engine: "PLANT_GUARD",
    productAliases: ["tree guard", "plant guard", "sapling guard", "tree shelter", "sapling protector"],
    internationalTerms: ["tree shelter", "tree guard", "sapling protector"],
    applications: ["tea replantation", "afforestation", "highway landscaping", "orchard", "greenbelt", "CSR plantation"],
    standards: [],
    buyerPersonas: ["tea estate manager", "plantation company", "nursery", "landscaping contractor", "forest department", "CSR programme manager"],
    targetSectors: ["tea", "rubber", "coffee", "forestry", "highway landscaping", "solar park landscaping", "municipal plantation"],
    highIntentPhrases: [
      "replantation programme", "sapling procurement tender", "plantation drive lakh saplings",
      "afforestation project awarded", "greenbelt development contract", "brush cutter weed management",
    ],
    stagePhrases: ["planting season", "tender floated", "sanctioned", "drive announced"],
    negativeTerms: [...GENERIC_NEGATIVES, "garden decor", "houseplant", "bonsai", "seed sale"],
    competitorTerms: GENERIC_COMPETITORS,
    freshnessWindow: { staleAfterDays: 180, note: "Planting is seasonal. A guard requirement outside the current replantation cycle is a different year's order." },
    geographyRules: {
      priority: ["Assam", "West Bengal", "Tripura", "Kerala", "Karnataka", "Tamil Nadu"],
      excluded: [],
      note: "Follows the tea and rubber belts plus state afforestation programmes; strongly seasonal around planting windows.",
    },
    typicalValue: { band: "MEDIUM", note: "Value is in sapling count. Estate-wide rollouts reach hundreds of thousands of units." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS"],
    officialDomains: [],
    evidenceRequirements: [
      "An actual planting or replanting programme with a stated area or sapling count.",
      "A planting season or tender date, since demand is seasonal.",
      "An estate, department or contractor to approach.",
    ],
    verificationQueries: [
      "{entity} replantation sapling procurement {year}",
      "{entity} plantation drive area hectares",
      "{entity} tender tree guard supply",
    ],
    contactPersonas: ["Estate Manager", "General Manager Plantations", "Divisional Forest Officer", "Purchase Head"],
    salesPlaybook: [
      "Estate trial batch ahead of the planting season, sized to one division.",
      "Tender bid for a forest department or municipal plantation programme.",
      "Supply through the landscaping contractor holding the greenbelt package.",
      "CSR-programme supply via the corporate sustainability team.",
    ],
  },

  PLB_DUCT: {
    engine: "PLB_DUCT",
    productAliases: [
      "PLB duct", "permanently lubricated duct", "PLB HDPE duct", "optical fibre duct",
      "optic fiber duct", "telecom duct", "microduct", "DWC duct", "double wall corrugated duct",
      "silicore duct", "HDPE conduit",
    ],
    internationalTerms: ["HDPE telecom duct", "microduct bundle", "fibre optic conduit", "silicore pipe"],
    applications: [
      "optical fibre cable laying", "BharatNet backbone", "FTTH rollout", "highway ducting",
      "city gas distribution fibre", "railway telecom", "power utility fibre", "smart city ducting",
    ],
    standards: ["TEC GR/TX1-08/04", "IS 14930 Part 2", "silicore lining", "OD 40/33mm", "OD 50/42mm"],
    buyerPersonas: ["telecom infrastructure contractor", "OFC laying contractor", "network rollout manager", "project procurement head"],
    targetSectors: ["telecom", "broadband", "railways", "power transmission", "gas distribution", "highways", "smart cities"],
    highIntentPhrases: [
      "BharatNet phase tender", "optical fibre cable laying tender", "PLB duct procurement",
      "OFC duct supply tender", "fibre rollout contract awarded", "duct laying work order",
      "telecom duct supply and installation", "state fibre grid tender",
    ],
    stagePhrases: [...TENDER_STAGE_PHRASES, "route survey complete", "trenching underway", "duct laying in progress"],
    // "duct" alone is dominated by HVAC. Without these the engine returns
    // air-conditioning suppliers instead of telecom infrastructure.
    negativeTerms: [
      ...GENERIC_NEGATIVES, "air duct", "hvac duct", "ducting fabrication", "duct cleaning",
      "ventilation duct", "chimney", "dryer vent", "sheet metal duct",
    ],
    competitorTerms: [...GENERIC_COMPETITORS, "duct manufacturer", "we produce PLB"],
    freshnessWindow: { staleAfterDays: 270, note: "Telecom duct follows multi-year rollouts; an award still has material procurement ahead of it." },
    geographyRules: {
      priority: ["West Bengal", "Odisha", "Assam", "Bihar", "Jharkhand", "Uttar Pradesh"],
      excluded: [],
      note: "Follows national fibre programmes and state fibre grids; the Northeast is under-served and strategically open.",
    },
    typicalValue: { band: "HIGH", note: "Duct is bought by route-kilometre; a single BharatNet block can run to hundreds of km." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS"],
    officialDomains: [
      "bsnl.co.in",
      "dot.gov.in",
      "ireps.gov.in",
      "indianrailways.gov.in",
    ],
    evidenceRequirements: [
      "A named fibre or duct package — not a general telecom expansion story.",
      "Route length or duct specification (OD, silicore) stated or inferable.",
      "A live bid date, or an awarded contractor to approach.",
      "The buyer identified: the operator, the state agency, or the OFC contractor holding the package.",
    ],
    verificationQueries: [
      "{entity} optical fibre cable laying tender duct",
      "{entity} BharatNet package awarded contractor",
      "{entity} PLB duct supply order specification",
      "{entity} network rollout route km fibre",
    ],
    contactPersonas: ["Project Manager", "Procurement Head", "Network Rollout Manager", "General Manager Telecom"],
    salesPlaybook: [
      "Supply to the OFC laying contractor who won the package — they buy duct, the operator rarely does.",
      "Approved-vendor enlistment with BSNL/RailTel/state fibre agencies ahead of the next phase.",
      "Direct bid where the tender is for duct supply rather than turnkey laying.",
      "Specification pitch on silicore/ID tolerance to the consultant designing the route.",
    ],
  },

  BOREWELL_SYSTEMS: {
    engine: "BOREWELL_SYSTEMS",
    productAliases: [
      "column pipe", "casing pipe", "screen pipe", "riser pipe", "submersible column pipe",
      "uPVC borewell casing", "borewell pipe", "slotted pipe", "plain casing",
    ],
    internationalTerms: ["well casing", "drop pipe", "riser pipe", "borehole casing"],
    applications: ["borewell", "tubewell", "submersible pump installation", "irrigation bore", "drinking water bore", "handpump"],
    standards: ["IS 12818", "IS 4270", "ASTM F480", "CM/CS/CR class", "threaded square joint"],
    buyerPersonas: ["borewell contractor", "submersible pump dealer", "pump OEM", "PHED engineer", "agriculture department officer"],
    targetSectors: ["rural water supply", "agriculture", "irrigation", "pump distribution", "drilling contracting"],
    highIntentPhrases: [
      "borewell column pipe tender", "tubewell drilling tender", "submersible pump supply tender",
      "Jal Jeevan Mission borewell package", "casing pipe procurement", "handpump tubewell contract",
      "pump dealership opened", "drilling contractor awarded",
    ],
    stagePhrases: [...TENDER_STAGE_PHRASES, "drilling underway", "pump installation stage", "commissioning of tubewells"],
    negativeTerms: [
      "oil well", "gas well", "offshore", "oil rig", "drillship", "hydrocarbon", "crude",
      "borewell recharge blog", "water astrology", "borewell cleaning service", "rig for sale",
      ...GENERIC_NEGATIVES,
    ],
    competitorTerms: [...GENERIC_COMPETITORS, "column pipe manufacturer", "casing pipe manufacturer"],
    freshnessWindow: { staleAfterDays: 240, note: "Drilling and casing follow the season and the sanction; older sanctions have usually been supplied." },
    geographyRules: {
      priority: ["Bihar", "Uttar Pradesh", "Assam", "West Bengal", "Jharkhand", "Odisha", "Madhya Pradesh"],
      excluded: [],
      note: "Tracks groundwater dependence and Jal Jeevan Mission activity; demand is strongly seasonal around pre-monsoon drilling.",
    },
    typicalValue: { band: "MEDIUM", note: "Priced per metre and bought in bulk by contractors; a single JJM package covers hundreds of bores." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS", "DIRECTORY"],
    officialDomains: [
      "wapcos.co.in",
      "jaljeevanmission.gov.in",
      "jalshakti-ddws.gov.in",
    ],
    evidenceRequirements: [
      "A drilling or pump package with a stated bore count, depth or pipe length.",
      "The pipe class or standard, since column pipe is specified by load rating.",
      "A contractor, dealer or department to approach — the department rarely buys pipe directly.",
    ],
    verificationQueries: [
      "{entity} tubewell borewell tender column pipe",
      "{entity} Jal Jeevan Mission package awarded",
      "{entity} submersible pump dealer distributor",
      "{entity} drilling contractor bore depth specification",
    ],
    contactPersonas: ["Proprietor", "Purchase Manager", "Executive Engineer", "Contractor"],
    salesPlaybook: [
      "Stock-and-sell appointment with a submersible pump dealer — pipe follows the pump.",
      "Supply to the drilling contractor holding a JJM or tubewell package.",
      "OEM supply into a pump manufacturer's packaged column assembly.",
      "PHED approved-make enlistment ahead of the next drilling season.",
    ],
  },

  SWR_DRAINAGE: {
    engine: "SWR_DRAINAGE",
    productAliases: [
      "SWR pipe", "soil waste rainwater pipe", "SWR fittings", "single socket pipe",
      "double socket pipe", "soil pipe", "waste pipe", "PVC drainage pipe",
    ],
    internationalTerms: ["soil and waste system", "DWV pipe", "rainwater downpipe"],
    applications: ["building soil and waste", "rainwater downpipe", "toilet drainage", "kitchen waste line", "sewer connection"],
    standards: ["IS 13592", "Type A", "Type B", "IS 14735 fittings", "110mm", "75mm", "160mm"],
    buyerPersonas: ["plumbing contractor", "builder", "sanitaryware dealer", "housing board engineer", "MEP contractor"],
    targetSectors: ["residential housing", "affordable housing schemes", "hospitals", "hostels", "commercial towers", "municipal sanitation"],
    highIntentPhrases: [
      "plumbing package awarded", "sanitary works tender", "SWR pipe supply tender",
      "soil waste rainwater piping tender", "drainage line laying contract", "housing scheme sanitary installation",
      "internal plumbing work order", "toilet block construction tender",
    ],
    stagePhrases: [...TENDER_STAGE_PHRASES, "finishing stage", "internal plumbing underway", "sanitary fitting installation", "handover"],
    negativeTerms: [...GENERIC_NEGATIVES, "drain cleaning", "plumber near me", "blocked drain service", "septic tank cleaning"],
    competitorTerms: [...GENERIC_COMPETITORS, "SWR pipe manufacturer", "drainage pipe manufacturer"],
    freshnessWindow: { staleAfterDays: 240, note: "Building drainage is bought at a specific construction stage — miss it by two quarters and the package is closed." },
    geographyRules: {
      priority: ["West Bengal", "Odisha", "Assam", "Bihar", "Jharkhand", "Tripura"],
      excluded: [],
      note: "High-volume, freight-sensitive and price-competitive; prioritise states within economical road distance.",
    },
    typicalValue: { band: "MEDIUM", note: "Low unit value, high volume — judge on tower or unit count, not on a single order." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS", "DIRECTORY"],
    officialDomains: [
      "amrut.mohua.gov.in",
      "mohua.gov.in",
      "cpwd.gov.in",
    ],
    evidenceRequirements: [
      "A building or scheme at a stage where sanitary piping is actually bought — finishing, not foundation.",
      "Unit, tower or toilet-block count, so the volume is real rather than assumed.",
      "The plumbing contractor or dealer route, since the developer rarely buys pipe directly.",
    ],
    verificationQueries: [
      "{entity} plumbing sanitary package contractor awarded",
      "{entity} housing scheme units toilet blocks",
      "{entity} SWR drainage pipe tender specification",
      "{entity} project finishing stage handover {year}",
    ],
    contactPersonas: ["Plumbing Contractor", "Purchase Manager", "Site Engineer", "Proprietor"],
    salesPlaybook: [
      "Quote the plumbing contractor once the sanitary package is awarded.",
      "Dealer appointment where sanitaryware is already stocked but SWR is a competitor's.",
      "Housing-board or municipal approved-make enlistment for scheme work.",
      "Rate contract with a builder running several towers.",
    ],
  },

  HDPE_MDPE: {
    engine: "HDPE_MDPE",
    productAliases: [
      "HDPE pipe", "MDPE pipe", "PE 63", "PE 80", "PE 100", "PE 4710", "polyethylene pipe",
      "coiled HDPE pipe", "HDPE coil", "butt fusion fitting", "electrofusion fitting",
    ],
    internationalTerms: ["PE100 pipe", "polyethylene pressure pipe", "yellow gas pipe", "MDPE service pipe"],
    applications: [
      "water distribution", "gas distribution", "city gas network", "irrigation main",
      "sewerage rising main", "effluent line", "cable duct", "mining slurry",
    ],
    // MDPE yellow is the gas grade. Naming the standards is what separates a
    // real distribution package from generic "pipeline" news.
    standards: ["IS 4984", "IS 14885", "ISO 4427", "PN 6", "PN 10", "PN 16", "SDR 11", "SDR 17"],
    buyerPersonas: ["city gas distribution licensee", "PHED engineer", "irrigation department", "water EPC contractor", "gas network contractor"],
    targetSectors: ["city gas distribution", "rural water supply", "irrigation", "sewerage", "mining", "industrial effluent"],
    highIntentPhrases: [
      "city gas distribution network tender", "MDPE pipe supply tender", "PNG network rollout",
      "HDPE pipe procurement water supply", "PE 100 pipeline tender", "gas distribution contractor awarded",
      "Jal Jeevan Mission distribution package", "CGD authorisation geographical area",
    ],
    stagePhrases: [...TENDER_STAGE_PHRASES, "DPR approved", "network rollout underway", "charging of network"],
    negativeTerms: [...GENERIC_NEGATIVES, "plastic recycling", "scrap", "pipe bending machine", "hdpe sheet"],
    competitorTerms: [...GENERIC_COMPETITORS, "HDPE pipe manufacturer", "PE pipe plant"],
    freshnessWindow: { staleAfterDays: 270, note: "Water and irrigation packages move slowly; a scheme announced two quarters ago is still procuring." },
    geographyRules: {
      priority: ["West Bengal", "Odisha", "Assam", "Bihar", "Uttar Pradesh", "Jharkhand", "Madhya Pradesh"],
      excluded: [],
      note: "Gas distribution follows PNGRB-authorised geographical areas; water follows JJM. The two have different buyers and should not be conflated.",
    },
    typicalValue: { band: "HIGH", note: "Network packages run to crores; MDPE gas work additionally requires PNGRB-compliant grades." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS"],
    officialDomains: [
      "wapcos.co.in",
      "jaljeevanmission.gov.in",
      "jalshakti-ddws.gov.in",
      "nwda.gov.in",
      "amrut.mohua.gov.in",
      "wbphed.gov.in",
      "phed.rajasthan.gov.in",
    ],
    evidenceRequirements: [
      "Whether it is GAS or WATER — the grade, colour and approval path differ entirely.",
      "Pressure class or SDR, since PE is specified by rating rather than diameter alone.",
      "A live package with a bid date, or the appointed network contractor.",
    ],
    verificationQueries: [
      "{entity} city gas distribution network MDPE tender",
      "{entity} HDPE pipe supply water distribution package",
      "{entity} PNGRB geographical area authorisation rollout",
      "{entity} pipeline contractor awarded PE 100",
    ],
    contactPersonas: ["Procurement Head", "Executive Engineer", "Project Manager", "Network Rollout Manager"],
    salesPlaybook: [
      "Direct bid on a distribution package where the grade and class match.",
      "Supply to the appointed network contractor once the CGD or JJM award is public.",
      "PNGRB/utility approved-vendor enlistment — gas work is gated on it.",
      "Specification conversion from DI or GI at the DPR stage.",
    ],
  },

  EPC_CONTRACTOR: {
    engine: "EPC_CONTRACTOR",
    // Not a product engine. It hunts firms that have just WON work with piping
    // scope — the fastest-converting private lead there is, because the budget
    // already exists and the buyer is a company rather than a portal.
    productAliases: ["piping package", "MEP package", "plumbing package", "water package", "pipe supply scope"],
    internationalTerms: ["mechanical package", "MEP subcontract", "piping subcontract"],
    applications: ["EPC contract", "turnkey project", "subcontract package", "supply and installation"],
    standards: ["BOQ", "LOA", "work order", "letter of intent", "JV agreement"],
    buyerPersonas: ["EPC procurement head", "MEP contractor", "civil contractor", "PMC", "subcontractor"],
    targetSectors: ["water infrastructure", "industrial construction", "housing", "commercial", "highways", "power"],
    highIntentPhrases: [
      "bags order worth crore", "wins contract for", "letter of award received", "work order received",
      "emerges lowest bidder", "L1 bidder declared", "consortium wins", "joint venture awarded",
      "order book crore", "subcontract package floated", "EPC contract awarded",
    ],
    stagePhrases: ["LOA issued", "work order placed", "mobilisation", "procurement underway", "subcontracting stage"],
    negativeTerms: [...GENERIC_NEGATIVES, "share price", "stock recommendation", "buy sell rating", "quarterly results analysis", "IPO"],
    competitorTerms: GENERIC_COMPETITORS,
    freshnessWindow: { staleAfterDays: 365, note: "A contractor who won work last year is still buying for it." },
    geographyRules: {
      priority: ["West Bengal", "Odisha", "Assam", "Bihar", "Jharkhand", "Chhattisgarh", "Uttar Pradesh"],
      excluded: [],
      note: "The contractor's registered office matters less than where the won project sits — search on project geography.",
    },
    typicalValue: { band: "HIGH", note: "Only the piping scope is addressable — never the headline contract value the article quotes." },
    validSourceRoles: ["OFFICIAL", "PROJECT_OWNER", "TRADE_PRESS"],
    officialDomains: [
      "nhai.gov.in",
      "cpwd.gov.in",
      "ireps.gov.in",
    ],
    evidenceRequirements: [
      "A specific award — LOA, work order or L1 declaration — not a general growth story.",
      "Piping, water or MEP scope inside the won contract, separated from headline value.",
      "The contractor named, with a procurement route into it.",
      "Recent enough that procurement has not already been placed.",
    ],
    verificationQueries: [
      "{entity} letter of award work order piping scope",
      "{entity} order book projects won {year}",
      "{entity} procurement head contact vendor registration",
      "{entity} subcontract package plumbing water supply",
    ],
    contactPersonas: ["Procurement Head", "Purchase Manager", "Project Manager", "Director"],
    salesPlaybook: [
      "Approach the winning contractor's procurement cell while the package is still unplaced.",
      "Vendor registration with EPC majors so the next award is reachable.",
      "Rate contract across the contractor's order book rather than one project.",
      "Technical meeting where the won scope allows a material substitution.",
    ],
  },
};

export function signalPack(engine: string): SignalPack {
  return SIGNAL_PACKS[engine as LeadEngineType] ?? SIGNAL_PACKS.DOMESTIC_PROJECT;
}

/**
 * Negative terms as search-engine exclusions: `-job -vacancy …`
 *
 * Engine-specific terms come FIRST. Every pack starts with the shared generic
 * list, so a naive slice returned `-job -vacancy -recruitment …` and truncated
 * away the exclusions that actually decide the result set — for PLB_DUCT,
 * `-"air duct" -hvac` is the difference between telecom infrastructure and air
 * conditioning suppliers, and it was being dropped every time.
 */
export function negativeQuerySuffix(engine: string, limit = 8): string {
  const terms = signalPack(engine).negativeTerms;
  const generic = new Set<string>(GENERIC_NEGATIVES);
  const specific = terms.filter((t) => !generic.has(t));
  const shared = terms.filter((t) => generic.has(t));
  return [...specific, ...shared]
    .slice(0, limit)
    .map((t) => `-${t.includes(" ") ? `"${t}"` : t}`)
    .join(" ");
}

/** Stage-B follow-up queries for one candidate. */
export function verificationQueriesFor(engine: string, entityName: string, now = new Date()): string[] {
  return signalPack(engine).verificationQueries.map((q) =>
    q.replace(/\{entity\}/g, entityName).replace(/\{year\}/g, String(now.getFullYear()))
  );
}

/**
 * State e-procurement portals, which publish every engine's tenders for their
 * state rather than any one product's.
 *
 * Kept out of the per-engine lists because they are a GEOGRAPHY axis, not a
 * product one — putting `wbtenders.gov.in` under PVCO would imply it publishes
 * only pressure-pipe work, and would have to be repeated in all fourteen packs.
 * Every one verified to resolve.
 */
export const STATE_TENDER_PORTALS = [
  "eprocure.gov.in",
  "wbtenders.gov.in",
  "tendersodisha.gov.in",
  "mahatenders.gov.in",
  "ireps.gov.in",
  "gem.gov.in",
];

/** The hosts that can authoritatively publish this engine's opportunities. */
export function officialDomainsFor(engine: string): string[] {
  return [...new Set([...signalPack(engine).officialDomains, ...STATE_TENDER_PORTALS])];
}

/**
 * Is this URL on a host that authoritatively publishes this engine's work?
 *
 * Matched on the registrable domain and its subdomains only — never on path
 * text. Matching the whole URL is the mistake that once graded
 * `tenderdetail.com/State-tenders/...` a Tier-1 official portal, because
 * "e-tender" is a substring of a path segment.
 */
export function isEngineOfficialDomain(engine: string, url: string | null | undefined): boolean {
  if (!url?.trim()) return false;
  let host: string;
  try {
    host = new URL(url.trim().startsWith("http") ? url.trim() : `https://${url.trim()}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return false;
  }
  return officialDomainsFor(engine).some((d) => host === d || host.endsWith(`.${d}`));
}

/**
 * A Stage-B recovery search restricted to the hosts that would actually publish
 * this engine's opportunities.
 *
 * The generic verification queries search the open web and hope an official
 * page ranks. This one constrains the result set to the authority's own hosts,
 * which is what turns "is there an official source?" into "is it on the
 * issuing body's site?" — and a matched official source is what lifts
 * CAP_AGGREGATOR_UNVERIFIED.
 *
 * The restriction is expressed as a domain list rather than a `site:` operator
 * because the search backend takes `include_domains` as a parameter. A `site:`
 * prefix in the query text would be matched as literal words and quietly return
 * nothing useful.
 *
 * Returns null for engines with no official publisher — private-sector and
 * export buyers have none, and an unrestricted "official" search for them would
 * just be the generic search again at twice the cost.
 */
export function officialSourceSearchFor(
  engine: string,
  entityName: string,
  opts?: { maxDomains?: number }
): { query: string; includeDomains: string[] } | null {
  const pack = signalPack(engine);
  // The engine's own authorities first: a state portal carries every kind of
  // work, so it is the weaker place to look for THIS engine's tender.
  const domains = [...pack.officialDomains, ...STATE_TENDER_PORTALS].slice(0, opts?.maxDomains ?? 6);
  if (pack.officialDomains.length === 0) return null;

  const product = pack.productAliases[0] ?? "";
  return {
    query: `${entityName} ${product} tender notice`.replace(/\s+/g, " ").trim(),
    includeDomains: domains,
  };
}

/** Does this text read like a competitor rather than a buyer? */
export function matchesCompetitorTerms(engine: string, text: string): string | null {
  const lower = text.toLowerCase();
  return signalPack(engine).competitorTerms.find((t) => lower.includes(t.toLowerCase())) ?? null;
}

/** Does this text carry a high-intent buying phrase for this engine? */
export function matchesHighIntent(engine: string, text: string): string[] {
  const lower = text.toLowerCase();
  return signalPack(engine).highIntentPhrases.filter((p) => lower.includes(p.toLowerCase()));
}

export { INDIAN_COMPETITOR_BRANDS };
