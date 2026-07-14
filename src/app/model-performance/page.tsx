import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { assessTrainingReadiness } from "@/services/regression";

export const dynamic = "force-dynamic";

const BUCKETS = [
  { label: "0–20", lo: 0, hi: 20 },
  { label: "21–40", lo: 21, hi: 40 },
  { label: "41–60", lo: 41, hi: 60 },
  { label: "61–80", lo: 61, hi: 80 },
  { label: "81–100", lo: 81, hi: 100 },
];

export default async function ModelPerformancePage() {
  const [models, active, scored, readiness] = await Promise.all([
    prisma.propensityModel.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.propensityModel.findFirst({ where: { isActive: true } }),
    prisma.company.findMany({
      where: { propensityScore: { not: null } },
      select: { propensityScore: true, leads: { select: { status: true } } },
      take: 20000,
    }),
    assessTrainingReadiness(),
  ]);

  // Predicted-vs-actual calibration: within each propensity bucket, the actual
  // conversion rate among accounts with a known outcome.
  const calib = BUCKETS.map((b) => {
    const inBucket = scored.filter((a) => (a.propensityScore ?? 0) >= b.lo && (a.propensityScore ?? 0) <= b.hi);
    let pos = 0;
    let known = 0;
    for (const a of inBucket) {
      const won = a.leads.some((l) => ["APPROVED_FOR_OUTREACH", "EXPORTED"].includes(l.status));
      const lost = a.leads.some((l) => l.status === "REJECTED");
      if (won || lost) { known++; if (won) pos++; }
    }
    return { ...b, count: inBucket.length, known, actualRate: known ? Math.round((pos / known) * 100) : null };
  });

  const metrics = active?.validationMetrics ? JSON.parse(active.validationMetrics) : null;

  return (
    <div>
      <PageTitle
        title="Model Performance"
        subtitle="Active propensity model, its validation, and predicted-vs-actual calibration. Lets management compare predicted probability against real conversion as sales outcomes accrue."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Active model" value={active?.version ?? "—"} hint={active?.modelType} />
        <KpiCard label="Training records" value={active?.trainingRecordCount ?? 0} />
        <KpiCard label="Validation accuracy" value={metrics?.accuracy != null ? `${Math.round(metrics.accuracy * 100)}%` : "—"} />
        <KpiCard label="Labelled (ready?)" value={readiness.recordCount} accent={readiness.ready ? "text-emerald-600" : "text-amber-600"} hint={readiness.ready ? "ready to train" : "below floor"} />
      </div>

      {active?.dataQualityWarning && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800">⚠️ {active.dataQualityWarning}</div>
      )}

      <SectionTitle>Predicted vs actual (calibration)</SectionTitle>
      <Table headers={["Propensity band", "Accounts", "Known outcome", "Actual conversion"]} empty={!scored.length}>
        {calib.map((b) => (
          <tr key={b.label} className="hover:bg-slate-50">
            <Td className="text-xs font-medium">{b.label}</Td>
            <Td className="text-xs">{b.count}</Td>
            <Td className="text-xs">{b.known}</Td>
            <Td className="text-xs text-blue-600">{b.actualRate == null ? "—" : `${b.actualRate}%`}</Td>
          </tr>
        ))}
      </Table>
      <p className="mt-2 text-xs text-slate-400">
        Actual conversion is the share of known-outcome accounts in each band that reached approval/export. A well-calibrated model shows rising conversion across bands — this fills in as outcomes accrue.
      </p>

      <SectionTitle>Model versions</SectionTitle>
      <Table headers={["Version", "Type", "Trained", "Records", "Active"]} empty={!models.length}>
        {models.map((m) => (
          <tr key={m.id} className="hover:bg-slate-50">
            <Td className="text-xs font-medium">{m.version}</Td>
            <Td className="text-xs">{m.modelType}</Td>
            <Td className="text-xs">{m.trainingDate ? new Date(m.trainingDate).toLocaleDateString() : "—"}</Td>
            <Td className="text-xs">{m.trainingRecordCount}</Td>
            <Td className="text-xs">{m.isActive ? <span className="text-emerald-600">active</span> : "—"}</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
