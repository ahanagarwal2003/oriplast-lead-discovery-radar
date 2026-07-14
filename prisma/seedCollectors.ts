// Starter web-collector registry (Phase 5). Conservative governance defaults:
// only clearly-permitted public sources are ALLOWED; everything else UNKNOWN
// until terms are reviewed. Scrapy/ParseHub jobs run externally and their
// outputs are imported through the collector.

import type { PrismaClient } from "@prisma/client";

type CollectorSeed = {
  name: string;
  collectorType: string;
  domain?: string;
  robotsStatus: string;
  loginRequired?: boolean;
  termsReviewed?: boolean;
  frequency?: string;
};

const COLLECTORS: CollectorSeed[] = [
  { name: "GeM / eProcurement tenders (Scrapy)", collectorType: "SCRAPY", domain: "gem.gov.in", robotsStatus: "ALLOWED", termsReviewed: true, frequency: "DAILY" },
  { name: "Krishi Jagran agriculture (RSS)", collectorType: "RSS", domain: "krishijagran.com", robotsStatus: "ALLOWED", termsReviewed: true, frequency: "DAILY" },
  { name: "Construction World projects (Firecrawl)", collectorType: "FIRECRAWL", domain: "constructionworld.in", robotsStatus: "UNKNOWN", frequency: "WEEKLY" },
  { name: "Warehouse dealer directory (ParseHub)", collectorType: "PARSEHUB", domain: "example-directory.in", robotsStatus: "UNKNOWN", frequency: "MONTHLY" },
];

export async function seedCollectors(prisma: PrismaClient): Promise<number> {
  let n = 0;
  for (const c of COLLECTORS) {
    await prisma.webCollector.upsert({
      where: { name: c.name },
      update: { robotsStatus: c.robotsStatus },
      create: {
        name: c.name,
        collectorType: c.collectorType,
        domain: c.domain ?? null,
        robotsStatus: c.robotsStatus,
        loginRequired: c.loginRequired ?? false,
        termsReviewed: c.termsReviewed ?? false,
        frequency: c.frequency ?? null,
      },
    });
    n++;
  }
  return n;
}
