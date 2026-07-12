"use client";

// Generic action button: POST/PATCH a JSON body to an API route, show the
// error inline if the call fails, refresh server components on success.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const VARIANTS: Record<string, string> = {
  primary: "bg-blue-600 text-white hover:bg-blue-700",
  success: "bg-emerald-600 text-white hover:bg-emerald-700",
  danger: "bg-rose-600 text-white hover:bg-rose-700",
  neutral: "bg-slate-200 text-slate-700 hover:bg-slate-300",
  warn: "bg-amber-500 text-white hover:bg-amber-600",
};

export function ActionButton({
  url,
  method = "POST",
  body,
  label,
  variant = "primary",
  confirmText,
  small,
}: {
  url: string;
  method?: "POST" | "PATCH";
  body?: Record<string, unknown>;
  label: string;
  variant?: keyof typeof VARIANTS;
  confirmText?: string;
  small?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function run() {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? `Request failed (${res.status})`);
      } else {
        if (typeof data.contactsFound === "number") setInfo(`${data.contactsFound} contact(s) found`);
        if (typeof data.resultCount === "number") setInfo(`${data.resultCount} result(s) stored`);
        startTransition(() => router.refresh());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <button
        onClick={run}
        disabled={busy || pending}
        className={`rounded-md font-medium transition disabled:opacity-50 ${small ? "px-2 py-0.5 text-xs" : "px-3 py-1.5 text-sm"} ${VARIANTS[variant]}`}
      >
        {busy || pending ? "…" : label}
      </button>
      {error && <span className="max-w-56 text-xs text-rose-600">{error}</span>}
      {info && <span className="text-xs text-emerald-600">{info}</span>}
    </span>
  );
}
