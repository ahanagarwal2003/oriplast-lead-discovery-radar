import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, SectionTitle, Table, Td } from "@/components/Table";
import { KpiCard } from "@/components/KpiCard";
import { ActionButton } from "@/components/ActionButton";
import { findLookalikes } from "@/services/lookalike";
import { MIN_LABELLED_ACCOUNTS } from "@/services/propensity";
import { assessTrainingReadiness } from "@/services/regression";

export const dynamic = "force-dynamic";

export default async function PropensityPage() {
  const [model, scored, seedCount, avg, lookalikes, readiness] = await Promise.all([
    prisma.propensityModel.findFirst({ where: { isActive: true } }),
    prisma.company.findMany({ where: { propensityScore: { not: null } }, orderBy: { propensityScore: "desc" }, take: 100, include: { propensitySnapshots: { orderBy: { createdAt: "desc" }, take: 1 } } }),
    prisma.lookalikeSeedAccount.count(),
    prisma.company.aggregate({ _avg: { propensityScore: true }, where: { propensityScore: { not: null } } }),
    findLookalikes(25),
    assessTrainingReadiness(),
  ]);

  return (
    <div>
      <PageTitle
        title="Propensity & Lookalike Models"
        subtitle="Explainable account propensity (advisory only — it never sets a priority band or Immediate-Hot) plus lookalike ranking against your best-customer seed set."
        actions={<ActionButton url="/api/propensity/recompute" body={{ all: true }} label="Recompute all" variant="neutral" />}
      />

      {model?.dataQualityWarning && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          ⚠️ {model.dataQualityWarning}
        </div>
      )}

      <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-700">Regression training readiness</h3>
            <p className="mt-1 text-xs text-slate-500">
              {readiness.recordCount} labelled account(s) · {readiness.positives} positive / {readiness.negatives} negative.{" "}
              {readiness.ready ? (
                <span className="font-medium text-emerald-600">Ready to train a logistic model.</span>
              ) : (
                <span className="text-amber-700">Not ready — {readiness.reasons.join(" ")}</span>
              )}
            </p>
          </div>
          <ActionButton url="/api/propensity/train" label={readiness.ready ? "Train logistic model" : "Train (will refuse)"} variant={readiness.ready ? "success" : "neutral"} />
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Active model" value={model?.version ?? "—"} hint={model?.modelType} />
        <KpiCard label="Accounts scored" value={scored.length} />
        <KpiCard label="Avg propensity" value={avg._avg.propensityScore ? Math.round(avg._avg.propensityScore) : 0} />
        <KpiCard label="Lookalike seeds" value={seedCount} hint={`floor ${MIN_LABELLED_ACCOUNTS} for regression`} />
      </div>

      <SectionTitle>Accounts by propensity (advisory)</SectionTitle>
      <Table headers={["Account", "Propensity", "Fit", "P(qualify)", "P(order 180d)", "Top positive", "Top negative", "Conf"]} empty={!scored.length}>
        {scored.map((a) => {
          const snap = a.propensitySnapshots[0];
          const probs = snap ? JSON.parse(snap.probabilities) : null;
          const pos: string[] = snap ? JSON.parse(snap.topPositiveFactors) : [];
          const neg: string[] = snap ? JSON.parse(snap.topNegativeFactors) : [];
          return (
            <tr key={a.id} className="hover:bg-slate-50">
              <Td className="max-w-44 font-medium text-slate-800">{a.name}</Td>
              <Td><span className="text-sm font-bold text-blue-600">{a.propensityScore}</span></Td>
              <Td className="text-xs">{a.fitScore}</Td>
              <Td className="text-xs">{probs ? `${Math.round(probs.qualify * 100)}%` : "—"}</Td>
              <Td className="text-xs">{probs ? `${Math.round(probs.firstOrder180 * 100)}%` : "—"}</Td>
              <Td className="max-w-48 text-[11px] text-emerald-700">{pos.slice(0, 2).join("; ") || "—"}</Td>
              <Td className="max-w-40 text-[11px] text-slate-500">{neg.slice(0, 2).join("; ") || "—"}</Td>
              <Td className="text-xs">{snap ? snap.confidence : "—"}</Td>
            </tr>
          );
        })}
      </Table>
      <p className="mt-2 text-xs text-slate-400">
        Propensity is advisory. Immediate-Hot still requires current evidence + a plausible procurement window — propensity can never override the Hot gates.
      </p>

      <SectionTitle>Lookalike candidates ({lookalikes.profile.seedCount} seed{lookalikes.profile.seedCount === 1 ? "" : "s"})</SectionTitle>
      {!lookalikes.profile.seedCount ? (
        <p className="text-sm text-slate-400">Upload best-customer seed accounts on the <Link href="/lookalike" className="text-blue-600 hover:underline">Lookalike Accounts</Link> page to rank the universe.</p>
      ) : (
        <Table headers={["Candidate", "Similarity", "Fit", "Why similar"]} empty={!lookalikes.ranked.length}>
          {lookalikes.ranked.map((r) => (
            <tr key={r.id} className="hover:bg-slate-50">
              <Td className="max-w-56 font-medium text-slate-800">{r.name}</Td>
              <Td><span className="text-sm font-bold text-blue-600">{r.score}</span></Td>
              <Td className="text-xs">{r.fitScore}</Td>
              <Td className="max-w-72 text-[11px] text-slate-500">{r.reasons.join(", ") || "—"}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
