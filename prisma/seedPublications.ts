// Starter registry of publication / media sources monitored for demand signals.
// Sector-diverse per the spec (construction, infra, logistics, agri, water,
// hospitality, healthcare, roofing/PEB, export/trade). scrapingStatus is
// conservative (UNCERTAIN unless clearly permitted); actual collection is done
// by the WebCollector layer (Phase 5), respecting each source's terms.

import type { PrismaClient } from "@prisma/client";

type PubSeed = {
  name: string;
  sector: string;
  geography?: string;
  tier: number;
  frequency?: string;
  accessMethod: string; // PublicationAccessMethod
  scrapingStatus?: string; // PublicationScrapingStatus
  collectorType?: string;
  rssAvailable?: boolean;
};

const PUBLICATIONS: PubSeed[] = [
  { name: "Construction World", sector: "Construction", geography: "IN", tier: 3, frequency: "MONTHLY", accessMethod: "SEARCH", scrapingStatus: "UNCERTAIN", collectorType: "FIRECRAWL" },
  { name: "Construction Week India", sector: "Construction", geography: "IN", tier: 3, frequency: "WEEKLY", accessMethod: "RSS", scrapingStatus: "UNCERTAIN", collectorType: "RSS", rssAvailable: true },
  { name: "The Economic Times Infra", sector: "Infrastructure", geography: "IN", tier: 3, frequency: "DAILY", accessMethod: "SEARCH", scrapingStatus: "PROHIBITED", collectorType: "TAVILY" },
  { name: "Logistics Insider", sector: "Logistics/Warehousing", geography: "IN", tier: 3, frequency: "WEEKLY", accessMethod: "SEARCH", scrapingStatus: "UNCERTAIN", collectorType: "FIRECRAWL" },
  { name: "Krishi Jagran", sector: "Agriculture", geography: "IN", tier: 3, frequency: "DAILY", accessMethod: "RSS", scrapingStatus: "UNCERTAIN", collectorType: "RSS", rssAvailable: true },
  { name: "The Assam Tribune (Plantation)", sector: "Tea/Plantation", geography: "IN-AS", tier: 3, frequency: "DAILY", accessMethod: "SEARCH", scrapingStatus: "UNCERTAIN", collectorType: "TAVILY" },
  { name: "Water Digest", sector: "Water Management", geography: "IN", tier: 3, frequency: "MONTHLY", accessMethod: "SEARCH", scrapingStatus: "UNCERTAIN", collectorType: "FIRECRAWL" },
  { name: "Hospitality Biz India", sector: "Hospitality", geography: "IN", tier: 3, frequency: "WEEKLY", accessMethod: "SEARCH", scrapingStatus: "UNCERTAIN", collectorType: "FIRECRAWL" },
  { name: "Express Healthcare", sector: "Hospital/Healthcare", geography: "IN", tier: 3, frequency: "MONTHLY", accessMethod: "SEARCH", scrapingStatus: "UNCERTAIN", collectorType: "FIRECRAWL" },
  { name: "Roofing & Cladding India", sector: "Roofing/PEB", geography: "IN", tier: 2, frequency: "MONTHLY", accessMethod: "SEARCH", scrapingStatus: "UNCERTAIN", collectorType: "FIRECRAWL" },
  { name: "eProcurement / GeM Tenders", sector: "Procurement", geography: "IN", tier: 1, frequency: "DAILY", accessMethod: "SCRAPE", scrapingStatus: "PERMITTED", collectorType: "SCRAPY" },
  { name: "Zawya Projects (Gulf)", sector: "Infrastructure", geography: "AE", tier: 3, frequency: "DAILY", accessMethod: "SEARCH", scrapingStatus: "UNCERTAIN", collectorType: "TAVILY" },
];

export async function seedPublications(prisma: PrismaClient): Promise<number> {
  let n = 0;
  for (const p of PUBLICATIONS) {
    await prisma.publicationSource.upsert({
      where: { name: p.name },
      update: { sector: p.sector, sourceTier: p.tier, accessMethod: p.accessMethod },
      create: {
        name: p.name,
        sector: p.sector,
        geography: p.geography ?? null,
        sourceTier: p.tier,
        frequency: p.frequency ?? null,
        accessMethod: p.accessMethod,
        scrapingStatus: p.scrapingStatus ?? "UNCERTAIN",
        collectorType: p.collectorType ?? "FIRECRAWL",
        rssAvailable: p.rssAvailable ?? false,
      },
    });
    n++;
  }
  return n;
}
