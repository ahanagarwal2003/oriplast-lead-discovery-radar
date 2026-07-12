import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Inbound callback for live Clay enrichment: a Clay table HTTP-API column
// POSTs { leadId, company?, contacts: [...] } back here once enrichment
// completes. Mock mode never uses this route.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body?.leadId) return NextResponse.json({ error: "leadId is required" }, { status: 400 });

  const lead = await prisma.discoveredLead.findUnique({ where: { id: body.leadId }, include: { company: true } });
  if (!lead) return NextResponse.json({ error: "Unknown leadId" }, { status: 404 });

  const contacts: {
    name?: string;
    title?: string;
    email?: string;
    emailConfidence?: string;
    phone?: string;
    linkedinUrl?: string;
  }[] = Array.isArray(body.contacts) ? body.contacts : [];

  for (const c of contacts) {
    if (!c.name) continue;
    await prisma.contact.create({
      data: {
        leadId: lead.id,
        companyId: lead.companyId,
        name: c.name,
        title: c.title ?? null,
        email: c.email ?? null,
        emailConfidence: c.emailConfidence ?? null,
        phone: c.phone ?? null,
        linkedinUrl: c.linkedinUrl ?? null,
        sourceTool: "CLAY",
      },
    });
  }

  await prisma.discoveredLead.update({
    where: { id: lead.id },
    data: {
      clayStatus: "ENRICHED",
      enrichmentStatus: "ENRICHED",
      status: "ENRICHED",
      relevantPerson: contacts[0]?.name ?? lead.relevantPerson,
    },
  });

  const run = await prisma.enrichmentRun.findFirst({
    where: { leadId: lead.id, tool: "CLAY" },
    orderBy: { createdAt: "desc" },
  });
  if (run) {
    await prisma.enrichmentRun.update({
      where: { id: run.id },
      data: { outputJson: JSON.stringify(body).slice(0, 50000), contactCount: contacts.length, success: true },
    });
  }

  return NextResponse.json({ ok: true, contactsSaved: contacts.length });
}
