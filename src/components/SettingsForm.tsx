"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const FIELDS: { key: string; label: string; type: "number" | "text" | "bool"; section: string }[] = [
  { key: "maxTavilyResultsPerCampaign", label: "Max Tavily results per campaign", type: "number", section: "Credit limits" },
  { key: "maxFirecrawlPagesPerCampaign", label: "Max Firecrawl pages per campaign", type: "number", section: "Credit limits" },
  { key: "maxLlmCallsPerDay", label: "Max LLM analyses per day", type: "number", section: "Credit limits" },
  { key: "maxQueryVariantsPerRun", label: "Max query variants per campaign run", type: "number", section: "Credit limits" },
  { key: "maxClayEnrichmentsPerDay", label: "Max Clay enrichments per day", type: "number", section: "Credit limits" },
  { key: "maxApolloEnrichmentsPerDay", label: "Max Apollo enrichments per day", type: "number", section: "Credit limits" },
  { key: "maxNimbleEnrichmentsPerDay", label: "Max Nimble enrichments per day (0 = manual only)", type: "number", section: "Credit limits" },
  { key: "minScoreForFirecrawl", label: "Minimum pre-score for Firecrawl", type: "number", section: "Score thresholds" },
  { key: "minScoreForLlm", label: "Minimum pre-score for LLM analysis", type: "number", section: "Score thresholds" },
  { key: "minScoreForClay", label: "Minimum score for Clay", type: "number", section: "Score thresholds" },
  { key: "minScoreForApollo", label: "Minimum score for Apollo", type: "number", section: "Score thresholds" },
  { key: "defaultMinScoreThreshold", label: "Default campaign minimum score", type: "number", section: "Score thresholds" },
  { key: "llmPrequalEnabled", label: "LLM prequalification prefilter (buyer-vs-seller before Firecrawl)", type: "bool", section: "LLM quality passes" },
  { key: "maxPrequalLlmCallsPerDay", label: "Max LLM prequalification calls per day", type: "number", section: "LLM quality passes" },
  { key: "llmQueryGenEnabled", label: "LLM query generation (demand/why-now queries)", type: "bool", section: "LLM quality passes" },
  { key: "maxQueryGenLlmCallsPerDay", label: "Max LLM query-generation calls per day", type: "number", section: "LLM quality passes" },
  { key: "llmLeadReviewEnabled", label: "LLM lead-review passes (triangulation, export, final audit)", type: "bool", section: "LLM quality passes" },
  { key: "maxLeadReviewLlmCallsPerDay", label: "Max LLM lead-review calls per day", type: "number", section: "LLM quality passes" },
  { key: "agentTriageEnabled", label: "Agent triage (copilot) — LLM proposes queue decisions; you confirm", type: "bool", section: "Approvals" },
  { key: "defaultDomesticGeographies", label: "Default domestic geographies", type: "text", section: "Defaults" },
  { key: "defaultExportGeographies", label: "Default export geographies", type: "text", section: "Defaults" },
];

export function SettingsForm({ initial }: { initial: Record<string, string> }) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save() {
    setBusy(true);
    setSaved(false);
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    setBusy(false);
    setSaved(true);
    router.refresh();
  }

  const sections = Array.from(new Set(FIELDS.map((f) => f.section)));

  return (
    <div className="space-y-6">
      {sections.map((section) => (
        <div key={section} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="mb-3 text-sm font-semibold text-slate-800">{section}</h3>
          <div className="grid gap-3 md:grid-cols-2">
            {FIELDS.filter((f) => f.section === section).map((f) => (
              <label key={f.key} className="text-xs text-slate-600">
                {f.label}
                {f.type === "bool" ? (
                  <select
                    value={values[f.key] ?? "true"}
                    onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                    className="mt-0.5 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                  >
                    <option value="true">Yes</option>
                    <option value="false">No</option>
                  </select>
                ) : (
                  <input
                    type={f.type}
                    value={values[f.key] ?? ""}
                    onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                    className="mt-0.5 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                )}
              </label>
            ))}
          </div>
        </div>
      ))}
      <div className="flex items-center gap-3">
        <button onClick={save} disabled={busy} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
          {busy ? "Saving…" : "Save Settings"}
        </button>
        {saved && <span className="text-sm text-emerald-600">Saved ✓</span>}
      </div>
    </div>
  );
}
