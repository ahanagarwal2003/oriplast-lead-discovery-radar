import { prisma } from "@/lib/prisma";
import { isConfigured, isMocked } from "@/lib/env";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { ActionButton } from "@/components/ActionButton";
import { CampaignForm } from "@/components/CampaignForm";

export const dynamic = "force-dynamic";

export default async function CampaignsPage() {
  const campaigns = await prisma.discoveryCampaign.findMany({
    orderBy: [{ leadType: "asc" }, { name: "asc" }],
    include: {
      runs: { orderBy: { startedAt: "desc" }, take: 1, include: { _count: { select: { results: true } } } },
      _count: { select: { variants: true } },
    },
  });

  const tavilyReady = isConfigured("TAVILY");
  const mocked = isMocked("TAVILY");

  const renderRows = (leadType: string) =>
    campaigns
      .filter((c) => c.leadType === leadType)
      .map((c) => {
        const lastRun = c.runs[0];
        return (
          <tr key={c.id} className="hover:bg-slate-50">
            <Td>
              <div className="font-medium text-slate-800">{c.name}</div>
              <div className="max-w-md truncate text-xs text-slate-400" title={c.queryTemplate}>{c.queryTemplate}</div>
            </Td>
            <Td className="text-xs">{c.engineType.replace(/_/g, " ").toLowerCase()}</Td>
            <Td>{c.geography}</Td>
            <Td className="text-xs">{c.productCategory}</Td>
            <Td className="text-xs">
              {c._count.variants} variant(s)
              {c._count.variants === 0 && <div className="text-slate-400">falls back to template</div>}
            </Td>
            <Td>{c.maxResults}</Td>
            <Td>
              <span className={`text-xs font-medium ${c.status === "ACTIVE" ? "text-emerald-600" : "text-slate-400"}`}>{c.status}</span>
            </Td>
            <Td className="text-xs">
              {c.lastRunAt ? new Date(c.lastRunAt).toLocaleString() : "Never"}
              {lastRun && <div className="text-slate-400">{lastRun._count.results} results · {lastRun.status}</div>}
            </Td>
            <Td>
              <div className="flex flex-col gap-1">
                <ActionButton url={`/api/campaigns/${c.id}/run`} label="Run now" small />
                <ActionButton url={`/api/campaigns/${c.id}/variants`} label="Generate variants" variant="neutral" small />
              </div>
            </Td>
          </tr>
        );
      });

  const headers = ["Campaign", "Engine", "Geography", "Product", "Query variants", "Max", "Status", "Last run", "Actions"];

  return (
    <div>
      <PageTitle
        title="Search Campaigns"
        subtitle="Reusable Tavily discovery campaigns. Runs are manual in v1 — results land in the Source Review Queue."
        actions={<CampaignForm />}
      />

      {!tavilyReady && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          ⚠️ Tavily is not configured — add TAVILY_API_KEY to .env or set MOCK_CONNECTORS=true to test without credits.
        </div>
      )}
      {mocked && (
        <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-800">
          🧪 Mock mode is ON — campaign runs return realistic sample data and consume no API credits.
        </div>
      )}

      <SectionTitle>Domestic campaigns ({campaigns.filter((c) => c.leadType === "DOMESTIC").length})</SectionTitle>
      <Table headers={headers} empty={!campaigns.some((c) => c.leadType === "DOMESTIC")}>{renderRows("DOMESTIC")}</Table>

      <SectionTitle>Export campaigns ({campaigns.filter((c) => c.leadType === "EXPORT").length})</SectionTitle>
      <Table headers={headers} empty={!campaigns.some((c) => c.leadType === "EXPORT")}>{renderRows("EXPORT")}</Table>
    </div>
  );
}
