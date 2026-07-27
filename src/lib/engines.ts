// Engine registry: the 9 Ori-Plast lead engines. One generic pipeline consumes
// these configs — query variant templates for discovery, prequal keywords for
// free filtering, an LLM briefing for analysis, and a bounded scoring modifier.
// Modifiers are clamped to ±8 by scoring.ts and can never push a weak lead Hot.

import {
  LEAD_ENGINE_TYPES,
  LEAD_ENGINE_LABELS,
  STRONG_TIMING_STAGES,
  type LeadEngineType,
  type LeadType,
  type PersonaCategory,
  type QueryVariantClass,
  type ProjectStage,
} from "./constants";

export { LEAD_ENGINE_TYPES, LEAD_ENGINE_LABELS };
export type { LeadEngineType };

// Facts a scoring modifier may look at — persisted rows only, never raw LLM text.
export interface EngineScoreInputs {
  engineType: LeadEngineType | string;
  leadType: string;
  procurementWindow: string;
  projectStage: string;
  opportunitySizeBand: string;
  geography?: string | null;
  signals: { signalType: string; sourceTier: number; confidence: number; independentSignalGroup: string | null; status: string; factOrInference?: string }[];
  chain: { role: string; personName: string | null; orgName: string | null; influence: string; identified: boolean }[];
  // `estQuantityText` is what separates "a pipe package exists" from "40 km of
  // 250mm PN10" — it drives the quantity-evidence sub-score, so it travels with
  // the opportunity rather than being re-derived per caller.
  opportunities: { productCategory: string; confidence: string; estValueBand: string; competitorBrand?: string | null; estQuantityText?: string | null }[];
  historical: { isRecurring: boolean; productCategory: string | null }[];
  accountProfile?: { accountType: string; repeatPotential: string; demandFrequency: string } | null;
  contacts: { hasEmail: boolean; hasPhone: boolean };
  engineData?: Record<string, unknown> | null;
}

export interface EngineConfig {
  type: LeadEngineType;
  label: string;
  leadType: LeadType | "BOTH";
  // One-paragraph domain briefing injected into the LLM analysis prompt.
  briefing: string;
  defaultGeographies: string[];
  // Query templates per variant class; {geography} {year} substituted at run time.
  variantTemplates: Partial<Record<QueryVariantClass, string>>;
  prequalKeywords: { demand: string[]; disqualify: string[] };
  productCategories: string[];
  strategicProducts: string[];
  personaPriorities: PersonaCategory[];
  scoringModifier: (inputs: EngineScoreInputs) => { delta: number; reasons: string[] };
  targetPage: string;
}

function hasSignal(inputs: EngineScoreInputs, ...types: string[]): boolean {
  return inputs.signals.some((s) => s.status !== "DISMISSED" && types.includes(s.signalType));
}

function hasChainRole(inputs: EngineScoreInputs, ...roles: string[]): boolean {
  return inputs.chain.some((m) => roles.includes(m.role));
}

function hasOpportunity(inputs: EngineScoreInputs, category: string): boolean {
  return inputs.opportunities.some((o) => o.productCategory === category && o.confidence !== "LOW");
}

function num(data: Record<string, unknown> | null | undefined, key: string): number | null {
  const v = data?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

const IN_STRONG_STAGE = (stage: string) => (STRONG_TIMING_STAGES as string[]).includes(stage);

export const ENGINE_REGISTRY: Record<LeadEngineType, EngineConfig> = {
  DOMESTIC_PROJECT: {
    type: "DOMESTIC_PROJECT",
    label: LEAD_ENGINE_LABELS.DOMESTIC_PROJECT,
    leadType: "DOMESTIC",
    briefing:
      "This lead should be a live private construction/industrial project in India (factory, warehouse, data centre, hospital, hotel, township, commercial building, campus, industrial or utility plant) that will need piping, plumbing, drainage or water-management products in the next 12 months. Government-only tenders with no private contractor route do not qualify. Identify the owner/developer, consultants, contractors, current stage, and when plumbing/drainage/MEP procurement will happen.",
    defaultGeographies: ["West Bengal", "Odisha"],
    variantTemplates: {
      ANNOUNCEMENT: "{geography} company to set up new manufacturing plant investment crore",
      APPROVAL: "{geography} industrial project environmental clearance granted construction",
      CONSULTANT_APPOINTMENT: "{geography} project appoints MEP consultant design contract",
      CONTRACTOR_AWARD: "{geography} construction contract awarded EPC project crore",
      CONSTRUCTION_PROGRESS: "{geography} township project construction underway civil work",
      ROOFING_MEP: "{geography} project MEP plumbing package tender floated",
      PROCUREMENT: "{geography} construction project procurement plumbing pipes materials",
      HIRING: "{geography} construction project hiring MEP engineer procurement manager",
      EXPANSION: "{geography} factory capacity expansion brownfield investment announced",
    },
    prequalKeywords: {
      demand: ["project", "construction", "factory", "township", "hospital", "hotel", "warehouse", "expansion", "plant", "campus", "building", "data centre", "data center", "industrial", "mall", "logistics"],
      disqualify: [],
    },
    productCategories: ["CPVC pipes and fittings", "PVC/uPVC pipes", "SWR pipes and drainage", "HDPE/MDPE pipes", "Tanks and water management", "PTMT taps/fittings", "CP bath fittings", "Orange premium bath fittings"],
    strategicProducts: ["CPVC pipes and fittings", "SWR pipes and drainage", "Tanks and water management"],
    personaPriorities: ["PROCUREMENT", "PROJECT", "MEP", "PURCHASE", "OWNER_DIRECTOR"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      if (IN_STRONG_STAGE(inputs.projectStage)) {
        delta += 3;
        reasons.push("Project in a strong procurement-timing stage (+3)");
      }
      if (hasSignal(inputs, "MEP_AWARD", "PLUMBING_AWARD")) {
        delta += 3;
        reasons.push("MEP/plumbing package signal (+3)");
      }
      if (hasChainRole(inputs, "MEP_CONSULTANT", "MAIN_CONTRACTOR", "EPC")) {
        delta += 2;
        reasons.push("Contractor/consultant identified in decision chain (+2)");
      }
      if (inputs.projectStage === "UNKNOWN") {
        delta -= 2;
        reasons.push("Project stage unknown (-2)");
      }
      return { delta, reasons };
    },
    targetPage: "/domestic",
  },

  RECURRING_ACCOUNT: {
    type: "RECURRING_ACCOUNT",
    label: LEAD_ENGINE_LABELS.RECURRING_ACCOUNT,
    leadType: "DOMESTIC",
    briefing:
      "This lead should be a company whose business model repeatedly consumes Ori-Plast products: MEP/plumbing/water/irrigation/borewell/firefighting/roofing contractors, builders and developers with multiple projects, hotel/hospital groups, facility managers, pipe/sanitaryware/building-material/irrigation/pump/tank dealers and distributors, HDPE fabricators, greenhouse or hydroponic integrators, plantation and landscaping contractors. Look for recurring demand evidence: past projects, repeat awards, product listings, competitor brands carried, new branches, procurement hiring, capex, dealership expansion. Always fill accountProfile (accountType, demandFrequency, productBreadth, repeatPotential).",
    defaultGeographies: ["West Bengal", "Assam"],
    variantTemplates: {
      ANNOUNCEMENT: "{geography} MEP contractor OR plumbing contractor projects portfolio {year}",
      CONTRACTOR_AWARD: "{geography} plumbing OR water infrastructure contract won contractor {year}",
      HIRING: "{geography} contractor hiring procurement manager MEP projects {year}",
      VENDOR_REGISTRATION: "{geography} vendor registration pipes plumbing supplier empanelment {year}",
      HISTORICAL: "{geography} plumbing contractor completed projects hospitals townships",
      PRODUCT_LISTING: "{geography} pipe dealer distributor PVC CPVC HDPE price list",
      DISTRIBUTOR_BRANDS: "{geography} pipes fittings dealer brands Supreme Astral Finolex distributor",
      MAINTENANCE: "{geography} facility management annual maintenance plumbing contract {year}",
      EXPANSION: "{geography} building material dealer new branch warehouse opened {year}",
    },
    prequalKeywords: {
      demand: ["contractor", "dealer", "distributor", "builder", "developer", "wholesaler", "supplier", "fabricator", "facility management", "integrator", "stockist"],
      disqualify: [],
    },
    productCategories: ["PVC/uPVC pipes", "CPVC pipes and fittings", "HDPE/MDPE pipes", "SWR pipes and drainage", "Borewell/casing/column pipes", "Solvent cement", "PTMT taps/fittings", "Tanks and water management"],
    strategicProducts: ["CPVC pipes and fittings", "PVC/uPVC pipes", "SWR pipes and drainage"],
    personaPriorities: ["OWNER_DIRECTOR", "PURCHASE", "PROCUREMENT", "PROJECT", "SALES_BD"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      const profile = inputs.accountProfile;
      if (profile?.repeatPotential === "HIGH") {
        delta += 3;
        reasons.push("High repeat potential (+3)");
      }
      if (profile && ["CONTINUOUS", "PERIODIC", "SEASONAL"].includes(profile.demandFrequency)) {
        delta += 2;
        reasons.push(`Demand frequency ${profile.demandFrequency} (+2)`);
      }
      if (inputs.historical.some((h) => h.isRecurring)) {
        delta += 2;
        reasons.push("Recurring historical requirement evidence (+2)");
      }
      if (hasSignal(inputs, "COMPETITOR_BRAND_LISTING")) {
        delta += 1;
        reasons.push("Carries competitor brands — conversion target (+1)");
      }
      if (!profile) {
        delta -= 2;
        reasons.push("No account demand profile yet (-2)");
      }
      return { delta, reasons };
    },
    targetPage: "/accounts",
  },

  EXPORT_BUYER: {
    type: "EXPORT_BUYER",
    label: LEAD_ENGINE_LABELS.EXPORT_BUYER,
    leadType: "EXPORT",
    briefing:
      "This lead should be an overseas importer, distributor, wholesaler, EPC/MEP contractor or project supplier that buys or stocks products relevant to Ori-Plast (PVC/CPVC/HDPE pipes and fittings, sanitaryware, tanks, irrigation, hoses). A strong export lead has at least two of: relevant products on website, relevant brands carried, importer/distributor language, warehouse or branch network, relevant project portfolio, procurement contact, recent activity, direct-import evidence, or a product gap Ori-Plast can fill. Note brands carried, countries served, and the market gap.",
    defaultGeographies: ["UAE", "Bangladesh"],
    variantTemplates: {
      // Target buyers with a why-now (new warehouse, tender, hiring, expansion)
      // or a brand-switch opening — not generic "pipes supplier" pages, which
      // return competitors and directory listicles.
      DISTRIBUTOR_BRANDS: "{geography} plumbing pipes distributor carries Astral Supreme Finolex Prince Ashirvad",
      ANNOUNCEMENT: "{geography} building material distributor new warehouse branch opening {year}",
      PROCUREMENT: "{geography} construction housing project pipes fittings supply tender {year}",
      HIRING: "{geography} pipes plumbing distributor hiring import procurement manager {year}",
      EXPANSION: "{geography} plumbing sanitaryware distributor expansion new showroom {year}",
      PRODUCT_LISTING: "{geography} authorized pipes fittings distributor dealer plumbing CPVC HDPE {year}",
      HISTORICAL: "{geography} villa township project plumbing pipes supplied contractor",
    },
    prequalKeywords: {
      demand: ["distributor", "importer", "wholesaler", "trading", "supplier", "stockist", "dealer", "contractor", "export", "import"],
      // A page describing its own manufacturing is a competitor, not a buyer.
      disqualify: ["we manufacture", "our manufacturing facility", "manufacturer exporter", "indian exporter"],
    },
    productCategories: ["PVC/uPVC pipes", "CPVC pipes and fittings", "HDPE/MDPE pipes", "SWR pipes and drainage", "PTMT taps/fittings", "CP bath fittings", "Tanks and water management", "Garden/suction hose", "Sprinkler pipes"],
    strategicProducts: ["CPVC pipes and fittings", "PVC/uPVC pipes", "HDPE/MDPE pipes"],
    personaPriorities: ["IMPORT", "PURCHASE", "OWNER_DIRECTOR", "PROCUREMENT", "SALES_BD"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      if (hasSignal(inputs, "IMPORT_EVIDENCE")) {
        delta += 3;
        reasons.push("Direct import evidence (+3)");
      }
      if (hasSignal(inputs, "DISTRIBUTOR_PRODUCT_LISTING")) {
        delta += 2;
        reasons.push("Relevant products listed (+2)");
      }
      if (hasSignal(inputs, "COMPETITOR_BRAND_LISTING")) {
        delta += 2;
        reasons.push("Competitor brands carried — Ori-Plast can compete (+2)");
      }
      if (hasSignal(inputs, "NEW_BRANCH", "COMPANY_EXPANSION")) {
        delta += 1;
        reasons.push("Branch/warehouse expansion (+1)");
      }
      return { delta, reasons };
    },
    targetPage: "/export-leads",
  },

  HYDROPONICS: {
    type: "HYDROPONICS",
    label: LEAD_ENGINE_LABELS.HYDROPONICS,
    leadType: "BOTH",
    briefing:
      "This lead should be a commercial hydroponic farm, greenhouse/polyhouse developer, system integrator, protected-cultivation contractor, nursery, agri-tech company, institution or scheme beneficiary that needs NFT growing channels, PVC/uPVC pipes and fittings, tanks, irrigation/drainage lines, valves or fabricated manifolds. Look for: new farm or greenhouse announcements, capacity expansion, funding, farm-manager/agronomist hiring, turnkey contracts, NFT/DWC installations, university demonstration projects, subsidy approvals. In engineData capture farmAreaSqm, growingMethod, channelCount, plannedCapacity and integrator when stated.",
    defaultGeographies: ["West Bengal", "UAE"],
    variantTemplates: {
      ANNOUNCEMENT: "{geography} commercial hydroponic farm launched investment",
      EXPANSION: "{geography} hydroponic farm expands greenhouse capacity funding",
      PROCUREMENT: "{geography} polyhouse greenhouse construction project subsidy",
      HIRING: "{geography} hydroponic farm hiring agronomist farm manager",
      PRODUCT_LISTING: "{geography} hydroponic NFT system installation integrator company",
      HISTORICAL: "{geography} commercial hydroponic farm project commissioned",
    },
    prequalKeywords: {
      demand: ["hydroponic", "greenhouse", "polyhouse", "nft", "protected cultivation", "vertical farm", "soilless", "aquaponic", "nursery"],
      disqualify: [],
    },
    productCategories: ["NFT hydroponic channels", "PVC/uPVC pipes", "Tanks and water management", "Garden/suction hose", "Sprinkler pipes"],
    strategicProducts: ["NFT hydroponic channels", "PVC/uPVC pipes"],
    personaPriorities: ["OWNER_DIRECTOR", "PROJECT", "PROCUREMENT", "PLANT_OPERATIONS"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      if (hasSignal(inputs, "HYDROPONIC_EXPANSION", "GREENHOUSE_PROJECT")) {
        delta += 3;
        reasons.push("Active farm/greenhouse build or expansion (+3)");
      }
      if (hasOpportunity(inputs, "NFT hydroponic channels")) {
        delta += 3;
        reasons.push("NFT channel requirement identified (+3)");
      }
      if (hasChainRole(inputs, "SPECIALIST_CONTRACTOR")) {
        delta += 2;
        reasons.push("System integrator identified (+2)");
      }
      const area = num(inputs.engineData, "farmAreaSqm");
      if (area && area >= 2000) {
        delta += 1;
        reasons.push(`Farm area ~${area} sqm (+1)`);
      }
      return { delta, reasons };
    },
    targetPage: "/engines/hydroponics",
  },

  PLANT_GUARD: {
    type: "PLANT_GUARD",
    label: LEAD_ENGINE_LABELS.PLANT_GUARD,
    leadType: "BOTH",
    briefing:
      "This lead should be a plantation, estate, nursery or landscaping buyer for plant/sapling guards: tea/rubber/coffee/spice estates, small tea-grower associations, commercial nurseries, orchard and agroforestry developers, plantation/landscaping contractors, industrial-greenbelt, highway or solar-park landscaping, CSR plantation programmes, municipal plantations. Key demand signals: new planting or replanting, sapling purchases, expansion of planted area, brush-cutter use or weed-management (guards protect saplings from brush cutters), sapling mortality or animal damage, bulk nursery supply. In engineData capture plantationType, areaHa, saplingCount, species, plantingSeason and protectionMethod when stated.",
    defaultGeographies: ["Assam", "West Bengal"],
    variantTemplates: {
      ANNOUNCEMENT: "tea estate replantation new plantation {geography} {year}",
      PROCUREMENT: "sapling procurement plantation nursery order {geography} {year}",
      EXPANSION: "plantation area expansion orchard agroforestry {geography} {year}",
      MAINTENANCE: "tea estate brush cutter weed management contract {geography} {year}",
      HISTORICAL: "plantation drive saplings planted {geography}",
      PRODUCT_LISTING: "plant guard tree guard sapling protection supplier {geography}",
    },
    prequalKeywords: {
      demand: ["plantation", "tea estate", "sapling", "nursery", "replantation", "replanting", "orchard", "agroforestry", "landscaping", "greenbelt", "afforestation"],
      disqualify: [],
    },
    productCategories: ["Plant and sapling guards", "Sprinkler pipes", "HDPE/MDPE pipes", "Garden/suction hose"],
    strategicProducts: ["Plant and sapling guards"],
    personaPriorities: ["OWNER_DIRECTOR", "PLANT_OPERATIONS", "PURCHASE", "PROCUREMENT"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      if (hasSignal(inputs, "PLANTATION_ACTIVITY", "SAPLING_PROCUREMENT")) {
        delta += 3;
        reasons.push("Active planting/replanting or sapling procurement (+3)");
      }
      const saplings = num(inputs.engineData, "saplingCount");
      if (saplings && saplings >= 10000) {
        delta += 3;
        reasons.push(`Large sapling count ~${saplings} (+3)`);
      } else if (saplings && saplings >= 1000) {
        delta += 1;
        reasons.push(`Sapling count ~${saplings} (+1)`);
      }
      if (inputs.engineData?.["brushCutterRelevance"] === true) {
        delta += 2;
        reasons.push("Brush-cutter/weed-management need (+2)");
      }
      if (inputs.historical.length > 0 || inputs.accountProfile?.repeatPotential === "HIGH") {
        delta += 1;
        reasons.push("Estate-wide/repeat rollout potential (+1)");
      }
      return { delta, reasons };
    },
    targetPage: "/engines/plant-guard",
  },

  SIPHONIC_DRAINAGE: {
    type: "SIPHONIC_DRAINAGE",
    label: LEAD_ENGINE_LABELS.SIPHONIC_DRAINAGE,
    leadType: "DOMESTIC",
    briefing:
      "This lead should be a large-roof project that will need roof drainage in the next 6–12 months (warehouse, logistics park, factory, PEB shed, data centre, mall, airport, station, stadium, hangar), or a roofing-ecosystem company (roofing contractor, PEB manufacturer/erector, MEP/drainage consultant, warehouse developer). Ori-Plast supplies siphonic roof drainage systems, fittings and HDPE downpipe. Strong signals: large roof area, a roofing/envelope package tendered/awarded or in progress, rainwater drainage design, an MEP/drainage consultant appointment, a high-rainfall location, restricted downpipes, or a roof-drainage failure/retrofit. A page that merely mentions 'roof drainage' with no live project is NOT demand. Siphonic systems usually need consultant specification and a technical presentation — note whether a consultant is involved. In engineData capture roofAreaSqm, buildingType, roofType, buildingCount and rainfallZone when stated.",
    defaultGeographies: ["West Bengal", "Maharashtra"],
    variantTemplates: {
      ANNOUNCEMENT: "{geography} new logistics park warehouse OR PEB shed construction lakh sq ft {year}",
      CONTRACTOR_AWARD: "{geography} PEB warehouse roofing package contract awarded {year}",
      ROOFING_MEP: "{geography} warehouse factory rainwater roof drainage package tender {year}",
      CONSTRUCTION_PROGRESS: "{geography} warehouse factory roofing installation underway roof sheeting",
      CONSULTANT_APPOINTMENT: "{geography} large warehouse industrial project MEP drainage consultant appointed {year}",
      EXPANSION: "{geography} factory shed capacity expansion new warehouse block {year}",
      PROCUREMENT: "{geography} industrial project rainwater roof drainage system procurement {year}",
      MAINTENANCE: "{geography} industrial roof waterlogging drainage retrofit replacement",
    },
    prequalKeywords: {
      demand: ["warehouse", "roof", "roofing", "peb", "logistics", "logistics park", "factory", "shed", "hangar", "stadium", "airport", "data centre", "data center", "mall", "expansion", "rainwater", "drainage"],
      // A page describing its own pipe/drainage manufacturing is a competitor, not a buyer.
      disqualify: ["we manufacture", "our manufacturing facility", "manufacturer of", "pipe manufacturer", "hdpe pipe manufacturer"],
    },
    productCategories: ["Siphonic roof drainage systems", "HDPE/MDPE pipes", "SWR pipes and drainage", "PVC/uPVC pipes"],
    strategicProducts: ["Siphonic roof drainage systems", "HDPE/MDPE pipes"],
    personaPriorities: ["MEP", "CONSULTANT", "PROJECT", "PROCUREMENT", "OWNER_DIRECTOR"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      const roofArea = num(inputs.engineData, "roofAreaSqm");
      if (roofArea && roofArea >= 10000) {
        delta += 3;
        reasons.push(`Large roof ~${roofArea} sqm (+3)`);
      }
      if (hasSignal(inputs, "ROOFING_PROGRESS") || inputs.projectStage === "ROOFING_ENVELOPE") {
        delta += 3;
        reasons.push("Roofing package active (+3)");
      }
      if (hasChainRole(inputs, "MEP_CONSULTANT")) {
        delta += 2;
        reasons.push("MEP consultant identified — specification route (+2)");
      }
      if (inputs.projectStage === "MEP_TENDERING" || inputs.projectStage === "MEP_CONTRACTOR_APPOINTED") {
        delta += 1;
        reasons.push("Project in MEP stage (+1)");
      }
      const rainfallRaw = inputs.engineData?.rainfallZone;
      const rainfallZone = typeof rainfallRaw === "string" ? rainfallRaw.toLowerCase() : "";
      if (rainfallZone.includes("high") || rainfallZone.includes("heavy") || rainfallZone.includes("very")) {
        delta += 1;
        reasons.push("High-rainfall zone (+1)");
      }
      if (inputs.projectStage === "UNKNOWN") {
        delta -= 2;
        reasons.push("Project stage unknown (-2)");
      }
      return { delta, reasons };
    },
    targetPage: "/engines/siphonic",
  },

  SUCTION_HOSE: {
    type: "SUCTION_HOSE",
    label: LEAD_ENGINE_LABELS.SUCTION_HOSE,
    leadType: "BOTH",
    briefing:
      "This lead should be a recurring buyer or reseller of suction hose: agriculture/irrigation/pump/borewell dealers, pump manufacturers (OEM), dewatering/mining/quarry/construction contractors, fisheries and aquaculture farms, municipal and tank-cleaning contractors, equipment rental companies, hardware wholesalers, export agri suppliers. Demand signals: pump sales, borewell/irrigation activity, dewatering contracts, pump rental fleets, existing hose brands carried, new dealership or branch, seasonal irrigation demand. In engineData capture customerType, hoseBrandsCarried, commonSizes and monthlyVolumePotential when stated.",
    defaultGeographies: ["Assam", "Bihar"],
    variantTemplates: {
      PRODUCT_LISTING: "pump irrigation dealer suction hose delivery hose {geography}",
      DISTRIBUTOR_BRANDS: "agriculture pump dealer hose brands distributor {geography}",
      ANNOUNCEMENT: "new pump dealership borewell dealer opened {geography} {year}",
      PROCUREMENT: "dewatering contractor pump hose procurement {geography} {year}",
      HISTORICAL: "dewatering mining aquaculture pumping project {geography}",
      EXPANSION: "aquaculture fisheries expansion pumps {geography} {year}",
    },
    prequalKeywords: {
      demand: ["pump", "hose", "borewell", "irrigation", "dewatering", "aquaculture", "fisheries", "quarry", "dealer", "rental"],
      disqualify: [],
    },
    productCategories: ["Garden/suction hose", "Sprinkler pipes", "HDPE/MDPE pipes", "Borewell/casing/column pipes"],
    strategicProducts: ["Garden/suction hose"],
    personaPriorities: ["OWNER_DIRECTOR", "PURCHASE", "SALES_BD", "PLANT_OPERATIONS"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      if (hasSignal(inputs, "PUMP_IRRIGATION_ACTIVITY")) {
        delta += 3;
        reasons.push("Pump/irrigation activity signal (+3)");
      }
      if (hasSignal(inputs, "COMPETITOR_BRAND_LISTING", "DISTRIBUTOR_PRODUCT_LISTING")) {
        delta += 2;
        reasons.push("Already sells hoses/pumps — cross-sell fit (+2)");
      }
      if (inputs.accountProfile && ["CONTINUOUS", "SEASONAL", "PERIODIC"].includes(inputs.accountProfile.demandFrequency)) {
        delta += 2;
        reasons.push("Recurring demand pattern (+2)");
      }
      if (hasOpportunity(inputs, "Garden/suction hose")) {
        delta += 1;
        reasons.push("Hose requirement identified (+1)");
      }
      return { delta, reasons };
    },
    targetPage: "/engines/suction-hose",
  },

  TANKS: {
    type: "TANKS",
    label: LEAD_ENGINE_LABELS.TANKS,
    leadType: "BOTH",
    briefing:
      "This lead should be a buyer or reseller of water-storage tanks: builders/developers near handover, hotels, hospitals, schools, hostels, factories, housing societies, water-treatment companies, plumbing contractors, tank/sanitaryware/building-material dealers, rural water projects, farms. Strong signals: building at commissioning/occupancy stage, plumbing package, fire-water or industrial storage requirement, old-tank replacement, new hostel/hospital block, dealer network expansion, existing tank brands carried. In engineData capture buildingType, unitCount, requiredCapacityLitres, tankType and replacementOrNew when stated.",
    defaultGeographies: ["Odisha", "West Bengal"],
    variantTemplates: {
      ANNOUNCEMENT: "new hospital hostel housing project water storage {geography} {year}",
      CONSTRUCTION_PROGRESS: "building project commissioning occupancy handover {geography} {year}",
      PROCUREMENT: "water storage tank requirement procurement building {geography} {year}",
      PRODUCT_LISTING: "water tank dealer distributor overhead underground {geography}",
      DISTRIBUTOR_BRANDS: "water tank dealer brands Sintex distributor {geography}",
      MAINTENANCE: "water tank replacement old building society {geography} {year}",
      EXPANSION: "factory institution expansion water storage requirement {geography} {year}",
    },
    prequalKeywords: {
      demand: ["tank", "water storage", "housing", "hostel", "hospital", "society", "commissioning", "handover", "dealer", "overhead tank"],
      disqualify: [],
    },
    productCategories: ["Tanks and water management", "PVC/uPVC pipes", "CPVC pipes and fittings", "PTMT taps/fittings"],
    strategicProducts: ["Tanks and water management"],
    personaPriorities: ["PURCHASE", "PROCUREMENT", "PROJECT", "OWNER_DIRECTOR", "PLANT_OPERATIONS"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      if (["TESTING_COMMISSIONING", "FINISHING", "PLUMBING_DRAINAGE_INSTALLATION"].includes(inputs.projectStage)) {
        delta += 3;
        reasons.push("Commissioning/occupancy stage — tanks bought now (+3)");
      }
      if (hasOpportunity(inputs, "Tanks and water management")) {
        delta += 2;
        reasons.push("Storage requirement identified (+2)");
      }
      if (hasChainRole(inputs, "SPECIALIST_CONTRACTOR", "MAIN_CONTRACTOR") || inputs.contacts.hasEmail || inputs.contacts.hasPhone) {
        delta += 2;
        reasons.push("Plumbing contractor or direct contact available (+2)");
      }
      if (hasSignal(inputs, "MAINTENANCE_CONTRACT")) {
        delta += 1;
        reasons.push("Replacement/maintenance demand (+1)");
      }
      return { delta, reasons };
    },
    targetPage: "/engines/tanks",
  },

  PVCO: {
    type: "PVCO",
    label: LEAD_ENGINE_LABELS.PVCO,
    leadType: "BOTH",
    briefing:
      "This lead should be a pressure-pipeline opportunity for PVCO/O-PVC pipes: bulk water supply, transmission or pumping mains, rural/industrial water schemes, irrigation modernisation, smart-city water, townships and industrial parks with water infrastructure — or the water EPC/PHE/irrigation contractors, consultants and distributors serving them. Strong signals: water-supply DPR, pumping-main or pressure-pipeline requirement, large diameters, WTP projects, pipeline replacement, EPC award, consultant specification, BOQ mentioning PVC-O/O-PVC/DI-alternative/HDPE-alternative, pumping-energy or corrosion concerns. Specification conversion is the key play — note the competing material and whether the spec can still be influenced (pre-BOQ/design stage is best). In engineData capture pipelineLengthKm, diameterRangeMm, pressureClass, competingMaterial and specificationStatus when stated.",
    defaultGeographies: ["Odisha", "Bangladesh"],
    variantTemplates: {
      ANNOUNCEMENT: "{geography} bulk water supply pipeline project pumping main announced",
      APPROVAL: "{geography} water supply scheme DPR approved transmission main",
      CONSULTANT_APPOINTMENT: "{geography} water supply project design consultant appointed",
      CONTRACTOR_AWARD: "{geography} water supply pipeline EPC contract awarded crore",
      PROCUREMENT: "{geography} large diameter pressure pipe procurement water transmission",
      HISTORICAL: "{geography} water EPC contractor completed pipeline projects portfolio",
      MAINTENANCE: "{geography} old water pipeline replacement leakage corrosion project",
    },
    prequalKeywords: {
      demand: ["pipeline", "water supply", "pumping", "transmission", "rising main", "water treatment", "irrigation", "epc", "dpr", "pressure pipe"],
      disqualify: [],
    },
    productCategories: ["PVCO/O-PVC pipes", "HDPE/MDPE pipes", "PE 63/80/100 pipes"],
    strategicProducts: ["PVCO/O-PVC pipes"],
    personaPriorities: ["CONSULTANT", "PROJECT", "PROCUREMENT", "MEP", "OWNER_DIRECTOR"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      if (hasSignal(inputs, "WATER_INFRASTRUCTURE_PROJECT") || hasOpportunity(inputs, "PVCO/O-PVC pipes")) {
        delta += 3;
        reasons.push("Pressure pipeline requirement confirmed (+3)");
      }
      const data = inputs.engineData;
      if (num(data, "pipelineLengthKm") || num(data, "diameterRangeMm") || data?.["pressureClass"]) {
        delta += 2;
        reasons.push("Diameter/length/pressure data available (+2)");
      }
      if (hasChainRole(inputs, "MEP_CONSULTANT", "PMC", "ARCHITECT")) {
        delta += 2;
        reasons.push("Consultant identified — specification route (+2)");
      }
      if (["DESIGN_STAGE", "CONSULTANT_APPOINTED", "APPROVAL_PENDING", "ANNOUNCED"].includes(inputs.projectStage) && hasSignal(inputs, "WATER_INFRASTRUCTURE_PROJECT")) {
        delta += 1;
        reasons.push("Pre-BOQ stage — spec can be influenced (+1)");
      }
      return { delta, reasons };
    },
    targetPage: "/engines/pvco",
  },

  PLB_DUCT: {
    type: "PLB_DUCT",
    label: LEAD_ENGINE_LABELS.PLB_DUCT,
    leadType: "DOMESTIC",
    briefing:
      "This lead should be a telecom/utility infrastructure opportunity needing PLB HDPE duct, microduct or DWC duct: BharatNet and state fibre-grid packages, BSNL/RailTel/PowerGrid/GAIL fibre routes, FTTH and ISP rollouts, highway and smart-city ducting, city-gas fibre. The BUYER is usually the OFC laying contractor who won the package, not the operator. Strong signals: a named fibre or duct package, route length in km, duct OD/silicore specification, an awarded laying contractor, an approved-vendor window. Note that 'duct' alone returns HVAC — require telecom/fibre context. In engineData capture routeLengthKm, ductSpec, packageName and operator when stated.",
    defaultGeographies: ["West Bengal", "Odisha"],
    variantTemplates: {
      PROCUREMENT: "{geography} optical fibre cable laying tender PLB duct supply",
      CONTRACTOR_AWARD: "{geography} BharatNet fibre package contract awarded contractor {year}",
      ANNOUNCEMENT: "{geography} state fibre grid optical fibre network project {year}",
      VENDOR_REGISTRATION: "{geography} telecom duct approved vendor registration BSNL RailTel",
      CONSTRUCTION_PROGRESS: "{geography} fibre route trenching duct laying underway",
      EXPANSION: "{geography} FTTH broadband network expansion rollout {year}",
    },
    prequalKeywords: {
      demand: ["optical fibre", "optic fiber", "ofc", "bharatnet", "fibre", "duct", "telecom", "broadband", "ftth", "conduit", "microduct"],
      disqualify: ["air duct", "hvac", "ventilation duct", "duct cleaning"],
    },
    productCategories: ["PLB ducts", "HDPE/MDPE pipes", "PE 63/80/100 pipes"],
    strategicProducts: ["PLB ducts"],
    personaPriorities: ["PROJECT", "PROCUREMENT", "PLANT_OPERATIONS", "OWNER_DIRECTOR"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      if (hasSignal(inputs, "PROCUREMENT_NOTICE", "CONTRACTOR_AWARD")) {
        delta += 3;
        reasons.push("Fibre/duct package tendered or awarded (+3)");
      }
      const km = num(inputs.engineData, "routeLengthKm");
      if (km && km >= 100) {
        delta += 3;
        reasons.push(`Route ~${km} km (+3)`);
      } else if (km && km >= 20) {
        delta += 1;
        reasons.push(`Route ~${km} km (+1)`);
      }
      if (hasChainRole(inputs, "MAIN_CONTRACTOR", "EPC", "SPECIALIST_CONTRACTOR")) {
        delta += 2;
        reasons.push("Laying contractor identified — the actual duct buyer (+2)");
      }
      if (inputs.engineData?.["ductSpec"]) {
        delta += 1;
        reasons.push("Duct specification stated (+1)");
      }
      return { delta, reasons };
    },
    targetPage: "/engines/plb-duct",
  },

  BOREWELL_SYSTEMS: {
    type: "BOREWELL_SYSTEMS",
    label: LEAD_ENGINE_LABELS.BOREWELL_SYSTEMS,
    leadType: "BOTH",
    briefing:
      "This lead should be a borewell/tubewell opportunity needing column pipe, casing pipe, screen pipe or riser: Jal Jeevan Mission borewell packages, PHED tubewell tenders, agriculture/irrigation bore programmes, borewell drilling contractors, submersible pump dealers and OEMs. Column pipe is specified by load class, so capture the class or standard. The department rarely buys pipe directly — the drilling contractor or pump dealer does. In engineData capture boreCount, boreDepthMetres, pipeClass and pumpBrand when stated.",
    defaultGeographies: ["Bihar", "Uttar Pradesh"],
    variantTemplates: {
      PROCUREMENT: "{geography} tubewell borewell column pipe casing pipe tender {year}",
      CONTRACTOR_AWARD: "{geography} Jal Jeevan Mission borewell drilling package awarded {year}",
      ANNOUNCEMENT: "{geography} tubewell drinking water scheme sanctioned {year}",
      PRODUCT_LISTING: "{geography} submersible pump dealer column pipe casing distributor",
      DISTRIBUTOR_BRANDS: "{geography} borewell pipe dealer brands submersible pump stockist",
      EXPANSION: "{geography} borewell drilling contractor new rig expansion {year}",
    },
    prequalKeywords: {
      // "drilling" alone is dominated by oil and gas: it returned Halliburton in
      // Greenland and Chevron in Malaysia. Water-drilling vocabulary only.
      demand: ["borewell", "tubewell", "column pipe", "casing pipe", "submersible", "bore well", "handpump", "hand pump", "jal jeevan", "water supply scheme"],
      disqualify: ["oil well", "gas well", "offshore drilling", "oil rig", "drillship", "borewell cleaning service"],
    },
    productCategories: ["Column/casing pipes", "Borewell/casing/column pipes", "PVC/uPVC pipes", "HDPE/MDPE pipes"],
    strategicProducts: ["Column/casing pipes"],
    personaPriorities: ["OWNER_DIRECTOR", "PURCHASE", "PROCUREMENT", "PLANT_OPERATIONS"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      if (hasSignal(inputs, "PROCUREMENT_NOTICE", "CONTRACTOR_AWARD")) {
        delta += 3;
        reasons.push("Borewell/tubewell package live (+3)");
      }
      const bores = num(inputs.engineData, "boreCount");
      if (bores && bores >= 100) {
        delta += 3;
        reasons.push(`~${bores} bores (+3)`);
      } else if (bores && bores >= 20) {
        delta += 1;
        reasons.push(`~${bores} bores (+1)`);
      }
      if (hasSignal(inputs, "DISTRIBUTOR_PRODUCT_LISTING", "COMPETITOR_BRAND_LISTING")) {
        delta += 2;
        reasons.push("Pump/pipe dealer — pipe follows the pump (+2)");
      }
      if (inputs.engineData?.["pipeClass"]) {
        delta += 1;
        reasons.push("Pipe class specified (+1)");
      }
      return { delta, reasons };
    },
    targetPage: "/engines/borewell",
  },

  SWR_DRAINAGE: {
    type: "SWR_DRAINAGE",
    label: LEAD_ENGINE_LABELS.SWR_DRAINAGE,
    leadType: "BOTH",
    briefing:
      "This lead should be a building or scheme buying soil/waste/rainwater piping: housing schemes, towers at finishing stage, hospitals, hostels, toilet-block programmes, municipal sanitation works, plumbing contractors and sanitaryware dealers. SWR is bought at FINISHING stage, not at foundation — a project that has just broken ground is too early. Capture unit, tower or toilet-block count so the volume is real. The plumbing contractor or dealer buys, not usually the developer. In engineData capture unitCount, towerCount, toiletBlockCount and pipeSizes when stated.",
    defaultGeographies: ["West Bengal", "Odisha"],
    variantTemplates: {
      PROCUREMENT: "{geography} SWR soil waste rainwater pipe supply tender {year}",
      CONTRACTOR_AWARD: "{geography} plumbing sanitary package contract awarded {year}",
      CONSTRUCTION_PROGRESS: "{geography} housing project finishing stage internal plumbing {year}",
      ANNOUNCEMENT: "{geography} housing scheme toilet blocks sanctioned units {year}",
      PRODUCT_LISTING: "{geography} sanitaryware dealer SWR drainage pipe distributor",
      MAINTENANCE: "{geography} building drainage line replacement rehabilitation {year}",
    },
    prequalKeywords: {
      demand: ["swr", "soil waste", "rainwater pipe", "drainage", "plumbing", "sanitary", "toilet", "housing", "hostel", "sewerage"],
      disqualify: ["drain cleaning service", "blocked drain", "septic tank cleaning"],
    },
    productCategories: ["SWR pipes and drainage", "PVC/uPVC pipes", "PTMT taps/fittings"],
    strategicProducts: ["SWR pipes and drainage"],
    personaPriorities: ["PROCUREMENT", "PURCHASE", "PROJECT", "MEP", "OWNER_DIRECTOR"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      // SWR is bought late. Finishing stage is worth more than an award.
      if (["FINISHING", "PLUMBING_DRAINAGE_INSTALLATION", "TESTING_COMMISSIONING"].includes(inputs.projectStage)) {
        delta += 3;
        reasons.push("Finishing/plumbing stage — SWR bought now (+3)");
      }
      if (hasSignal(inputs, "PLUMBING_AWARD", "MEP_AWARD")) {
        delta += 3;
        reasons.push("Plumbing/sanitary package awarded (+3)");
      }
      const units = num(inputs.engineData, "unitCount");
      if (units && units >= 500) {
        delta += 2;
        reasons.push(`~${units} units (+2)`);
      }
      if (hasChainRole(inputs, "SPECIALIST_CONTRACTOR", "MAIN_CONTRACTOR", "DISTRIBUTOR_DEALER")) {
        delta += 2;
        reasons.push("Plumbing contractor or dealer route identified (+2)");
      }
      return { delta, reasons };
    },
    targetPage: "/engines/swr",
  },

  HDPE_MDPE: {
    type: "HDPE_MDPE",
    label: LEAD_ENGINE_LABELS.HDPE_MDPE,
    leadType: "BOTH",
    briefing:
      "This lead should be a polyethylene pipe opportunity — HDPE for water/sewerage/irrigation, or MDPE for CITY GAS DISTRIBUTION. Treat gas and water as different opportunities: they have different grades, colours, approvals (PNGRB for gas) and buyers. Strong signals: a CGD geographical-area rollout, a PNG network package, a JJM distribution package, a stated pressure class or SDR, an appointed network contractor. Always record whether the scope is GAS or WATER. In engineData capture serviceType (GAS|WATER), pressureClass, sdr, networkLengthKm and licensee when stated.",
    defaultGeographies: ["West Bengal", "Odisha"],
    variantTemplates: {
      PROCUREMENT: "{geography} HDPE MDPE pipe supply tender water distribution {year}",
      CONTRACTOR_AWARD: "{geography} city gas distribution network contract awarded {year}",
      ANNOUNCEMENT: "{geography} PNGRB city gas distribution geographical area rollout {year}",
      APPROVAL: "{geography} water supply distribution DPR approved PE 100 pipeline",
      VENDOR_REGISTRATION: "{geography} approved vendor HDPE MDPE pipe utility empanelment",
      CONSULTANT_APPOINTMENT: "{geography} water supply network design consultant appointed {year}",
    },
    prequalKeywords: {
      demand: ["hdpe", "mdpe", "polyethylene", "pe 100", "pe100", "city gas", "png", "cgd", "water distribution", "pipeline", "irrigation"],
      disqualify: ["plastic recycling", "hdpe sheet", "scrap"],
    },
    productCategories: ["HDPE/MDPE pipes", "MDPE gas distribution pipes", "PE 63/80/100 pipes", "PVCO/O-PVC pipes"],
    strategicProducts: ["HDPE/MDPE pipes", "MDPE gas distribution pipes"],
    personaPriorities: ["PROCUREMENT", "PROJECT", "CONSULTANT", "MEP", "OWNER_DIRECTOR"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      if (hasSignal(inputs, "PROCUREMENT_NOTICE", "WATER_INFRASTRUCTURE_PROJECT")) {
        delta += 3;
        reasons.push("Distribution package live (+3)");
      }
      // Gas work is gated on PNGRB-compliant grades, so a confirmed gas scope is
      // a stronger and less contested signal than generic water pipe demand.
      if (String(inputs.engineData?.["serviceType"] ?? "").toUpperCase() === "GAS") {
        delta += 2;
        reasons.push("City-gas scope — MDPE grade, narrower supplier field (+2)");
      }
      if (inputs.engineData?.["pressureClass"] || inputs.engineData?.["sdr"]) {
        delta += 2;
        reasons.push("Pressure class / SDR specified (+2)");
      }
      if (hasChainRole(inputs, "EPC", "MAIN_CONTRACTOR")) {
        delta += 1;
        reasons.push("Network contractor identified (+1)");
      }
      return { delta, reasons };
    },
    targetPage: "/engines/hdpe-mdpe",
  },

  EPC_CONTRACTOR: {
    type: "EPC_CONTRACTOR",
    label: LEAD_ENGINE_LABELS.EPC_CONTRACTOR,
    leadType: "DOMESTIC",
    briefing:
      "This lead should be a contractor or EPC firm that has JUST WON work containing piping, water or MEP scope — an LOA, work order, L1 declaration, JV/consortium award or a subcontract package now being placed. These convert fastest because the budget already exists and the buyer is a company rather than a portal. Identify the winning firm, the project, the piping scope inside it, and the procurement contact. NEVER treat the headline contract value as addressable — only the pipe scope is. A general growth or share-price story is not an award.",
    defaultGeographies: ["West Bengal", "Odisha"],
    variantTemplates: {
      CONTRACTOR_AWARD: "{geography} contractor bags order crore water pipeline project {year}",
      ANNOUNCEMENT: "{geography} EPC company wins contract letter of award {year}",
      PROCUREMENT: "{geography} contractor subcontract package plumbing piping tender {year}",
      HIRING: "{geography} EPC contractor hiring procurement manager projects {year}",
      VENDOR_REGISTRATION: "{geography} EPC contractor vendor registration supplier empanelment",
      EXPANSION: "{geography} construction company order book projects won {year}",
    },
    prequalKeywords: {
      demand: ["awarded", "wins", "bags", "order", "contract", "loa", "work order", "epc", "contractor", "consortium", "joint venture", "l1"],
      disqualify: ["share price", "stock recommendation", "buy sell rating", "ipo allotment"],
    },
    productCategories: ["PVC/uPVC pipes", "HDPE/MDPE pipes", "PVCO/O-PVC pipes", "SWR pipes and drainage", "CPVC pipes and fittings"],
    strategicProducts: ["PVCO/O-PVC pipes", "HDPE/MDPE pipes"],
    personaPriorities: ["PROCUREMENT", "PURCHASE", "PROJECT", "OWNER_DIRECTOR", "MEP"],
    scoringModifier: (inputs) => {
      const reasons: string[] = [];
      let delta = 0;
      if (hasSignal(inputs, "CONTRACTOR_AWARD", "MEP_AWARD", "PLUMBING_AWARD")) {
        delta += 4;
        reasons.push("Award confirmed — budget already exists (+4)");
      }
      if (hasChainRole(inputs, "EPC", "MAIN_CONTRACTOR")) {
        delta += 2;
        reasons.push("Winning contractor identified (+2)");
      }
      if (inputs.opportunities.some((o) => o.confidence === "HIGH")) {
        delta += 2;
        reasons.push("Piping scope separated from headline contract value (+2)");
      }
      // An award with no identified pipe scope is a news story, not a lead.
      if (inputs.opportunities.length === 0) {
        delta -= 3;
        reasons.push("No piping scope identified inside the won contract (-3)");
      }
      return { delta, reasons };
    },
    targetPage: "/engines/epc",
  },
};

export function engineConfig(type: string): EngineConfig {
  return ENGINE_REGISTRY[(type as LeadEngineType) in ENGINE_REGISTRY ? (type as LeadEngineType) : "DOMESTIC_PROJECT"];
}

export function isLeadEngineType(value: string): value is LeadEngineType {
  return (LEAD_ENGINE_TYPES as readonly string[]).includes(value);
}

// Which engines feed the shared /engines/[engine] page, keyed by URL slug.
export const ENGINE_PAGE_SLUGS: Record<string, LeadEngineType> = {
  hydroponics: "HYDROPONICS",
  "plant-guard": "PLANT_GUARD",
  siphonic: "SIPHONIC_DRAINAGE",
  "suction-hose": "SUCTION_HOSE",
  tanks: "TANKS",
  pvco: "PVCO",
  "plb-duct": "PLB_DUCT",
  borewell: "BOREWELL_SYSTEMS",
  swr: "SWR_DRAINAGE",
  "hdpe-mdpe": "HDPE_MDPE",
  epc: "EPC_CONTRACTOR",
};

// Stages considered "MEP/roofing package active" for procurement-timing scoring.
export const PACKAGE_ACTIVE_STAGES: ProjectStage[] = [
  "MAIN_CONTRACTOR_APPOINTED",
  "MEP_TENDERING",
  "MEP_CONTRACTOR_APPOINTED",
  "ROOFING_ENVELOPE",
  "PLUMBING_DRAINAGE_INSTALLATION",
  "UTILITY_INSTALLATION",
];
