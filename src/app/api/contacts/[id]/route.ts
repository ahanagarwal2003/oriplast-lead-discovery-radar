import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withPermission } from "@/lib/routeGuard";

async function patchHandler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  if (!["KEPT", "REJECTED", "PENDING"].includes(body.status)) {
    return NextResponse.json({ error: "status must be KEPT, REJECTED or PENDING" }, { status: 400 });
  }
  const contact = await prisma.contact.update({ where: { id }, data: { status: body.status } });
  return NextResponse.json(contact);
}

export const PATCH = withPermission("contacts/[id]", "PATCH", patchHandler);
