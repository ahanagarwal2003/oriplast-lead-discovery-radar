// Closed-loop outcome capture and conversion metrics.
//
// Until now the system could only measure what it produced (leads, scores) —
// never what happened next. That makes every quality claim unfalsifiable and
// leaves the scoring policy uncalibratable: without knowing which leads became
// orders, "better leads" is an assertion.
//
// Outcomes are recorded as a TIMELINE of stage transitions rather than a single
// mutable status, because the questions that matter are about movement:
// time-to-first-action, stage-to-stage conversion, and which engines and query
// templates actually produce revenue.

import { prisma } from "@/lib/prisma";

// ------------------------------------------------------------------ stages

export const OUTCOME_STAGES = [
  "APPROVED",
  "REJECTED",
  "DUPLICATE",
  "CONTACT_FOUND",
  "CONTACTED",
  "REPLIED",
  "MEETING_BOOKED",
  "SAMPLE_REQUESTED",
  "VENDOR_REGISTRATION_STARTED",
  "VENDOR_REGISTRATION_COMPLETED",
  "QUOTATION_SENT",
  "NEGOTIATION",
  "ORDER_WON",
  "LOST",
  "NO_RESPONSE",
] as const;
export type OutcomeStage = (typeof OUTCOME_STAGES)[number];

export const OUTCOME_STAGE_LABELS: Record<OutcomeStage, string> = {
  APPROVED: "Approved",
  REJECTED: "Rejected",
  DUPLICATE: "Duplicate",
  CONTACT_FOUND: "Contact found",
  CONTACTED: "Contacted",
  REPLIED: "Replied",
  MEETING_BOOKED: "Meeting booked",
  SAMPLE_REQUESTED: "Sample / trial requested",
  VENDOR_REGISTRATION_STARTED: "Vendor registration started",
  VENDOR_REGISTRATION_COMPLETED: "Vendor registration completed",
  QUOTATION_SENT: "Quotation sent",
  NEGOTIATION: "Negotiation",
  ORDER_WON: "Order won",
  LOST: "Lost",
  NO_RESPONSE: "No response",
};

/** Ordered funnel. Terminal states sit outside it — they end the journey rather
 *  than advancing it, so they must not be treated as "progress". */
export const FUNNEL_ORDER: OutcomeStage[] = [
  "APPROVED",
  "CONTACT_FOUND",
  "CONTACTED",
  "REPLIED",
  "MEETING_BOOKED",
  "SAMPLE_REQUESTED",
  "QUOTATION_SENT",
  "NEGOTIATION",
  "ORDER_WON",
];

export const TERMINAL_STAGES: OutcomeStage[] = ["REJECTED", "DUPLICATE", "LOST", "NO_RESPONSE"];

/** Structured reasons, so rejection and loss feed the loop instead of vanishing
 *  into free text. */
export const REJECTION_REASONS = [
  "NO_CURRENT_DEMAND",
  "EXPIRED_OPPORTUNITY",
  "COMPETITOR_OR_MANUFACTURER",
  "PRODUCT_MISMATCH",
  "GEOGRAPHY_MISMATCH",
  "NO_CONTACT_ROUTE",
  "EVIDENCE_TOO_WEAK",
  "DUPLICATE_OF_EXISTING",
  "TOO_SMALL",
  "OTHER",
] as const;
export type RejectionReason = (typeof REJECTION_REASONS)[number];

export const LOSS_REASONS = [
  "PRICE",
  "LEAD_TIME",
  "SPECIFICATION_NOT_APPROVED",
  "INCUMBENT_SUPPLIER",
  "CREDIT_TERMS",
  "QUALITY_CONCERN",
  "PROJECT_CANCELLED",
  "NO_DECISION",
  "OTHER",
] as const;

export const REJECTION_REASON_LABELS: Record<RejectionReason, string> = {
  NO_CURRENT_DEMAND: "No current demand — account only",
  EXPIRED_OPPORTUNITY: "Opportunity already closed",
  COMPETITOR_OR_MANUFACTURER: "Competitor or manufacturer, not a buyer",
  PRODUCT_MISMATCH: "Product mismatch",
  GEOGRAPHY_MISMATCH: "Outside serviceable geography",
  NO_CONTACT_ROUTE: "No usable contact route",
  EVIDENCE_TOO_WEAK: "Evidence too weak to act on",
  DUPLICATE_OF_EXISTING: "Duplicate of an existing opportunity",
  TOO_SMALL: "Too small to pursue",
  OTHER: "Other",
};

export function isOutcomeStage(value: string): value is OutcomeStage {
  return (OUTCOME_STAGES as readonly string[]).includes(value);
}

// ------------------------------------------------------------- recording

export interface RecordOutcomeInput {
  leadId: string;
  stage: OutcomeStage;
  reason?: string | null;
  note?: string | null;
  orderValue?: number | null;
  grossMarginPct?: number | null;
  recordedBy?: string;
  occurredAt?: Date;
}

export type RecordOutcomeResult = { ok: true; outcomeId: string } | { ok: false; error: string };

/**
 * Record one outcome transition.
 *
 * A structured reason is REQUIRED for REJECTED and LOST. Those two are the only
 * outcomes that can improve the system — an unexplained rejection teaches it
 * nothing, which is why free text alone is not accepted here.
 */
export async function recordOutcome(input: RecordOutcomeInput): Promise<RecordOutcomeResult> {
  if (!isOutcomeStage(input.stage)) return { ok: false, error: `Unknown outcome stage '${input.stage}'.` };

  const lead = await prisma.discoveredLead.findUnique({ where: { id: input.leadId }, select: { id: true } });
  if (!lead) return { ok: false, error: "Unknown lead." };

  if (input.stage === "REJECTED" && !input.reason) {
    return { ok: false, error: "A rejection reason is required — unexplained rejections cannot calibrate the model." };
  }
  if (input.stage === "LOST" && !input.reason) {
    return { ok: false, error: "A loss reason is required." };
  }
  if (input.stage === "ORDER_WON" && (input.orderValue == null || input.orderValue <= 0)) {
    return { ok: false, error: "An order value is required when recording ORDER_WON." };
  }
  if (input.grossMarginPct != null && (input.grossMarginPct < -100 || input.grossMarginPct > 100)) {
    return { ok: false, error: "Gross margin must be a percentage between -100 and 100." };
  }

  // Idempotence: the same stage recorded twice for a lead is a double-click, not
  // a second transition. Re-recording with new detail updates the existing row.
  const existing = await prisma.leadOutcome.findFirst({ where: { leadId: input.leadId, stage: input.stage } });
  if (existing) {
    const updated = await prisma.leadOutcome.update({
      where: { id: existing.id },
      data: {
        reason: input.reason ?? existing.reason,
        note: input.note ?? existing.note,
        orderValue: input.orderValue ?? existing.orderValue,
        grossMarginPct: input.grossMarginPct ?? existing.grossMarginPct,
      },
    });
    return { ok: true, outcomeId: updated.id };
  }

  const created = await prisma.leadOutcome.create({
    data: {
      leadId: input.leadId,
      stage: input.stage,
      reason: input.reason ?? null,
      note: input.note ?? null,
      orderValue: input.orderValue ?? null,
      grossMarginPct: input.grossMarginPct ?? null,
      recordedBy: input.recordedBy ?? "USER",
      occurredAt: input.occurredAt ?? new Date(),
    },
  });
  return { ok: true, outcomeId: created.id };
}

// -------------------------------------------------------------- metrics

export interface FunnelCounts {
  approved: number;
  contacted: number;
  replied: number;
  meetings: number;
  quotations: number;
  won: number;
  lost: number;
  noResponse: number;
  revenue: number;
  grossMargin: number;
}

export interface SegmentPerformance {
  segment: string;
  leads: number;
  tierA: number;
  funnel: FunnelCounts;
  /** Share of reviewed leads that were approved rather than rejected. */
  approvalRate: number;
  /** Share of contacted leads that replied. */
  replyRate: number;
  /** Share of approved leads that became orders. */
  orderConversion: number;
  /** Tier-A leads later rejected — the false-positive rate that matters. */
  falseTierARate: number;
}

function emptyFunnel(): FunnelCounts {
  return { approved: 0, contacted: 0, replied: 0, meetings: 0, quotations: 0, won: 0, lost: 0, noResponse: 0, revenue: 0, grossMargin: 0 };
}

function rate(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : Math.round((numerator / denominator) * 1000) / 10;
}

type OutcomeRow = { leadId: string; stage: string; orderValue: number | null; grossMarginPct: number | null };

function foldFunnel(rows: OutcomeRow[]): FunnelCounts {
  const f = emptyFunnel();
  for (const o of rows) {
    switch (o.stage) {
      case "APPROVED": f.approved++; break;
      case "CONTACTED": f.contacted++; break;
      case "REPLIED": f.replied++; break;
      case "MEETING_BOOKED": f.meetings++; break;
      case "QUOTATION_SENT": f.quotations++; break;
      case "LOST": f.lost++; break;
      case "NO_RESPONSE": f.noResponse++; break;
      case "ORDER_WON":
        f.won++;
        f.revenue += o.orderValue ?? 0;
        // Margin is a percentage of THIS order, so it must be weighted by value
        // before summing — averaging the percentages would let a tiny order
        // swing the reported margin as much as a large one.
        f.grossMargin += ((o.orderValue ?? 0) * (o.grossMarginPct ?? 0)) / 100;
        break;
    }
  }
  return f;
}

/**
 * Performance broken down by a segment of the lead — engine, source tier, lead
 * class or score band. This is what tells you which parts of the system are
 * worth their credits.
 */
export async function performanceBySegment(
  segmentBy: "engineType" | "leadClass" | "leadType"
): Promise<SegmentPerformance[]> {
  const leads = await prisma.discoveredLead.findMany({
    select: { id: true, engineType: true, leadClass: true, leadType: true, outcomes: { select: { leadId: true, stage: true, orderValue: true, grossMarginPct: true } } },
  });

  const bySegment = new Map<string, typeof leads>();
  for (const l of leads) {
    const key = String(l[segmentBy] ?? "UNKNOWN");
    if (!bySegment.has(key)) bySegment.set(key, []);
    bySegment.get(key)!.push(l);
  }

  const out: SegmentPerformance[] = [];
  for (const [segment, group] of bySegment) {
    const outcomes = group.flatMap((l) => l.outcomes);
    const funnel = foldFunnel(outcomes);
    const rejected = outcomes.filter((o) => o.stage === "REJECTED").length;
    const reviewed = funnel.approved + rejected;
    const tierA = group.filter((l) => l.leadClass === "TIER_A_LIVE_OPPORTUNITY");
    const tierARejected = tierA.filter((l) => l.outcomes.some((o) => o.stage === "REJECTED")).length;

    out.push({
      segment,
      leads: group.length,
      tierA: tierA.length,
      funnel,
      approvalRate: rate(funnel.approved, reviewed),
      replyRate: rate(funnel.replied, funnel.contacted),
      orderConversion: rate(funnel.won, funnel.approved),
      falseTierARate: rate(tierARejected, tierA.length),
    });
  }

  return out.sort((a, b) => b.leads - a.leads);
}

/** Median days from lead creation to its first recorded sales action. */
export async function medianTimeToFirstAction(): Promise<number | null> {
  const leads = await prisma.discoveredLead.findMany({
    where: { outcomes: { some: { stage: { in: ["CONTACTED", "QUOTATION_SENT", "MEETING_BOOKED"] } } } },
    select: { createdAt: true, outcomes: { select: { stage: true, occurredAt: true } } },
  });

  const days = leads
    .map((l) => {
      const first = l.outcomes
        .filter((o) => ["CONTACTED", "QUOTATION_SENT", "MEETING_BOOKED"].includes(o.stage))
        .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())[0];
      if (!first) return null;
      return (first.occurredAt.getTime() - l.createdAt.getTime()) / (24 * 60 * 60 * 1000);
    })
    .filter((d): d is number => d !== null && d >= 0)
    .sort((a, b) => a - b);

  if (days.length === 0) return null;
  const mid = Math.floor(days.length / 2);
  const median = days.length % 2 === 0 ? (days[mid - 1] + days[mid]) / 2 : days[mid];
  return Math.round(median * 10) / 10;
}

/** Cost per approved lead: total connector spend divided by approvals. */
export async function costPerApprovedLead(): Promise<{ spend: number; approved: number; costPerApproved: number | null }> {
  const [spend, approved] = await Promise.all([
    prisma.connectorLog.aggregate({ where: { success: true, mock: false }, _sum: { creditCost: true } }),
    prisma.leadOutcome.count({ where: { stage: "APPROVED" } }),
  ]);
  const total = spend._sum.creditCost ?? 0;
  return { spend: total, approved, costPerApproved: approved === 0 ? null : Math.round((total / approved) * 100) / 100 };
}

/** Rejection reasons, most frequent first — the fastest read on what the
 *  discovery layer is getting wrong. */
export async function rejectionReasonBreakdown(): Promise<{ reason: string; count: number }[]> {
  const rows = await prisma.leadOutcome.groupBy({
    by: ["reason"],
    where: { stage: { in: ["REJECTED", "LOST"] }, reason: { not: null } },
    _count: { _all: true },
  });
  return rows
    .map((r) => ({ reason: r.reason ?? "OTHER", count: r._count._all }))
    .sort((a, b) => b.count - a.count);
}
