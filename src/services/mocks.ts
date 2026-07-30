// Canned connector responses used when MOCK_CONNECTORS=true (or MOCK_<TOOL>=true).
// Realistic enough to exercise scoring, verification, dedup, enrichment and export
// end-to-end without spending a single API credit.

export const MOCK_TAVILY_DOMESTIC = [
  {
    title: "Ambuja Neotia to build 450-acre township in Siliguri, West Bengal — Phase 1 launch announced",
    url: "https://www.constructionworldindia.example/news/ambuja-neotia-siliguri-township",
    content:
      "Ambuja Neotia Group announced Phase 1 of its 450-acre integrated township near Siliguri, West Bengal, with residential towers, a hotel and a school. Construction to begin Q3 2026. MEP tendering for plumbing and drainage packages expected shortly.",
    score: 0.92,
  },
  {
    title: "Haldia food processing park expansion: 12 new units approved in West Bengal",
    url: "https://www.industrynews.example/haldia-food-park-expansion",
    content:
      "The Haldia industrial cluster will add 12 private food processing units. Developers cited water management and drainage infrastructure as key early procurement items. EPC contracts being finalised.",
    score: 0.88,
  },
  {
    title: "Adani logistics park in Ranchi, Jharkhand to start construction",
    url: "https://www.realtypulse.example/adani-ranchi-logistics-park",
    content:
      "A 90-acre logistics and warehousing park in Ranchi, Jharkhand enters construction phase. Contractor appointed; plumbing, fire and drainage packages open.",
    score: 0.85,
  },
  {
    title: "New 300-bed private hospital announced in Guwahati, Assam",
    url: "https://www.healthcarebiz.example/guwahati-hospital-2026",
    content:
      "A leading healthcare chain will build a 300-bed multispeciality hospital in Guwahati, Assam. Project consultant appointed; MEP design underway. Completion targeted 2028.",
    score: 0.83,
  },
  {
    title: "Eastern Pipes & Sanitary Traders expands dealer network with new Howrah warehouse",
    url: "https://www.easternpipestraders.example/news/howrah-warehouse",
    content:
      "Eastern Pipes & Sanitary Traders, a Kolkata-based plumbing material dealer and distributor supplying contractors across West Bengal, opened a new warehouse in Howrah. The company stocks PVC, CPVC and HDPE pipes and is expanding its dealer network in 2026.",
    score: 0.87,
  },
  {
    title: "Odisha rural water supply: 40 km pumping main DPR approved, EPC tender shortly",
    url: "https://www.waterinfra.example/odisha-pumping-main-dpr",
    content:
      "A 40 km rising main and water transmission pipeline project in Odisha received DPR approval. Consultant appointed for detailed design; EPC tender expected within 90 days. Pressure pipeline diameters 200-400 mm, PN10. DI pipes currently specified but alternatives under evaluation due to pumping energy costs.",
    score: 0.88,
  },
  {
    title: "Assam tea estate begins 200-hectare replantation drive with 250,000 saplings",
    url: "https://www.teaindustrynews.example/assam-replantation-2026",
    content:
      "A major Assam tea estate group announced a 200-hectare replantation programme for 2026, procuring 250,000 saplings from its nurseries. Estate managers cite sapling mortality from brush-cutter damage and cattle as a key concern during weed management.",
    score: 0.86,
  },
  {
    title: "Commercial hydroponic farm in West Bengal doubles NFT capacity after funding",
    url: "https://www.agritechdaily.example/greenleaf-hydro-expansion",
    content:
      "GreenLeaf Hydro Farms raised funding to double its commercial hydroponic operation near Kolkata, adding 5,000 sqm of NFT growing area and hiring an agronomist. Greenhouse construction and channel procurement begin this quarter.",
    score: 0.85,
  },
  {
    title: "Guwahati pump and borewell dealer expands with irrigation equipment range",
    url: "https://www.pumpdealers.example/guwahati-agri-pumps",
    content:
      "Guwahati Agri Pumps, an authorized pump dealer and borewell equipment supplier in Assam, expanded its range with irrigation hoses and sprinkler systems. The dealership serves farmers and dewatering contractors across Assam and stocks multiple hose brands.",
    score: 0.84,
  },
  {
    title: "Bhubaneswar university hostel block reaches commissioning; plumbing and water storage being finalised",
    url: "https://www.campusnews.example/bhubaneswar-hostel-commissioning",
    content:
      "A 1,200-bed hostel complex at a private university in Bhubaneswar, Odisha has entered testing and commissioning. The plumbing contractor is finalising overhead and underground water storage tanks totalling around 200,000 litres before handover.",
    score: 0.87,
  },
  {
    title: "Top 10 tourist places in West Bengal for 2026",
    url: "https://www.travelblog.example/west-bengal-tourism",
    content: "A travel listicle covering Darjeeling, Kalimpong and the Sundarbans.",
    score: 0.35,
  },
  {
    title: "Government e-tender: rural road repair, Ministry of Rural Development",
    url: "https://etenders.gov.example/road-repair-tender",
    content: "Government tender for road resurfacing works. No private contractor announced.",
    score: 0.3,
  },
];

export const MOCK_TAVILY_EXPORT = [
  {
    title: "Al Madina Building Materials Trading LLC — leading pipes & fittings distributor in Dubai, UAE",
    url: "https://www.almadinabuildingmaterials.example/about",
    content:
      "Al Madina Building Materials Trading LLC distributes uPVC, CPVC and HDPE pipes, fittings and sanitaryware across the UAE. Importers of plumbing materials from India and China. Contact: sales@almadinabm.example, +971-4-000-0000.",
    score: 0.94,
  },
  {
    title: "Gulf Pipes & Sanitary Trading — plumbing material importer, Sharjah UAE",
    url: "https://www.gulfpipessanitary.example/products",
    content:
      "Importer and wholesaler of PVC pipes, CPVC fittings, water tanks and bath fittings. Supplying contractors across UAE and Oman. Trade enquiries welcome.",
    score: 0.9,
  },
  {
    title: "Dhaka Polymer Trading — PVC and CPVC pipe distributor in Bangladesh",
    url: "https://www.dhakapolymer.example/company",
    content:
      "Dhaka Polymer Trading distributes PVC, CPVC and HDPE piping systems across Bangladesh, serving plumbing wholesalers and construction projects. Seeking new manufacturer partnerships.",
    score: 0.89,
  },
  {
    title: "Nairobi Irrigation Supplies Ltd — drip and sprinkler equipment, Kenya",
    url: "https://www.nairobiirrigation.example/catalog",
    content:
      "Supplier of HDPE pipes, sprinkler systems and borewell casing to Kenyan agriculture. Imports from India and Turkey. Distributor enquiries: info@nairobiirrigation.example.",
    score: 0.86,
  },
  {
    title: "Best restaurants in Dubai Marina 2026",
    url: "https://www.foodieguide.example/dubai-marina",
    content: "A dining guide for Dubai Marina.",
    score: 0.2,
  },
];

export function mockFirecrawlPage(url: string): { markdown: string; metadata: Record<string, string> } {
  if (url.includes("almadina")) {
    return {
      markdown: `# Al Madina Building Materials Trading LLC\n\nEstablished 2009 in Dubai, UAE. We are one of the leading distributors of building and plumbing materials in the GCC.\n\n## Products\n- uPVC pressure pipes and fittings\n- CPVC hot & cold water systems\n- HDPE pipes for infrastructure\n- Water storage tanks\n- Sanitaryware and bath fittings\n\n## Contact\n- Purchasing Manager: Mr. Imran Shaikh\n- Email: sales@almadinabm.example / purchase@almadinabm.example\n- Phone/WhatsApp: +971-4-000-0000\n- Address: Deira, Dubai, UAE\n\nWe import from India, China and Turkey and are actively looking for new manufacturer partnerships in 2026.`,
      metadata: { title: "Al Madina Building Materials Trading LLC", sourceURL: url },
    };
  }
  if (url.includes("dhakapolymer")) {
    return {
      markdown: `# Dhaka Polymer Trading\n\nDistributor of PVC, CPVC and HDPE piping systems across Bangladesh since 2012.\n\nServing plumbing wholesalers, real-estate developers and water projects in Dhaka, Chattogram and Sylhet.\n\n## Contact\n- Managing Director: Mr. Rahim Uddin\n- Email: info@dhakapolymer.example\n- Phone: +880-2-000-0000\n\nCurrently seeking new manufacturer partnerships for CPVC fittings and solvent cement.`,
      metadata: { title: "Dhaka Polymer Trading", sourceURL: url },
    };
  }
  if (url.includes("ambuja-neotia") || url.includes("siliguri")) {
    return {
      markdown: `# Ambuja Neotia 450-acre Siliguri Township — Phase 1\n\nPublished 3 days ago.\n\nAmbuja Neotia Group has announced Phase 1 of its integrated township near Siliguri, West Bengal: 2,400 residential units, a 150-key hotel, a school campus and retail.\n\nConstruction begins Q3 2026. The MEP consultant is Meinhardt India. Plumbing, drainage and water-management packages will be tendered to private contractors in the next 60 days.\n\nProject contact: projects@ambujaneotia.example | +91-33-4040-0000\nDeveloper website: https://www.ambujaneotia.example`,
      metadata: { title: "Ambuja Neotia Siliguri Township Phase 1", sourceURL: url },
    };
  }
  if (url.includes("easternpipes")) {
    return {
      markdown: `# Eastern Pipes & Sanitary Traders\n\nKolkata's trusted plumbing material dealer since 2005. Distributor and stockist of PVC, CPVC, HDPE pipes, fittings, solvent cement and water tanks.\n\nBrands carried: Supreme, Astral, Finolex.\n\nServing plumbing contractors, builders and housing societies across West Bengal from warehouses in Kolkata and Howrah (opened 2026).\n\n## Contact\n- Proprietor: Mr. Anil Agarwala\n- Purchase enquiries: purchase@easternpipestraders.example\n- Phone/WhatsApp: +91-33-2600-0000\n\nDealer and sub-dealer enquiries welcome. Annual requirement of PVC/CPVC pipes exceeds 40 truckloads.`,
      metadata: { title: "Eastern Pipes & Sanitary Traders", sourceURL: url },
    };
  }
  if (url.includes("pumping-main") || url.includes("waterinfra")) {
    return {
      markdown: `# Odisha 40 km Pumping Main — DPR Approved\n\nPublished this week. The rural water supply scheme covers a 40 km rising main (200–400 mm, PN10) from the river intake to five overhead reservoirs.\n\nDesign consultant: AquaDesign Consultants, Bhubaneswar. EPC tender expected within 90 days. Current DPR specifies ductile iron; the consultant is evaluating lighter alternatives due to pumping-energy and corrosion concerns.\n\nProject office: waterproject@odishainfra.example`,
      metadata: { title: "Odisha pumping main DPR", sourceURL: url },
    };
  }
  if (url.includes("replantation") || url.includes("teaindustry")) {
    return {
      markdown: `# Assam Tea Estate 200-ha Replantation Drive\n\nThe estate group will replant 200 hectares in 2026 with 250,000 saplings raised in its own nurseries. Planting begins with the monsoon.\n\nEstate managers report 8–12% sapling mortality from brush-cutter damage during weed control and from cattle grazing; the group is evaluating protective guards for the young plants.\n\nGroup plantation office: plantations@assamteagroup.example | +91-361-000-0000`,
      metadata: { title: "Assam replantation drive", sourceURL: url },
    };
  }
  if (url.includes("greenleaf") || url.includes("agritechdaily")) {
    return {
      markdown: `# GreenLeaf Hydro Farms Doubles NFT Capacity\n\nGreenLeaf Hydro Farms (Kolkata) closed a funding round and is adding 5,000 sqm of NFT growing area — roughly 1,800 growing channels — plus nutrient reservoir tanks. Greenhouse construction starts this quarter; an agronomist and farm manager are being hired.\n\nFounder: Ms. Priya Sen | grow@greenleafhydro.example`,
      metadata: { title: "GreenLeaf expansion", sourceURL: url },
    };
  }
  if (url.includes("pumpdealers") || url.includes("agri-pumps")) {
    return {
      markdown: `# Guwahati Agri Pumps\n\nAuthorized dealer for agricultural pumps and borewell equipment in Assam since 2010. Now stocking irrigation hoses (1"–4" suction and delivery), sprinkler systems and drip lines.\n\nCustomers: farmers, borewell contractors, dewatering contractors. Monthly hose movement approx. 2,000 metres in season.\n\nProprietor: Mr. B. Kalita | sales@guwahatiagripumps.example | +91-361-111-1111`,
      metadata: { title: "Guwahati Agri Pumps", sourceURL: url },
    };
  }
  if (url.includes("hostel-commissioning") || url.includes("campusnews")) {
    return {
      markdown: `# Bhubaneswar University Hostel — Commissioning\n\nThe 1,200-bed hostel complex has entered testing and commissioning. The plumbing contractor (Eastern MEP Services) is finalising water storage: ~200,000 litres across overhead and underground tanks, plus final CPVC distribution work, before the June handover.\n\nContractor contact: projects@easternmep.example`,
      metadata: { title: "Hostel commissioning", sourceURL: url },
    };
  }
  if (url.includes("adani-ranchi") || url.includes("logistics-park")) {
    return {
      markdown: `# Adani 90-acre Ranchi Logistics Park Enters Construction\n\nPublished last week. The 90-acre logistics and warehousing park in Ranchi, Jharkhand comprises six PEB warehouses totalling ~180,000 sqm of roof area. Main contractor appointed; roofing package awarded to SteelSpan PEB. Plumbing, fire and rainwater drainage packages open for bids.\n\nMEP consultant: GridMEP Engineers. Ranchi receives intense monsoon rainfall; the design brief calls for minimal downpipes on warehouse facades.\n\nProject office: ranchi@adanilogistics.example`,
      metadata: { title: "Adani Ranchi logistics park", sourceURL: url },
    };
  }
  if (url.includes("guwahati-hospital")) {
    return {
      markdown: `# 300-bed Multispeciality Hospital, Guwahati\n\nPublished last week. A private healthcare chain confirmed a 300-bed hospital in Guwahati, Assam. MEP design by local consultant; procurement of plumbing systems (CPVC, drainage) planned for early 2027.\n\nEnquiries: admin@nehealthcare.example`,
      metadata: { title: "Guwahati 300-bed hospital", sourceURL: url },
    };
  }
  return {
    markdown: `# ${url}\n\nGeneric extracted page content. Company overview, product list mentioning PVC pipes and fittings, and a contact page with email info@example.com.`,
    metadata: { title: url, sourceURL: url },
  };
}

export function mockClayContacts(companyName: string) {
  const slug = companyName.toLowerCase().replace(/[^a-z]+/g, "");
  return {
    company: {
      name: companyName,
      industry: "Building Materials / Pipes & Fittings",
      employeeRange: "51-200",
      linkedinUrl: `https://linkedin.com/company/${slug}`,
    },
    contacts: [
      {
        name: "Imran Shaikh",
        title: "Purchasing Manager",
        email: `purchase@${slug}.example`,
        emailConfidence: "HIGH",
        phone: "+971-50-000-0001",
        linkedinUrl: `https://linkedin.com/in/imran-shaikh-${slug}`,
      },
      {
        name: "Fatima Al Mansoori",
        title: "Managing Director",
        email: `md@${slug}.example`,
        emailConfidence: "MEDIUM",
        phone: null,
        linkedinUrl: null,
      },
    ],
  };
}

// Mock LLM prequalification verdicts in the raw PREQUAL_SCHEMA shape (validated
// by validatePrequal like a real response). Conservative by design: rejects only
// clear competitor/manufacturer pages, directory listicles, expired
// opportunities and pages with no Ori-Plast scope — every genuine
// buyer/distributor/project/tender fixture is kept so the mock pipeline still
// flows end-to-end.
export function mockPrequalify(userContent: string): Record<string, unknown> {
  const idx = userContent.indexOf("## Search result");
  const lower = (idx >= 0 ? userContent.slice(idx) : userContent).toLowerCase();

  const SELLER = ["we manufacture", "our manufacturing facility", "manufacturer & exporter", "manufacturer and exporter", "leading manufacturer", "pipe manufacturer", "pipes manufacturer", "fittings manufacturer"];
  const DIRECTORY = ["top 10", "top 20", "manufacturer & supplier", "manufacturers & suppliers", "b2b marketplace"];
  const PUBLIC_BUYER = ["government tender", "e-tender", "etender", "ministry of", "phed", "public health engineering", "water board", "municipal", "jal jeevan", "amrut", "nagar nigam", "gem portal", "nit no"];
  const PSU = ["psu", "limited (a government of india", "railway", "nhai", "ongc", "bhel", "gail"];
  const ORIPLAST_SCOPE = ["pipe", "pipes", "pvc", "upvc", "cpvc", "hdpe", "mdpe", "swr", "drainage", "plumbing", "water supply", "fitting", "fittings", "tank", "duct", "hose", "irrigation"];
  const EXPIRED = ["tender cancelled", "bid closed", "submission closed", "last date has passed", "tender closed"];

  if (SELLER.some((s) => lower.includes(s))) {
    return { relevant: false, role: "SELLER", issuerType: "PRIVATE", addressableRoute: "NONE", entityType: "COMPANY", companyName: null, likelyProducts: [], signalTypes: [], preScore: 5, sourceTier: 4, firecrawlRecommended: false, reason: "Page describes its own pipe manufacturing — a competitor, not a buyer (mock).", rejectionReason: "Competitor / manufacturer page (mock)." };
  }
  if (DIRECTORY.some((s) => lower.includes(s))) {
    return { relevant: false, role: "DIRECTORY", issuerType: "AGGREGATOR", addressableRoute: "NONE", entityType: "OTHER", companyName: null, likelyProducts: [], signalTypes: [], preScore: 5, sourceTier: 4, firecrawlRecommended: false, reason: "Directory listicle / marketplace, not a specific buyer (mock).", rejectionReason: "Directory / listicle page (mock)." };
  }

  // A public-sector buyer is a customer, not a disqualifier. It is rejected only
  // for the reasons any buyer would be: nothing Ori-Plast makes, or an
  // opportunity that has already closed.
  const isPublic = PUBLIC_BUYER.some((s) => lower.includes(s));
  const isPsu = PSU.some((s) => lower.includes(s));
  if (isPublic || isPsu) {
    const inScope = ORIPLAST_SCOPE.some((s) => lower.includes(s));
    const expired = EXPIRED.some((s) => lower.includes(s));
    if (!inScope) {
      return { relevant: false, role: "BUYER", issuerType: isPsu ? "PSU" : "GOVERNMENT", addressableRoute: "NONE", entityType: "GOVERNMENT_BODY", companyName: null, likelyProducts: [], signalTypes: [], preScore: 5, sourceTier: 1, firecrawlRecommended: false, reason: "Public tender with no Ori-Plast product scope (mock).", rejectionReason: "Scope is not pipes, fittings, tanks or water systems (mock)." };
    }
    if (expired) {
      return { relevant: false, role: "BUYER", issuerType: isPsu ? "PSU" : "GOVERNMENT", addressableRoute: "NONE", entityType: "GOVERNMENT_BODY", companyName: null, likelyProducts: [], signalTypes: [], preScore: 10, sourceTier: 1, firecrawlRecommended: false, reason: "Public tender that has already closed (mock).", rejectionReason: "Bid submission has closed with no extension or rebid (mock)." };
    }
    const namedContractor = ["awarded to", "epc contractor", "l&t", "megha engineering"].some((s) => lower.includes(s));
    return {
      relevant: true,
      role: "BUYER",
      issuerType: isPsu ? "PSU" : "GOVERNMENT",
      addressableRoute: namedContractor ? "VIA_CONTRACTOR" : "DIRECT_BID",
      entityType: "GOVERNMENT_BODY",
      companyName: null,
      likelyProducts: ["PVC/uPVC pipes", "HDPE pipes"],
      signalTypes: ["PROCUREMENT_NOTICE"],
      preScore: 70,
      sourceTier: 1,
      firecrawlRecommended: true,
      reason: "Public-sector buyer procuring within Ori-Plast's scope — bid or register as an approved make (mock).",
      rejectionReason: null,
    };
  }

  const isDistributor = ["distributor", "importer", "wholesaler", "dealer", "stockist"].some((s) => lower.includes(s));
  return {
    relevant: true,
    role: "BUYER",
    issuerType: "PRIVATE",
    addressableRoute: isDistributor ? "CHANNEL" : "UNKNOWN",
    entityType: isDistributor ? "DISTRIBUTOR" : "PROJECT",
    companyName: null,
    likelyProducts: ["PVC/uPVC pipes", "CPVC pipes and fittings"],
    signalTypes: [],
    preScore: 60,
    sourceTier: 2,
    firecrawlRecommended: true,
    reason: "Plausible buyer with a demand signal — worth a page extraction (mock).",
    rejectionReason: null,
  };
}

// Mock LLM query-variant generation in the raw QUERY_GEN_SCHEMA shape (validated
// by validateQueryGen). Produces one demand-flavoured query per (class × geo) so
// the LLM query-gen path is exercisable at zero credit. {year} is kept literal
// and substituted at run time, matching the template path.
export function mockQueryVariants(input: { variantClasses: string[]; geographies: string[] }): Record<string, unknown> {
  const variants: { variantClass: string; geography: string; query: string }[] = [];
  for (const geography of input.geographies) {
    for (const variantClass of input.variantClasses) {
      const phrase = variantClass.toLowerCase().replace(/_/g, " ");
      variants.push({ variantClass, geography, query: `${geography} ${phrase} buyer demand signal {year} (mock)` });
    }
  }
  return { variants };
}

// Mock lead-review passes (Phase 3). Conservative: triangulation is a no-op
// (keeps every signal and its existing independence group, so the Hot township
// fixture stays Hot-eligible); export review PASSes genuine distributor fixtures;
// final audit PASSes leads with a known window + confirmed product fit and
// DEMOTEs weak/UNKNOWN ones — exercising both branches without breaking fixtures.
export function mockTriangulation(signalCount: number): Record<string, unknown> {
  return {
    identityConsistent: true,
    rationale: "Signals refer to one consistent entity (mock).",
    signals: Array.from({ length: signalCount }, (_, i) => ({ index: i, keep: true, independentGroupKey: null })),
  };
}

export function mockExportReview(companyName: string): Record<string, unknown> {
  if (/manufactur|exporter of|pipe industries/i.test(companyName)) {
    return {
      isBuyer: false,
      distinctEvidenceCount: 0,
      evidenceTypes: [],
      verdict: "REJECT",
      reason: "Company name indicates a manufacturer/competitor, not a buyer (mock).",
    };
  }
  return {
    isBuyer: true,
    distinctEvidenceCount: 3,
    evidenceTypes: ["relevant products sold", "importer/distributor language", "direct import evidence"],
    verdict: "PASS",
    reason: "Established distributor with import evidence and product range (mock).",
  };
}

export function mockFinalAudit(analysis: {
  procurementWindow: { window: string };
  productOpportunities: { confidence: string }[];
  evidenceSignals: unknown[];
}): Record<string, unknown> {
  const windowKnown = analysis.procurementWindow.window !== "UNKNOWN";
  const productConfirmed = analysis.productOpportunities.some((o) => o.confidence === "HIGH" || o.confidence === "MEDIUM");
  if (windowKnown && productConfirmed && analysis.evidenceSignals.length > 0) {
    return { decision: "PASS", reason: "Current demand with confirmed product fit (mock)." };
  }
  return { decision: "DEMOTE", reason: "Timing or product fit not clearly established (mock)." };
}

/**
 * Mock event-identity comparison.
 *
 * Deliberately conservative in the same direction as the real prompt: it says
 * "same event" only when the two records share a reference number that the
 * deterministic matcher could not compare (one side had it in prose), and
 * otherwise declines. A mock that cheerfully matched everything would make the
 * offline tests prove the opposite of what they claim.
 */
export function mockEventMatch(userContent: string): Record<string, unknown> {
  const sections = userContent.split("## Record B");
  const a = (sections[0] ?? "").toLowerCase();
  const b = (sections[1] ?? "").toLowerCase();
  const refOf = (text: string) => text.match(/reference:\s*(.+)/)?.[1]?.trim() ?? "";
  const refA = refOf(a);
  const refB = refOf(b);
  const stated = (r: string) => r && !r.startsWith("(");

  if (stated(refA) && stated(refB) && refA === refB) {
    return { sameEvent: true, confidence: 0.8, reason: "Both records cite the same reference (mock)." };
  }
  return { sameEvent: false, confidence: 0.5, reason: "No shared identifier established (mock)." };
}

// Mock LLM analyses in the raw LEAD_ANALYSIS_SCHEMA shape (validated by
// validateAnalysis like a real response). Keyword-sniffed from the input text
// so the existing Tavily/Firecrawl fixtures flow into sensible full analyses.
// The township fixture has 2 independent Tier-2 signal groups so Hot-gating is
// exercisable end-to-end; the fallback fixture is weak/UNKNOWN by design.
export function mockLlmAnalysis(userContent: string): Record<string, unknown> {
  // Sniff only the source section — the campaign briefing above it mentions
  // many product words and would select the wrong fixture.
  const sourceStart = userContent.indexOf("## Source");
  const lower = (sourceStart >= 0 ? userContent.slice(sourceStart) : userContent).toLowerCase();

  if (lower.includes("siliguri") || lower.includes("ambuja")) {
    return {
      engineClassification: { primary: "DOMESTIC_PROJECT", secondary: ["TANKS"], confidence: 0.9, rationale: "Live private township project with plumbing/drainage packages upcoming" },
      companyProfile: { name: "Ambuja Neotia Group", likelyDomain: "ambujaneotia.example", buyerType: "Builder / developer", geographyGuess: "West Bengal" },
      evidenceSignals: [
        { signalType: "PROJECT_ANNOUNCEMENT", title: "Phase 1 of 450-acre Siliguri township announced", description: "2,400 residential units, 150-key hotel, school campus and retail; construction begins Q3 2026", sourceDateText: "3 days ago", whatItProves: "Large private project with major plumbing/drainage demand is real and current", productRelevance: "HIGH", stageRelevance: "HIGH", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.9, independentGroupKey: "township-announcement", factOrInference: "FACT" },
        { signalType: "CONSULTANT_APPOINTMENT", title: "Meinhardt India appointed MEP consultant", description: "MEP consultant named for the township", sourceDateText: "3 days ago", whatItProves: "Design is underway and the specification route is open", productRelevance: "MEDIUM", stageRelevance: "HIGH", timingRelevance: "HIGH", companyRelevance: "MEDIUM", confidence: 0.85, independentGroupKey: "mep-consultant-appointment" },
        { signalType: "MEP_AWARD", title: "Plumbing/drainage packages to be tendered within 60 days", description: "Plumbing, drainage and water-management packages will be tendered to private contractors in the next 60 days", sourceDateText: "3 days ago", whatItProves: "A concrete near-term procurement window for pipes and drainage exists", productRelevance: "HIGH", stageRelevance: "HIGH", timingRelevance: "HIGH", companyRelevance: "MEDIUM", confidence: 0.85, independentGroupKey: "mep-tender-timeline" },
      ],
      projectStage: { stage: "MEP_TENDERING", confidence: 0.8, rationale: "MEP consultant appointed and plumbing/drainage tenders announced for the next 60 days" },
      procurementWindow: { window: "NEAR_TERM", confidence: 0.8, startEstimate: "within 60 days", endEstimate: "Q4 2026", rationale: "Plumbing and drainage packages tender in the next 60 days; installation follows contractor award" },
      whyNow: "Phase 1 construction starts Q3 2026 and plumbing/drainage/water-management packages tender within 60 days — pipe specifications are being decided right now, so this is the window to reach the MEP consultant and developer procurement team.",
      decisionChain: [
        { role: "OWNER_DEVELOPER", orgName: "Ambuja Neotia Group", personName: null, title: null, influence: "HIGH", identified: true },
        { role: "MEP_CONSULTANT", orgName: "Meinhardt India", personName: null, title: null, influence: "HIGH", identified: true },
      ],
      productOpportunities: [
        { productCategory: "CPVC pipes and fittings", subcategory: "Hot & cold water systems", estQuantityText: "2,400 residential units + hotel + school", estValueBand: "HIGH", timing: "NEAR_TERM", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "HIGH" },
        { productCategory: "SWR pipes and drainage", subcategory: null, estQuantityText: null, estValueBand: "HIGH", timing: "NEAR_TERM", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "HIGH" },
        { productCategory: "Tanks and water management", subcategory: "Overhead + underground storage", estQuantityText: null, estValueBand: "MEDIUM", timing: "MEDIUM_TERM", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "MEDIUM" },
      ],
      opportunityEstimate: { sizeBand: "HIGH", valueText: "Township-scale plumbing package across 2,400 units", rationale: "450-acre integrated township with hotel and school implies multi-crore piping demand" },
      accountProfile: null,
      historicalRequirements: [],
      triggerEvents: [{ triggerType: "PROCUREMENT_NOTICE", title: "MEP/plumbing tender expected within 60 days", eventDateText: "next 60 days" }],
      engineDataJson: null,
      routeToMarket: "CONSULTANT_SPEC",
      nextAction: "Contact Meinhardt India (MEP consultant) for specification inclusion; parallel intro to Ambuja Neotia procurement",
      overallConfidence: 0.85,
      enrichmentRecommendation: { priority: "ENRICH_NOW", reason: "Named developer and consultant, near-term tender window — worth finding the procurement contact now." },
    };
  }

  if (lower.includes("almadina") || lower.includes("al madina") || lower.includes("dhaka polymer") || lower.includes("dhakapolymer") || lower.includes("gulf pipes")) {
    const isDhaka = lower.includes("dhaka");
    return {
      engineClassification: { primary: "EXPORT_BUYER", secondary: ["TANKS"], confidence: 0.9, rationale: "Overseas distributor/importer of pipes and plumbing materials" },
      companyProfile: isDhaka
        ? { name: "Dhaka Polymer Trading", likelyDomain: "dhakapolymer.example", buyerType: "Distributor", geographyGuess: "Bangladesh" }
        : { name: "Al Madina Building Materials Trading LLC", likelyDomain: "almadinabm.example", buyerType: "Building material distributor", geographyGuess: "UAE" },
      evidenceSignals: [
        { signalType: "DISTRIBUTOR_PRODUCT_LISTING", title: "Distributes uPVC, CPVC and HDPE pipes and fittings", description: "Product range spans pressure pipes, hot/cold systems, tanks and sanitaryware", sourceDateText: null, whatItProves: "Company already sells the exact categories Ori-Plast manufactures", productRelevance: "HIGH", stageRelevance: "NONE", timingRelevance: "MEDIUM", companyRelevance: "HIGH", confidence: 0.85, independentGroupKey: "product-listing", factOrInference: "FACT" },
        { signalType: "IMPORT_EVIDENCE", title: "Imports from India and is seeking new manufacturer partnerships", description: "States it imports from India/China and is actively looking for new manufacturer partnerships in 2026", sourceDateText: "2026", whatItProves: "Direct importing relationship with India exists and new suppliers are wanted now", productRelevance: "HIGH", stageRelevance: "NONE", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.85, independentGroupKey: "import-partnership" },
      ],
      projectStage: { stage: "UNKNOWN", confidence: 0, rationale: "Distributor lead — project stages do not apply" },
      procurementWindow: { window: "RECURRING", confidence: 0.75, startEstimate: null, endEstimate: null, rationale: "Established distributor restocks continuously; actively seeking new manufacturer partners" },
      whyNow: "The company explicitly states it is looking for new manufacturer partnerships and already imports Indian pipes — an introduction with a catalogue and export price list can slot into its next buying cycle.",
      decisionChain: [
        { role: "DISTRIBUTOR_DEALER", orgName: isDhaka ? "Dhaka Polymer Trading" : "Al Madina Building Materials Trading LLC", personName: null, title: null, influence: "HIGH", identified: true },
        { role: "PROCUREMENT_CONTACT", orgName: null, personName: isDhaka ? "Rahim Uddin" : "Imran Shaikh", title: isDhaka ? "Managing Director" : "Purchasing Manager", influence: "HIGH", identified: true },
      ],
      productOpportunities: [
        { productCategory: "CPVC pipes and fittings", subcategory: null, estQuantityText: "container-scale repeat orders", estValueBand: "MEDIUM", timing: "RECURRING", technicalRequirements: null, competitorBrand: null, conversionOpportunity: true, confidence: "HIGH" },
        { productCategory: "PVC/uPVC pipes", subcategory: null, estQuantityText: null, estValueBand: "MEDIUM", timing: "RECURRING", technicalRequirements: null, competitorBrand: null, conversionOpportunity: true, confidence: "HIGH" },
        { productCategory: "HDPE/MDPE pipes", subcategory: null, estQuantityText: null, estValueBand: "LOW", timing: "RECURRING", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "MEDIUM" },
      ],
      opportunityEstimate: { sizeBand: "MEDIUM", valueText: "Recurring container orders across 2-3 categories", rationale: "Multi-category distributor with branch network and active supplier search" },
      accountProfile: { accountType: "DISTRIBUTOR", demandFrequency: "CONTINUOUS", productBreadth: ["PVC/uPVC pipes", "CPVC pipes and fittings", "HDPE/MDPE pipes", "Tanks and water management"], repeatPotential: "HIGH", rationale: "Established multi-category importer restocking continuously" },
      historicalRequirements: [{ description: "Imports pipes and plumbing materials from India and China", productCategory: "PVC/uPVC pipes", sourceDateText: null, isRecurring: true }],
      triggerEvents: [{ triggerType: "IMPORT_EVIDENCE", title: "Actively seeking new manufacturer partnerships", eventDateText: "2026" }],
      engineDataJson: null,
      routeToMarket: "EXPORT_PARTNER",
      nextAction: "Send export introduction with CPVC/uPVC catalogue and request a call with the purchasing manager",
      overallConfidence: 0.8,
      enrichmentRecommendation: { priority: "ENRICH_NOW", reason: "Named procurement contact and explicit supplier search — enrich to confirm email and phone." },
    };
  }

  if (lower.includes("eastern pipes") || lower.includes("easternpipes")) {
    return {
      engineClassification: { primary: "RECURRING_ACCOUNT", secondary: ["TANKS"], confidence: 0.9, rationale: "Established multi-brand pipe dealer with continuous restocking demand and network expansion" },
      companyProfile: { name: "Eastern Pipes & Sanitary Traders", likelyDomain: "easternpipestraders.example", buyerType: "Pipe dealer / distributor", geographyGuess: "West Bengal" },
      evidenceSignals: [
        { signalType: "NEW_BRANCH", title: "New Howrah warehouse opened", description: "Second warehouse opened in 2026; dealer network expanding", sourceDateText: "2026", whatItProves: "Growing stocking capacity means growing recurring pipe purchases", productRelevance: "HIGH", stageRelevance: "NONE", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.85, independentGroupKey: "warehouse-expansion" },
        { signalType: "COMPETITOR_BRAND_LISTING", title: "Carries Supreme, Astral and Finolex", description: "Multi-brand stockist of PVC/CPVC/HDPE pipes and tanks", sourceDateText: null, whatItProves: "Exact category fit; Ori-Plast can compete for shelf share", productRelevance: "HIGH", stageRelevance: "NONE", timingRelevance: "MEDIUM", companyRelevance: "HIGH", confidence: 0.85, independentGroupKey: "brand-listing" },
        { signalType: "PRODUCT_REQUIREMENT", title: "Annual requirement exceeds 40 truckloads of PVC/CPVC", description: "Stated on company website", sourceDateText: null, whatItProves: "Quantified recurring demand", productRelevance: "HIGH", stageRelevance: "NONE", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.8, independentGroupKey: "stated-requirement" },
      ],
      projectStage: { stage: "UNKNOWN", confidence: 0, rationale: "Dealer account — project stages do not apply" },
      procurementWindow: { window: "RECURRING", confidence: 0.85, startEstimate: null, endEstimate: null, rationale: "Dealer restocks continuously; ~40 truckloads/year stated" },
      whyNow: "The dealer just opened a second warehouse and is expanding its network — new stocking capacity is being allocated to brands now, and Ori-Plast can win shelf share alongside Supreme/Astral/Finolex.",
      decisionChain: [
        { role: "DISTRIBUTOR_DEALER", orgName: "Eastern Pipes & Sanitary Traders", personName: null, title: null, influence: "HIGH", identified: true },
        { role: "PROCUREMENT_CONTACT", orgName: null, personName: "Anil Agarwala", title: "Proprietor", influence: "HIGH", identified: true },
      ],
      productOpportunities: [
        { productCategory: "PVC/uPVC pipes", subcategory: null, estQuantityText: "~40 truckloads/year across PVC/CPVC", estValueBand: "HIGH", timing: "RECURRING", technicalRequirements: null, competitorBrand: "Supreme", conversionOpportunity: true, confidence: "HIGH" },
        { productCategory: "CPVC pipes and fittings", subcategory: null, estQuantityText: null, estValueBand: "MEDIUM", timing: "RECURRING", technicalRequirements: null, competitorBrand: "Astral", conversionOpportunity: true, confidence: "HIGH" },
        { productCategory: "Tanks and water management", subcategory: null, estQuantityText: null, estValueBand: "LOW", timing: "RECURRING", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "MEDIUM" },
      ],
      opportunityEstimate: { sizeBand: "HIGH", valueText: "~40 truckloads/year recurring", rationale: "Quantified annual volume with expanding network" },
      accountProfile: { accountType: "DEALER", demandFrequency: "CONTINUOUS", productBreadth: ["PVC/uPVC pipes", "CPVC pipes and fittings", "HDPE/MDPE pipes", "Solvent cement", "Tanks and water management"], repeatPotential: "HIGH", rationale: "Multi-brand stockist with stated annual volume and expanding warehouse network" },
      historicalRequirements: [{ description: "Stocks and resells PVC/CPVC/HDPE pipes continuously since 2005", productCategory: "PVC/uPVC pipes", sourceDateText: "since 2005", isRecurring: true }],
      triggerEvents: [{ triggerType: "NEW_BRANCH", title: "Howrah warehouse opened", eventDateText: "2026" }],
      engineDataJson: null,
      routeToMarket: "DEALER",
      nextAction: "Offer dealership terms and a stocking scheme for the new Howrah warehouse; contact the proprietor directly",
      overallConfidence: 0.85,
      enrichmentRecommendation: { priority: "ENRICH_LATER", reason: "Proprietor and contact details already on the website — enrich only if direct outreach stalls." },
    };
  }

  if (lower.includes("pumping main") || lower.includes("rising main") || lower.includes("waterinfra")) {
    return {
      engineClassification: { primary: "PVCO", secondary: ["DOMESTIC_PROJECT"], confidence: 0.9, rationale: "Confirmed pressure-pipeline project with spec still open to influence" },
      companyProfile: { name: "Odisha Rural Water Supply Scheme (AquaDesign Consultants)", likelyDomain: null, buyerType: "Water EPC / PHE project", geographyGuess: "Odisha" },
      evidenceSignals: [
        { signalType: "WATER_INFRASTRUCTURE_PROJECT", title: "40 km pumping main DPR approved", description: "200-400 mm, PN10 rising main to five reservoirs", sourceDateText: "this week", whatItProves: "A concrete pressure-pipeline requirement exists with known diameters and pressure class", productRelevance: "HIGH", stageRelevance: "HIGH", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.85, independentGroupKey: "dpr-approval" },
        { signalType: "CONSULTANT_APPOINTMENT", title: "AquaDesign Consultants appointed for detailed design", description: "Design consultant evaluating alternatives to DI due to pumping-energy and corrosion concerns", sourceDateText: "this week", whatItProves: "Specification is still open — PVCO can be introduced at design stage", productRelevance: "HIGH", stageRelevance: "HIGH", timingRelevance: "HIGH", companyRelevance: "MEDIUM", confidence: 0.8, independentGroupKey: "consultant-design" },
      ],
      projectStage: { stage: "DESIGN_STAGE", confidence: 0.8, rationale: "DPR approved, detailed design underway, EPC tender in ~90 days" },
      procurementWindow: { window: "MEDIUM_TERM", confidence: 0.75, startEstimate: "EPC tender in 90 days", endEstimate: "6 months", rationale: "Pipe procurement follows EPC award; spec influence window is now" },
      whyNow: "The DPR specifies DI but the consultant is actively evaluating lighter, corrosion-free alternatives because of pumping-energy costs — this is exactly the window to present PVCO/O-PVC with energy and installation-weight data before the BOQ freezes.",
      decisionChain: [
        { role: "MEP_CONSULTANT", orgName: "AquaDesign Consultants", personName: null, title: "Design consultant", influence: "HIGH", identified: true },
        { role: "OWNER_DEVELOPER", orgName: "Odisha rural water department (project office)", personName: null, title: null, influence: "MEDIUM", identified: true },
      ],
      productOpportunities: [
        { productCategory: "PVCO/O-PVC pipes", subcategory: "200-400 mm PN10", estQuantityText: "40 km", estValueBand: "HIGH", timing: "MEDIUM_TERM", technicalRequirements: "PN10 pressure class, 200-400 mm diameters, DI alternative justification", competitorBrand: "DI pipe", conversionOpportunity: true, confidence: "HIGH" },
        { productCategory: "HDPE/MDPE pipes", subcategory: null, estQuantityText: null, estValueBand: "MEDIUM", timing: "MEDIUM_TERM", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "MEDIUM" },
      ],
      opportunityEstimate: { sizeBand: "HIGH", valueText: "40 km of 200-400 mm pressure pipe", rationale: "Large-diameter transmission main with quantified length" },
      accountProfile: null,
      historicalRequirements: [],
      triggerEvents: [{ triggerType: "APPROVAL", title: "DPR approved; EPC tender within 90 days", eventDateText: "90 days" }],
      engineDataJson: '{"pipelineLengthKm":40,"diameterRangeMm":"200-400","pressureClass":"PN10","competingMaterial":"DI","specificationStatus":"open - consultant evaluating alternatives"}',
      routeToMarket: "CONSULTANT_SPEC",
      nextAction: "Book a technical presentation with AquaDesign Consultants on PVCO energy/weight advantages vs DI before the BOQ freezes",
      overallConfidence: 0.8,
      enrichmentRecommendation: { priority: "ENRICH_NOW", reason: "Named consultant and quantified pipeline — find the design lead's contact before the tender." },
    };
  }

  if (lower.includes("replantation") || lower.includes("tea estate") || lower.includes("sapling")) {
    return {
      engineClassification: { primary: "PLANT_GUARD", secondary: [], confidence: 0.9, rationale: "Active replantation with quantified sapling count and stated brush-cutter damage problem" },
      companyProfile: { name: "Assam Tea Estate Group", likelyDomain: "assamteagroup.example", buyerType: "Tea plantation company", geographyGuess: "Assam" },
      evidenceSignals: [
        { signalType: "PLANTATION_ACTIVITY", title: "200-hectare replantation drive announced for 2026", description: "250,000 saplings from own nurseries; planting begins with the monsoon", sourceDateText: "2026", whatItProves: "Large active planting programme needing sapling protection now", productRelevance: "HIGH", stageRelevance: "HIGH", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.85, independentGroupKey: "replantation-drive" },
        { signalType: "PRODUCT_REQUIREMENT", title: "8-12% sapling mortality from brush-cutter and cattle damage", description: "Group evaluating protective guards for young plants", sourceDateText: null, whatItProves: "Explicit, quantified pain that plant guards directly solve — and they are already evaluating guards", productRelevance: "HIGH", stageRelevance: "MEDIUM", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.85, independentGroupKey: "mortality-problem" },
      ],
      projectStage: { stage: "MOBILISATION", confidence: 0.6, rationale: "Planting begins with the monsoon — programme is mobilising now" },
      procurementWindow: { window: "NEAR_TERM", confidence: 0.75, startEstimate: "pre-monsoon", endEstimate: "monsoon planting season", rationale: "Guards must be in place at planting time" },
      whyNow: "250,000 saplings go into the ground at the monsoon and the estate is already losing 8-12% to brush-cutters and cattle — a guard trial must be agreed before planting begins to be fitted at scale.",
      decisionChain: [
        { role: "OWNER_DEVELOPER", orgName: "Assam Tea Estate Group", personName: null, title: "Group plantation office", influence: "HIGH", identified: true },
      ],
      productOpportunities: [
        { productCategory: "Plant and sapling guards", subcategory: null, estQuantityText: "up to 250,000 guards", estValueBand: "HIGH", timing: "NEAR_TERM", technicalRequirements: "Brush-cutter impact resistance, UV-stabilised", competitorBrand: null, conversionOpportunity: false, confidence: "HIGH" },
        { productCategory: "Sprinkler pipes", subcategory: null, estQuantityText: null, estValueBand: "LOW", timing: "FORWARD", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "LOW" },
      ],
      opportunityEstimate: { sizeBand: "HIGH", valueText: "250,000-sapling protection programme", rationale: "Estate-wide rollout potential across the group's gardens" },
      accountProfile: { accountType: "STRATEGIC", demandFrequency: "SEASONAL", productBreadth: ["Plant and sapling guards"], repeatPotential: "HIGH", rationale: "Replanting is a rolling multi-year programme across estates" },
      historicalRequirements: [],
      triggerEvents: [{ triggerType: "PLANTATION_ACTIVITY", title: "Monsoon planting of 250,000 saplings", eventDateText: "monsoon 2026" }],
      engineDataJson: '{"plantationType":"tea","areaHa":200,"saplingCount":250000,"species":"tea","brushCutterRelevance":true}',
      routeToMarket: "DIRECT",
      nextAction: "Propose a 1,000-guard pilot on one section before the monsoon, priced for estate-wide rollout",
      overallConfidence: 0.8,
      enrichmentRecommendation: { priority: "ENRICH_LATER", reason: "Plantation office contact is public; enrich only to reach the group procurement head if the pilot stalls." },
    };
  }

  if (lower.includes("agri pumps") || lower.includes("pump dealer") || lower.includes("borewell dealer") || lower.includes("pumpdealers")) {
    return {
      engineClassification: { primary: "SUCTION_HOSE", secondary: ["RECURRING_ACCOUNT"], confidence: 0.85, rationale: "Pump/borewell dealer already stocking hoses with seasonal recurring volume" },
      companyProfile: { name: "Guwahati Agri Pumps", likelyDomain: "guwahatiagripumps.example", buyerType: "Pump / borewell dealer", geographyGuess: "Assam" },
      evidenceSignals: [
        { signalType: "PUMP_IRRIGATION_ACTIVITY", title: "Authorized pump and borewell dealer expanding into irrigation range", description: "Now stocking 1\"-4\" suction and delivery hoses, sprinklers, drip", sourceDateText: null, whatItProves: "Active hose reseller with pump-attached demand", productRelevance: "HIGH", stageRelevance: "NONE", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.8, independentGroupKey: "range-expansion" },
        { signalType: "COMPETITOR_BRAND_LISTING", title: "Stocks multiple hose brands, ~2,000 m/month in season", description: "Serves farmers, borewell and dewatering contractors", sourceDateText: null, whatItProves: "Quantified recurring hose volume Ori-Plast can compete for", productRelevance: "HIGH", stageRelevance: "NONE", timingRelevance: "MEDIUM", companyRelevance: "HIGH", confidence: 0.75, independentGroupKey: "hose-volume" },
      ],
      projectStage: { stage: "UNKNOWN", confidence: 0, rationale: "Dealer account — stages do not apply" },
      procurementWindow: { window: "RECURRING", confidence: 0.8, startEstimate: "pre-season stocking", endEstimate: null, rationale: "Seasonal irrigation demand with continuous restocking" },
      whyNow: "The dealer is expanding its irrigation range right now and moves ~2,000 m of hose a month in season — a pre-season stocking offer with dealer margin lands at the moment shelf space is being allocated.",
      decisionChain: [
        { role: "DISTRIBUTOR_DEALER", orgName: "Guwahati Agri Pumps", personName: "B. Kalita", title: "Proprietor", influence: "HIGH", identified: true },
      ],
      productOpportunities: [
        { productCategory: "Garden/suction hose", subcategory: '1"-4" suction & delivery', estQuantityText: "~2,000 m/month in season", estValueBand: "MEDIUM", timing: "RECURRING", technicalRequirements: null, competitorBrand: "unbranded imports", conversionOpportunity: true, confidence: "HIGH" },
        { productCategory: "Sprinkler pipes", subcategory: null, estQuantityText: null, estValueBand: "LOW", timing: "RECURRING", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "MEDIUM" },
        { productCategory: "Borewell/casing/column pipes", subcategory: null, estQuantityText: null, estValueBand: "LOW", timing: "RECURRING", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "MEDIUM" },
      ],
      opportunityEstimate: { sizeBand: "MEDIUM", valueText: "~2,000 m/month seasonal hose volume", rationale: "Quantified dealer throughput with cross-sell into sprinkler and borewell lines" },
      accountProfile: { accountType: "DEALER", demandFrequency: "SEASONAL", productBreadth: ["Garden/suction hose", "Sprinkler pipes", "Borewell/casing/column pipes"], repeatPotential: "HIGH", rationale: "Season-driven restocking dealer with contractor customer base" },
      historicalRequirements: [{ description: "Stocks and resells irrigation hoses and pump accessories", productCategory: "Garden/suction hose", sourceDateText: "since 2010", isRecurring: true }],
      triggerEvents: [{ triggerType: "COMPANY_EXPANSION", title: "Irrigation range expansion", eventDateText: null }],
      engineDataJson: '{"customerType":"pump/borewell dealer","hoseBrandsCarried":"multiple","commonSizes":"1\\"-4\\"","monthlyVolumePotential":"2000 m in season"}',
      routeToMarket: "DEALER",
      nextAction: "Send dealer price list and trial-order size-mix bundle to the proprietor before the irrigation season",
      overallConfidence: 0.75,
      enrichmentRecommendation: { priority: "DO_NOT_ENRICH", reason: "Proprietor name, email and phone already public — no credits needed." },
    };
  }

  if (lower.includes("hostel") || lower.includes("commissioning")) {
    return {
      engineClassification: { primary: "TANKS", secondary: ["DOMESTIC_PROJECT"], confidence: 0.85, rationale: "Building at commissioning with quantified water-storage requirement" },
      companyProfile: { name: "Eastern MEP Services (Bhubaneswar hostel project)", likelyDomain: "easternmep.example", buyerType: "Plumbing contractor", geographyGuess: "Odisha" },
      evidenceSignals: [
        { signalType: "CONSTRUCTION_PROGRESS", title: "1,200-bed hostel entered testing and commissioning", description: "June handover deadline", sourceDateText: "current", whatItProves: "Tanks are bought at exactly this stage — before handover", productRelevance: "HIGH", stageRelevance: "HIGH", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.85, independentGroupKey: "commissioning-stage" },
        { signalType: "PRODUCT_REQUIREMENT", title: "~200,000 litres of overhead + underground storage being finalised", description: "Plumbing contractor Eastern MEP Services finalising tanks and CPVC distribution", sourceDateText: null, whatItProves: "Explicit quantified tank requirement with the buying contractor named", productRelevance: "HIGH", stageRelevance: "HIGH", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.85, independentGroupKey: "storage-requirement" },
      ],
      projectStage: { stage: "TESTING_COMMISSIONING", confidence: 0.85, rationale: "Explicitly stated commissioning phase with June handover" },
      procurementWindow: { window: "IMMEDIATE", confidence: 0.85, startEstimate: "now", endEstimate: "June handover", rationale: "Storage must be installed before handover" },
      whyNow: "The plumbing contractor is finalising ~200,000 litres of tank capacity right now for a June handover — quotes land this month or never.",
      decisionChain: [
        { role: "SPECIALIST_CONTRACTOR", orgName: "Eastern MEP Services", personName: null, title: "Plumbing contractor", influence: "HIGH", identified: true },
        { role: "OWNER_DEVELOPER", orgName: "Private university, Bhubaneswar", personName: null, title: null, influence: "MEDIUM", identified: false },
      ],
      productOpportunities: [
        { productCategory: "Tanks and water management", subcategory: "Overhead + underground, ~200,000 L total", estQuantityText: "~200,000 litres", estValueBand: "MEDIUM", timing: "IMMEDIATE", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "HIGH" },
        { productCategory: "CPVC pipes and fittings", subcategory: "Final distribution work", estQuantityText: null, estValueBand: "LOW", timing: "IMMEDIATE", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "MEDIUM" },
      ],
      opportunityEstimate: { sizeBand: "MEDIUM", valueText: "~200,000 L institutional storage package", rationale: "Quantified single-project requirement with named contractor" },
      accountProfile: { accountType: "CONTRACTOR", demandFrequency: "PERIODIC", productBreadth: ["Tanks and water management", "CPVC pipes and fittings"], repeatPotential: "MEDIUM", rationale: "MEP contractor buys tanks and pipes across successive projects" },
      historicalRequirements: [],
      triggerEvents: [{ triggerType: "CONSTRUCTION_PROGRESS", title: "Commissioning before June handover", eventDateText: "June" }],
      engineDataJson: '{"buildingType":"university hostel","unitCount":1200,"requiredCapacityLitres":200000,"tankType":"overhead + underground","replacementOrNew":"new"}',
      routeToMarket: "EPC_PARTNER",
      nextAction: "Quote the 200,000 L tank package to Eastern MEP Services this week; include CPVC for the final distribution work",
      overallConfidence: 0.8,
      enrichmentRecommendation: { priority: "ENRICH_NOW", reason: "Named contractor but no individual contact — find the projects head before the June deadline." },
    };
  }

  if (lower.includes("logistics park") || lower.includes("adani") || lower.includes("warehouse")) {
    return {
      engineClassification: { primary: "SIPHONIC_DRAINAGE", secondary: ["DOMESTIC_PROJECT"], confidence: 0.85, rationale: "Very large PEB roof area at roofing stage in a high-rainfall zone with facade constraint" },
      companyProfile: { name: "Adani Logistics (Ranchi park)", likelyDomain: "adanilogistics.example", buyerType: "Warehouse developer", geographyGuess: "Jharkhand" },
      evidenceSignals: [
        { signalType: "ROOFING_PROGRESS", title: "Roofing package awarded to SteelSpan PEB for ~180,000 sqm", description: "Six PEB warehouses; roofing under way", sourceDateText: "last week", whatItProves: "Roof drainage decisions are being made now", productRelevance: "HIGH", stageRelevance: "HIGH", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.85, independentGroupKey: "roofing-award" },
        { signalType: "MEP_AWARD", title: "Rainwater drainage package open for bids; GridMEP is consultant", description: "Design brief calls for minimal downpipes on facades; intense monsoon rainfall", sourceDateText: "last week", whatItProves: "An open drainage package where siphonic systems directly answer the facade constraint", productRelevance: "HIGH", stageRelevance: "HIGH", timingRelevance: "HIGH", companyRelevance: "MEDIUM", confidence: 0.8, independentGroupKey: "drainage-package" },
      ],
      projectStage: { stage: "ROOFING_ENVELOPE", confidence: 0.8, rationale: "Roofing package awarded and in progress; drainage bids open" },
      procurementWindow: { window: "IMMEDIATE", confidence: 0.75, startEstimate: "bids open now", endEstimate: "roofing completion", rationale: "Siphonic systems must be designed into the roof package now" },
      whyNow: "180,000 sqm of PEB roof is going up in a high-rainfall zone with a minimal-downpipe design brief, and the rainwater drainage package is open for bids — a siphonic proposal with a free roof-drainage design lands perfectly this month.",
      decisionChain: [
        { role: "OWNER_DEVELOPER", orgName: "Adani Logistics", personName: null, title: null, influence: "HIGH", identified: true },
        { role: "MEP_CONSULTANT", orgName: "GridMEP Engineers", personName: null, title: null, influence: "HIGH", identified: true },
        { role: "SPECIALIST_CONTRACTOR", orgName: "SteelSpan PEB", personName: null, title: "Roofing/PEB contractor", influence: "MEDIUM", identified: true },
      ],
      productOpportunities: [
        { productCategory: "Siphonic roof drainage systems", subcategory: "Six PEB warehouses, ~180,000 sqm", estQuantityText: "~180,000 sqm roof area", estValueBand: "HIGH", timing: "IMMEDIATE", technicalRequirements: "Siphonic design service, high rainfall intensity, minimal facade downpipes", competitorBrand: "conventional gravity drainage", conversionOpportunity: true, confidence: "HIGH" },
        { productCategory: "HDPE/MDPE pipes", subcategory: "Storm-water carriers", estQuantityText: null, estValueBand: "MEDIUM", timing: "NEAR_TERM", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "MEDIUM" },
      ],
      opportunityEstimate: { sizeBand: "HIGH", valueText: "Six-warehouse siphonic package", rationale: "180,000 sqm roof with explicit facade constraint favouring siphonic" },
      accountProfile: null,
      historicalRequirements: [],
      triggerEvents: [{ triggerType: "MEP_AWARD", title: "Rainwater drainage package open for bids", eventDateText: "now" }],
      engineDataJson: '{"roofAreaSqm":180000,"buildingType":"PEB warehouse","roofType":"metal sheet","buildingCount":6,"rainfallZone":"high"}',
      routeToMarket: "CONSULTANT_SPEC",
      nextAction: "Present siphonic design + hydraulic calculations to GridMEP Engineers and bid the drainage package with SteelSpan PEB",
      overallConfidence: 0.8,
      enrichmentRecommendation: { priority: "ENRICH_NOW", reason: "Three named organizations but no individuals — find the GridMEP drainage lead before bids close." },
    };
  }

  if (lower.includes("hydroponic") || lower.includes("greenhouse") || lower.includes("polyhouse")) {
    return {
      engineClassification: { primary: "HYDROPONICS", secondary: [], confidence: 0.85, rationale: "Commercial hydroponic/greenhouse operation with expansion signals" },
      companyProfile: { name: "GreenLeaf Hydro Farms", likelyDomain: null, buyerType: "Commercial hydroponic farm", geographyGuess: "West Bengal" },
      evidenceSignals: [
        { signalType: "HYDROPONIC_EXPANSION", title: "Commercial hydroponic farm expansion announced", description: "Farm adding NFT capacity", sourceDateText: "recent", whatItProves: "Active capacity expansion needs channels, pipes and tanks", productRelevance: "HIGH", stageRelevance: "MEDIUM", timingRelevance: "HIGH", companyRelevance: "HIGH", confidence: 0.75, independentGroupKey: "expansion-announcement" },
        { signalType: "GREENHOUSE_PROJECT", title: "New polyhouse construction", description: "Protected-cultivation structure being built", sourceDateText: null, whatItProves: "Greenhouse build implies irrigation and drainage lines", productRelevance: "MEDIUM", stageRelevance: "MEDIUM", timingRelevance: "MEDIUM", companyRelevance: "MEDIUM", confidence: 0.6, independentGroupKey: "greenhouse-build" },
      ],
      projectStage: { stage: "OPERATIONAL_EXPANSION", confidence: 0.6, rationale: "Existing farm expanding capacity" },
      procurementWindow: { window: "NEAR_TERM", confidence: 0.6, startEstimate: null, endEstimate: null, rationale: "Expansion under way; channels/pipes bought during build-out" },
      whyNow: "The farm is expanding NFT capacity now — growing channels, reservoir tanks and irrigation lines are purchased during build-out, so a pilot offer lands best immediately.",
      decisionChain: [{ role: "OWNER_DEVELOPER", orgName: "GreenLeaf Hydro Farms", personName: null, title: null, influence: "HIGH", identified: true }],
      productOpportunities: [
        { productCategory: "NFT hydroponic channels", subcategory: null, estQuantityText: "expansion phase channels", estValueBand: "MEDIUM", timing: "NEAR_TERM", technicalRequirements: "Food-safe UV-stabilised channels", competitorBrand: null, conversionOpportunity: false, confidence: "HIGH" },
        { productCategory: "PVC/uPVC pipes", subcategory: null, estQuantityText: null, estValueBand: "LOW", timing: "NEAR_TERM", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "MEDIUM" },
        { productCategory: "Tanks and water management", subcategory: "Nutrient reservoirs", estQuantityText: null, estValueBand: "LOW", timing: "NEAR_TERM", technicalRequirements: null, competitorBrand: null, conversionOpportunity: false, confidence: "MEDIUM" },
      ],
      opportunityEstimate: { sizeBand: "MEDIUM", valueText: "Pilot + expansion channel package", rationale: "Commercial expansion with integrator involvement" },
      accountProfile: { accountType: "PROJECT", demandFrequency: "PERIODIC", productBreadth: ["NFT hydroponic channels", "PVC/uPVC pipes", "Tanks and water management"], repeatPotential: "MEDIUM", rationale: "Farms expand in phases; successful pilot leads to repeat phases" },
      historicalRequirements: [],
      triggerEvents: [{ triggerType: "HYDROPONIC_EXPANSION", title: "NFT capacity expansion", eventDateText: null }],
      engineDataJson: '{"farmAreaSqm":5000,"growingMethod":"NFT"}',
      routeToMarket: "DIRECT",
      nextAction: "Offer NFT channel pilot with sample kit; loop in the integrator if one is appointed",
      overallConfidence: 0.65,
      enrichmentRecommendation: { priority: "ENRICH_LATER", reason: "Good fit and timing but owner contact may be reachable without credits — verify website first." },
    };
  }

  // Weak/irrelevant content (listicles, tourism, generic pages) — conservative UNKNOWNs.
  return {
    engineClassification: { primary: "DOMESTIC_PROJECT", secondary: [], confidence: 0.3, rationale: "No clear engine fit in this source" },
    companyProfile: { name: null, likelyDomain: null, buyerType: null, geographyGuess: null },
    evidenceSignals: [],
    projectStage: { stage: "UNKNOWN", confidence: 0, rationale: "No project-stage evidence" },
    procurementWindow: { window: "UNKNOWN", confidence: 0, startEstimate: null, endEstimate: null, rationale: "No timing evidence" },
    whyNow: "No demand-timing evidence exists in this source — it does not describe a company or project likely to buy Ori-Plast products.",
    decisionChain: [],
    productOpportunities: [],
    opportunityEstimate: { sizeBand: "UNKNOWN", valueText: null, rationale: "No sizable opportunity described" },
    accountProfile: null,
    historicalRequirements: [],
    triggerEvents: [],
    engineDataJson: null,
    routeToMarket: "UNKNOWN",
    nextAction: "Reject or watchlist — no qualified demand evidence",
    overallConfidence: 0.2,
    enrichmentRecommendation: { priority: "DO_NOT_ENRICH", reason: "No product fit or demand evidence — do not spend credits." },
  };
}

export function mockApolloContacts(companyName: string) {
  const slug = companyName.toLowerCase().replace(/[^a-z]+/g, "");
  return {
    people: [
      {
        name: "Rajesh Kumar",
        title: "Procurement Manager",
        email: `rajesh.kumar@${slug}.example`,
        email_status: "verified",
        phone: "+971-55-000-0002",
        linkedin_url: `https://linkedin.com/in/rajesh-kumar-${slug}`,
      },
      {
        name: "Sara Ahmed",
        title: "Business Development Head",
        email: `sara.ahmed@${slug}.example`,
        email_status: "guessed",
        phone: null,
        linkedin_url: null,
      },
    ],
  };
}
