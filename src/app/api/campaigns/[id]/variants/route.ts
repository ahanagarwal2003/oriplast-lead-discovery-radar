import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateVariantsForCampaignLLM } from "@/services/queryVariants";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const variants = await prisma.campaignQueryVariant.findMany({
    where: { campaignId: id },
    orderBy: [{ geography: "asc" }, { variantClass: "asc" }],
  });
  return NextResponse.json({ variants });
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const result = await generateVariantsForCampaignLLM(id);
    return NextResponse.json({ resultCount: result.count, source: result.source, llmCount: result.llmCount });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
