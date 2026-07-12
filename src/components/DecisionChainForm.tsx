"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DECISION_CHAIN_ROLES, DECISION_CHAIN_ROLE_LABELS, type DecisionChainRole } from "@/lib/constants";

export function DecisionChainForm({ leadId }: { leadId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<string>("PROCUREMENT_CONTACT");
  const [orgName, setOrgName] = useState("");
  const [personName, setPersonName] = useState("");
  const [title, setTitle] = useState("");
  const [influence, setInfluence] = useState("HIGH");

  async function submit() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/decision-chain/${leadId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, orgName: orgName || null, personName: personName || null, title: title || null, influence }),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed");
      return;
    }
    setOpen(false);
    setOrgName("");
    setPersonName("");
    setTitle("");
    router.refresh();
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-50">
        + Add member
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
      <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded border border-slate-200 bg-white px-1.5 py-1">
        {DECISION_CHAIN_ROLES.map((r) => (
          <option key={r} value={r}>{DECISION_CHAIN_ROLE_LABELS[r as DecisionChainRole]}</option>
        ))}
      </select>
      <input placeholder="Organization" value={orgName} onChange={(e) => setOrgName(e.target.value)} className="w-32 rounded border border-slate-200 px-1.5 py-1" />
      <input placeholder="Person" value={personName} onChange={(e) => setPersonName(e.target.value)} className="w-28 rounded border border-slate-200 px-1.5 py-1" />
      <input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} className="w-28 rounded border border-slate-200 px-1.5 py-1" />
      <select value={influence} onChange={(e) => setInfluence(e.target.value)} className="rounded border border-slate-200 bg-white px-1.5 py-1">
        <option value="HIGH">High influence</option>
        <option value="MEDIUM">Medium</option>
        <option value="LOW">Low</option>
      </select>
      <button onClick={submit} disabled={busy} className="rounded-md bg-blue-600 px-2 py-1 font-medium text-white disabled:opacity-50">
        {busy ? "Saving…" : "Save"}
      </button>
      <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-600">Cancel</button>
      {error && <span className="text-rose-600">{error}</span>}
    </div>
  );
}
