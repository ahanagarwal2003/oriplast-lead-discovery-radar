"use client";

// Paste a CSV export (LinkedIn Sales Navigator, UpLead, Apollo, trade directory)
// and create a directory import batch. Import-only — no automated scraping.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const SOURCES: { value: string; label: string }[] = [
  { value: "LINKEDIN_SN", label: "LinkedIn Sales Navigator" },
  { value: "UPLEAD", label: "UpLead" },
  { value: "APOLLO", label: "Apollo" },
  { value: "TRADE_DIRECTORY", label: "Trade Directory" },
  { value: "CHAMBER_OF_COMMERCE", label: "Chamber of Commerce" },
  { value: "EXPORTER_DIRECTORY", label: "Exporter/Importer Directory" },
  { value: "CONSTRUCTION_DIRECTORY", label: "Construction Directory" },
  { value: "CSV", label: "Generic CSV" },
];

export function DirectoryImportForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState("LINKEDIN_SN");
  const [name, setName] = useState("");
  const [csv, setCsv] = useState("");
  const [searchDef, setSearchDef] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  async function submit() {
    setBusy(true); setError(null); setInfo(null);
    try {
      const res = await fetch("/api/directories/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, name: name || `${source} import`, csv, searchDefinition: searchDef ? { note: searchDef } : undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? `Failed (${res.status})`);
      else {
        setInfo(`${data.recordCount} record(s) imported, ${data.duplicateCount} possible duplicate(s)`);
        setCsv("");
        startTransition(() => router.refresh());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
        + Import directory CSV
      </button>
    );
  }

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-700">Import directory records</h3>
        <button onClick={() => setOpen(false)} className="text-xs text-slate-400 hover:text-slate-600">Close</button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-xs text-slate-500">
          Source
          <select value={source} onChange={(e) => setSource(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-500">
          Import name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. WB MEP contractors — Jul 2026" className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
        </label>
      </div>
      <label className="mt-3 block text-xs text-slate-500">
        Saved-search definition (optional — stored for provenance)
        <input value={searchDef} onChange={(e) => setSearchDef(e.target.value)} placeholder="Geography: West Bengal · Industry: Plumbing · Headcount: 51-200" className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
      </label>
      <label className="mt-3 block text-xs text-slate-500">
        CSV (with a header row — Company/Website/Email/Phone/Title/Industry/Location columns are auto-mapped)
        <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={6} placeholder="Company,Website,Email,Title,Location&#10;Acme Plumbing Pvt Ltd,acmeplumbing.in,info@acmeplumbing.in,Purchase Manager,West Bengal" className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 font-mono text-xs" />
      </label>
      <div className="mt-3 flex items-center gap-3">
        <button onClick={submit} disabled={busy || !csv.trim()} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
          {busy ? "Importing…" : "Import"}
        </button>
        {error && <span className="text-xs text-rose-600">{error}</span>}
        {info && <span className="text-xs text-emerald-600">{info}</span>}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">
        Import-only. Records become Account <strong>Universe Records</strong> when promoted — no enrichment credits are spent. LinkedIn is never scraped automatically.
      </p>
    </div>
  );
}
