// Curated industry-code seed for the v3 account universe. NOT scraped — a
// hand-picked high-fit starter set across the spec's target groups, with
// Ori-Plast ProductIndustryFit rows and a few illustrative crosswalks
// (NIC 2025 ↔ NIC 2008 legacy, NIC ↔ ISIC). Extend over time.

import type { PrismaClient } from "@prisma/client";

type FitSeed = {
  product: string;
  role?: string;
  requirement?: string;
  frequency?: string; // DemandFrequency
  orderBand?: string; // OpportunitySizeBand
  demandClass?: string; // DemandClass
  fitScore: number;
  campaignType?: string; // CampaignType
};

type CodeSeed = {
  system: string;
  version?: string;
  section?: string;
  division?: string;
  group?: string;
  code: string;
  description: string;
  country?: string;
  fits: FitSeed[];
  // NIC 2008 legacy code this NIC 2025 code maps to (illustrative crosswalk)
  nic2008?: string;
  // ISIC code this maps to (illustrative crosswalk)
  isic?: string;
};

// High-fit NIC 2025 groups. fitScore reflects how strongly the industry consumes
// Ori-Plast products (piping, drainage, tanks, fittings, agri, hydroponics…).
const NIC2025: CodeSeed[] = [
  {
    system: "NIC2025", version: "2025", section: "F", division: "41", group: "410", code: "41001",
    description: "Construction of residential buildings", country: "IN", nic2008: "41001", isic: "4100",
    fits: [
      { product: "CPVC pipes and fittings", role: "Buyer/Contractor", requirement: "Plumbing riser & distribution", frequency: "PERIODIC", orderBand: "HIGH", demandClass: "PROJECT", fitScore: 90 },
      { product: "SWR pipes and drainage", role: "Buyer/Contractor", frequency: "PERIODIC", orderBand: "HIGH", demandClass: "PROJECT", fitScore: 88 },
      { product: "Tanks and water management", frequency: "PERIODIC", orderBand: "MEDIUM", demandClass: "PROJECT", fitScore: 80 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "F", division: "41", group: "410", code: "41002",
    description: "Construction of commercial & industrial buildings", country: "IN", nic2008: "41002", isic: "4100",
    fits: [
      { product: "CPVC pipes and fittings", orderBand: "HIGH", demandClass: "PROJECT", fitScore: 88 },
      { product: "Siphonic roof drainage systems", requirement: "Large-roof rainwater drainage", orderBand: "HIGH", demandClass: "PROJECT", fitScore: 82 },
      { product: "HDPE/MDPE pipes", orderBand: "MEDIUM", demandClass: "PROJECT", fitScore: 75 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "F", division: "42", group: "422", code: "42201",
    description: "Construction of water & sewerage utility projects", country: "IN", nic2008: "42201", isic: "4220",
    fits: [
      { product: "PVCO/O-PVC pipes", requirement: "Pressure transmission mains", orderBand: "HIGH", demandClass: "PROJECT", fitScore: 92, campaignType: "PRODUCT_SPECIFIC" },
      { product: "HDPE/MDPE pipes", orderBand: "HIGH", demandClass: "PROJECT", fitScore: 85 },
      { product: "PE 63/80/100 pipes", orderBand: "HIGH", demandClass: "PROJECT", fitScore: 82 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "F", division: "43", group: "432", code: "43221",
    description: "Plumbing, heat & air-conditioning installation (MEP)", country: "IN", nic2008: "43221", isic: "4322",
    fits: [
      { product: "CPVC pipes and fittings", role: "Contractor", frequency: "CONTINUOUS", orderBand: "HIGH", demandClass: "RECURRING", fitScore: 95, campaignType: "COMPETITOR_CHANNEL_MAPPING" },
      { product: "SWR pipes and drainage", frequency: "CONTINUOUS", orderBand: "HIGH", demandClass: "RECURRING", fitScore: 90 },
      { product: "PVC/uPVC pipes", frequency: "CONTINUOUS", orderBand: "MEDIUM", demandClass: "RECURRING", fitScore: 85 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "E", division: "36", group: "360", code: "36001",
    description: "Water collection, treatment & supply", country: "IN", nic2008: "36001", isic: "3600",
    fits: [
      { product: "PVCO/O-PVC pipes", orderBand: "HIGH", demandClass: "PROJECT", fitScore: 88 },
      { product: "HDPE/MDPE pipes", frequency: "PERIODIC", orderBand: "HIGH", demandClass: "BOTH", fitScore: 84 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "A", division: "01", group: "011", code: "01110",
    description: "Growing of cereals & other crops (irrigated agriculture)", country: "IN", nic2008: "01110", isic: "0111",
    fits: [
      { product: "Sprinkler pipes", role: "Buyer", frequency: "SEASONAL", orderBand: "MEDIUM", demandClass: "RECURRING", fitScore: 78 },
      { product: "HDPE/MDPE pipes", frequency: "SEASONAL", orderBand: "MEDIUM", demandClass: "RECURRING", fitScore: 74 },
      { product: "Garden/suction hose", frequency: "SEASONAL", orderBand: "LOW", demandClass: "RECURRING", fitScore: 70 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "A", division: "01", group: "013", code: "01300",
    description: "Plant propagation & nurseries", country: "IN", nic2008: "01300", isic: "0130",
    fits: [
      { product: "Plant and sapling guards", role: "Buyer", frequency: "SEASONAL", orderBand: "MEDIUM", demandClass: "RECURRING", fitScore: 86, campaignType: "PRODUCT_SPECIFIC" },
      { product: "NFT hydroponic channels", orderBand: "MEDIUM", demandClass: "BOTH", fitScore: 72 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "A", division: "01", group: "012", code: "01270",
    description: "Growing of beverage crops (tea, coffee)", country: "IN", nic2008: "01270", isic: "0127",
    fits: [
      { product: "Plant and sapling guards", role: "Estate buyer", requirement: "Replantation sapling protection", frequency: "SEASONAL", orderBand: "HIGH", demandClass: "RECURRING", fitScore: 88, campaignType: "PRODUCT_SPECIFIC" },
      { product: "Sprinkler pipes", frequency: "SEASONAL", orderBand: "MEDIUM", demandClass: "RECURRING", fitScore: 68 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "H", division: "52", group: "521", code: "52101",
    description: "Warehousing & storage (logistics parks)", country: "IN", nic2008: "63012", isic: "5210",
    fits: [
      { product: "Siphonic roof drainage systems", role: "Developer", requirement: "Large PEB-roof drainage", orderBand: "HIGH", demandClass: "PROJECT", fitScore: 90, campaignType: "PRODUCT_SPECIFIC" },
      { product: "SWR pipes and drainage", orderBand: "MEDIUM", demandClass: "PROJECT", fitScore: 72 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "I", division: "55", group: "551", code: "55101",
    description: "Hotels & resorts", country: "IN", nic2008: "55101", isic: "5510",
    fits: [
      { product: "CPVC pipes and fittings", orderBand: "MEDIUM", demandClass: "PROJECT", fitScore: 82 },
      { product: "Orange premium bath fittings", orderBand: "MEDIUM", demandClass: "PROJECT", fitScore: 78 },
      { product: "Tanks and water management", orderBand: "MEDIUM", demandClass: "PROJECT", fitScore: 76 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "Q", division: "86", group: "861", code: "86100",
    description: "Hospital activities", country: "IN", nic2008: "86100", isic: "8610",
    fits: [
      { product: "CPVC pipes and fittings", orderBand: "HIGH", demandClass: "PROJECT", fitScore: 84 },
      { product: "SWR pipes and drainage", orderBand: "MEDIUM", demandClass: "PROJECT", fitScore: 78 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "A", division: "01", group: "013", code: "01301",
    description: "Greenhouse / protected & hydroponic cultivation", country: "IN", nic2008: "01300", isic: "0130",
    fits: [
      { product: "NFT hydroponic channels", role: "Integrator/Farm", requirement: "NFT growing channels", orderBand: "HIGH", demandClass: "BOTH", fitScore: 92, campaignType: "PRODUCT_SPECIFIC" },
      { product: "PVC/uPVC pipes", orderBand: "MEDIUM", demandClass: "PROJECT", fitScore: 70 },
      { product: "Tanks and water management", orderBand: "MEDIUM", demandClass: "PROJECT", fitScore: 68 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "G", division: "46", group: "467", code: "46732",
    description: "Wholesale of pipes, sanitaryware & building materials", country: "IN", nic2008: "46732", isic: "4663",
    fits: [
      { product: "PVC/uPVC pipes", role: "Distributor", frequency: "CONTINUOUS", orderBand: "HIGH", demandClass: "RECURRING", fitScore: 90, campaignType: "COMPETITOR_CHANNEL_MAPPING" },
      { product: "CPVC pipes and fittings", frequency: "CONTINUOUS", orderBand: "HIGH", demandClass: "RECURRING", fitScore: 88 },
      { product: "Tanks and water management", frequency: "CONTINUOUS", orderBand: "MEDIUM", demandClass: "RECURRING", fitScore: 80 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "C", division: "28", group: "281", code: "28131",
    description: "Manufacture of pumps for liquids", country: "IN", nic2008: "28131", isic: "2813",
    fits: [
      { product: "Garden/suction hose", role: "OEM/Distributor", frequency: "CONTINUOUS", orderBand: "MEDIUM", demandClass: "RECURRING", fitScore: 84, campaignType: "PRODUCT_SPECIFIC" },
      { product: "Borewell/casing/column pipes", orderBand: "MEDIUM", demandClass: "RECURRING", fitScore: 72 },
    ],
  },
  {
    system: "NIC2025", version: "2025", section: "B", division: "08", group: "081", code: "08100",
    description: "Quarrying of stone, sand & clay (dewatering)", country: "IN", nic2008: "08100", isic: "0810",
    fits: [
      { product: "Garden/suction hose", role: "Contractor", requirement: "Dewatering suction/delivery hose", frequency: "CONTINUOUS", orderBand: "MEDIUM", demandClass: "RECURRING", fitScore: 76 },
    ],
  },
];

// ISIC anchor codes (for export-market crosswalks) — thin descriptors.
const ISIC: CodeSeed[] = [
  { system: "ISIC", version: "Rev4", code: "4100", description: "Construction of buildings", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "4220", description: "Construction of utility projects", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "4322", description: "Plumbing, heat & air-conditioning installation", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "3600", description: "Water collection, treatment & supply", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "0130", description: "Plant propagation", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "0111", description: "Growing of cereals", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "0127", description: "Growing of beverage crops", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "5210", description: "Warehousing & storage", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "5510", description: "Short-term accommodation", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "8610", description: "Hospital activities", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "4663", description: "Wholesale of construction materials", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "2813", description: "Manufacture of pumps", country: "GLOBAL", fits: [] },
  { system: "ISIC", version: "Rev4", code: "0810", description: "Quarrying of stone, sand & clay", country: "GLOBAL", fits: [] },
];

export async function seedIndustryCodes(prisma: PrismaClient): Promise<{ codes: number; fits: number; crosswalks: number }> {
  let codes = 0;
  let fits = 0;
  let crosswalks = 0;

  // Upsert ISIC anchors first so NIC→ISIC crosswalks can resolve.
  const isicByCode = new Map<string, string>();
  for (const c of ISIC) {
    const row = await prisma.industryCode.upsert({
      where: { system_code: { system: c.system, code: c.code } },
      update: { description: c.description },
      create: {
        system: c.system, version: c.version, code: c.code, description: c.description,
        countryApplicability: c.country ?? "GLOBAL", status: "ACTIVE",
      },
    });
    isicByCode.set(c.code, row.id);
    codes++;
  }

  for (const c of NIC2025) {
    const row = await prisma.industryCode.upsert({
      where: { system_code: { system: c.system, code: c.code } },
      update: { description: c.description, section: c.section, division: c.division, group: c.group },
      create: {
        system: c.system, version: c.version, section: c.section, division: c.division, group: c.group,
        code: c.code, description: c.description, countryApplicability: c.country ?? "IN", status: "ACTIVE",
      },
    });
    codes++;

    // Product fits
    for (const f of c.fits) {
      // ProductIndustryFit has no natural unique key beyond (code, product); emulate upsert.
      const existing = await prisma.productIndustryFit.findFirst({ where: { industryCodeId: row.id, product: f.product } });
      const data = {
        industryCodeId: row.id,
        product: f.product,
        customerRole: f.role ?? null,
        typicalRequirement: f.requirement ?? null,
        requirementFrequency: f.frequency ?? "UNKNOWN",
        orderPotentialBand: f.orderBand ?? "UNKNOWN",
        demandClass: f.demandClass ?? "PROJECT",
        fitScore: f.fitScore,
        recommendedCampaignType: f.campaignType ?? "INDUSTRY_CODE_UNIVERSE",
      };
      if (existing) await prisma.productIndustryFit.update({ where: { id: existing.id }, data });
      else await prisma.productIndustryFit.create({ data });
      fits++;
    }

    // Legacy NIC 2008 crosswalk (create the legacy code if missing)
    if (c.nic2008) {
      const legacy = await prisma.industryCode.upsert({
        where: { system_code: { system: "NIC2008", code: c.nic2008 } },
        update: {},
        create: { system: "NIC2008", version: "2008", code: c.nic2008, description: `${c.description} (NIC 2008)`, countryApplicability: "IN", status: "LEGACY" },
      });
      codes++;
      await prisma.industryCrosswalk.upsert({
        where: { fromCodeId_toCodeId: { fromCodeId: row.id, toCodeId: legacy.id } },
        update: {},
        create: { fromCodeId: row.id, toCodeId: legacy.id, relationType: "EXACT", confidence: 0.9 },
      });
      crosswalks++;
    }

    // NIC → ISIC crosswalk
    if (c.isic && isicByCode.has(c.isic)) {
      await prisma.industryCrosswalk.upsert({
        where: { fromCodeId_toCodeId: { fromCodeId: row.id, toCodeId: isicByCode.get(c.isic)! } },
        update: {},
        create: { fromCodeId: row.id, toCodeId: isicByCode.get(c.isic)!, relationType: "RELATED", confidence: 0.85 },
      });
      crosswalks++;
    }
  }

  return { codes, fits, crosswalks };
}
