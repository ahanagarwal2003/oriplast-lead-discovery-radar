"use client";

// Advisory copilot banner for one review-queue item. Shows the agent's
// recommended action + confidence + reasoning, with a Confirm button that
// routes through the EXISTING decision endpoint (same gates/audit as the manual
// button), then marks the recommendation ACCEPTED. The row's own manual buttons
// remain for overriding — nothing here mutates until the human clicks.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmRouteFor } from "@/lib/agentActionRoutes";
import { AGENT_ACTION_LABELS, type AgentQueue, type AgentAction } from "@/lib/constants";

export function AgentSuggestion({
  recId, queue, action, confidence, reasoning, source, targetId,
}: {
  recId: string; queue: AgentQueue; action: AgentAction; confidence: number; reasoning: string; source: string; targetId: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const route = confirmRouteFor(queue, action, targetId);
  const pct = Math.round(confidence * 100);

  async function confirm() {
    if (!route) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(route.url, {
        method: route.method,
        headers: { "Content-Type": "application/json" },
        body: route.body ? JSON.stringify(route.body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? `Confirm failed (${res.status})`);
        setBusy(false);
        return;
      }
      // Record that the human accepted the agent's suggestion (best-effort).
      await fetch(`/api/agent/rec/${recId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ humanAction: action, overridden: false }),
      }).catch(() => {});
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Confirm failed");
      setBusy(false);
    }
  }

  return (
    <div className="my-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-1.5 text-xs text-violet-900">
      <div className="flex items-center gap-1.5">
        <span>🤖</span>
        <span className="font-semibold">{AGENT_ACTION_LABELS[action]}</span>
        <span className="rounded bg-violet-200 px-1 text-[10px] font-medium">{pct}%</span>
        <span className="text-[10px] text-violet-500">{source}</span>
        {route && (
          <button
            onClick={confirm}
            disabled={busy || pending}
            className="ml-auto rounded bg-violet-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {busy || pending ? "…" : "Confirm"}
          </button>
        )}
      </div>
      <div className="mt-0.5 text-[11px] text-violet-700">{reasoning}</div>
      {error && <div className="mt-0.5 text-[11px] text-rose-600">{error}</div>}
    </div>
  );
}
