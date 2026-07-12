import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const allowed = ["name", "geography", "productCategory", "customerType", "queryTemplate", "maxResults", "minScoreThreshold", "status", "notes"];
  const data: Record<string, unknown> = {};
  for (const k of allowed) if (body[k] !== undefined) data[k] = k === "maxResults" || k === "minScoreThreshold" ? Number(body[k]) : body[k];
  const campaign = await prisma.discoveryCampaign.update({ where: { id }, data });
  return NextResponse.json(campaign);
}
