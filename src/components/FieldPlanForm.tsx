"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function FieldPlanForm({ clusterTypes }: { clusterTypes: { value: string; label: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [geography, setGeography] = useState("");
  const [clusterType, setClusterType] = useState(clusterTypes[0]?.value ?? "");
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function submit() {
    setBusy(true); setError(null); setInfo(null);
    try {
      const res = await fetch("/api/field/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ geography, clusterType, owner: owner || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? `Failed (${res.status})`);
      else {
        setInfo(`Plan built: ${data.visits} visit(s) from ${data.accountsInCluster} account(s) · priority ${data.priorityScore}`);
        startTransition(() => router.refresh());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
        + Build canvassing plan
      </button>
    );
  }

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-700">Build a field canvassing plan</h3>
        <button onClick={() => setOpen(false)} className="text-xs text-slate-400 hover:text-slate-600">Close</button>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-xs text-slate-500">
          Geography (state or city)
          <input value={geography} onChange={(e) => setGeography(e.target.value)} placeholder="West Bengal" className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
        </label>
        <label className="text-xs text-slate-500">
          Cluster type
          <select value={clusterType} onChange={(e) => setClusterType(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            {clusterTypes.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-500">
          Owner (optional)
          <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="RSM name" className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
        </label>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button onClick={submit} disabled={busy || !geography.trim()} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
          {busy ? "Building…" : "Build plan"}
        </button>
        {error && <span className="text-xs text-rose-600">{error}</span>}
        {info && <span className="text-xs text-emerald-600">{info}</span>}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">Ranks prospect accounts in the geography by structural fit + coverage gap into a visit list with opening questions and catalogues to carry. No route optimisation in MVP.</p>
    </div>
  );
}
