import { getAllSettings } from "@/lib/settings";
import { keyPresence, isMocked } from "@/lib/env";
import { PageTitle, SectionTitle } from "@/components/Table";
import { SettingsForm } from "@/components/SettingsForm";
import { CONNECTOR_TOOLS } from "@/lib/constants";

export const dynamic = "force-dynamic";

const TOOL_NOTES: Record<string, string> = {
  TAVILY: "Broad web discovery — powers campaign runs.",
  FIRECRAWL: "Source extraction — scrapes pages that pass the pre-score gate.",
  LLM: "Claude analysis (ANTHROPIC_API_KEY) — evidence signals, project stage, procurement window, decision chain, why-now. ~$0.02 per lead, hard daily cap. Falls back to keyword rules when absent.",
  CLAY: "Primary enrichment. Needs CLAY_API_KEY and CLAY_WEBHOOK_URL (Clay table webhook); enriched data returns via /api/webhooks/clay.",
  APOLLO: "Person-level contacts for the best leads only (score ≥ 85, after Clay, only if a decision-maker is still missing).",
  NIMBLE: "Optional CRM/contact intelligence — stubbed, manual-only in MVP.",
  TENDER_PORTAL: "Official tender notices. data.gov.in is a live API and needs DATA_GOV_IN_API_KEY; CPPP and state NIC portals publish HTML only, so those are imports, not live integrations.",
};

export default async function SettingsPage() {
  const [settings, keys] = await Promise.all([getAllSettings(), keyPresence()]);

  return (
    <div>
      <PageTitle title="Settings" subtitle="API key status, credit limits and score thresholds. Keys live in .env and are never shown here." />

      <SectionTitle>Connector status</SectionTitle>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {CONNECTOR_TOOLS.map((tool) => {
          const mocked = isMocked(tool);
          const present = keys[tool];
          return (
            <div key={tool} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-800">{tool}</span>
                {mocked ? (
                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">MOCK MODE</span>
                ) : present ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">✓ Key present</span>
                ) : (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">✗ Not configured</span>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">{TOOL_NOTES[tool]}</p>
            </div>
          );
        })}
      </div>

      <SectionTitle>Credit controls & defaults</SectionTitle>
      <SettingsForm initial={settings} />
    </div>
  );
}
