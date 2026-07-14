"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function EventCreateForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [sector, setSector] = useState("");
  const [phase, setPhase] = useState("PRE");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function submit() {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/events/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, location, sector, phase }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? `Failed (${res.status})`);
      else { setOpen(false); setName(""); startTransition(() => router.refresh()); }
    } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  }

  if (!open) return <button onClick={() => setOpen(true)} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">+ New event campaign</button>;

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold text-slate-700">New event campaign</h3><button onClick={() => setOpen(false)} className="text-xs text-slate-400">Close</button></div>
      <div className="grid gap-3 md:grid-cols-4">
        <label className="text-xs text-slate-500">Event name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="ACETECH Kolkata 2026" className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
        <label className="text-xs text-slate-500">Location<input value={location} onChange={(e) => setLocation(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
        <label className="text-xs text-slate-500">Sector<input value={sector} onChange={(e) => setSector(e.target.value)} placeholder="Construction" className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
        <label className="text-xs text-slate-500">Phase<select value={phase} onChange={(e) => setPhase(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"><option value="PRE">Pre-event</option><option value="POST">Post-event</option></select></label>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button onClick={submit} disabled={busy || !name.trim()} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? "Creating…" : "Create"}</button>
        {error && <span className="text-xs text-rose-600">{error}</span>}
      </div>
    </div>
  );
}

const SOURCES = [
  { value: "EXHIBITOR", label: "Exhibitor list" },
  { value: "SPONSOR", label: "Sponsor list" },
  { value: "SPEAKER", label: "Speaker list" },
  { value: "HOSTED_BUYER", label: "Hosted-buyer programme" },
  { value: "VISITOR_OPTIN", label: "Opt-in visitor" },
  { value: "CARD_SCAN", label: "Business-card scan" },
  { value: "BOOTH_ENQUIRY", label: "Booth enquiry" },
];

export function EventImportForm({ eventId }: { eventId: string }) {
  const router = useRouter();
  const [source, setSource] = useState("EXHIBITOR");
  const [consentStatus, setConsentStatus] = useState("PUBLIC");
  const [csv, setCsv] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const isVisitor = ["VISITOR_OPTIN", "CARD_SCAN", "BOOTH_ENQUIRY", "MEETING_BOOKING", "WEBINAR_ATTENDEE"].includes(source);

  async function submit() {
    setBusy(true); setError(null); setInfo(null);
    try {
      const res = await fetch(`/api/events/${eventId}/import`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, consentStatus, csv }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? `Failed (${res.status})`);
      else { setInfo(`${data.imported} imported, ${data.relevant} product-relevant`); setCsv(""); startTransition(() => router.refresh()); }
    } catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  }

  return (
    <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="mb-3 text-sm font-semibold text-slate-700">Import event leads</h3>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-xs text-slate-500">Source
          <select value={source} onChange={(e) => setSource(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">{SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        </label>
        <label className="text-xs text-slate-500">Consent status
          <select value={consentStatus} onChange={(e) => setConsentStatus(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            <option value="PUBLIC">Public list</option>
            <option value="CONSENTED">Consented</option>
            <option value="LEGITIMATE_INTEREST">Legitimate interest</option>
            <option value="UNKNOWN">Unknown</option>
          </select>
        </label>
      </div>
      {isVisitor && consentStatus !== "CONSENTED" && (
        <p className="mt-2 text-[11px] text-amber-600">⚠️ Visitor-derived leads require <strong>Consented</strong> status — the import will be rejected otherwise (no non-consented visitor data).</p>
      )}
      <label className="mt-3 block text-xs text-slate-500">CSV (Company/Contact/Title/Email/Phone columns auto-mapped)
        <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={5} placeholder="Company,Contact,Title,Email&#10;Acme Plumbing,Rahul Sen,Purchase Manager,rahul@acme.in" className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 font-mono text-xs" />
      </label>
      <div className="mt-3 flex items-center gap-3">
        <button onClick={submit} disabled={busy || !csv.trim()} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? "Importing…" : "Import"}</button>
        {error && <span className="text-xs text-rose-600">{error}</span>}
        {info && <span className="text-xs text-emerald-600">{info}</span>}
      </div>
    </div>
  );
}
