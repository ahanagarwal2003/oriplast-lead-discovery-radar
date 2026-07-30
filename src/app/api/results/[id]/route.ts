import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withPermission } from "@/lib/routeGuard";

// Reject / watchlist a raw search result without converting it.
async function patchHandler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  if (!["REJECTED", "WATCHLIST", "NEW"].includes(body.processingStatus)) {
    return NextResponse.json({ error: "processingStatus must be REJECTED, WATCHLIST or NEW" }, { status: 400 });
  }
  const result = await prisma.rawSearchResult.update({
    where: { id },
    data: { processingStatus: body.processingStatus },
  });
  return NextResponse.json(result);
}

export const PATCH = withPermission("results/[id]", "PATCH", patchHandler);
