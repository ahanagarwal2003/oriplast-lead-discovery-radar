// The measurement logic behind `scripts/engine-eval.ts`.
//
// Separate from the script for one reason: the script's job is to spend real
// credit, and importing it to test anything would run it. These are the pure
// functions that decide what the report SAYS, which is exactly the part that can
// be wrong without anyone noticing — a funnel that names the wrong stage as the
// bottleneck sends the next week's work at the wrong problem.

import { signalPack } from "@/lib/signalPacks";
import type { LeadEngineType, LeadType } from "@/lib/constants";

/** Count occurrences, most frequent first. Missing values count as UNKNOWN
 *  rather than being dropped, so a column of nulls is visible as a gap. */
export function tally(values: (string | null | undefined)[]): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const v of values) {
    const key = (v ?? "UNKNOWN").trim() || "UNKNOWN";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([label, count]) => ({ label, count }));
}

/** Parse a JSON string[] column, tolerating null and malformed values. */
export function parseList(json: string | null): string[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "(unparseable)";
  }
}

/**
 * Why prequalification rejected one result.
 *
 * `prequalReasons` is not a list of rejection reasons — it is an append-only log
 * of everything the two prequalification stages observed. A result that passes
 * the free keyword filter and is then rejected by the LLM prefilter stores the
 * keyword stage's *positive* notes first ("Demand keywords matched") and the
 * actual cause last. Reading `reasons[0]` therefore reports the reason it was
 * KEPT as the reason it was dropped — which is how a first draft of this report
 * came to claim "rejected for: Demand keywords matched ×17".
 *
 * The LLM prefilter's verdict wins when present, because it is the later of the
 * two stages and only speaks when it is the one refusing. Its prose is trimmed
 * to the role pair so a tally groups by cause instead of splitting into a unique
 * bucket per result.
 */
export function rejectionCause(reasons: string[]): string {
  const prefilter = reasons.find((r) => r.startsWith("LLM prefilter rejected"));
  if (prefilter) {
    const role = prefilter.match(/^LLM prefilter rejected \(([^)]+)\)/)?.[1];
    return role ? `LLM prefilter: ${role}` : "LLM prefilter";
  }
  // The keyword stage rejects with exactly one reason, so the last entry is it.
  // A `RESEARCH_RESULT` or `HISTORICAL_EVIDENCE` disposition lands here too, and
  // its single reason is likewise the cause.
  const last = reasons.filter((r) => !r.startsWith("LLM prefilter kept")).at(-1);
  return last ?? "no reason recorded";
}

export interface FunnelCounts {
  queriesIssued: number;
  rawResults: number;
  prequalified: number;
  extracted: number;
  converted: number;
}

/**
 * Which stage cost this engine the largest share of what it still had.
 *
 * Proportional, not absolute, because the stages are sequential: an engine that
 * retrieves 40 results and keeps 4 has a bigger absolute drop at
 * prequalification than an engine that extracts 2 of 2 and converts 0, but the
 * second one is the broken one. Comparing raw counts would consistently blame
 * the first stage, which is the stage with the most to lose.
 *
 * "Retrieved nothing" is called out separately rather than folded in as a 100%
 * loss, because it needs the opposite fix: different vocabulary or a different
 * source family, not better filtering.
 */
export function lostAt(f: FunnelCounts): string {
  if (f.queriesIssued === 0) return "no query issued";
  if (f.rawResults === 0) return "retrieval — nothing found";

  const stages: [string, number, number][] = [
    ["prequalification", f.rawResults, f.prequalified],
    ["extraction", f.prequalified, f.extracted],
    ["conversion", f.extracted, f.converted],
  ];

  let worst = "nothing — everything retrieved became a lead";
  let worstLoss = 0;
  for (const [stage, before, after] of stages) {
    if (before === 0) continue;
    const loss = (before - after) / before;
    // Strictly greater, so the EARLIEST stage wins a tie. A tie means the later
    // stage never saw the records the earlier one already dropped, and naming
    // the later one would point at a stage that is not the cause.
    if (loss > worstLoss) {
      worstLoss = loss;
      worst = `${stage} (−${Math.round(loss * 100)}%)`;
    }
  }
  return worst;
}

/**
 * How to test one engine: where it sells, what it sells, and to whom.
 *
 * Read from the engine's own signal pack rather than chosen here, so the run
 * tests each engine on its own terms. A PLB duct query aimed at Kerala would
 * measure the geography, not the engine.
 */
export function specFor(engine: LeadEngineType) {
  const pack = signalPack(engine);
  return {
    engine,
    // The one engine that must not run as DOMESTIC: the query validator anchors
    // domestic campaigns to India, which would make an export search meaningless.
    leadType: (engine === "EXPORT_BUYER" ? "EXPORT" : "DOMESTIC") as LeadType,
    geography: pack.geographyRules.priority[0],
    productCategory: pack.productAliases.slice(0, 2).join(" / "),
    customerType: pack.buyerPersonas.slice(0, 2).join(" / "),
    staleAfterDays: pack.freshnessWindow.staleAfterDays,
    validSourceRoles: pack.validSourceRoles,
  };
}

export type EngineSpec = ReturnType<typeof specFor>;
