// Official tender notices.
//
// Separate from the Source Review Queue on purpose: a raw search result is an
// unstructured page that might mention a tender, whereas these carry an issuing
// authority, a reference number and a hard closing date. Mixing them is what let
// aggregator listings pose as opportunities.

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, Table, Td } from "@/components/Table";
import { PromoteTenderButton } from "@/components/PromoteTenderButton";
import { TenderSyncForm, type TenderSourceView } from "@/components/TenderSyncForm";
import { TENDER_SOURCES, effectiveAcquisition } from "@/services/tenderPortal";
import { LEAD_ENGINE_LABELS, type LeadEngineType } from "@/lib/constants";

export const dynamic = "force-dynamic";

const FILTERS = {
  OPEN: { label: "Open & relevant", hint: "Matched to an Ori-Plast product scope and still accepting bids. This is the working queue." },
  RELEVANT: { label: "All relevant", hint: "Matched to a product scope, including those already closed." },
  CLOSED: { label: "Closed", hint: "Relevant, but the deadline has passed — only pursuable with a verified extension or rebid." },
  IRRELEVANT: { label: "Not relevant", hint: "No Ori-Plast product or piping application named. Kept so the filter can be audited." },
  PROMOTED: { label: "Promoted", hint: "Already converted into a lead." },
  ALL: { label: "All", hint: "Every tender notice ingested." },
} as const;

type FilterKey = keyof typeof FILTERS;
const FILTER_ORDER: FilterKey[] = ["OPEN", "RELEVANT", "CLOSED", "IRRELEVANT", "PROMOTED", "ALL"];

export default async function TendersPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const params = await searchParams;
  const filter: FilterKey = params.filter && params.filter in FILTERS ? (params.filter as FilterKey) : "OPEN";

  // Compared as a string: closingDate is stored ISO, so lexical order is
  // chronological order and no timezone conversion can shift a deadline.
  const today = new Date().toISOString().slice(0, 10);

  const whereFor = (k: FilterKey) => {
    switch (k) {
      case "OPEN":
        return { relevant: true, status: "PENDING", closingDate: { gte: today } };
      case "RELEVANT":
        return { relevant: true };
      case "CLOSED":
        return { relevant: true, closingDate: { lt: today } };
      case "IRRELEVANT":
        return { relevant: false };
      case "PROMOTED":
        return { status: "PROMOTED" };
      case "ALL":
        return {};
    }
  };

  const [notices, counts, lastRun, users] = await Promise.all([
    prisma.tenderNotice.findMany({
      where: whereFor(filter),
      orderBy: [{ closingDate: "asc" }, { fetchedAt: "desc" }],
      take: 100,
    }),
    Promise.all(FILTER_ORDER.map(async (k) => [k, await prisma.tenderNotice.count({ where: whereFor(k) })] as const)),
    prisma.tenderSyncRun.findFirst({ orderBy: { startedAt: "desc" } }),
    // Promotion requires naming an owner. Offering the real accounts keeps it a
    // person who can be handed the work rather than a free-text label.
    prisma.appUser.findMany({ where: { active: true }, select: { email: true }, orderBy: { email: "asc" } }),
  ]);

  const owners = users.map((u) => u.email);

  const countFor = (k: FilterKey) => counts.find(([key]) => key === k)?.[1] ?? 0;

  const sources: TenderSourceView[] = TENDER_SOURCES.map((s) => ({
    key: s.key,
    label: s.label,
    acquisition: s.acquisition,
    effective: effectiveAcquisition(s),
    note: s.note,
    envVar: s.envVar,
    homepage: s.homepage,
  }));

  return (
    <div>
      <PageTitle
        title="Tender Notices"
        subtitle="Official procurement notices. Unlike a search result, a tender carries an issuing authority, a reference number and a hard closing date — which is what lets it satisfy the freshness and evidence gates."
      />

      <TenderSyncForm sources={sources} />

      {lastRun && (
        <p className="mb-4 text-xs text-slate-400">
          Last sync: {lastRun.sourceKey} ({lastRun.acquisition.replace(/_/g, " ").toLowerCase()}) —{" "}
          {lastRun.created} new, {lastRun.updated} updated, {lastRun.relevant} relevant, {lastRun.status.toLowerCase()}.
        </p>
      )}

      <div className="mb-3 flex flex-wrap gap-1.5">
        {FILTER_ORDER.map((k) => {
          const active = k === filter;
          const n = countFor(k);
          return (
            <Link
              key={k}
              href={`/tenders?filter=${k}`}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                active
                  ? "bg-blue-600 text-white"
                  : n === 0
                    ? "border border-slate-100 bg-slate-50 text-slate-300"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {FILTERS[k].label}
              <span className={`ml-1.5 tabular-nums ${active ? "text-blue-100" : "text-slate-400"}`}>{n}</span>
            </Link>
          );
        })}
      </div>

      <p className="mb-4 text-xs text-slate-500">{FILTERS[filter].hint}</p>

      <Table
        headers={["Reference", "Tender", "Authority", "Closing", "Value", "Product match", "Engine", "Actions"]}
        empty={!notices.length}
      >
        {notices.map((t) => {
          const products: string[] = t.productMatch ? JSON.parse(t.productMatch) : [];
          const closed = Boolean(t.closingDate && t.closingDate < today);
          return (
            <tr key={t.id} className="align-top hover:bg-slate-50">
              <Td className="max-w-40">
                <code className="text-[11px] text-slate-600">{t.referenceRaw ?? t.referenceKey}</code>
                <div className="mt-0.5 text-[10px] text-slate-400">{t.acquisition.replace(/_/g, " ").toLowerCase()}</div>
              </Td>
              <Td className="max-w-md">
                {t.url ? (
                  <a href={t.url} target="_blank" rel="noreferrer" className="font-medium text-blue-700 hover:underline">
                    {t.title}
                  </a>
                ) : (
                  <span className="font-medium text-slate-800">{t.title}</span>
                )}
                {t.relevanceNote && <div className="mt-0.5 text-[11px] text-slate-400">{t.relevanceNote}</div>}
              </Td>
              <Td className="max-w-48 text-xs">{t.authority ?? <span className="text-slate-400">unknown</span>}</Td>
              <Td className="text-xs">
                {t.closingDate ? (
                  <span className={closed ? "text-rose-600" : "font-medium text-emerald-700"}>
                    {t.closingDate}
                    {closed && <div className="text-[10px]">closed</div>}
                  </span>
                ) : (
                  <span className="text-slate-400">unknown</span>
                )}
              </Td>
              <Td className="max-w-32 text-xs">{t.valueText ?? <span className="text-slate-400">—</span>}</Td>
              <Td className="max-w-40 text-xs">{products.length ? products.slice(0, 3).join(", ") : <span className="text-slate-400">none</span>}</Td>
              <Td className="text-xs">{t.engineType ? (LEAD_ENGINE_LABELS[t.engineType as LeadEngineType] ?? t.engineType) : "—"}</Td>
              <Td>
                {t.leadId ? (
                  <Link href={`/leads/${t.leadId}`} className="text-xs text-blue-600 underline">
                    View lead
                  </Link>
                ) : t.relevant ? (
                  <PromoteTenderButton tenderId={t.id} owners={owners} />
                ) : (
                  <span className="text-[11px] text-slate-400">not matched</span>
                )}
              </Td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
