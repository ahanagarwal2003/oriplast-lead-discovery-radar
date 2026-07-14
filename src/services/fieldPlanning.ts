// Cold-canvassing / field prospecting (v3, Phase 4). Groups prospect accounts
// into a geographic cluster, scores the cluster, and generates a ranked visit
// plan. MVP: practical cluster grouping + a ranked visit list (no route
// optimisation) — it maximises qualified-opportunity potential per visit by
// ranking on structural fit and coverage gap.

import { prisma } from "@/lib/prisma";
import { CATALOGUE_BY_PRODUCT, type FieldClusterType } from "@/lib/constants";

// Per-cluster playbook: likely products, opening questions, docs to carry, and
// who to ask for. Keeps field reps focused on the right Ori-Plast pitch.
const CLUSTER_PLAYBOOK: Record<FieldClusterType, { products: string[]; personToAsk: string; openingQuestions: string[]; documents: string[] }> = {
  INDUSTRIAL_AREA: { products: ["HDPE/MDPE pipes", "CPVC pipes and fittings", "Tanks and water management"], personToAsk: "Maintenance / Purchase Head", openingQuestions: ["Any plant expansion or new shed planned?", "Who handles piping & water-storage procurement?", "Current pipe/tank brands used?"], documents: ["Ori-Plast HDPE/PE Pipes Catalogue", "Ori-Plast CPVC Systems Catalogue"] },
  CONSTRUCTION_CLUSTER: { products: ["CPVC pipes and fittings", "SWR pipes and drainage", "PVC/uPVC pipes"], personToAsk: "Site Engineer / MEP Contractor", openingQuestions: ["Which stage is the project at?", "When does plumbing/drainage procurement start?", "Who specifies the pipe brand?"], documents: ["Ori-Plast CPVC Systems Catalogue", "Ori-Plast SWR & Drainage Catalogue"] },
  DEALER_MARKET: { products: ["PVC/uPVC pipes", "CPVC pipes and fittings", "Tanks and water management"], personToAsk: "Owner / Proprietor", openingQuestions: ["Which pipe & fitting brands do you stock?", "Any gaps in your range?", "Interested in Ori-Plast dealership terms?"], documents: ["Ori-Plast PVC/uPVC Pipes Catalogue", "Ori-Plast Tanks & Water Management Catalogue"] },
  PLUMBING_SANITARYWARE_MARKET: { products: ["CPVC pipes and fittings", "PTMT taps/fittings", "Orange premium bath fittings"], personToAsk: "Owner / Counter Sales", openingQuestions: ["Which CPVC & bath-fitting brands sell most?", "Customer demand for premium fittings?", "Open to adding Orange fittings?"], documents: ["Ori-Plast PTMT & CP Fittings Catalogue", "Orange Premium Bath Fittings Catalogue"] },
  WAREHOUSING_CLUSTER: { products: ["Siphonic roof drainage systems", "SWR pipes and drainage", "HDPE/MDPE pipes"], personToAsk: "Project / Facilities Head", openingQuestions: ["Roof area and rainwater drainage design?", "Is a drainage consultant appointed?", "Any waterlogging issues on existing sheds?"], documents: ["Ori-Plast Siphonic Roof Drainage Catalogue"] },
  HOSPITAL_HOTEL_CLUSTER: { products: ["CPVC pipes and fittings", "Tanks and water management", "Orange premium bath fittings"], personToAsk: "Facility Manager / Projects", openingQuestions: ["Any new block or renovation planned?", "Water-storage & plumbing upgrade needs?", "Who approves plumbing material?"], documents: ["Ori-Plast CPVC Systems Catalogue", "Orange Premium Bath Fittings Catalogue"] },
  RESIDENTIAL_ZONE: { products: ["CPVC pipes and fittings", "SWR pipes and drainage", "PTMT taps/fittings"], personToAsk: "Builder / Contractor", openingQuestions: ["How many units under construction?", "Plumbing procurement timeline?", "Current CPVC brand?"], documents: ["Ori-Plast CPVC Systems Catalogue", "Ori-Plast SWR & Drainage Catalogue"] },
  IRRIGATION_PUMP_MARKET: { products: ["Garden/suction hose", "Sprinkler pipes", "HDPE/MDPE pipes", "Borewell/casing/column pipes"], personToAsk: "Owner / Dealer", openingQuestions: ["Which pump & hose brands do you sell?", "Seasonal irrigation demand?", "Interested in Ori-Plast suction hose?"], documents: ["Ori-Plast Agriculture & Sprinkler Catalogue"] },
  TEA_REGION: { products: ["Plant and sapling guards", "Sprinkler pipes", "HDPE/MDPE pipes"], personToAsk: "Estate Manager", openingQuestions: ["Replantation or new-planting plans?", "Sapling protection method today?", "Brush-cutter / weeding practice?"], documents: ["Ori-Plast Plant Guard Catalogue"] },
  NURSERY_CLUSTER: { products: ["Plant and sapling guards", "Garden/suction hose", "NFT hydroponic channels"], personToAsk: "Owner / Nursery In-charge", openingQuestions: ["Annual sapling volume?", "Any protected-cultivation setup?", "Sapling guard requirement?"], documents: ["Ori-Plast Plant Guard Catalogue", "Ori-Plast Hydroponics & NFT Channels Catalogue"] },
  GREENHOUSE_CLUSTER: { products: ["NFT hydroponic channels", "PVC/uPVC pipes", "Tanks and water management"], personToAsk: "Farm Manager / Integrator", openingQuestions: ["Growing method (NFT/DWC/media)?", "Expansion or new polyhouse planned?", "Channel & piping supplier today?"], documents: ["Ori-Plast Hydroponics & NFT Channels Catalogue"] },
  BOREWELL_MARKET: { products: ["Borewell/casing/column pipes", "Garden/suction hose", "HDPE/MDPE pipes"], personToAsk: "Owner / Rig Operator", openingQuestions: ["Monthly borewell/casing volume?", "Column-pipe brand used?", "Suction-hose requirement?"], documents: ["Ori-Plast Borewell & Column Pipes Catalogue"] },
  ROOFING_PEB_CLUSTER: { products: ["Siphonic roof drainage systems", "SWR pipes and drainage"], personToAsk: "Roofing / PEB Contractor", openingQuestions: ["Typical roof areas handled?", "Siphonic vs conventional drainage?", "Any drainage consultant tie-ups?"], documents: ["Ori-Plast Siphonic Roof Drainage Catalogue"] },
  INDUSTRIAL_PARK: { products: ["HDPE/MDPE pipes", "PVCO/O-PVC pipes", "Tanks and water management"], personToAsk: "Estate / Utilities Office", openingQuestions: ["New units coming up?", "Common water-supply / drainage infra?", "Who procures utility piping?"], documents: ["Ori-Plast HDPE/PE Pipes Catalogue", "Ori-Plast PVCO Pressure Pipes Catalogue"] },
  PROJECT_SITE: { products: ["CPVC pipes and fittings", "SWR pipes and drainage", "PVCO/O-PVC pipes"], personToAsk: "Site / Procurement In-charge", openingQuestions: ["Current construction stage?", "MEP/plumbing package status?", "Material approval process?"], documents: ["Ori-Plast CPVC Systems Catalogue"] },
};

export interface FieldPlanParams {
  geography: string; // matched against account state or city
  clusterType: FieldClusterType;
  product?: string;
  owner?: string;
  maxVisits?: number;
  name?: string;
}

interface ClusterAccount {
  id: string;
  name: string;
  fitScore: number;
  city: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  competitorBrands: string | null;
  leadCount: number;
}

function scoreCluster(accounts: ClusterAccount[]): { distanceScore: number; opportunityScore: number; coverageGap: number; priorityScore: number; existingCoverage: number; competitorPresence: boolean } {
  const n = accounts.length;
  const density = Math.min(100, n * 8); // proxy for trip-worthiness (no real distances in MVP)
  const opportunityScore = n ? Math.round(accounts.reduce((s, a) => s + a.fitScore, 0) / n) : 0;
  const existingCoverage = accounts.filter((a) => a.leadCount > 0).length;
  const coverageGap = n ? Math.round(((n - existingCoverage) / n) * 100) : 0;
  const competitorPresence = accounts.some((a) => a.competitorBrands && a.competitorBrands !== "[]");
  const priorityScore = Math.round(0.4 * opportunityScore + 0.3 * density + 0.3 * coverageGap);
  return { distanceScore: density, opportunityScore, coverageGap, priorityScore, existingCoverage, competitorPresence };
}

// Build a field campaign + ranked visit cards for a geography/cluster type.
export async function generateFieldCampaign(params: FieldPlanParams) {
  const playbook = CLUSTER_PLAYBOOK[params.clusterType];
  const geo = params.geography.trim();
  const maxVisits = params.maxVisits ?? 15;

  const raw = await prisma.company.findMany({
    where: {
      OR: [{ state: { contains: geo } }, { city: { contains: geo } }],
      lifecycleStage: { notIn: ["REJECTED", "EXPORTED"] },
    },
    select: { id: true, name: true, fitScore: true, city: true, state: true, phone: true, email: true, competitorBrands: true, _count: { select: { leads: true } } },
    orderBy: { fitScore: "desc" },
    take: 200,
  });
  const accounts: ClusterAccount[] = raw.map((a) => ({ id: a.id, name: a.name, fitScore: a.fitScore, city: a.city, state: a.state, phone: a.phone, email: a.email, competitorBrands: a.competitorBrands, leadCount: a._count.leads }));

  const s = scoreCluster(accounts);
  const cluster = await prisma.fieldCluster.create({
    data: {
      name: `${geo} — ${params.clusterType}`,
      geography: geo,
      clusterType: params.clusterType,
      accountCount: accounts.length,
      productConcentration: JSON.stringify(playbook.products),
      competitorPresence: s.competitorPresence,
      existingCoverage: s.existingCoverage,
      distanceScore: s.distanceScore,
      opportunityScore: s.opportunityScore,
      coverageGap: s.coverageGap,
      priorityScore: s.priorityScore,
    },
  });

  const product = params.product ?? playbook.products[0];
  const catalogues = Array.from(new Set([...(CATALOGUE_BY_PRODUCT[product] ? [CATALOGUE_BY_PRODUCT[product]] : []), ...playbook.documents]));

  const campaign = await prisma.fieldCampaign.create({
    data: {
      name: params.name ?? `${geo} ${params.clusterType.replace(/_/g, " ").toLowerCase()} canvassing`,
      geography: geo,
      clusterId: cluster.id,
      clusterType: params.clusterType,
      product,
      priority: s.priorityScore >= 65 ? "HIGH" : s.priorityScore >= 45 ? "MEDIUM" : "LOW",
      documentsToCarry: JSON.stringify(catalogues),
      samplesToCarry: JSON.stringify(playbook.products.slice(0, 2)),
      owner: params.owner ?? null,
    },
  });

  // Rank visit cards by fit; untapped accounts (no lead yet) get a small boost.
  const ranked = [...accounts].sort((a, b) => b.fitScore + (b.leadCount ? 0 : 5) - (a.fitScore + (a.leadCount ? 0 : 5))).slice(0, maxVisits);
  for (const a of ranked) {
    await prisma.fieldVisit.create({
      data: {
        campaignId: campaign.id,
        companyId: a.id,
        siteName: a.name,
        address: [a.city, a.state].filter(Boolean).join(", ") || null,
        reason: a.leadCount ? "Existing lead — deepen relationship / confirm requirement" : `High structural fit (${a.fitScore}) — qualify current need`,
        likelyProduct: product,
        visitPriority: a.fitScore,
        contactAvailable: Boolean(a.phone || a.email),
        personToAsk: playbook.personToAsk,
        openingQuestions: JSON.stringify(playbook.openingQuestions),
        cataloguesToCarry: JSON.stringify(catalogues),
        expectedDurationMin: 30,
      },
    });
  }

  return { campaignId: campaign.id, clusterId: cluster.id, visits: ranked.length, accountsInCluster: accounts.length, priorityScore: s.priorityScore };
}

export { scoreCluster };
