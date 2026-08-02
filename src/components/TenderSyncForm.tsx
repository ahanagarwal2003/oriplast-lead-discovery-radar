"use client";

// Tender source control.
//
// The form deliberately changes shape per source: a LIVE_API source asks for a
// dataset id and fetches, an IMPORTED source asks for a pasted export. The
// prompt's rule is that a manual import must never be presented as a live
// integration, and the surest way to honour that is to make them look different.

import { useState } from "react";
import { useRouter } from "next/navigation";

export interface TenderSourceView {
  key: string;
  label: string;
  acquisition: string;
  effective: string;
  note: string;
  envVar?: string;
  homepage: string;
}

const MODE_STYLES: Record<string, string> = {
  LIVE_API: "bg-emerald-100 text-emerald-800",
  IMPORTED: "bg-sky-100 text-sky-800",
  CRAWLED: "bg-amber-100 text-amber-800",
  MANUAL_REVIEW: "bg-slate-200 text-slate-700",
  NOT_CONFIGURED: "bg-rose-100 text-rose-700",
};

export function TenderSyncForm({ sources }: { sources: TenderSourceView[] }) {
  const router = useRouter();
  // Open on a source that can actually yield a live tender. data.gov.in sorts
  // first and is a configured LIVE_API, so it used to be the landing tab — but
  // its catalog carries statistics, not notices (see TENDER_SOURCES), and its
  // form shows only a dataset id. Landing there presents no import control at
  // all, which reads as the import being broken rather than the wrong tab.
  const [sourceKey, setSourceKey] = useState(
    sources.find((s) => s.effective === "IMPORTED")?.key ?? sources[0]?.key ?? ""
  );
  const [resourceId, setResourceId] = useState("");
  const [payload, setPayload] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const source = sources.find((s) => s.key === sourceKey);
  const mode = source?.effective ?? "NOT_CONFIGURED";
  const isLive = mode === "LIVE_API";
  const isImport = mode === "IMPORTED" || mode === "CRAWLED";
  const looksXml = payload.trimStart().startsWith("<");

  // A portal export arrives as a file far more often than as something worth
  // selecting and copying, and a 300-row CSV is unpleasant to paste. The file is
  // read in the browser and lands in the same `payload` the textarea feeds, so
  // the request shape and the server route are unchanged.
  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setMessage(null);

    // A workbook is binary; reading it as text yields zip noise that would be
    // parsed as a CSV with no recognisable columns. Say what to do instead —
    // this is the same trap the labelling worksheet round trip hit.
    if (/\.xlsx?$/i.test(file.name)) {
      setError(`${file.name} is an Excel workbook. Open it and use File → Save As → CSV, then choose the .csv here.`);
      return;
    }

    const text = await file.text();
    if (!text.trim()) {
      setError(`${file.name} is empty.`);
      return;
    }
    setPayload(text);
    setFileName(file.name);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/tenders/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceKey,
          ...(isLive ? { resourceId, limit: 100 } : looksXml ? { xml: payload } : { csv: payload }),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Sync failed.");
        return;
      }
      setMessage(
        `${data.fetched} notice(s) processed — ${data.created} new, ${data.updated} updated, ${data.relevant} relevant to Ori-Plast.`
      );
      setPayload("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sync failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mb-6 rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap gap-1.5">
        {sources.map((s) => (
          <button
            key={s.key}
            onClick={() => {
              setSourceKey(s.key);
              setError(null);
              setMessage(null);
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs transition ${
              s.key === sourceKey ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
            }`}
          >
            {s.label}
            <span className={`ml-1.5 rounded px-1 py-0.5 text-[10px] ${s.key === sourceKey ? "bg-blue-500 text-white" : MODE_STYLES[s.effective] ?? ""}`}>
              {s.effective.replace(/_/g, " ").toLowerCase()}
            </span>
          </button>
        ))}
      </div>

      {source && <p className="mb-3 text-xs text-slate-500">{source.note}</p>}

      {mode === "NOT_CONFIGURED" && source && (
        <div className="rounded border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <p className="font-medium">Not configured.</p>
          <p className="mt-1">
            Set <code>{source.envVar}</code> in <code>.env</code>. Register free at{" "}
            <a href={source.homepage} target="_blank" rel="noreferrer" className="underline">
              {source.homepage}
            </a>
            , then restart the server.
          </p>
        </div>
      )}

      {isLive && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={resourceId}
            onChange={(e) => setResourceId(e.target.value)}
            placeholder="data.gov.in resource id (uuid)"
            className="min-w-80 flex-1 rounded border border-slate-300 px-2 py-1.5 font-mono text-xs"
          />
          <button
            onClick={submit}
            disabled={busy || !resourceId.trim()}
            className="rounded bg-slate-800 px-3 py-1.5 text-sm font-medium text-white disabled:bg-slate-300"
          >
            {busy ? "Fetching…" : "Fetch tenders"}
          </button>
        </div>
      )}

      {isImport && (
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <label className="cursor-pointer rounded border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-400">
              Choose CSV or XML file
              <input
                type="file"
                accept=".csv,.xml,.txt,text/csv,text/xml,application/xml"
                className="hidden"
                onChange={(e) => {
                  void chooseFile(e.target.files?.[0]);
                  // Clear the input so re-picking the same file fires onChange again.
                  e.target.value = "";
                }}
              />
            </label>
            {fileName && (
              <span className="text-[11px] text-slate-500">
                {fileName} — {payload.split(/\r?\n/).filter((l) => l.trim()).length - 1} data row(s)
              </span>
            )}
            <span className="text-[11px] text-slate-400">or paste below</span>
          </div>
          <textarea
            value={payload}
            onChange={(e) => {
              setPayload(e.target.value);
              setFileName(null);
            }}
            rows={5}
            placeholder={"Paste the CSV or XML exported from the portal.\nExpected columns: Tender Reference Number, Tender Title, Organisation Chain, Bid Submission End Date, Tender Value…"}
            className="w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-[11px]"
          />
          <div className="mt-2 flex items-center gap-2">
            <button
              onClick={submit}
              disabled={busy || !payload.trim()}
              className="rounded bg-slate-800 px-3 py-1.5 text-sm font-medium text-white disabled:bg-slate-300"
            >
              {busy ? "Importing…" : `Import ${looksXml ? "XML" : "CSV"}`}
            </button>
            <span className="text-[11px] text-slate-400">Detected: {looksXml ? "XML" : "CSV"}</span>
          </div>
        </div>
      )}

      {message && <p className="mt-2 rounded bg-emerald-50 p-2 text-xs text-emerald-800">{message}</p>}
      {error && <p className="mt-2 rounded bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
    </section>
  );
}
