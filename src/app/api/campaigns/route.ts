import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isLeadEngineType } from "@/lib/engines";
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
