"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const REL_TYPES = [
  "WORKED_WITH", "SUPPLIED_TO", "CONTRACTOR_FOR", "CONSULTANT_FOR", "DISTRIBUTOR_OF",
  "DEALER_OF", "CUSTOMER_OF", "PARTNER_OF", "SUBSIDIARY", "BRANCH", "MEMBER_OF",
  "EXHIBITED_WITH", "ATTENDED_SAME_EVENT", "SAME_CLUSTER",
];

export function NetworkLinkForm({ fromCompanyId, options }: { fromCompanyId: string; options: { id: string; name: string }[] }) {
  const router = useRouter();
  const [toCompanyId, setToCompanyId] = useState("");
  const [relationType, setRelationType] = useState("WORKED_WITH");
  const [strength, setStrength] = useState("MEDIUM");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function submit() {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/network/relationship", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fromCompanyId, toCompanyId, relationType, strength }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? `Failed (${res.status})`);
      else { setToCompanyId(""); startTransition(() => router.refresh()); }
    } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  }

  return (
    <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="mb-2 text-sm font-semibold text-slate-700">Add a relationship edge</h3>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-slate-500">Related account
          <select value={toCompanyId} onChange={(e) => setToCompanyId(e.target.value)} className="mt-1 block w-64 rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            <option value="">Select…</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-500">Relation
          <select value={relationType} onChange={(e) => setRelationType(e.target.value)} className="mt-1 block rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            {REL_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ").toLowerCase()}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-500">Strength
          <select value={strength} onChange={(e) => setStrength(e.target.value)} className="mt-1 block rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            <option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option>
          </select>
        </label>
        <button onClick={submit} disabled={busy || !toCompanyId} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? "…" : "Link"}</button>
        {error && <span className="text-xs text-rose-600">{error}</span>}
      </div>
    </div>
  );
}
