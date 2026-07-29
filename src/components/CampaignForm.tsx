"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LEAD_ENGINE_TYPES, LEAD_ENGINE_LABELS, type LeadEngineType } from "@/lib/constants";

const inputCls =
  "w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none";

export function CampaignForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const body = Object.fromEntries(form.entries());
    const res = await fetch("/api/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "Failed to create campaign");
      return;
    }
    setOpen(false);
    router.refresh();
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
        + New Campaign
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="grid w-full grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3">
      <div className="col-span-2 md:col-span-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-800">New Search Campaign</h3>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-slate-500 hover:text-slate-700">
          Cancel
        </button>
      </div>
      <label className="text-xs text-slate-600">
        Campaign name
        <input name="name" required className={inputCls} placeholder="e.g. Odisha industrial parks" />
      </label>
      <label className="text-xs text-slate-600">
        Lead type
        <select name="leadType" className={inputCls}>
          <option value="DOMESTIC">Domestic</option>
          <option value="EXPORT">Export</option>
        </select>
      </label>
      <label className="text-xs text-slate-600">
        Lead engine
        <select name="engineType" className={inputCls}>
          {LEAD_ENGINE_TYPES.map((e) => (
            <option key={e} value={e}>{LEAD_ENGINE_LABELS[e as LeadEngineType]}</option>
          ))}
        </select>
      </label>
      <label className="text-xs text-slate-600">
        Discovery mode
        <select name="discoveryMode" className={inputCls} defaultValue="OPPORTUNITY">
          <option value="OPPORTUNITY">Opportunity — find a current buying event</option>
          <option value="TARGET_ACCOUNT">Target account — find organisations to qualify</option>
          <option value="BOTH">Both (every class this engine declares)</option>
        </select>
        <span className="mt-0.5 block text-[10px] font-normal text-slate-400">
          Target-account results are canvassing targets, not live opportunities — they are
          scored as strategic accounts and never promoted to Tier A on their own.
        </span>
      </label>
      <label className="text-xs text-slate-600">
        Geographies (comma-separated)
        <input name="geographies" required className={inputCls} placeholder="e.g. Odisha, West Bengal" />
      </label>
      <label className="text-xs text-slate-600">
        Product category
        <input name="productCategory" required className={inputCls} placeholder="e.g. HDPE/MDPE pipes" />
      </label>
      <label className="text-xs text-slate-600">
        Project / customer type
        <input name="customerType" required className={inputCls} placeholder="e.g. EPC contractor" />
      </label>
      <label className="text-xs text-slate-600">
        Max results
        <input name="maxResults" type="number" defaultValue={20} min={1} max={20} className={inputCls} />
      </label>
      <label className="col-span-2 text-xs text-slate-600 md:col-span-2">
        Search query template (placeholders: {"{geography} {productCategory} {customerType}"})
        <input name="queryTemplate" required className={inputCls} placeholder="new factory announced {geography} India 2026" />
      </label>
      <label className="text-xs text-slate-600">
        Min score threshold
        <input name="minScoreThreshold" type="number" defaultValue={50} min={0} max={100} className={inputCls} />
      </label>
      <label className="col-span-2 text-xs text-slate-600 md:col-span-3">
        Notes
        <input name="notes" className={inputCls} />
      </label>
      <div className="col-span-2 md:col-span-3">
        <button type="submit" disabled={busy} className="rounded-md bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
          {busy ? "Creating…" : "Create Campaign"}
        </button>
        {error && <span className="ml-3 text-xs text-rose-600">{error}</span>}
      </div>
    </form>
  );
}
