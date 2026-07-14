import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { ActionButton } from "@/components/ActionButton";
import { EventCreateForm, EventImportForm } from "@/components/EventForms";
import { EVENT_LEAD_SOURCE_LABELS, type EventLeadSource } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  const { event: eventId } = await searchParams;

  const events = await prisma.eventCampaign.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { _count: { select: { leads: true } } } });
  const selected = eventId ?? events[0]?.id;
  const selectedEvent = events.find((e) => e.id === selected);
  const leads = selected
    ? await prisma.eventLead.findMany({ where: { eventCampaignId: selected }, orderBy: { score: "desc" }, take: 150 })
    : [];

  return (
    <div>
      <PageTitle
        title="Trade-Fair Campaigns"
        subtitle="Pre-event (identify & schedule) and post-event (import, dedupe, score, follow-up) workflows. Consent is enforced — non-consented visitor data is never ingested."
        actions={<EventCreateForm />}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Event campaigns" value={events.length} />
        <KpiCard label="Leads captured" value={events.reduce((s, e) => s + e._count.leads, 0)} />
        <KpiCard label="Relevant companies" value={events.reduce((s, e) => s + e.relevantCompanies, 0)} accent="text-emerald-600" />
        <KpiCard label="Follow-ups done" value={events.reduce((s, e) => s + e.followUpsCompleted, 0)} />
      </div>

      <SectionTitle>Events</SectionTitle>
      <Table headers={["Event", "Phase", "Sector", "Location", "Leads", "Relevant", "Contacts", ""]} empty={!events.length}>
        {events.map((e) => (
          <tr key={e.id} className={`hover:bg-slate-50 ${e.id === selected ? "bg-blue-50/40" : ""}`}>
            <Td><Link href={`/events?event=${e.id}`} className="font-medium text-blue-700 hover:underline">{e.name}</Link></Td>
            <Td className="text-xs">{e.phase === "PRE" ? "Pre-event" : "Post-event"}</Td>
            <Td className="text-xs">{e.sector ?? "—"}</Td>
            <Td className="text-xs">{e.location ?? "—"}</Td>
            <Td className="text-xs">{e._count.leads}</Td>
            <Td className="text-xs text-emerald-600">{e.relevantCompanies}</Td>
            <Td className="text-xs">{e.contactsFound}</Td>
            <Td><ActionButton url={`/api/events/${e.id}/import`} body={{ action: "followups" }} label="Schedule follow-ups" variant="neutral" small /></Td>
          </tr>
        ))}
      </Table>

      {selectedEvent && (
        <>
          <SectionTitle>{selectedEvent.name} — leads</SectionTitle>
          <EventImportForm eventId={selectedEvent.id} />
          <Table headers={["Company", "Contact", "Source", "Consent", "Product interest", "Score", "Follow-up"]} empty={!leads.length}>
            {leads.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50">
                <Td className="max-w-48 font-medium text-slate-800">{l.company}</Td>
                <Td className="text-xs">{[l.contactName, l.role].filter(Boolean).join(" · ") || "—"}</Td>
                <Td className="text-[11px]">{EVENT_LEAD_SOURCE_LABELS[l.source as EventLeadSource] ?? l.source}</Td>
                <Td className={`text-[11px] ${l.consentStatus === "OPTED_OUT" ? "text-rose-600" : "text-slate-500"}`}>{l.consentStatus.toLowerCase()}</Td>
                <Td className="max-w-48 text-[11px] text-slate-500">{l.productInterest ? (JSON.parse(l.productInterest) as string[]).slice(0, 3).join(", ") || "—" : "—"}</Td>
                <Td className="text-xs font-semibold text-blue-600">{l.score}</Td>
                <Td className="text-[11px]">{l.followUpDate ? new Date(l.followUpDate).toLocaleDateString() : "—"}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}
