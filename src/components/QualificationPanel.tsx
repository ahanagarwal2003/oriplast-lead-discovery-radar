// The v3 qualification readout on the lead card.
//
// The prompt's rule is that no opaque score is permitted: a sales manager must
// be able to see the four dimensions, which gates passed, which caps fired and
// why, what is missing, and what new evidence would raise the score — without
// asking anyone. This renders exactly that from the persisted trace.

import { LEAD_CLASS_LABELS, GATE_LABELS, type LeadClass, type GateCode } from "@/lib/scoringPolicy";

interface Gate {
  code: GateCode;
  passed: boolean;
  detail: string;
}
interface Cap {
  code: string;
  maxScore: number;
  label: string;
  detail: string;
}
interface Penalty {
  code: string;
  points: number;
  label: string;
  detail: string;
}

const CLASS_STYLES: Record<string, string> = {
  TIER_A_LIVE_OPPORTUNITY: "bg-emerald-600 text-white",
  TIER_B_QUALIFIED_OPPORTUNITY: "bg-emerald-100 text-emerald-800",
  STRATEGIC_ACCOUNT_TO_QUALIFY: "bg-sky-100 text-sky-800",
  WATCHLIST_SIGNAL: "bg-amber-100 text-amber-800",
  RESEARCH_ONLY: "bg-slate-200 text-slate-700",
  REJECTED: "bg-rose-100 text-rose-700",
};

function Dimension({ label, value, max = 100, hint }: { label: string; value: number; max?: number; hint?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  // Intent is the dimension that separates a live opportunity from a good
  // company, so weak intent is coloured as a warning rather than neutral.
  const tone = pct >= 75 ? "bg-emerald-500" : pct >= 50 ? "bg-amber-500" : "bg-rose-400";
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium text-slate-600">{label}</span>
        <span className="text-sm font-semibold tabular-nums text-slate-900">{value}</span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
      {hint && <p className="mt-1 text-[11px] leading-tight text-slate-500">{hint}</p>}
    </div>
  );
}

export function QualificationPanel({
  leadClass,
  overallPriority,
  accountFit,
  opportunityIntent,
  actionability,
  evidenceConfidence,
  tierAReason,
  gateResults,
  capsApplied,
  penaltiesApplied,
  missingFields,
  upliftEvidence,
  policyVersion,
}: {
  leadClass: string;
  overallPriority: number;
  accountFit: number;
  opportunityIntent: number;
  actionability: number;
  evidenceConfidence: number;
  tierAReason: string | null;
  gateResults: string | null;
  capsApplied: string | null;
  penaltiesApplied: string | null;
  missingFields: string | null;
  upliftEvidence: string | null;
  policyVersion: string;
}) {
  const parse = <T,>(json: string | null): T[] => {
    if (!json) return [];
    try {
      const v = JSON.parse(json);
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  };

  const gates = parse<Gate>(gateResults);
  const caps = parse<Cap>(capsApplied);
  const penalties = parse<Penalty>(penaltiesApplied);
  const missing = parse<string>(missingFields);
  const uplift = parse<string>(upliftEvidence);
  const passed = gates.filter((g) => g.passed).length;

  return (
    <section className="mb-6 rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${CLASS_STYLES[leadClass] ?? "bg-slate-100 text-slate-700"}`}>
            {LEAD_CLASS_LABELS[leadClass as LeadClass] ?? leadClass}
          </span>
          <span className="text-2xl font-bold tabular-nums text-slate-900">{overallPriority}</span>
          <span className="text-xs text-slate-500">Overall Priority</span>
        </div>
        <span className="text-[11px] text-slate-400">policy {policyVersion}</span>
      </div>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Dimension label="Account Fit" value={accountFit} hint="Is this organisation structurally attractive?" />
        <Dimension label="Opportunity Intent" value={opportunityIntent} hint="Is there a credible, current buying trigger?" />
        <Dimension label="Actionability" value={actionability} hint="Can sales act now, through a known route?" />
        <Dimension label="Evidence Confidence" value={Math.round(evidenceConfidence * 100)} hint="How strongly do sources support the claims?" />
      </div>

      {tierAReason && (
        <p className={`mb-4 rounded border-l-4 p-2.5 text-sm ${leadClass === "TIER_A_LIVE_OPPORTUNITY" ? "border-emerald-500 bg-emerald-50 text-emerald-900" : "border-slate-300 bg-slate-50 text-slate-700"}`}>
          {tierAReason}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Mandatory gates — {passed} of {gates.length} passed
          </h4>
          <ul className="space-y-1">
            {gates.map((g) => (
              <li key={g.code} className="flex gap-2 text-xs">
                <span className={g.passed ? "text-emerald-600" : "text-rose-500"} aria-hidden>
                  {g.passed ? "✓" : "✕"}
                </span>
                <span>
                  <span className={g.passed ? "text-slate-700" : "font-medium text-slate-900"}>{GATE_LABELS[g.code] ?? g.code}</span>
                  <span className="block text-slate-500">{g.detail}</span>
                </span>
              </li>
            ))}
            {gates.length === 0 && <li className="text-xs text-slate-400">Not yet scored under the v3 policy — re-analyze this lead.</li>}
          </ul>
        </div>

        <div className="space-y-4">
          {caps.length > 0 && (
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Caps applied</h4>
              <ul className="space-y-1.5">
                {caps.map((c) => (
                  <li key={c.code} className="rounded bg-amber-50 p-2 text-xs">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium text-amber-900">{c.label}</span>
                      <code className="shrink-0 text-[10px] text-amber-700">max {c.maxScore}</code>
                    </div>
                    <p className="mt-0.5 text-amber-800">{c.detail}</p>
                    <code className="text-[10px] text-amber-600">{c.code}</code>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {penalties.length > 0 && (
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Penalties</h4>
              <ul className="space-y-1">
                {penalties.map((p) => (
                  <li key={p.code} className="text-xs text-slate-600">
                    <span className="font-medium text-slate-800">−{p.points}</span> {p.label} — {p.detail}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {uplift.length > 0 && (
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">What would raise this score</h4>
              <ul className="list-inside list-disc space-y-1 text-xs text-slate-600">
                {uplift.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
            </div>
          )}

          {missing.length > 0 && (
            <div>
              <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Missing</h4>
              <p className="text-xs text-slate-600">{missing.join(" · ")}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
