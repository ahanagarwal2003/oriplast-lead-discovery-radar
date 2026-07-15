"use client";

// Per-campaign recurrence selector. Changing it PATCHes the campaign and
// refreshes; a recurring campaign is then picked up automatically by
// /api/cron/tick. One-off (empty) keeps the campaign manual-only.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RECURRENCE_VALUES, RECURRENCE_LABELS } from "@/lib/constants";

export function ScheduleControl({ campaignId, recurrence }: { campaignId: string; recurrence: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(recurrence ?? "");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function change(next: string) {
    setValue(next);
    setError(null);
    const res = await fetch(`/api/campaigns/${campaignId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recurrence: next === "" ? "NONE" : next }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed");
      setValue(recurrence ?? "");
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <span className="inline-flex flex-col gap-0.5">
      <select
        value={value}
        disabled={pending}
        onChange={(e) => change(e.target.value)}
        className="rounded border border-slate-300 px-1.5 py-0.5 text-xs focus:border-blue-500 focus:outline-none disabled:opacity-50"
      >
        <option value="">One-off (manual)</option>
        {RECURRENCE_VALUES.map((r) => (
          <option key={r} value={r}>{RECURRENCE_LABELS[r] ?? r}</option>
        ))}
      </select>
      {error && <span className="text-[11px] text-rose-600">{error}</span>}
    </span>
  );
}
