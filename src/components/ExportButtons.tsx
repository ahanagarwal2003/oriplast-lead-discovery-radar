"use client";

// Triggers a server-side export build and downloads the file.

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ExportButtons({ leadIds }: { leadIds?: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function doExport(format: "CSV" | "XLSX") {
    setBusy(format);
    setError(null);
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, leadIds }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Export failed");
        return;
      }
      const blob = await res.blob();
      const fileName = res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ?? `export.${format.toLowerCase()}`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(a.href);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={() => doExport("CSV")}
        disabled={busy !== null}
        className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        {busy === "CSV" ? "Exporting…" : "Export CSV"}
      </button>
      <button
        onClick={() => doExport("XLSX")}
        disabled={busy !== null}
        className="rounded-md bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
      >
        {busy === "XLSX" ? "Exporting…" : "Export Excel"}
      </button>
      {error && <span className="text-xs text-rose-600">{error}</span>}
    </div>
  );
}
