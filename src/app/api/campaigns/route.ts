import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { engineConfig, isLeadEngineType } from "@/lib/engines";
import { DISCOVERY_MODES, discoveryModeFor, type DiscoveryMode, type QueryVariantClass } from "@/lib/constants";
import { generateVariantsForCampaign } from "@/services/queryVariants";
import { withPermission } from "@/lib/routeGuard";

async function getHandler() {
  const campaigns = await prisma.discoveryCampaign.findMany({
    orderBy: [{ leadType: "asc" }, { name: "asc" }],
    include: { runs: { orderBy: { startedAt: "desc" }, take: 1 } },
  });
  return NextResponse.json(campaigns);
}

async function postHandler(req: NextRequest) {
  const body = await req.json();
  if (!body.geography?.trim?.() && !body.geographies?.trim?.()) {
    return NextResponse.json({ error: "Missing field: geographies" }, { status: 400 });
  }
  body.geography = body.geography?.trim?.() || String(body.geographies).split(",")[0].trim();
  const required = ["name", "leadType", "geography", "productCategory", "customerType", "queryTemplate"];
  for (const f of required) {
    if (!body[f]?.trim?.()) return NextResponse.json({ error: `Missing field: ${f}` }, { status: 400 });
  }
  try {
    const engineType = isLeadEngineType(body.engineType) ? body.engineType : "DOMESTIC_PROJECT";

    // Which discovery mode this campaign hunts in. Restricting the variant
    // classes is what makes the choice real: an OPPORTUNITY campaign should not
    // spend half its budget on dealer listings, and a TARGET_ACCOUNT one should
    // not be judged for returning no tenders.
    //
    // "BOTH" leaves enabledVariantClasses null, which is the existing behaviour
    // — every class the engine declares.
    const requestedMode: string = typeof body.discoveryMode === "string" ? body.discoveryMode : "BOTH";
    const mode = (DISCOVERY_MODES as readonly string[]).includes(requestedMode) ? (requestedMode as DiscoveryMode) : null;
    const declared = Object.keys(engineConfig(engineType).variantTemplates) as QueryVariantClass[];
    const enabledVariantClasses = mode ? declared.filter((c) => discoveryModeFor(c) === mode) : null;

    if (mode && enabledVariantClasses!.length === 0) {
      return NextResponse.json(
        { error: `${engineType} declares no ${mode.toLowerCase().replace("_", " ")} query classes. Choose another engine or run it in both modes.` },
        { status: 400 }
      );
    }
    const geographies = String(body.geographies ?? body.geography)
      .split(",")
      .map((g: string) => g.trim())
      .filter(Boolean);
    const campaign = await prisma.discoveryCampaign.create({
      data: {
        name: body.name.trim(),
        leadType: body.leadType,
        engineType,
        geography: geographies[0] ?? body.geography.trim(),
        geographies: JSON.stringify(geographies),
        productCategory: body.productCategory.trim(),
        customerType: body.customerType.trim(),
        queryTemplate: body.queryTemplate.trim(),
        ...(enabledVariantClasses ? { enabledVariantClasses: JSON.stringify(enabledVariantClasses) } : {}),
        tool: "TAVILY",
        maxResults: Number(body.maxResults) || 20,
        minScoreThreshold: Number(body.minScoreThreshold) || 50,
        notes: body.notes?.trim() || null,
      },
    });
    await generateVariantsForCampaign(campaign.id);
    return NextResponse.json(campaign, { status: 201 });
  } catch (e) {
    const msg = e instanceof Error && e.message.includes("Unique") ? "A campaign with this name already exists." : "Failed to create campaign.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export const GET = withPermission("campaigns", "GET", getHandler);

export const POST = withPermission("campaigns", "POST", postHandler);
