// Conversion performance — the closed loop's read-out.
//
// The primary optimisation target is qualified-opportunity conversion, not lead
// count, so this page leads with order conversion and false-Tier-A rate rather
// than volume. Where no outcomes have been recorded yet it says so plainly
// instead of rendering a wall of zeroes that looks like a measurement.

import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import {
  performanceBySegment,
  medianTimeToFirstAction,
  costPerApprovedLead,
  rejectionReasonBreakdown,
  REJECTION_REASON_LABELS,
  type RejectionReason,
} from "@/services/outcomes";
import { LEAD_ENGINE_LABELS, type LeadEngineType } from "@/lib/constants";
import { LEAD_CLASS_LABELS, type LeadClass } from "@/lib/scoringPolicy";

export const dynamic = "force-dynamic";

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-slate-400">{hint}</div>}
    </div>
  );
}

export default async function PerformancePage() {
  const [outcomeCount, byEngine, byClass, medianDays, cost, reasons] = await Promise.all([
    prisma.leadOutcome.count(),
    performanceBySegment("engineType"),
    performanceBySegment("leadClass"),
    medianTimeToFirstAction(),
    costPerApprovedLead(),
    rejectionReasonBreakdown(),
  ]);

  const totals = byEngine.reduce(
    (acc, s) => ({
      approved: acc.approved + s.funnel.approved,
      won: acc.won + s.funnel.won,
      revenue: acc.revenue + s.funnel.revenue,
      margin: acc.margin + s.funnel.grossMargin,
    }),
    { approved: 0, won: 0, revenue: 0, margin: 0 }
  );

  const inr = (n: number) => (n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(2)} L` : `₹${Math.round(n).toLocaleString("en-IN")}`);

  return (
    <div>
      <PageTitle
        title="Conversion Performance"
        subtitle="What happened to the leads after they left the queue. The optimisation target is qualified-opportunity conversion, not lead count."
      />

      {outcomeCount === 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">No outcomes recorded yet.</p>
          <p className="mt-1">
            Every figure on this page derives from sales outcomes logged against leads. Until a salesperson records what
            happened — contacted, replied, quoted, won, lost — conversion cannot be measured, and the scoring policy
            cannot be calibrated against anything real. Record outcomes from the lead card.
          </p>
        </div>
      ) : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Approved" value={String(totals.approved)} />
            <Stat label="Orders won" value={String(totals.won)} hint={totals.approved ? `${Math.round((totals.won / totals.approved) * 1000) / 10}% of approved` : undefined} />
            <Stat label="Revenue" value={inr(totals.revenue)} />
            <Stat label="Gross margin" value={inr(totals.margin)} hint={totals.revenue ? `${Math.round((totals.margin / totals.revenue) * 1000) / 10}% blended` : undefined} />
            <Stat
              label="Median time to action"
              value={medianDays === null ? "—" : `${medianDays}d`}
              hint="Lead created → first contact"
            />
          </div>

          <div className="mb-6">
            <Stat
              label="Cost per approved lead"
              value={cost.costPerApproved === null ? "—" : `$${cost.costPerApproved}`}
              hint={`$${cost.spend.toFixed(2)} connector spend across ${cost.approved} approval(s)`}
            />
          </div>

          <SectionTitle>By engine</SectionTitle>
          <Table headers={["Engine", "Leads", "Tier A", "Approved", "Contacted", "Replied", "Quoted", "Won", "Reply rate", "Order conv.", "False Tier A", "Revenue"]} empty={byEngine.length === 0}>
            {byEngine.map((s) => (
              <tr key={s.segment} className="hover:bg-slate-50">
                <Td className="text-xs">{LEAD_ENGINE_LABELS[s.segment as LeadEngineType] ?? s.segment}</Td>
                <Td className="text-xs tabular-nums">{s.leads}</Td>
                <Td className="text-xs tabular-nums">{s.tierA}</Td>
                <Td className="text-xs tabular-nums">{s.funnel.approved}</Td>
                <Td className="text-xs tabular-nums">{s.funnel.contacted}</Td>
                <Td className="text-xs tabular-nums">{s.funnel.replied}</Td>
                <Td className="text-xs tabular-nums">{s.funnel.quotations}</Td>
                <Td className="text-xs font-medium tabular-nums">{s.funnel.won}</Td>
                <Td className="text-xs tabular-nums">{s.replyRate}%</Td>
                <Td className="text-xs tabular-nums">{s.orderConversion}%</Td>
                <Td className={`text-xs tabular-nums ${s.falseTierARate > 20 ? "text-rose-600" : ""}`}>{s.tierA ? `${s.falseTierARate}%` : "—"}</Td>
                <Td className="text-xs tabular-nums">{s.funnel.revenue ? inr(s.funnel.revenue) : "—"}</Td>
              </tr>
            ))}
          </Table>

          <SectionTitle>By lead class</SectionTitle>
          <p className="mb-2 text-xs text-slate-500">
            If the class model works, order conversion should fall monotonically from Tier A downward. If it does not,
            the thresholds in <code>scoringPolicy.ts</code> are miscalibrated.
          </p>
          <Table headers={["Class", "Leads", "Approved", "Won", "Order conversion", "Revenue"]} empty={byClass.length === 0}>
            {byClass.map((s) => (
              <tr key={s.segment} className="hover:bg-slate-50">
                <Td className="text-xs">{LEAD_CLASS_LABELS[s.segment as LeadClass] ?? s.segment}</Td>
                <Td className="text-xs tabular-nums">{s.leads}</Td>
                <Td className="text-xs tabular-nums">{s.funnel.approved}</Td>
                <Td className="text-xs tabular-nums">{s.funnel.won}</Td>
                <Td className="text-xs tabular-nums">{s.orderConversion}%</Td>
                <Td className="text-xs tabular-nums">{s.funnel.revenue ? inr(s.funnel.revenue) : "—"}</Td>
              </tr>
            ))}
          </Table>

          <SectionTitle>Why leads were rejected or lost</SectionTitle>
          <Table headers={["Reason", "Count"]} empty={reasons.length === 0}>
            {reasons.map((r) => (
              <tr key={r.reason} className="hover:bg-slate-50">
                <Td className="text-xs">{REJECTION_REASON_LABELS[r.reason as RejectionReason] ?? r.reason}</Td>
                <Td className="text-xs tabular-nums">{r.count}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}
