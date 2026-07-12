import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Reject / watchlist a raw search result without converting it.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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
