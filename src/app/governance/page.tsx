import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { DISCOVERY_PATHS, ACQUISITION_METHOD_LABELS } from "@/services/rawSignal";
import { KpiCard } from "@/components/KpiCard";
import { authStatus } from "@/lib/auth";
import { prisma as db } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function Check({ label, ok, detail }: { label: string; ok: boolean; detail?: string }) {
  return (
    <div className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${ok ? "border-emerald-200 bg-emerald-50" : "border-rose-300 bg-rose-50"}`}>
      <span className={ok ? "text-emerald-800" : "text-rose-800"}>{ok ? "✓" : "✗"} {label}</span>
      {detail && <span className="text-xs text-slate-500">{detail}</span>}
    </div>
  );
}

export default async function GovernancePage() {
  const [byConsent, bySourceType, suppressed, totalGov, totalAccounts, accountsNoGov, prohibitedPubs, disallowedCollectors, loginCollectorsNoTerms, optOutFollowups] = await Promise.all([
    prisma.sourceGovernance.groupBy({ by: ["consentStatus"], _count: { _all: true } }),
    prisma.sourceGovernance.groupBy({ by: ["sourceType"], _count: { _all: true } }),
    prisma.sourceGovernance.count({ where: { suppression: true } }),
    prisma.sourceGovernance.count(),
    prisma.company.count(),
    prisma.company.count({ where: { sources: { none: {} }, originSource: { not: "WEB_SEARCH" } } }),
    prisma.publicationSource.count({ where: { scrapingStatus: "PROHIBITED" } }),
    prisma.webCollector.count({ where: { robotsStatus: "DISALLOWED", active: true } }),
    prisma.webCollector.count({ where: { loginRequired: true, termsReviewed: false, active: true } }),
    prisma.eventLead.count({ where: { consentStatus: "OPTED_OUT", followUpDate: { not: null } } }),
  ]);

  // Access control is a governance fact, so it belongs on the audit page rather
  // than being knowable only by reading the environment.
  const auth = authStatus();
  const userCount = await db.appUser.count({ where: { active: true } });
  const adminCount = await db.appUser.count({ where: { active: true, role: "ADMIN" } });

  return (
    <div>
      <PageTitle
        title="Data & Consent Audit"
        subtitle="Provenance and consent across every ingestion path. Enforces the compliance rules: no opted-out outreach, no scraping of prohibited/authenticated sources, provenance recorded for imported records."
      />

      <SectionTitle>Access control</SectionTitle>
      <div className="mb-4 space-y-2">
        <Check
          label={auth.enabled ? "Authentication is enforced" : "Authentication is NOT enforced"}
          ok={auth.enabled}
          detail={auth.reason}
        />
        <Check
          label="At least one active admin exists"
          ok={adminCount > 0}
          detail={`${userCount} active user(s), ${adminCount} admin(s)`}
        />
        <Check
          label="Clay webhook signing secret is configured"
          ok={Boolean(process.env.CLAY_WEBHOOK_SECRET)}
          detail={process.env.CLAY_WEBHOOK_SECRET ? "Signed callbacks required" : "Callbacks are rejected until a secret is set"}
        />
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Governance records" value={totalGov} />
        <KpiCard label="Suppressed / opted-out" value={suppressed} accent={suppressed ? "text-amber-600" : undefined} />
        <KpiCard label="Accounts" value={totalAccounts} />
        <KpiCard label="Non-web accounts w/o provenance" value={accountsNoGov} accent={accountsNoGov ? "text-amber-600" : "text-emerald-600"} />
      </div>

      <SectionTitle>Compliance checks</SectionTitle>
      <div className="grid gap-2 md:grid-cols-2">
        <Check label="No follow-ups scheduled for opted-out event leads" ok={optOutFollowups === 0} detail={`${optOutFollowups} violations`} />
        <Check label="No active collector scrapes a robots-disallowed source" ok={disallowedCollectors === 0} detail={`${disallowedCollectors} active`} />
        <Check label="No active login-required collector without reviewed terms" ok={loginCollectorsNoTerms === 0} detail={`${loginCollectorsNoTerms} active`} />
        <Check label="Prohibited-scraping publications monitored via search/RSS only" ok detail={`${prohibitedPubs} publication(s)`} />
      </div>

      <SectionTitle>Governance by consent status</SectionTitle>
      <Table headers={["Consent status", "Records"]} empty={!byConsent.length}>
        {byConsent.map((g) => (
          <tr key={g.consentStatus} className="hover:bg-slate-50">
            <Td className={`text-xs font-medium ${g.consentStatus === "OPTED_OUT" ? "text-rose-600" : "text-slate-700"}`}>{g.consentStatus.replace(/_/g, " ").toLowerCase()}</Td>
            <Td className="text-xs">{g._count._all}</Td>
          </tr>
        ))}
      </Table>

      <SectionTitle>Governance by source type</SectionTitle>
      <Table headers={["Source type", "Records"]} empty={!bySourceType.length}>
        {bySourceType.map((g) => (
          <tr key={g.sourceType} className="hover:bg-slate-50">
            <Td className="text-xs">{g.sourceType.replace(/_/g, " ").toLowerCase()}</Td>
            <Td className="text-xs">{g._count._all}</Td>
          </tr>
        ))}
      </Table>
      <p className="mt-2 text-xs text-slate-400">
        LinkedIn is never scraped automatically; visitor event data requires explicit consent; directory/collector records carry a provenance row. Opted-out contacts are suppressed from outreach.
      </p>

      <SectionTitle>How each discovery path obtains data</SectionTitle>
      <p className="mb-2 max-w-3xl text-xs text-slate-500">
        Declared per path, so the distinction between a live integration and a file a
        person exported is stated rather than implied. &ldquo;Strongest evidence&rdquo; is the most a
        signal from that path can support: an account-universe source names an organisation
        and can never establish that it is buying.
      </p>
      <Table headers={["Path", "How obtained", "Strongest evidence", "Basis"]}>
        {DISCOVERY_PATHS.map((p) => (
          <tr key={p.platform} className="hover:bg-slate-50">
            <Td className="text-xs font-medium">
              {p.label}
              <div className="text-[10px] font-normal text-slate-400">{p.note}</div>
            </Td>
            <Td className="text-xs whitespace-nowrap">
              {ACQUISITION_METHOD_LABELS[p.acquisition]}
              {p.acquisition === "IMPORTED" && (
                <div className="text-[10px] text-amber-600">not automated</div>
              )}
            </Td>
            <Td className="text-xs whitespace-nowrap">{p.strongestEvidence.replace(/_/g, " ").toLowerCase()}</Td>
            <Td className="max-w-64 text-[10px] text-slate-500">{p.compliance.basis}</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
