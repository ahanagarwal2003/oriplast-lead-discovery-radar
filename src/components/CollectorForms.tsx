"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const TYPES = [
  { value: "SCRAPY", label: "Scrapy spider" },
  { value: "PARSEHUB", label: "ParseHub job" },
  { value: "RSS", label: "RSS feed" },
  { value: "CSV_API", label: "CSV / API import" },
  { value: "FIRECRAWL", label: "Firecrawl extract" },
  { value: "MANUAL", label: "Manual submission" },
];

export function CollectorCreateForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [collectorType, setCollectorType] = useState("SCRAPY");
  const [domain, setDomain] = useState("");
  const [robotsStatus, setRobotsStatus] = useState("UNKNOWN");
  const [loginRequired, setLoginRequired] = useState(false);
  const [termsReviewed, setTermsReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function submit() {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/collectors/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, collectorType, domain, robotsStatus, loginRequired, termsReviewed }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? `Failed (${res.status})`);
      else { setOpen(false); setName(""); startTransition(() => router.refresh()); }
    } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  }

  if (!open) return <button onClick={() => setOpen(true)} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">+ Register collector</button>;

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold text-slate-700">Register a web collector</h3><button onClick={() => setOpen(false)} className="text-xs text-slate-400">Close</button></div>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-xs text-slate-500">Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="GeM tenders spider" className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
        <label className="text-xs text-slate-500">Type<select value={collectorType} onChange={(e) => setCollectorType(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">{TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
        <label className="text-xs text-slate-500">Domain<input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="gem.gov.in" className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <label>robots.txt <select value={robotsStatus} onChange={(e) => setRobotsStatus(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1 text-xs"><option value="UNKNOWN">Unknown</option><option value="ALLOWED">Allowed</option><option value="DISALLOWED">Disallowed</option></select></label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={loginRequired} onChange={(e) => setLoginRequired(e.target.checked)} /> Login required</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={termsReviewed} onChange={(e) => setTermsReviewed(e.target.checked)} /> Terms reviewed</label>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button onClick={submit} disabled={busy || !name.trim()} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? "Saving…" : "Register"}</button>
        {error && <span className="text-xs text-rose-600">{error}</span>}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">Ingestion is blocked for disallowed-robots, login-required (untrusted), or shut-off collectors. Scrapy/ParseHub run externally; paste their job output to import.</p>
    </div>
  );
}

export function CollectorIngestForm({ collectorId }: { collectorId: string }) {
  const router = useRouter();
  const [payload, setPayload] = useState("");
  const [schemaVersion, setSchemaVersion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function submit() {
    setBusy(true); setError(null); setInfo(null);
    try {
      const res = await fetch(`/api/collectors/${collectorId}/ingest`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payload, schemaVersion: schemaVersion || undefined }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? `Failed (${res.status})`);
      else { setInfo(`${data.recordCount} record(s), ${data.duplicateCount} dup(s)${data.parserAlert ? " · ⚠️ parser alert" : ""}`); setPayload(""); startTransition(() => router.refresh()); }
    } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  }

  return (
    <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-700">Ingest job output</h3>
        <input value={schemaVersion} onChange={(e) => setSchemaVersion(e.target.value)} placeholder="schema v (optional)" className="w-40 rounded-md border border-slate-300 px-2 py-1 text-xs" />
      </div>
      <textarea value={payload} onChange={(e) => setPayload(e.target.value)} rows={5} placeholder='JSONL / JSON array / CSV — e.g. {"company":"Acme Pipes","sourceUrl":"https://...","signalType":"PROJECT_ANNOUNCEMENT"}' className="w-full rounded-md border border-slate-300 px-2 py-1.5 font-mono text-xs" />
      <div className="mt-3 flex items-center gap-3">
        <button onClick={submit} disabled={busy || !payload.trim()} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? "Ingesting…" : "Ingest"}</button>
        {error && <span className="text-xs text-rose-600">{error}</span>}
        {info && <span className="text-xs text-emerald-600">{info}</span>}
      </div>
    </div>
  );
}
