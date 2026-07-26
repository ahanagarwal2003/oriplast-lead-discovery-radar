// Build the labelled benchmark corpus from the supplied lead workbooks.
//
//   npx tsx scripts/build-benchmark.ts
//
// Reads benchmarks/raw/*.xlsx and writes:
//   benchmarks/cases.json   — normalised, PII-scrubbed cases with provenance
//   benchmarks/labels.json  — seed labels (only where ground truth is defensible)
//
// The workbooks are NOT clean ground truth: the prompt describes them as a
// mixture of useful accounts, stale opportunities and false positives. That is
// the point — they are the "before" picture. Every case keeps its
// workbook/sheet/row so any fixture traces back to the exact source cell.
//
// PII: cases.json is committed. Emails, phone numbers, WhatsApp numbers,
// personal names and drafted outreach bodies are reduced to booleans or dropped.
// Company websites and source URLs are kept — they are the evidence.

import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { readWorkbook, readTable, type SheetTable } from "./lib/xlsx";

const RAW_DIR = "benchmarks/raw";
const OUT_DIR = "benchmarks";

const DOMESTIC_WORKBOOK = "oriplast_best_leads_so_far.xlsx";
const EXPORT_WORKBOOK = "Ori-Plast_Export_Lead_Master (2).xlsx";

/** Fixed evaluation date. Freshness is judged against this, never `new Date()`,
 *  so the benchmark is reproducible: re-running next month must not silently
 *  reclassify cases and move the metrics. */
export const AS_OF_DATE = "2026-07-26";

// --------------------------------------------------------------- case shape

export type Market = "DOMESTIC" | "EXPORT";

export interface BenchmarkCase {
  id: string;
  sourceRef: { workbook: string; sheet: string; row: number };
  market: Market;

  entityName: string;
  entityTypeText: string;
  opportunityCategory: string;

  productText: string;
  geography: { country: string; region: string; city: string };
  valueText: string;

  sourceUrl: string;
  sourceDomain: string;
  websiteUrl: string;

  /** The workbook's own stated reason-to-pursue / buying signal. This is the
   *  claim the rebuilt pipeline has to substantiate or reject. */
  triggerText: string;
  notes: string;

  dates: {
    deadline: string;
    deadlineStatus: string;
    evidenceDate: string;
    reportedDate: string;
  };

  contactability: {
    hasEmail: boolean;
    hasPhone: boolean;
    hasWhatsapp: boolean;
    hasNamedContact: boolean;
    decisionMakerRole: string;
  };

  routeText: string;
  nextActionText: string;
  /** Assigned sales owner, where the workbook records one. */
  salesOwner: string;

  /** What the OLD system said. This column is the baseline — no separate
   *  "before" run is needed or possible, since these scores are what shipped. */
  baseline: {
    score: number | null;
    quality: string;
    sourceReliability: string;
    actionStatus: string;
    pursuitBucket: string;
    verificationStatus: string;
  };
}

export type LeadClassLabel =
  | "TIER_A_LIVE_OPPORTUNITY"
  | "TIER_B_QUALIFIED_OPPORTUNITY"
  | "STRATEGIC_ACCOUNT_TO_QUALIFY"
  | "WATCHLIST_SIGNAL"
  | "RESEARCH_ONLY"
  | "REJECTED";

export interface BenchmarkLabel {
  caseId: string;
  label: LeadClassLabel;
  reason: string;
  /** Where the label's authority comes from. Precision is reported separately
   *  per source so a spec-derived label is never passed off as human review. */
  labelSource: "HUMAN_WORKBOOK" | "PROMPT_SPEC" | "PROMPT_RULE" | "HUMAN_REVIEW";
}

// ------------------------------------------------------------------ helpers

function pick(values: Record<string, string>, ...keys: string[]): string {
  for (const k of keys) {
    const v = values[k];
    if (v && v.trim()) return v.trim();
  }
  return "";
}

/** Workbook "not found" placeholders must not read as real data. */
const ABSENT = /^(not publicly found|not found|n\/?a|none|unknown|-|—|tbd|not preserved in chat)$/i;

function present(value: string): boolean {
  const v = value.trim();
  return v !== "" && !ABSENT.test(v);
}

function domainOf(url: string): string {
  if (!url) return "";
  try {
    return new URL(url.trim()).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return url
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split(/[/?#]/)[0];
  }
}

function toScore(value: string): number | null {
  const n = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) && value.trim() !== "" ? Math.round(n) : null;
}

/** ISO-ish date out of the workbook's mixed formats ("2026-06-18", "20 Jun 2026"). */
export function parseDate(value: string): string | null {
  const v = value.trim();
  if (!v || ABSENT.test(v)) return null;
  const iso = v.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = v.match(/(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})/);
  if (dmy) {
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const m = months.indexOf(dmy[2].slice(0, 3).toLowerCase());
    if (m >= 0) return `${dmy[3]}-${String(m + 1).padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  return null;
}

export function isExpired(deadline: string, asOf = AS_OF_DATE): boolean {
  const d = parseDate(deadline);
  return d !== null && d < asOf;
}

// ------------------------------------------------------------- domestic map

function domesticCases(table: SheetTable): BenchmarkCase[] {
  return table.records.map(({ row, values: v }) => {
    const sourceUrl = pick(v, "Source_URL");
    return {
      id: `dom-${String(row).padStart(3, "0")}`,
      sourceRef: { workbook: DOMESTIC_WORKBOOK, sheet: "Best_Leads_So_Far", row },
      market: "DOMESTIC" as const,
      entityName: pick(v, "Buyer_Company", "Lead_Name"),
      entityTypeText: pick(v, "Buyer_Type", "Lead_Type"),
      opportunityCategory: pick(v, "Category"),
      productText: pick(v, "Product"),
      geography: { country: "India", region: pick(v, "Region"), city: pick(v, "Location") },
      valueText: pick(v, "Value_Text"),
      sourceUrl,
      sourceDomain: domainOf(sourceUrl),
      websiteUrl: pick(v, "Website"),
      triggerText: pick(v, "Why_Pursue_or_Warning"),
      notes: pick(v, "Notes"),
      dates: {
        deadline: pick(v, "Deadline"),
        deadlineStatus: pick(v, "Deadline_Status"),
        evidenceDate: "",
        reportedDate: "",
      },
      contactability: {
        hasEmail: present(pick(v, "Email")),
        hasPhone: present(pick(v, "Phone")) || present(pick(v, "Mobile")),
        hasWhatsapp: false,
        hasNamedContact: false,
        decisionMakerRole: "",
      },
      routeText: pick(v, "Route"),
      nextActionText: pick(v, "Next_Action"),
      salesOwner: "",
      baseline: {
        score: toScore(pick(v, "Forensic_Score")),
        quality: pick(v, "Quality"),
        sourceReliability: pick(v, "Source_Reliability"),
        actionStatus: pick(v, "Current_Action_Status"),
        pursuitBucket: pick(v, "Pursuit_Bucket"),
        verificationStatus: "",
      },
    };
  });
}

// --------------------------------------------------------------- export map

function exportCases(table: SheetTable): BenchmarkCase[] {
  return table.records.map(({ row, values: v }) => {
    const sourceUrl = pick(v, "Source Link");
    return {
      id: `exp-${String(row).padStart(3, "0")}`,
      sourceRef: { workbook: EXPORT_WORKBOOK, sheet: "All Export Leads", row },
      market: "EXPORT" as const,
      entityName: pick(v, "Company Name"),
      entityTypeText: pick(v, "Company Type"),
      opportunityCategory: pick(v, "Qualification"),
      productText: [pick(v, "Relevant Product"), pick(v, "HS/HSN Code")].filter(Boolean).join(" | "),
      geography: { country: pick(v, "Country"), region: "", city: pick(v, "City") },
      valueText: pick(v, "Estimated Potential"),
      sourceUrl,
      sourceDomain: domainOf(sourceUrl),
      websiteUrl: pick(v, "Website"),
      triggerText: pick(v, "Evidence / Buying Signal"),
      notes: [pick(v, "Why Ori-Plast Fits"), pick(v, "Notes")].filter(Boolean).join(" | "),
      dates: {
        deadline: "",
        deadlineStatus: "",
        evidenceDate: pick(v, "Evidence Date"),
        reportedDate: pick(v, "First Reported Date", "Run Date"),
      },
      contactability: {
        hasEmail: present(pick(v, "Email")),
        hasPhone: present(pick(v, "Telephone")),
        hasWhatsapp: present(pick(v, "WhatsApp")),
        hasNamedContact: present(pick(v, "Named Contact")),
        decisionMakerRole: pick(v, "Likely Decision-maker / Designation"),
      },
      routeText: pick(v, "Recommended Commercial Approach"),
      nextActionText: pick(v, "Exact Next Action"),
      salesOwner: pick(v, "Owner"),
      baseline: {
        score: toScore(pick(v, "Score")),
        quality: "",
        sourceReliability: "",
        actionStatus: pick(v, "Status"),
        pursuitBucket: "",
        verificationStatus: pick(v, "Verification Status"),
      },
    };
  });
}

// ------------------------------------------------------ human-rejected map

/**
 * The export workbook's "Rejected Leads" sheet is the only genuinely
 * human-labelled ground truth available: a reviewer wrote each rejection reason
 * by hand. Almost all are competing manufacturers — precisely the "competitor
 * manufacturer page" negative fixture the prompt mandates. They are absent from
 * "All Export Leads" (they were rejected before reaching it), so they are
 * loaded as cases in their own right rather than matched into it.
 */
function rejectedCases(table: SheetTable): BenchmarkCase[] {
  return table.records.map(({ row, values: v }) => {
    const sourceUrl = pick(v, "Source");
    return {
      id: `rej-${String(row).padStart(3, "0")}`,
      sourceRef: { workbook: EXPORT_WORKBOOK, sheet: "Rejected Leads", row },
      market: "EXPORT" as const,
      entityName: pick(v, "Candidate"),
      entityTypeText: "",
      opportunityCategory: "Rejected candidate",
      productText: "",
      geography: { country: pick(v, "Country"), region: "", city: "" },
      valueText: "",
      sourceUrl,
      sourceDomain: domainOf(sourceUrl),
      websiteUrl: "",
      triggerText: "",
      notes: pick(v, "Rejection Reason"),
      dates: { deadline: "", deadlineStatus: "", evidenceDate: "", reportedDate: pick(v, "Run Date") },
      contactability: {
        hasEmail: false,
        hasPhone: false,
        hasWhatsapp: false,
        hasNamedContact: false,
        decisionMakerRole: "",
      },
      routeText: "",
      nextActionText: "",
      salesOwner: "",
      baseline: {
        score: null,
        quality: "",
        sourceReliability: "",
        actionStatus: "Rejected",
        pursuitBucket: "",
        verificationStatus: "",
      },
    };
  });
}

// ------------------------------------------------------------- seed labels

/**
 * Seed labels only where the ground truth is defensible without appealing to
 * the new scoring policy. Auto-labelling with the rules under test would make
 * the benchmark circular and its precision meaningless.
 *
 * Three admissible sources:
 *   HUMAN_WORKBOOK — the export workbook's own "Rejected Leads" sheet, written
 *                    by a human reviewer with a stated rejection reason.
 *   PROMPT_SPEC    — cases the prompt itself names as unacceptable.
 *   PROMPT_RULE    — the prompt's own hard rule ("expired tenders cannot be
 *                    Tier A") applied to a checkable fact (deadline < AS_OF).
 *
 * Everything else is left unlabelled and reported as a manual-review queue.
 */

/** Patterns the prompt names outright as unacceptable high-scoring records. */
const PROMPT_SPEC_PATTERNS: { match: (c: BenchmarkCase) => boolean; label: LeadClassLabel; reason: string }[] = [
  {
    match: (c) => /scribd\.com|slideshare\.net|docplayer|issuu\.com/.test(c.sourceDomain),
    label: "RESEARCH_ONLY",
    reason: "Document-host upload (Scribd/SlideShare class) — not a buying trigger. Named in the prompt as a false positive.",
  },
  {
    match: (c) => /\/search|searchresult|\?st=|\/tenders?\/?$|\/category\//i.test(c.sourceUrl),
    label: "RESEARCH_ONLY",
    reason: "Aggregator search-result or category page, not a specific opportunity. Named in the prompt as a false positive.",
  },
  {
    match: (c) => /linkedin\.com/.test(c.sourceDomain),
    label: "WATCHLIST_SIGNAL",
    reason: "Social post without a proven product package or buyer route. Named in the prompt as a false positive.",
  },
];

function seedLabels(cases: BenchmarkCase[]): BenchmarkLabel[] {
  const labels: BenchmarkLabel[] = [];
  const claimed = new Set<string>();

  // 1. Candidates a human reviewer rejected, with their written reason.
  for (const c of cases) {
    if (!c.id.startsWith("rej-")) continue;
    claimed.add(c.id);
    labels.push({
      caseId: c.id,
      label: "REJECTED",
      reason: c.notes || "Rejected by human reviewer.",
      labelSource: "HUMAN_WORKBOOK",
    });
  }

  // 2. Prompt-named false-positive patterns.
  for (const c of cases) {
    if (claimed.has(c.id)) continue;
    const hit = PROMPT_SPEC_PATTERNS.find((p) => p.match(c));
    if (!hit) continue;
    claimed.add(c.id);
    labels.push({ caseId: c.id, label: hit.label, reason: hit.reason, labelSource: "PROMPT_SPEC" });
  }

  // 3. The prompt's expired-tender rule against a checkable date.
  for (const c of cases) {
    if (claimed.has(c.id)) continue;
    if (!isExpired(c.dates.deadline)) continue;
    claimed.add(c.id);
    labels.push({
      caseId: c.id,
      label: "WATCHLIST_SIGNAL",
      reason: `Deadline ${parseDate(c.dates.deadline)} has passed as of ${AS_OF_DATE} with no verified extension or rebid — the prompt forbids Tier A/B for this case.`,
      labelSource: "PROMPT_RULE",
    });
  }

  return labels.sort((a, b) => a.caseId.localeCompare(b.caseId));
}

// ------------------------------------------------------------------- audit

/** Reproduce the prompt's stated workbook measurements. If these do not match,
 *  the loader is misreading the workbooks and every downstream number is wrong. */
function auditDomestic(cases: BenchmarkCase[]): string[] {
  const scored = cases.filter((c) => c.baseline.score !== null);
  const at = (n: number) => scored.filter((c) => (c.baseline.score ?? 0) >= n).length;
  const expired = cases.filter((c) => isExpired(c.dates.deadline));
  const mean = scored.reduce((s, c) => s + (c.baseline.score ?? 0), 0) / (scored.length || 1);
  const weakSource = cases.filter((c) => /medium-low|low/i.test(c.baseline.sourceReliability));
  const contactable = cases.filter((c) => c.contactability.hasEmail || c.contactability.hasPhone);

  return [
    `consolidated leads:                 ${cases.length}   (prompt: 114)`,
    `scoring >= 75:                      ${at(75)}   (prompt: 94)`,
    `scoring >= 90:                      ${at(90)}   (prompt: 40)`,
    `mean score:                         ${mean.toFixed(1)} (prompt: ~83.9)`,
    `deadlines already passed:           ${expired.length}   (prompt: 34)`,
    `expired AND >= 75:                  ${expired.filter((c) => (c.baseline.score ?? 0) >= 75).length}   (prompt: 14)`,
    `with any email or phone:            ${contactable.length}   (prompt: 47)`,
    `>= 75 with no contact route:        ${scored.filter((c) => (c.baseline.score ?? 0) >= 75 && !c.contactability.hasEmail && !c.contactability.hasPhone).length}   (prompt: 47)`,
    `Medium-Low / Low sources:           ${weakSource.length}   (prompt: 75)`,
    `>= 75 on a weak source:             ${weakSource.filter((c) => (c.baseline.score ?? 0) >= 75).length}   (prompt: 64)`,
  ];
}

function auditExport(cases: BenchmarkCase[]): string[] {
  const scored = cases.filter((c) => c.baseline.score !== null).map((c) => c.baseline.score ?? 0);
  return [
    `export leads:                       ${cases.length}   (prompt: 25)`,
    `scoring >= 75:                      ${scored.filter((s) => s >= 75).length}   (prompt: 24)`,
    `scoring >= 90:                      ${scored.filter((s) => s >= 90).length}   (prompt: 2)`,
    `score range:                        ${Math.min(...scored)}–${Math.max(...scored)} (prompt: 73–94)`,
  ];
}

// -------------------------------------------------------------------- main

function main() {
  for (const f of [DOMESTIC_WORKBOOK, EXPORT_WORKBOOK]) {
    if (!existsSync(join(RAW_DIR, f))) {
      console.error(`Missing ${join(RAW_DIR, f)}.`);
      console.error(`Place both lead workbooks in ${RAW_DIR}/ and re-run. They are gitignored.`);
      process.exit(1);
    }
  }

  const domWb = readWorkbook(join(RAW_DIR, DOMESTIC_WORKBOOK));
  const expWb = readWorkbook(join(RAW_DIR, EXPORT_WORKBOOK));

  const domSheet = domWb.sheet("Best_Leads_So_Far");
  const expSheet = expWb.sheet("All Export Leads");
  const rejSheet = expWb.sheet("Rejected Leads");
  if (!domSheet || !expSheet || !rejSheet) {
    throw new Error("Expected sheets Best_Leads_So_Far, All Export Leads and Rejected Leads.");
  }

  const domestic = domesticCases(readTable(domSheet));
  const exported = exportCases(readTable(expSheet));
  const rejected = rejectedCases(readTable(rejSheet));
  const cases = [...domestic, ...exported, ...rejected];
  const labels = seedLabels(cases);

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    join(OUT_DIR, "cases.json"),
    JSON.stringify({ asOfDate: AS_OF_DATE, generatedFrom: [DOMESTIC_WORKBOOK, EXPORT_WORKBOOK], caseCount: cases.length, cases }, null, 2)
  );
  writeFileSync(
    join(OUT_DIR, "labels.json"),
    JSON.stringify({ asOfDate: AS_OF_DATE, labelCount: labels.length, labels }, null, 2)
  );

  console.log(`Wrote ${OUT_DIR}/cases.json  — ${cases.length} cases (${domestic.length} domestic, ${exported.length} export, ${rejected.length} human-rejected)`);
  console.log(`Wrote ${OUT_DIR}/labels.json — ${labels.length} seed labels\n`);

  console.log("Loader fidelity check — domestic (Best_Leads_So_Far)");
  for (const line of auditDomestic(domestic)) console.log("  " + line);
  console.log("\nLoader fidelity check — export (All Export Leads)");
  for (const line of auditExport(exported)) console.log("  " + line);

  const bySource = labels.reduce<Record<string, number>>((acc, l) => {
    acc[l.labelSource] = (acc[l.labelSource] ?? 0) + 1;
    return acc;
  }, {});
  console.log("\nSeed labels by source:", JSON.stringify(bySource));
  console.log(`Unlabelled (manual-review queue): ${cases.length - labels.length} of ${cases.length}`);
}

main();
