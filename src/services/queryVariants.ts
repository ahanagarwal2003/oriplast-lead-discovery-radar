// Campaign query-variant generation: each campaign bundle materializes one
// CampaignQueryVariant per (variant class × geography) from its engine's
// templates. {year} stays in the stored query and is substituted at run time
// so variants never go stale.

import { prisma } from "@/lib/prisma";
import { engineConfig } from "@/lib/engines";
import { generateQueryVariantsLLM } from "./llmInference";
import { buildQueriesForEngine } from "./queryBuilder";
import { validateQuery } from "./queryValidator";

/**
 * Variant classes that hunt for a buying EVENT rather than an organisation.
 * Only these require an intent term: target-account discovery legitimately
 * searches for companies with no trigger, and forcing "tender" into those
 * queries would find the wrong thing and then score it as demand.
 */
const OPPORTUNITY_CLASSES = [
  "TENDER",
  "ANNOUNCEMENT",
  "APPROVAL",
  "CONTRACTOR_AWARD",
  "CONSULTANT_APPOINTMENT",
  "CONSTRUCTION_PROGRESS",
  "ROOFING_MEP",
  "EXPANSION",
  "IMPORT_SIGNAL",
];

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
  const geographies: string[] = campaign.geographies ? JSON.parse(campaign.geographies) : [campaign.geography];
  const enabled: string[] | null = campaign.enabledVariantClasses ? JSON.parse(campaign.enabledVariantClasses) : null;

  let upserted = 0;
  for (const geography of geographies) {
    // Composed from the engine's signal pack rather than its one-line template:
    // real product aliases, applications and buyer personas, with the engine's
    // own negative terms appended. `config` still decides WHICH classes apply.
    const built = buildQueriesForEngine(campaign.engineType, geography);
    for (const q of built) {
      if (enabled && !enabled.includes(q.variantClass)) continue;

      // The composed path already applies most of these rules; running it
      // through the validator anyway is what guarantees the two paths cannot
      // drift, and records the same provenance for both.
      const validated = validateQuery(q.query, {
        engineType: campaign.engineType,
        leadType: campaign.leadType,
        geography,
        productCategory: campaign.productCategory,
        variantClass: q.variantClass,
        source: "TEMPLATE",
        intentRequired: OPPORTUNITY_CLASSES.includes(q.variantClass),
      });
      if (!validated.ok) continue;

      const columns = {
        query: validated.query,
        basis: q.basis,
        engineType: campaign.engineType,
        productCategory: campaign.productCategory,
        querySource: validated.source,
        validationChanges: JSON.stringify(validated.changes),
      };
      await prisma.campaignQueryVariant.upsert({
        where: {
          campaignId_variantClass_geography_slot: { campaignId, variantClass: q.variantClass, geography, slot: q.slot },
        },
        update: columns,
        create: { campaignId, variantClass: q.variantClass, slot: q.slot, geography, ...columns },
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
  let rejected = 0;
  for (const geography of geographies) {
    for (const variantClass of classes) {
      const template = config.variantTemplates[variantClass as keyof typeof config.variantTemplates];
      const llmQuery = llmBySlot.get(`${variantClass}|${geography}`);
      const composed = llmQuery ?? (template ? buildVariantQuery(template, geography, campaign.productCategory) : null);
      if (!composed) continue;

      // The model's query goes through the same validator as a composed one.
      // Before this, an LLM-authored query was stored verbatim: no geography
      // requirement, no engine vocabulary, no negative terms, no length cap —
      // and on an export campaign, nothing stopping it anchoring to India.
      const validated = validateQuery(composed, {
        engineType: campaign.engineType,
        leadType: campaign.leadType,
        geography,
        productCategory: campaign.productCategory,
        variantClass,
        source: llmQuery ? "LLM" : "TEMPLATE",
        intentRequired: OPPORTUNITY_CLASSES.includes(variantClass),
      });

      if (!validated.ok) {
        rejected++;
        continue;
      }
      if (llmQuery) llmCount++;

      const columns = {
        query: validated.query,
        engineType: campaign.engineType,
        productCategory: campaign.productCategory,
        querySource: validated.source,
        validationChanges: JSON.stringify(validated.changes),
      };
      await prisma.campaignQueryVariant.upsert({
        where: { campaignId_variantClass_geography_slot: { campaignId, variantClass, geography, slot: 0 } },
        update: columns,
        create: { campaignId, variantClass, slot: 0, geography, ...columns },
      });
      upserted++;
    }
  }
  return { count: upserted, source: "LLM" as const, llmCount, rejected };
}

// Pick the variants to run this campaign execution: ACTIVE, least-recently-run first.
export async function pickVariantsForRun(campaignId: string, maxVariants: number) {
  return prisma.campaignQueryVariant.findMany({
    where: { campaignId, status: "ACTIVE" },
    orderBy: [{ lastRunAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
    take: Math.max(1, maxVariants),
  });
}
