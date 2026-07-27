import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyWebhook, clayNonceStore, SIGNATURE_HEADER, TIMESTAMP_HEADER } from "@/lib/webhookAuth";
import { withPermission } from "@/lib/routeGuard";

// Inbound callback for live Clay enrichment: a Clay table HTTP-API column
// POSTs { leadId, company?, contacts: [...] } back here once enrichment
// completes. Mock mode never uses this route.
//
// Requests must be HMAC-signed. This endpoint writes contacts and flips a lead
// to ENRICHED, which gates downstream review and spend — unauthenticated, it let
// anyone inject fabricated contacts into any lead in the queue.
async function postHandler(req: NextRequest) {
  // The raw body is required for signature verification: re-serialising parsed
  // JSON would change key order and whitespace, and the signature would never
  // match.
  const rawBody = await req.text();

  const verification = verifyWebhook({
    secret: process.env.CLAY_WEBHOOK_SECRET,
    signature: req.headers.get(SIGNATURE_HEADER),
    timestamp: req.headers.get(TIMESTAMP_HEADER),
    rawBody,
    seenNonces: clayNonceStore,
  });
  if (!verification.ok) {
    return NextResponse.json({ error: verification.error }, { status: verification.status });
  }

  let body: { leadId?: string; contacts?: unknown } | null = null;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
  }
  if (!body?.leadId) return NextResponse.json({ error: "leadId is required" }, { status: 400 });

  const lead = await prisma.discoveredLead.findUnique({ where: { id: body.leadId }, include: { company: true } });
  if (!lead) return NextResponse.json({ error: "Unknown leadId" }, { status: 404 });

  // Only a lead that actually asked Clay for enrichment may be completed by a
  // callback. Otherwise a valid signature could still be pointed at an
  // arbitrary lead to mark it enriched without any credit ever being approved.
  if (lead.clayStatus !== "PENDING_CALLBACK") {
    return NextResponse.json(
      { error: `Lead is not awaiting a Clay callback (status ${lead.clayStatus}).` },
      { status: 409 }
    );
  }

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
      data: { outputJson: rawBody.slice(0, 50000), contactCount: contacts.length, success: true },
    });
  }

  return NextResponse.json({ ok: true, contactsSaved: contacts.length });
}

export const POST = withPermission("webhooks/clay", "POST", postHandler);
