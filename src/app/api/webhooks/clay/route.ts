import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyWebhook, clayNonceStore, SIGNATURE_HEADER, TIMESTAMP_HEADER } from "@/lib/webhookAuth";
import { rescoreLead } from "@/services/pipeline";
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

  // Contacts first, then the score. Ordering matters: re-scoring before the
  // rows exist would compute actionability from contacts that are not there yet
  // and store a number the very next re-score would contradict.
  //
  // Idempotent per contact. Clay retries deliveries, and a retry that duplicated
  // every contact would inflate the route quality of a lead that gained nothing.
  let saved = 0;
  for (const c of contacts) {
    if (!c.name) continue;
    const existing = await prisma.contact.findFirst({
      where: {
        leadId: lead.id,
        sourceTool: "CLAY",
        name: c.name,
        ...(c.email ? { email: c.email } : {}),
      },
    });
    if (existing) continue;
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
    saved++;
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

  // A contact route is exactly what Actionability measures, so a callback that
  // lands one changes the answer. Without this the lead kept the score it had
  // when it was queued, and the enrichment credit bought a number nobody used.
  //
  // It cannot manufacture demand: contacts feed Actionability alone, and
  // Opportunity Intent is computed from evidence signals that a contact record
  // does not touch. roundTrip.test.ts pins that.
  const rescored = await rescoreLead(lead.id, {
    reason: `Clay callback: ${saved} contact(s) stored`,
  });

  return NextResponse.json({
    ok: true,
    contactsSaved: saved,
    duplicatesIgnored: contacts.filter((c) => c.name).length - saved,
    score: rescored.total,
    leadClass: rescored.leadClass,
  });
}

export const POST = withPermission("webhooks/clay", "POST", postHandler);
