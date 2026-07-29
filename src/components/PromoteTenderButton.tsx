"use client";

// Promote a tender notice, naming the salesperson who will work it.
//
// The owner is a required choice rather than a default, because the scoring
// gate it satisfies is about accountability. GATE_CONCRETE_ACTION asks for an
// entity-specific action with an owner and a deadline; a tender supplies the
// deadline for free, so the owner is the only thing between a matched, in-scope,
// live tender and a lead that clears all eight gates — worth 70 → 79 on a real
// imported notice. Pre-filling it from the session would clear the gate without
// anyone having accepted the work, which is the sort of unearned pass the
// qualification rebuild exists to remove.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function PromoteTenderButton({ tenderId, owners }: { tenderId: string; owners: string[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function promote() {
    if (!owner.trim()) {
      setError("Choose an owner first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/tenders/${tenderId}/promote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner: owner.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Promotion failed.");
        return;
      }
      setOpen(false);
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Promotion failed.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
      >
        Promote → Lead
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      {owners.length > 0 ? (
        <select
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
          className="rounded border border-slate-300 px-1.5 py-1 text-[11px]"
          aria-label="Sales owner"
        >
          <option value="">Choose an owner…</option>
          {owners.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
          placeholder="Sales owner"
          className="rounded border border-slate-300 px-1.5 py-1 text-[11px]"
          aria-label="Sales owner"
        />
      )}
      <div className="flex gap-1">
        <button
          type="button"
          onClick={promote}
          disabled={busy || !owner.trim()}
          className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {busy ? "Promoting…" : "Confirm"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="rounded bg-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-300"
        >
          Cancel
        </button>
      </div>
      {error && <p className="max-w-48 text-[10px] text-rose-600">{error}</p>}
    </div>
  );
}
