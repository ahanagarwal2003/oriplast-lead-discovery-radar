import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageTitle, Table, Td } from "@/components/Table";
import { ActionButton } from "@/components/ActionButton";
import { TierBadge } from "@/components/badges";
import { SIGNAL_TYPE_LABELS, type SignalType } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function EvidenceReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;

  const signals = await prisma.evidenceSignal.findMany({
    where: status ? { status } : { status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { lead: { include: { company: true } } },
  });

  return (
    <div>
      <PageTitle
        title="Evidence Review"
        subtitle="Every demand signal with its source tier, what it proves, and its independence group. Dismissing a signal recomputes the lead's evidence counters and score."
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Status:</span>
        {["ACTIVE", "VERIFIED", "DISMISSED"].map((s) => (
          <Link key={s} href={`/evidence?status=${s}`} className={`rounded-full px-2.5 py-1 ${(status ?? "ACTIVE") === s ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
            {s.toLowerCase()}
          </Link>
        ))}
      </div>

      <Table
        headers={["Signal", "Type", "Lead", "What it proves", "Relevance (prod/stage/timing)", "Tier / reliability", "Confidence", "Group", "By", "Review"]}
        empty={!signals.length}
      >
        {signals.map((s) => (
          <tr key={s.id} className="align-top hover:bg-slate-50">
            <Td className="max-w-64 text-xs">
              <div className="font-medium">
                {s.title}
                <span
                  className={`ml-1.5 rounded px-1 py-0.5 text-[10px] font-semibold ${s.factOrInference === "FACT" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}
                  title={s.factOrInference === "FACT" ? "Explicitly stated in the source" : "Deduced from context"}
                >
                  {s.factOrInference === "FACT" ? "FACT" : "INFERENCE"}
                </span>
              </div>
              {s.sourceDate && <div className="text-slate-400">{s.sourceDate}</div>}
              {s.sourceUrl && (
                <a href={s.sourceUrl} target="_blank" rel="noreferrer" className="block truncate text-[11px] text-slate-400 hover:underline">{s.sourceDomain ?? s.sourceUrl}</a>
              )}
            </Td>
            <Td className="text-xs">{SIGNAL_TYPE_LABELS[s.signalType as SignalType] ?? s.signalType}</Td>
            <Td className="max-w-44 text-xs">
              <Link href={`/leads/${s.lead.id}`} className="text-blue-700 hover:underline">
                {s.lead.projectName ?? s.lead.company?.name ?? "(lead)"}
              </Link>
            </Td>
            <Td className="max-w-64 text-xs text-slate-600">{s.whatItProves ?? s.description ?? "—"}</Td>
            <Td className="text-xs">{s.productRelevance}/{s.stageRelevance}/{s.timingRelevance}</Td>
            <Td className="text-xs">
              <TierBadge tier={s.sourceTier} />
              <div className="text-slate-400">{s.reliabilityScore}/100</div>
            </Td>
            <Td className="text-xs">{(s.confidence * 100).toFixed(0)}%</Td>
            <Td className="max-w-28 truncate text-xs text-slate-400">{s.independentSignalGroup ?? "—"}</Td>
            <Td className="text-xs">{s.extractedBy}</Td>
            <Td>
              <div className="flex flex-col gap-1">
                {s.status !== "VERIFIED" && <ActionButton url={`/api/evidence/${s.id}`} method="PATCH" body={{ status: "VERIFIED" }} label="Verify" variant="success" small />}
                {s.status !== "DISMISSED" && <ActionButton url={`/api/evidence/${s.id}`} method="PATCH" body={{ status: "DISMISSED" }} label="Dismiss" variant="danger" small />}
                {s.status === "DISMISSED" && <ActionButton url={`/api/evidence/${s.id}`} method="PATCH" body={{ status: "ACTIVE" }} label="Restore" variant="neutral" small />}
              </div>
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
