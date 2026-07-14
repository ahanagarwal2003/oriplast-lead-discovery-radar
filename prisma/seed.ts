// Seed v2: settings + 18 campaign bundles (9 engines × 2 default geographies)
// with programmatically generated query variants. Run with `npx prisma db seed`.

import { PrismaClient } from "@prisma/client";
import { SETTING_DEFAULTS, PRIORITY_EXPORT_COUNTRIES } from "../src/lib/constants";
import { ENGINE_REGISTRY, type EngineConfig } from "../src/lib/engines";
import { seedIndustryCodes } from "./seedIndustryCodes";
import { seedPublications } from "./seedPublications";
import { seedCollectors } from "./seedCollectors";

const prisma = new PrismaClient();

function leadTypeFor(config: EngineConfig, geography: string): string {
  if (config.leadType !== "BOTH") return config.leadType;
  return PRIORITY_EXPORT_COUNTRIES.includes(geography) ? "EXPORT" : "DOMESTIC";
}

function buildVariantQuery(template: string, geography: string, productCategory: string): string {
  return template
    .replace(/\{geography\}/g, geography)
    .replace(/\{product\}/g, productCategory)
    .replace(/\s+/g, " ")
    .trim();
}

async function main() {
  for (const [key, value] of Object.entries(SETTING_DEFAULTS)) {
    await prisma.appSetting.upsert({ where: { key }, update: {}, create: { key, value } });
  }

  let campaignCount = 0;
  let variantCount = 0;

  for (const config of Object.values(ENGINE_REGISTRY)) {
    for (const geography of config.defaultGeographies) {
      const name = `${config.label} — ${geography}`;
      const productCategory = config.strategicProducts[0] ?? config.productCategories[0];
      const fallbackTemplate = Object.values(config.variantTemplates)[0] ?? "{geography} construction project";

      const campaign = await prisma.discoveryCampaign.upsert({
        where: { name },
        update: { engineType: config.type },
        create: {
          name,
          leadType: leadTypeFor(config, geography),
          engineType: config.type,
          geography,
          geographies: JSON.stringify([geography]),
          productCategory,
          customerType: config.label,
          queryTemplate: fallbackTemplate.replace(/\{geography\}/g, geography).replace(/\{year\}/g, ""),
          tool: "TAVILY",
          maxResults: 20,
          minScoreThreshold: 50,
          status: "ACTIVE",
        },
      });
      campaignCount++;

      for (const [variantClass, template] of Object.entries(config.variantTemplates)) {
        await prisma.campaignQueryVariant.upsert({
          where: { campaignId_variantClass_geography: { campaignId: campaign.id, variantClass, geography } },
          update: { query: buildVariantQuery(template, geography, productCategory), engineType: config.type },
          create: {
            campaignId: campaign.id,
            variantClass,
            query: buildVariantQuery(template, geography, productCategory),
            geography,
            productCategory,
            engineType: config.type,
          },
        });
        variantCount++;
      }
    }
  }

  const ic = await seedIndustryCodes(prisma);
  const pubs = await seedPublications(prisma);
  const collectors = await seedCollectors(prisma);

  // Rule-based propensity model v1 (advisory; regression comes later once labelled).
  await prisma.propensityModel.upsert({
    where: { version: "rule-v1" },
    update: {},
    create: {
      version: "rule-v1",
      modelType: "RULE",
      targetVariable: "PROBABILITY_OF_QUALIFYING",
      features: JSON.stringify(["fitScore", "activeSignalCount", "windowKnown", "productBreadth", "hasWebsite", "hasContacts", "yearsOperating", "branchCount", "isCustomerOrRepeat"]),
      isActive: true,
      dataQualityWarning: "Rule-based score — insufficient labelled accounts for a trained model. Advisory only.",
    },
  });

  console.log(`Seeded ${Object.keys(SETTING_DEFAULTS).length} settings, ${campaignCount} campaign bundles, ${variantCount} query variants.`);
  console.log(`Seeded ${ic.codes} industry codes, ${ic.fits} product-industry fits, ${ic.crosswalks} crosswalks, ${pubs} publication sources, ${collectors} collectors, 1 propensity model.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
