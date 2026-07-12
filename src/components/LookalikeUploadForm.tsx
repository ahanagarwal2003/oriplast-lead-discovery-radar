"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function LookalikeUploadForm() {
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setMessage(null);
    const res = await fetch("/api/lookalike/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csv }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setMessage(data.error ?? "Upload failed");
      return;
    }
    setMessage(`${data.created} seed account(s) added`);
    setCsv("");
    router.refresh();
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="mb-1 text-sm font-semibold text-slate-800">Upload seed accounts (CSV)</h3>
      <p className="mb-2 text-xs text-slate-500">
        Paste rows as <code>name, domain, geography, products (; separated), accountType, notes</code>. Header row optional.
        These become the basis for future lookalike campaigns.
      </p>
      <textarea
        value={csv}
        onChange={(e) => setCsv(e.target.value)}
        rows={5}
        placeholder={"Best Dealer Traders, bestdealer.example, West Bengal, PVC/uPVC pipes; CPVC pipes and fittings, DEALER, top 2025 dealer"}
        className="mb-2 w-full rounded-lg border border-slate-200 p-2 font-mono text-xs"
      />
      <button onClick={submit} disabled={busy || !csv.trim()} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
        {busy ? "Uploading…" : "Upload"}
      </button>
      {message && <span className="ml-2 text-xs text-slate-600">{message}</span>}
    </div>
  );
}
