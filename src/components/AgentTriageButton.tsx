"use client";

// Runs the copilot over one queue on demand. Produces advisory
// recommendations only — no domain rows change until a human confirms each one.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AgentQueue } from "@/lib/constants";

export function AgentTriageButton({ queue }: { queue: AgentQueue }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch("/api/agent/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queue }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? `Triage failed (${res.status})`);
      } else {
        setMsg(`${data.processed} reviewed (${data.llmUsed} LLM · ${data.rulesUsed} rules)`);
        startTransition(() => router.refresh());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Triage failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <button
        onClick={run}
        disabled={busy || pending}
        className="rounded-md bg-violet-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
      >
        {busy || pending ? "Running…" : "🤖 Run agent triage"}
      </button>
      {msg && <span className="text-xs text-emerald-600">{msg}</span>}
      {error && <span className="max-w-56 text-right text-xs text-rose-600">{error}</span>}
    </span>
  );
}
