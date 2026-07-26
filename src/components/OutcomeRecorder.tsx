"use client";

// Records what actually happened to a lead.
//
// Rejection and loss demand a structured reason before the form will submit —
// those are the only two outcomes that can improve the system, and an
// unexplained rejection teaches it nothing.

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  FUNNEL_ORDER,
  TERMINAL_STAGES,
  OUTCOME_STAGE_LABELS,
  REJECTION_REASONS,
  REJECTION_REASON_LABELS,
  LOSS_REASONS,
  type OutcomeStage,
  type RejectionReason,
} from "@/services/outcomes";

interface RecordedOutcome {
  id: string;
  stage: string;
  reason: string | null;
  note: string | null;
  orderValue: number | null;
  occurredAt: string;
}

export function OutcomeRecorder({ leadId, recorded }: { leadId: string; recorded: RecordedOutcome[] }) {
  const router = useRouter();
  const [stage, setStage] = useState<OutcomeStage | "">("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [orderValue, setOrderValue] = useState("");
  const [margin, setMargin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsReason = stage === "REJECTED" || stage === "LOST";
  const needsValue = stage === "ORDER_WON";
  const reasonOptions = stage === "LOST" ? LOSS_REASONS : REJECTION_REASONS;
  const done = new Set(recorded.map((r) => r.stage));

  async function submit() {
    if (!stage) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/leads/${leadId}/outcome`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage,
          reason: reason || null,
          note: note || null,
          orderValue: orderValue ? Number(orderValue) : null,
          grossMarginPct: margin ? Number(margin) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to record outcome.");
        return;
      }
      setStage("");
      setReason("");
      setNote("");
      setOrderValue("");
      setMargin("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to record outcome.");
    } finally {
      setBusy(false);
    }
  }

  const allStages: OutcomeStage[] = [...FUNNEL_ORDER, ...TERMINAL_STAGES];

  return (
    <section className="mb-6 rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="mb-1 text-sm font-semibold text-slate-800">Sales outcome</h3>
      <p className="mb-3 text-xs text-slate-500">
        What happened after this lead was handed over. These records are the only thing that makes conversion measurable
        and the scoring policy calibratable.
      </p>

      {recorded.length > 0 && (
        <ol className="mb-3 flex flex-wrap gap-1.5">
          {[...recorded]
            .sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime())
            .map((r) => (
              <li
                key={r.id}
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  r.stage === "ORDER_WON"
                    ? "bg-emerald-600 text-white"
                    : ["LOST", "REJECTED", "NO_RESPONSE", "DUPLICATE"].includes(r.stage)
                      ? "bg-rose-100 text-rose-700"
                      : "bg-slate-100 text-slate-700"
                }`}
                title={[r.reason, r.note].filter(Boolean).join(" — ") || undefined}
              >
                {OUTCOME_STAGE_LABELS[r.stage as OutcomeStage] ?? r.stage}
                {r.orderValue ? ` · ₹${r.orderValue.toLocaleString("en-IN")}` : ""}
              </li>
            ))}
        </ol>
      )}

      <div className="flex flex-wrap items-start gap-2">
        <select
          value={stage}
          onChange={(e) => {
            setStage(e.target.value as OutcomeStage | "");
            setReason("");
          }}
          className="rounded border border-slate-300 px-2 py-1.5 text-sm"
        >
          <option value="">Record an outcome…</option>
          {allStages.map((s) => (
            <option key={s} value={s} disabled={done.has(s)}>
              {OUTCOME_STAGE_LABELS[s]}
              {done.has(s) ? " (recorded)" : ""}
            </option>
          ))}
        </select>

        {needsReason && (
          <select value={reason} onChange={(e) => setReason(e.target.value)} className="rounded border border-slate-300 px-2 py-1.5 text-sm">
            <option value="">Reason (required)…</option>
            {reasonOptions.map((r) => (
              <option key={r} value={r}>
                {REJECTION_REASON_LABELS[r as RejectionReason] ?? r.replace(/_/g, " ").toLowerCase()}
              </option>
            ))}
          </select>
        )}

        {needsValue && (
          <>
            <input
              type="number"
              value={orderValue}
              onChange={(e) => setOrderValue(e.target.value)}
              placeholder="Order value (₹)"
              className="w-40 rounded border border-slate-300 px-2 py-1.5 text-sm"
            />
            <input
              type="number"
              value={margin}
              onChange={(e) => setMargin(e.target.value)}
              placeholder="GM %"
              className="w-24 rounded border border-slate-300 px-2 py-1.5 text-sm"
            />
          </>
        )}

        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note (optional)"
          className="min-w-48 flex-1 rounded border border-slate-300 px-2 py-1.5 text-sm"
        />

        <button
          onClick={submit}
          disabled={!stage || busy || (needsReason && !reason)}
          className="rounded bg-slate-800 px-3 py-1.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {busy ? "Saving…" : "Record"}
        </button>
      </div>

      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
    </section>
  );
}
