// Campaign query-variant generation: each campaign bundle materializes one
// CampaignQueryVariant per (variant class × geography) from its engine's
// templates. {year} stays in the stored query and is substituted at run time
// so variants never go stale.

import { prisma } from "@/lib/prisma";
import { engineConfig } from "@/lib/engines";
import { generateQueryVariantsLLM } from "./llmInference";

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

// Like generateVariantsForCampaign, but the query strings are authored by the
// LLM (demand/why-now queries) instead of static engine templates. Coverage is
// guaranteed: every enabled (variant class × geography) slot is filled, using the
// LLM's query when it returned one and falling back to the engine template per
// slot otherwise. Falls back entirely to the template path when the LLM is
// disabled/unconfigured/over budget. Used by the explicit "generate variants"
// action; campaign creation still seeds deterministic templates for free.
export async function generateVariantsForCampaignLLM(campaignId: string) {
  const campaign = await prisma.discoveryCampaign.findUniqueOrThrow({ where: { id: campaignId } });
  const config = engineConfig(campaign.engineType);
  const geographies: string[] = campaign.geographies ? JSON.parse(campaign.geographies) : [campaign.geography];
  const enabled: string[] | null = campaign.enabledVariantClasses ? JSON.parse(campaign.enabledVariantClasses) : null;

  // The classes to author queries for: engine templates constrained by the
  // campaign's enabled set (so LLM and template paths cover the same slots).
  const classes = Object.keys(config.variantTemplates).filter((c) => !enabled || enabled.includes(c));

  const llm = await generateQueryVariantsLLM({
    engineType: campaign.engineType,
    leadType: campaign.leadType,
    geographies,
    variantClasses: classes,
    productCategory: campaign.productCategory,
  });

  if (!llm) {
    const fallback = await generateVariantsForCampaign(campaignId);
    return { count: fallback.count, source: "TEMPLATE" as const, llmCount: 0 };
  }

  const llmBySlot = new Map(llm.map((v) => [`${v.variantClass}|${v.geography}`, v.query]));
  let upserted = 0;
  let llmCount = 0;
  for (const geography of geographies) {
    for (const variantClass of classes) {
      const template = config.variantTemplates[variantClass as keyof typeof config.variantTemplates];
      const llmQuery = llmBySlot.get(`${variantClass}|${geography}`);
      const query = llmQuery ?? (template ? buildVariantQuery(template, geography, campaign.productCategory) : null);
      if (!query) continue;
      if (llmQuery) llmCount++;
      await prisma.campaignQueryVariant.upsert({
        where: { campaignId_variantClass_geography: { campaignId, variantClass, geography } },
        update: { query, engineType: campaign.engineType, productCategory: campaign.productCategory },
        create: { campaignId, variantClass, query, geography, productCategory: campaign.productCategory, engineType: campaign.engineType },
      });
      upserted++;
    }
  }
  return { count: upserted, source: "LLM" as const, llmCount };
}

// Pick the variants to run this campaign execution: ACTIVE, least-recently-run first.
export async function pickVariantsForRun(campaignId: string, maxVariants: number) {
  return prisma.campaignQueryVariant.findMany({
    where: { campaignId, status: "ACTIVE" },
    orderBy: [{ lastRunAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
    take: Math.max(1, maxVariants),
  });
}
