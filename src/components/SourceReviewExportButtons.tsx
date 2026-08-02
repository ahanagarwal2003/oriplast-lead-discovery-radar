"use client";

// Downloads the review queue as it is currently filtered.
//
// The current view, campaign and sort are passed through, so the file matches
// the screen. The label says which — an export button that silently widens to
// the whole table is how someone ends up mailing 674 rows believing they sent
// the 12 they were looking at.

import { useState } from "react";

export function SourceReviewExportButtons({
  view,
  viewLabel,
  campaignId,
  campaignLabel,
  sort,
  rowCount,
}: {
  view: string;
  viewLabel: string;
  campaignId: string | null;
  campaignLabel: string | null;
  sort: string;
  rowCount: number;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function doExport(format: "CSV" | "XLSX") {
    setBusy(format);
    setError(null);
    try {
      const res = await fetch("/api/source-review/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, view, campaignId, sort }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Export failed");
        return;
      }
      const blob = await res.blob();
      const fileName =
        res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ?? `source-review.${format.toLowerCase()}`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(null);
    }
  }

  const scope = campaignLabel ? `${viewLabel} · ${campaignLabel}` : viewLabel;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        onClick={() => doExport("CSV")}
        disabled={busy !== null || rowCount === 0}
        className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        {busy === "CSV" ? "Building…" : "Export CSV"}
      </button>
      <button
        onClick={() => doExport("XLSX")}
        disabled={busy !== null || rowCount === 0}
        className="rounded-md bg-slate-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-900 disabled:opacity-50"
      >
        {busy === "XLSX" ? "Building…" : "Export Excel"}
      </button>
      <span className="text-xs text-slate-500">
        {rowCount.toLocaleString()} row(s) — {scope}
      </span>
      {error && <span className="text-xs text-rose-700">{error}</span>}
    </div>
  );
}
