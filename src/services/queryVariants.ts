// Campaign query-variant generation: each campaign bundle materializes one
// CampaignQueryVariant per (variant class × geography) from its engine's
// templates. {year} stays in the stored query and is substituted at run time
// so variants never go stale.

import { prisma } from "@/lib/prisma";
import { engineConfig } from "@/lib/engines";

export function substituteRunTimePlaceholders(query: string, now = new Date()): string {
  return query.replace(/\{year\}/g, String(now.getFullYear()));
}

export function buildVariantQuery(template: string, geography: string, productCategory?: string | null): string {
  return template
    .replace(/\{geography\}/g, geography)
    .replace(/\{product\}/g, productCategory ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function generateVariantsForCampaign(campaignId: string) {
  const campaign = await prisma.discoveryCampaign.findUniqueOrThrow({ where: { id: campaignId } });
  const config = engineConfig(campaign.engineType);
  const geographies: string[] = campaign.geographies ? JSON.parse(campaign.geographies) : [campaign.geography];
  const enabled: string[] | null = campaign.enabledVariantClasses ? JSON.parse(campaign.enabledVariantClasses) : null;

  let upserted = 0;
  for (const geography of geographies) {
    for (const [variantClass, template] of Object.entries(config.variantTemplates)) {
      if (enabled && !enabled.includes(variantClass)) continue;
      const query = buildVariantQuery(template, geography, campaign.productCategory);
      await prisma.campaignQueryVariant.upsert({
        where: { campaignId_variantClass_geography: { campaignId, variantClass, geography } },
        update: { query, engineType: campaign.engineType, productCategory: campaign.productCategory },
        create: {
          campaignId,
          variantClass,
          query,
          geography,
          productCategory: campaign.productCategory,
          engineType: campaign.engineType,
        },
      });
      upserted++;
    }
  }
  return { count: upserted };
}

// Pick the variants to run this campaign execution: ACTIVE, least-recently-run first.
export async function pickVariantsForRun(campaignId: string, maxVariants: number) {
  return prisma.campaignQueryVariant.findMany({
    where: { campaignId, status: "ACTIVE" },
    orderBy: [{ lastRunAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
    take: Math.max(1, maxVariants),
  });
}
