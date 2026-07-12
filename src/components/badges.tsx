import { LEAD_STATUS_LABELS, PRIORITY_BAND_LABELS, type LeadStatus, type PriorityBand } from "@/lib/constants";

function Badge({ children, className }: { children: React.ReactNode; className: string }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>
      {children}
    </span>
  );
}

const STATUS_STYLES: Record<string, string> = {
  NEW_DISCOVERY: "bg-sky-100 text-sky-800",
  NEEDS_SOURCE_EXTRACTION: "bg-amber-100 text-amber-800",
  NEEDS_VERIFICATION: "bg-amber-100 text-amber-800",
  NEEDS_ENRICHMENT: "bg-violet-100 text-violet-800",
  ENRICHMENT_IN_PROGRESS: "bg-violet-100 text-violet-800",
  ENRICHED: "bg-indigo-100 text-indigo-800",
  QUALIFIED: "bg-emerald-100 text-emerald-800",
  APPROVED_FOR_OUTREACH: "bg-green-100 text-green-800",
  REJECTED: "bg-rose-100 text-rose-700",
  WATCHLIST: "bg-slate-200 text-slate-700",
  EXPORTED: "bg-teal-100 text-teal-800",
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge className={STATUS_STYLES[status] ?? "bg-slate-100 text-slate-700"}>{LEAD_STATUS_LABELS[status as LeadStatus] ?? status}</Badge>;
}

const PRIORITY_STYLES: Record<string, string> = {
  IMMEDIATE_HOT: "bg-red-600 text-white",
  HOT: "bg-red-100 text-red-700",
  QUALIFIED_NURTURE: "bg-orange-100 text-orange-700",
  WATCHLIST: "bg-yellow-100 text-yellow-800",
  REJECT: "bg-slate-200 text-slate-600",
};

export function PriorityBadge({ band }: { band: string }) {
  return <Badge className={PRIORITY_STYLES[band] ?? "bg-slate-100 text-slate-700"}>{PRIORITY_BAND_LABELS[band as PriorityBand] ?? band}</Badge>;
}

const RISK_STYLES: Record<string, string> = {
  HIGH: "bg-rose-100 text-rose-700",
  MEDIUM: "bg-amber-100 text-amber-800",
  LOW: "bg-yellow-50 text-yellow-700",
  NONE: "bg-slate-100 text-slate-500",
};

export function RiskBadge({ risk }: { risk: string }) {
  return <Badge className={RISK_STYLES[risk] ?? "bg-slate-100 text-slate-500"}>{risk === "NONE" ? "No dup risk" : `Dup: ${risk}`}</Badge>;
}

const ENRICH_STYLES: Record<string, string> = {
  NOT_RUN: "bg-slate-100 text-slate-500",
  PENDING_CALLBACK: "bg-amber-100 text-amber-800",
  ENRICHED: "bg-emerald-100 text-emerald-800",
  FAILED: "bg-rose-100 text-rose-700",
  SKIPPED: "bg-slate-200 text-slate-600",
};

export function EnrichBadge({ status, label }: { status: string; label?: string }) {
  return (
    <Badge className={ENRICH_STYLES[status] ?? "bg-slate-100 text-slate-500"}>
      {label ? `${label}: ` : ""}
      {status.replace(/_/g, " ").toLowerCase()}
    </Badge>
  );
}

export function ScorePill({ score }: { score: number }) {
  const cls = score >= 85 ? "bg-red-600" : score >= 75 ? "bg-orange-500" : score >= 60 ? "bg-amber-500" : score >= 45 ? "bg-yellow-500" : "bg-slate-400";
  return <span className={`inline-block min-w-9 rounded-md px-1.5 py-0.5 text-center text-xs font-bold text-white ${cls}`}>{score}</span>;
}

const WINDOW_STYLES: Record<string, string> = {
  IMMEDIATE: "bg-red-100 text-red-700",
  NEAR_TERM: "bg-orange-100 text-orange-700",
  MEDIUM_TERM: "bg-amber-100 text-amber-800",
  FORWARD: "bg-sky-100 text-sky-800",
  LONG_TERM: "bg-slate-200 text-slate-600",
  RECURRING: "bg-emerald-100 text-emerald-800",
  UNKNOWN: "bg-slate-100 text-slate-500",
};

export function WindowBadge({ window }: { window: string }) {
  return (
    <Badge className={WINDOW_STYLES[window] ?? "bg-slate-100 text-slate-500"}>
      {window.replace(/_/g, " ").toLowerCase()}
    </Badge>
  );
}

const TIER_STYLES: Record<number, string> = {
  1: "bg-emerald-100 text-emerald-800",
  2: "bg-teal-100 text-teal-800",
  3: "bg-amber-100 text-amber-800",
  4: "bg-slate-200 text-slate-600",
};

export function TierBadge({ tier }: { tier: number }) {
  return <Badge className={TIER_STYLES[tier] ?? "bg-slate-100 text-slate-500"}>Tier {tier}</Badge>;
}

export function StageBadge({ stage }: { stage: string }) {
  const cls = stage === "UNKNOWN" ? "bg-slate-100 text-slate-500" : "bg-indigo-100 text-indigo-800";
  return <Badge className={cls}>{stage.replace(/_/g, " ").toLowerCase()}</Badge>;
}
