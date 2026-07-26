// Seed: settings + one campaign per (engine × priority geography), with query
// variants composed from each engine's signal pack. Run with `npx prisma db seed`.
//
// Geographies come from the pack's own geographyRules rather than the engine's
// two defaultGeographies, so a product is actually hunted across the states that
// buy it. Coverage is capped per engine to keep the Tavily budget bounded — see
// CORE_ENGINES below.

import { PrismaClient } from "@prisma/client";
import { SETTING_DEFAULTS, PRIORITY_EXPORT_COUNTRIES } from "../src/lib/constants";
import { ENGINE_REGISTRY, type EngineConfig } from "../src/lib/engines";
import { signalPack } from "../src/lib/signalPacks";
import { buildQueriesForEngine } from "../src/services/queryBuilder";
import { seedIndustryCodes } from "./seedIndustryCodes";
import { seedPublications } from "./seedPublications";
import { seedCollectors } from "./seedCollectors";

const prisma = new PrismaClient();

function leadTypeFor(config: EngineConfig, geography: string): string {
  if (config.leadType !== "BOTH") return config.leadType;
  return PRIORITY_EXPORT_COUNTRIES.includes(geography) ? "EXPORT" : "DOMESTIC";
}

/** Engines worth broad geographic coverage. The rest get fewer, because their
 *  buyers are concentrated and extra states would spend budget for little. */
const CORE_ENGINES = new Set([
  "DOMESTIC_PROJECT", "EPC_CONTRACTOR", "PVCO", "HDPE_MDPE",
  "SWR_DRAINAGE", "SIPHONIC_DRAINAGE", "BOREWELL_SYSTEMS", "PLB_DUCT",
]);

/** The geographies to seed campaigns for. */
function geographiesFor(config: EngineConfig): string[] {
  const priority = signalPack(config.type).geographyRules.priority;
  const list = priority.length ? priority : config.defaultGeographies;
  const cap = CORE_ENGINES.has(config.type) ? 3 : 2;
  // Always include the engine's own defaults so nothing already working is lost.
  const merged = [...new Set([...config.defaultGeographies, ...list])];
  return merged.slice(0, cap);
}

async function main() {
  for (const [key, value] of Object.entries(SETTING_DEFAULTS)) {
    await prisma.appSetting.upsert({ where: { key }, update: {}, create: { key, value } });
  }

  let campaignCount = 0;
  let variantCount = 0;

  for (const config of Object.values(ENGINE_REGISTRY)) {
    for (const geography of geographiesFor(config)) {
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

      for (const q of buildQueriesForEngine(config.type, geography)) {
        await prisma.campaignQueryVariant.upsert({
          where: {
            campaignId_variantClass_geography_slot: {
              campaignId: campaign.id,
              variantClass: q.variantClass,
              geography,
              slot: q.slot,
            },
          },
          update: { query: q.query, basis: q.basis, engineType: config.type },
          create: {
            campaignId: campaign.id,
            variantClass: q.variantClass,
            slot: q.slot,
            query: q.query,
            basis: q.basis,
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
