// The reviewer's working queue.
//
// Each filter answers a question a reviewer actually has ("what is genuinely
// Tier A?", "what is one official source away from qualifying?"), rather than
// exposing raw score bands. Every filter is expressed against the persisted v3
// columns so the list and the lead card can never disagree.

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, Table, Td } from "@/components/Table";
import { ScorePill } from "@/components/badges";
import { LEAD_CLASS_LABELS, type LeadClass } from "@/lib/scoringPolicy";
import { LEAD_ENGINE_LABELS, type LeadEngineType } from "@/lib/constants";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

type FilterKey =
  | "tier-a"
  | "needs-official-source"
  | "needs-contact-route"
  | "expiring-soon"
  | "strategic-no-intent"
  | "possible-duplicate"
  | "weak-evidence"
  | "product-mismatch"
  | "human-review";

const FILTERS: { key: FilterKey; label: string; hint: string; where: () => Prisma.DiscoveredLeadWhereInput }[] = [
  {
    key: "tier-a",
    label: "True Tier A",
    hint: "All eight gates passed and every threshold cleared.",
    where: () => ({ leadClass: "TIER_A_LIVE_OPPORTUNITY" }),
  },
  {
    key: "needs-official-source",
    label: "Needs official source",
    hint: "Aggregator-discovered and still unconfirmed — one search from qualifying.",
    where: () => ({ capsApplied: { contains: "CAP_AGGREGATOR_UNVERIFIED" } }),
  },
  {
    key: "needs-contact-route",
    label: "Needs contact route",
    hint: "Real intent, but nobody to call yet.",
    where: () => ({ capsApplied: { contains: "CAP_NO_ACTION_ROUTE" } }),
  },
  {
    key: "expiring-soon",
    label: "Expiring soon",
    hint: "A live window that closes shortly.",
    where: () => ({ procurementWindow: "IMMEDIATE", leadClass: { in: ["TIER_A_LIVE_OPPORTUNITY", "TIER_B_QUALIFIED_OPPORTUNITY"] } }),
  },
  {
    key: "strategic-no-intent",
    label: "Strategic account, no live intent",
    hint: "Worth a relationship, not a quotation. The class that stops dealer pages posing as opportunities.",
    where: () => ({ leadClass: "STRATEGIC_ACCOUNT_TO_QUALIFY" }),
  },
  {
    key: "possible-duplicate",
    label: "Possible duplicate",
    hint: "Merge into the existing opportunity's evidence timeline.",
    where: () => ({ duplicateConfidence: { in: ["MEDIUM", "HIGH"] } }),
  },
  {
    key: "weak-evidence",
    label: "Weak evidence",
    hint: "A single Tier-3/4 source carries every claim.",
    where: () => ({ capsApplied: { contains: "CAP_SINGLE_WEAK_SOURCE" } }),
  },
  {
    key: "product-mismatch",
    label: "Product mismatch",
    hint: "Addressable pipe scope not separated from total project value.",
    where: () => ({ capsApplied: { contains: "CAP_NO_PRODUCT_EVIDENCE" } }),
  },
  {
    key: "human-review",
    label: "Human review required",
    hint: "Flagged for a decision before any credit is spent.",
    where: () => ({ enrichmentPriority: "MANUAL_REVIEW" }),
  },
];

export default async function ReviewQueuePage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter } = await searchParams;
  const active = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];

  const [leads, counts] = await Promise.all([
    prisma.discoveredLead.findMany({
      where: { status: { notIn: ["EXPORTED"] }, ...active.where() },
      orderBy: [{ overallPriority: "desc" }, { score: "desc" }],
      take: 100,
      include: { company: true },
    }),
    Promise.all(
      FILTERS.map(async (f) => ({
        key: f.key,
        count: await prisma.discoveredLead.count({ where: { status: { notIn: ["EXPORTED"] }, ...f.where() } }),
      }))
    ),
  ]);

  const countFor = (key: FilterKey) => counts.find((c) => c.key === key)?.count ?? 0;

  return (
    <div>
      <PageTitle
        title="Review Queue"
        subtitle="Work the queue by what each lead needs next, not by score. Every filter reads the same qualification columns the lead card shows."
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const isActive = f.key === active.key;
          const count = countFor(f.key);
          return (
            <Link
              key={f.key}
              href={`/review-queue?filter=${f.key}`}
              className={`rounded-lg border px-3 py-1.5 text-xs transition ${
                isActive ? "border-blue-600 bg-blue-600 text-white" : count === 0 ? "border-slate-100 bg-slate-50 text-slate-400" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
              }`}
            >
              <span className="font-medium">{f.label}</span>
              <span className={`ml-1.5 tabular-nums ${isActive ? "text-blue-100" : "text-slate-400"}`}>{count}</span>
            </Link>
          );
        })}
      </div>

      <p className="mb-4 text-sm text-slate-500">{active.hint}</p>

      <Table headers={["Lead", "Class", "Overall", "Fit", "Intent", "Action", "Evidence", "Why not Tier A", "Next action"]} empty={leads.length === 0}>
        {leads.map((l) => (
          <tr key={l.id} className="align-top hover:bg-slate-50">
            <Td className="max-w-56">
              <Link href={`/leads/${l.id}`} className="font-medium text-blue-700 hover:underline">
                {l.projectName ?? l.company?.name ?? "(lead)"}
              </Link>
              <div className="text-[11px] text-slate-400">
                {LEAD_ENGINE_LABELS[l.engineType as LeadEngineType] ?? l.engineType} · {[l.state, l.country].filter(Boolean).join(", ")}
              </div>
            </Td>
            <Td className="text-xs">{LEAD_CLASS_LABELS[l.leadClass as LeadClass] ?? l.leadClass}</Td>
            <Td><ScorePill score={l.overallPriority || l.score} /></Td>
            <Td className="text-xs tabular-nums">{l.accountFitScore}</Td>
            <Td className="text-xs tabular-nums">{l.opportunityIntentScore}</Td>
            <Td className="text-xs tabular-nums">{l.actionabilityScore}</Td>
            <Td className="text-xs tabular-nums">{l.evidenceConfidence.toFixed(2)}</Td>
            <Td className="max-w-72 text-[11px] text-slate-500">{l.tierAReason ?? "—"}</Td>
            <Td className="max-w-64 text-[11px] text-slate-600">{l.nextAction ?? "—"}</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
