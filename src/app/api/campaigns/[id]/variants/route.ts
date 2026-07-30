import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateVariantsForCampaignLLM } from "@/services/queryVariants";
import { withPermission } from "@/lib/routeGuard";

async function getHandler(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const variants = await prisma.campaignQueryVariant.findMany({
    where: { campaignId: id },
    orderBy: [{ geography: "asc" }, { variantClass: "asc" }],
  });
  return NextResponse.json({ variants });
}

async function postHandler(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const result = await generateVariantsForCampaignLLM(id);
    return NextResponse.json({ resultCount: result.count, source: result.source, llmCount: result.llmCount });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export const GET = withPermission("campaigns/[id]/variants", "GET", getHandler);

export const POST = withPermission("campaigns/[id]/variants", "POST", postHandler);
