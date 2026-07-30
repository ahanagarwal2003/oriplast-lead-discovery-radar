// Lead-quality evaluation: score the benchmark corpus under the v3 policy and
// compare against what the old system shipped.
//
//   npm run eval:leads
//
// Writes reports/lead-quality-baseline.json, reports/lead-quality-after.json
// and reports/lead-quality-comparison.md.
//
// Honesty rules this harness holds itself to:
//
//   * The baseline is not a re-run. The workbook's own score column IS what the
//     old system produced, so "before" is read, never recomputed.
//   * Precision is measured against labels whose authority is tracked. Labels
//     derived from the prompt's rules are reported separately from human ones,
//     and coverage is always printed alongside the rate.
//   * Where the corpus is too small to support a rate, the report says so and
//     lists the raw cases instead of printing a confident-looking number.
//   * The case -> scorer mapping below is heuristic and is documented as such.
//     It reads only fields a discovery pipeline could observe; it never reads a
//     case's label, or the metrics would measure themselves.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { assessSource } from "../src/lib/constants";
import { scoreLead, type LeadQualificationInputs, type ScoringSignal } from "../src/services/leadScoring";
import { SCORING_POLICY_VERSION, TIER_A_THRESHOLDS, type LeadClass } from "../src/lib/scoringPolicy";
import type { BenchmarkCase, BenchmarkLabel, LeadClassLabel } from "./build-benchmark";

const OUT_DIR = "reports";

interface CasesFile {
  asOfDate: string;
  caseCount: number;
  cases: BenchmarkCase[];
}
interface LabelsFile {
  labels: BenchmarkLabel[];
}

// ------------------------------------------------- case -> scorer mapping

/** Materials specific enough to constitute a product-level requirement. */
const SPECIFIC_PRODUCT = /\b(cpvc|upvc|u-pvc|pvc-?o|o-?pvc|hdpe|mdpe|pert|swr|ldpe|ppr|dwc|pe\s?100|casing|column pipe|solvent cement)\b/i;
/** Language that names a pipe/fitting family without committing to a spec. */
const GENERIC_PRODUCT = /\b(pipe|fitting|plumbing|drainage|sanitary|tank|hose|irrigation)\b/i;

/** Category text that describes a live procurement event rather than a company. */
const TENDER_CATEGORY = /\b(tender|rfq|rfp|eoi|boq|nit|bid|procurement)\b/i;
const LISTING_CATEGORY = /\b(distributor|dealer|stockist|supplier|product|catalogue|listing|importer)\b/i;

/**
 * Boilerplate next actions. The workbooks repeat a handful of stock strings
 * across dozens of rows ("Download NIT/BOQ today; check size, class..."), which
 * is exactly the "generic text such as 'contact the company'" the prompt
 * rejects. Rather than hardcode them, they are detected by frequency: an action
 * string reused across many unrelated cases is not entity-specific.
 */
function buildBoilerplateSet(cases: BenchmarkCase[]): Set<string> {
  const counts = new Map<string, number>();
  for (const c of cases) {
    const t = c.nextActionText.trim().toLowerCase();
    if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return new Set([...counts.entries()].filter(([, n]) => n > 3).map(([t]) => t));
}

function toInputs(c: BenchmarkCase, asOfDate: string, boilerplate: Set<string>): LeadQualificationInputs {
  const source = assessSource(c.sourceUrl);
  const hasTrigger = c.triggerText.trim().length > 0;
  const isTenderish = TENDER_CATEGORY.test(`${c.opportunityCategory} ${c.entityTypeText}`);
  const isListingish = LISTING_CATEGORY.test(`${c.opportunityCategory} ${c.entityTypeText}`) && !isTenderish;

  const productSpecific = SPECIFIC_PRODUCT.test(c.productText);
  const productGeneric = GENERIC_PRODUCT.test(c.productText);
  const productConfidence = productSpecific ? "HIGH" : productGeneric ? "MEDIUM" : "LOW";

  const signalDate = c.dates.evidenceDate || c.dates.deadline || c.dates.reportedDate;
  const hasUsableDate = /^\d{4}-\d{2}-\d{2}/.test(signalDate.trim());

  // One signal per case: the workbook rows carry a single source link each.
  // Corroboration therefore genuinely is absent, which is the point — the old
  // system scored these in the 90s on exactly this much evidence.
  const signals: ScoringSignal[] = c.sourceUrl
    ? [
        {
          // Vocabulary must come from SIGNAL_TYPES in constants.ts — an invented
          // type silently fails every trigger check downstream.
          signalType: isTenderish
            ? "PROCUREMENT_NOTICE"
            : isListingish
              ? "DISTRIBUTOR_PRODUCT_LISTING"
              : hasTrigger && productSpecific
                ? "PRODUCT_REQUIREMENT"
                : "OTHER",
          sourceTier: source.tier,
          sourceRole: source.role,
          confidence: hasTrigger ? 0.7 : 0.4,
          independentSignalGroup: c.sourceDomain || null,
          status: "ACTIVE",
          factOrInference: hasTrigger ? "FACT" : "INFERENCE",
          sourceUrl: c.sourceUrl,
          claimText: c.triggerText || null,
          eventDate: hasUsableDate ? signalDate.trim().slice(0, 10) : null,
          dateCertainty: hasUsableDate ? "EXACT" : "UNKNOWN",
          syndicationGroup: null,
        },
      ]
    : [];

  // A "named entity" must be an organisation. Rows whose name is the source
  // site itself ("swr - railway tenders") or a bare tender reference number are
  // not entities — they are pages and document IDs.
  const name = c.entityName.trim();
  const nameIsDomain = Boolean(c.sourceDomain) && name.toLowerCase().replace(/[^a-z]/g, "").includes(c.sourceDomain.split(".")[0].replace(/[^a-z]/g, ""));
  const nameIsReference = /^[A-Z0-9/_\-. ]+$/.test(name) && /\d/.test(name) && name.length > 8;
  const isNamedEntity = name.length > 2 && !nameIsDomain && !nameIsReference;

  const deadlineFuture = /^\d{4}-\d{2}-\d{2}$/.test(c.dates.deadline.trim()) && c.dates.deadline.trim() >= asOfDate;
  const window = deadlineFuture
    ? /immediate/i.test(c.dates.deadlineStatus)
      ? "IMMEDIATE"
      : "NEAR_TERM"
    : c.market === "EXPORT" && /confirmed importer/i.test(c.opportunityCategory)
      ? "RECURRING"
      : "UNKNOWN";

  const actionText = c.nextActionText.trim();
  const isEntitySpecific = actionText.length > 0 && !boilerplate.has(actionText.toLowerCase());

  return {
    engineType: c.market === "EXPORT" ? "EXPORT_BUYER" : isTenderish ? "PVCO" : "DOMESTIC_PROJECT",
    leadType: c.market,
    procurementWindow: window,
    projectStage: isTenderish && deadlineFuture ? "TENDERING" : "UNKNOWN",
    opportunitySizeBand: c.valueText.trim() ? "MEDIUM" : "UNKNOWN",
    geography: c.market === "EXPORT" ? c.geography.country : c.geography.city || c.geography.region,
    asOfDate,

    signals,
    chain: [],
    opportunities:
      productConfidence === "LOW"
        ? []
        : [{ productCategory: c.productText.slice(0, 60), confidence: productConfidence, estValueBand: "UNKNOWN" }],
    historical: [],
    accountProfile: isListingish
      ? { accountType: "DISTRIBUTOR", repeatPotential: "MEDIUM", demandFrequency: "PERIODIC" }
      : null,
    contacts: { hasEmail: c.contactability.hasEmail, hasPhone: c.contactability.hasPhone },
    engineData: {},

    entity: {
      name: name || null,
      role: "UNKNOWN",
      isNamedEntity,
      certainty: isNamedEntity ? 0.8 : 0.2,
    },
    route: {
      officialPortalUrl: source.role === "OFFICIAL" ? c.sourceUrl : null,
      namedPerson: c.contactability.hasNamedContact ? "(named contact recorded)" : null,
      verifiedContact: c.contactability.hasEmail || c.contactability.hasPhone,
      epcOrContractorRoute: null,
      enquiryRoute: c.websiteUrl || null,
      registrationPath: /vendor|empanel|registration/i.test(c.routeText) ? c.routeText : null,
    },
    action: {
      text: actionText || null,
      isEntitySpecific,
      owner: c.salesOwner || null,
      channel: c.routeText || null,
      dueDate: deadlineFuture ? c.dates.deadline : null,
      requiredDocuments: [],
    },
    timing: {
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(c.dates.deadline.trim()) ? c.dates.deadline.trim() : null,
      verifiedExtension: false,
      nextMilestone: null,
    },
    evidence: {
      isProductListingOnly: isListingish && !hasTrigger,
      isGenericProjectNews: !isTenderish && !isListingish && !productSpecific && hasTrigger,
      hasOfficialConfirmation: source.role === "OFFICIAL",
      hasProductLevelEvidence: productSpecific,
      hasQuantityEvidence: /\b\d+\s?(mm|km|metre|meter|mt|ton|nos|units|container)/i.test(`${c.valueText} ${c.notes}`),
      isReconstructed: /not preserved|reconstructed/i.test(`${c.notes} ${c.baseline.verificationStatus}`),
    },
  };
}

// ------------------------------------------------------------------ metrics

interface ScoredCase {
  id: string;
  entityName: string;
  market: string;
  sourceDomain: string;
  oldScore: number | null;
  newScore: number;
  uncapped: number;
  leadClass: LeadClass;
  gatesPassed: number;
  allGatesPass: boolean;
  failedGates: string[];
  caps: string[];
  evidenceConfidence: number;
  hasUsableDate: boolean;
  hasOfficialEvidence: boolean;
  hasActionRoute: boolean;
  label?: LeadClassLabel;
  labelSource?: string;
}

const TIER_AB: LeadClass[] = ["TIER_A_LIVE_OPPORTUNITY", "TIER_B_QUALIFIED_OPPORTUNITY"];

function pct(n: number, d: number): number {
  return d === 0 ? 0 : Math.round((n / d) * 1000) / 10;
}

/**
 * Fraction of the top N that pass every Tier-A gate, for both rankings, judged
 * by the same yardstick.
 *
 * This is a GATE-PASS RATE, not precision against human judgement. It answers
 * "how much of what this ranking puts on top would survive the gates", which is
 * a comparison between two rankings, not a measurement of whether the leads were
 * real. `humanPrecision` below is the one that needs human labels, and it
 * refuses to report until it has enough of them.
 */
function gatePassAtN(ranked: ScoredCase[], n: number): { rate: number; passed: number; of: number } {
  const top = ranked.slice(0, n);
  const passed = top.filter((c) => c.allGatesPass).length;
  return { rate: pct(passed, top.length), passed, of: top.length };
}

/** The audit's minimum for reporting a business-performance number at all. */
const MIN_HUMAN_POSITIVES = 25;
const MIN_HUMAN_NEGATIVES = 75;

interface HumanLabelRow {
  caseId: string;
  label: LeadClassLabel;
  labelSource: "HUMAN_REVIEW";
  reviewer: string;
  reviewDate: string;
}

/**
 * Precision and recall against HUMAN labels only.
 *
 * Every label in labels.json is derived from the same specification the scorer
 * implements, so scoring against them measures the rules against themselves.
 * Until a reviewer has confirmed enough real opportunities, this reports the
 * shortfall instead of a number — a confident-looking rate computed from
 * rule-derived labels is worse than no rate at all.
 */
function humanPrecision(scored: ScoredCase[], humanLabels: HumanLabelRow[]) {
  const byCase = new Map(humanLabels.map((l) => [l.caseId, l]));
  const positives = humanLabels.filter((l) => TIER_AB.includes(l.label));
  const negatives = humanLabels.filter((l) => !TIER_AB.includes(l.label));

  const shortfall: string[] = [];
  if (positives.length < MIN_HUMAN_POSITIVES) shortfall.push(`${positives.length}/${MIN_HUMAN_POSITIVES} confirmed positives`);
  if (negatives.length < MIN_HUMAN_NEGATIVES) shortfall.push(`${negatives.length}/${MIN_HUMAN_NEGATIVES} confirmed negatives`);

  if (shortfall.length > 0) {
    return {
      reportable: false as const,
      humanLabelCount: humanLabels.length,
      positives: positives.length,
      negatives: negatives.length,
      reason: `Not enough human labels to report precision or recall: ${shortfall.join(", ")}. Run "npm run benchmark:label -- export".`,
      reviewers: [...new Set(humanLabels.map((l) => l.reviewer))],
    };
  }

  const predictedPositive = scored.filter((c) => TIER_AB.includes(c.leadClass) && byCase.has(c.id));
  const truePositives = predictedPositive.filter((c) => TIER_AB.includes(byCase.get(c.id)!.label));
  const recalled = positives.filter((l) => {
    const c = scored.find((s) => s.id === l.caseId);
    return c && TIER_AB.includes(c.leadClass);
  });

  return {
    reportable: true as const,
    humanLabelCount: humanLabels.length,
    positives: positives.length,
    negatives: negatives.length,
    tierABPrecision: { rate: pct(truePositives.length, predictedPositive.length), passed: truePositives.length, of: predictedPositive.length },
    tierABRecall: { rate: pct(recalled.length, positives.length), passed: recalled.length, of: positives.length },
    reviewers: [...new Set(humanLabels.map((l) => l.reviewer))],
  };
}

function loadHumanLabels(): HumanLabelRow[] {
  const path = join("benchmarks", "labels.human.json");
  if (!existsSync(path)) return [];
  return (JSON.parse(readFileSync(path, "utf8")) as { labels: HumanLabelRow[] }).labels;
}

function distribution(scored: ScoredCase[], key: (c: ScoredCase) => number | null): Record<string, number> {
  const buckets: Record<string, number> = { "0-19": 0, "20-39": 0, "40-59": 0, "60-74": 0, "75-84": 0, "85-100": 0 };
  for (const c of scored) {
    const v = key(c);
    if (v === null) continue;
    const b = v < 20 ? "0-19" : v < 40 ? "20-39" : v < 60 ? "40-59" : v < 75 ? "60-74" : v < 85 ? "75-84" : "85-100";
    buckets[b]++;
  }
  return buckets;
}

// --------------------------------------------------------------------- main

function main() {
  const casesFile: CasesFile = JSON.parse(readFileSync(join("benchmarks", "cases.json"), "utf8"));
  const labelsFile: LabelsFile = JSON.parse(readFileSync(join("benchmarks", "labels.json"), "utf8"));
  const asOfDate = casesFile.asOfDate;
  const labelById = new Map(labelsFile.labels.map((l) => [l.caseId, l]));
  const boilerplate = buildBoilerplateSet(casesFile.cases);

  const scored: ScoredCase[] = casesFile.cases.map((c) => {
    const inputs = toInputs(c, asOfDate, boilerplate);
    const result = scoreLead(inputs);
    const label = labelById.get(c.id);
    const failedGates = result.gates.filter((g) => !g.passed).map((g) => g.code);
    return {
      id: c.id,
      entityName: c.entityName,
      market: c.market,
      sourceDomain: c.sourceDomain,
      oldScore: c.baseline.score,
      newScore: result.overallPriority,
      uncapped: result.uncappedPriority,
      leadClass: result.leadClass,
      gatesPassed: result.gates.filter((g) => g.passed).length,
      allGatesPass: failedGates.length === 0,
      failedGates,
      caps: result.caps.map((x) => x.code),
      evidenceConfidence: result.evidenceConfidence,
      hasUsableDate: inputs.signals.some((s) => Boolean(s.eventDate)),
      hasOfficialEvidence: Boolean(inputs.evidence?.hasOfficialConfirmation),
      hasActionRoute: Boolean(inputs.route?.officialPortalUrl || inputs.route?.verifiedContact || inputs.route?.namedPerson || inputs.route?.registrationPath),
      label: label?.label,
      labelSource: label?.labelSource,
    };
  });

  const oldRanked = [...scored].filter((c) => c.oldScore !== null).sort((a, b) => (b.oldScore ?? 0) - (a.oldScore ?? 0));
  const newRanked = [...scored].sort((a, b) => b.newScore - a.newScore);

  const tierA = scored.filter((c) => c.leadClass === "TIER_A_LIVE_OPPORTUNITY");
  const tierAorB = scored.filter((c) => TIER_AB.includes(c.leadClass));

  // A Tier-A false positive is a case promoted to Tier A whose label says it is
  // anything less. Only labelled cases can contribute; coverage is reported.
  const labelledTierA = tierA.filter((c) => c.label);
  const falseTierA = labelledTierA.filter((c) => c.label !== "TIER_A_LIVE_OPPORTUNITY");

  const oldHigh = scored.filter((c) => (c.oldScore ?? 0) >= 75);

  const baseline = {
    generatedAt: null as string | null,
    asOfDate,
    note: "The old system's scores as shipped in the workbooks. Not a re-run — these ARE the before state.",
    caseCount: scored.length,
    scoredCaseCount: oldRanked.length,
    scoreDistribution: distribution(scored, (c) => c.oldScore),
    highScoring: { atLeast75: oldHigh.length, atLeast90: scored.filter((c) => (c.oldScore ?? 0) >= 90).length },
    gatePassAt10: gatePassAtN(oldRanked, 10),
    gatePassAt25: gatePassAtN(oldRanked, 25),
    top10: oldRanked.slice(0, 10).map((c) => ({ id: c.id, entity: c.entityName, oldScore: c.oldScore, failedGates: c.failedGates })),
  };

  const after = {
    generatedAt: null as string | null,
    asOfDate,
    policyVersion: SCORING_POLICY_VERSION,
    tierAThresholds: TIER_A_THRESHOLDS,
    caseCount: scored.length,
    scoreDistribution: distribution(scored, (c) => c.newScore),
    classDistribution: scored.reduce<Record<string, number>>((acc, c) => {
      acc[c.leadClass] = (acc[c.leadClass] ?? 0) + 1;
      return acc;
    }, {}),
    gatePassAt10: gatePassAtN(newRanked, 10),
    gatePassAt25: gatePassAtN(newRanked, 25),
    // The only figures on this page that measure lead quality rather than rule
    // self-consistency. Absent until a human has labelled enough cases.
    humanReview: humanPrecision(scored, loadHumanLabels()),
    tierACount: tierA.length,
    tierAorBCount: tierAorB.length,
    tierAFalsePositives: {
      labelledTierA: labelledTierA.length,
      falsePositives: falseTierA.length,
      rate: pct(falseTierA.length, labelledTierA.length),
      cases: falseTierA.map((c) => ({ id: c.id, entity: c.entityName, label: c.label, labelSource: c.labelSource })),
    },
    rates: {
      freshSignal: pct(scored.filter((c) => c.hasUsableDate).length, scored.length),
      unknownSignalDate: pct(scored.filter((c) => !c.hasUsableDate).length, scored.length),
      officialEvidence: pct(scored.filter((c) => c.hasOfficialEvidence).length, scored.length),
      actionableRoute: pct(scored.filter((c) => c.hasActionRoute).length, scored.length),
    },
    capFrequency: scored
      .flatMap((c) => c.caps)
      .reduce<Record<string, number>>((acc, code) => {
        acc[code] = (acc[code] ?? 0) + 1;
        return acc;
      }, {}),
    gateFailureFrequency: scored
      .flatMap((c) => c.failedGates)
      .reduce<Record<string, number>>((acc, code) => {
        acc[code] = (acc[code] ?? 0) + 1;
        return acc;
      }, {}),
    cases: scored,
  };

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, "lead-quality-baseline.json"), JSON.stringify(baseline, null, 2));
  writeFileSync(join(OUT_DIR, "lead-quality-after.json"), JSON.stringify(after, null, 2));
  writeFileSync(join(OUT_DIR, "lead-quality-comparison.md"), renderComparison(baseline, after, scored));

  console.log(`Scored ${scored.length} cases under policy ${SCORING_POLICY_VERSION} (as of ${asOfDate}).\n`);
  console.log(`  Old: ${baseline.highScoring.atLeast75} cases >= 75, gate-pass@10 ${baseline.gatePassAt10.rate}%, @25 ${baseline.gatePassAt25.rate}%`);
  console.log(`  New: ${after.tierACount} Tier A, ${after.tierAorBCount} Tier A+B, gate-pass@10 ${after.gatePassAt10.rate}%, @25 ${after.gatePassAt25.rate}%`);
  console.log("");
  if (after.humanReview.reportable) {
    console.log(`  Human-labelled Tier A/B precision ${after.humanReview.tierABPrecision.rate}% (${after.humanReview.tierABPrecision.passed}/${after.humanReview.tierABPrecision.of}), recall ${after.humanReview.tierABRecall.rate}%`);
  } else {
    console.log(`  Human-labelled precision/recall: NOT REPORTED. ${after.humanReview.reason}`);
  }
  console.log(`\nWrote ${OUT_DIR}/lead-quality-{baseline,after}.json and lead-quality-comparison.md`);
}

// -------------------------------------------------------------- md renderer

function table(headers: string[], rows: (string | number)[][]): string {
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${r.join(" | ")} |`).join("\n");
  return [head, sep, body].join("\n");
}

function renderComparison(
  baseline: ReturnType<typeof Object.assign> & Record<string, unknown>,
  after: Record<string, unknown>,
  scored: ScoredCase[]
): string {
  const b = baseline as {
    scoreDistribution: Record<string, number>;
    highScoring: { atLeast75: number; atLeast90: number };
    gatePassAt10: { rate: number; passed: number; of: number };
    gatePassAt25: { rate: number; passed: number; of: number };
    top10: { id: string; entity: string; oldScore: number | null; failedGates: string[] }[];
    caseCount: number;
    asOfDate: string;
  };
  const a = after as {
    scoreDistribution: Record<string, number>;
    classDistribution: Record<string, number>;
    gatePassAt10: { rate: number; passed: number; of: number };
    gatePassAt25: { rate: number; passed: number; of: number };
    humanReview: ReturnType<typeof humanPrecision>;
    tierACount: number;
    tierAorBCount: number;
    tierAFalsePositives: { labelledTierA: number; falsePositives: number; rate: number };
    rates: Record<string, number>;
    capFrequency: Record<string, number>;
    gateFailureFrequency: Record<string, number>;
  };

  const labelled = scored.filter((c) => c.label).length;
  const buckets = Object.keys(b.scoreDistribution);

  const biggestDrops = [...scored]
    .filter((c) => c.oldScore !== null)
    .sort((x, y) => (y.oldScore ?? 0) - y.newScore - ((x.oldScore ?? 0) - x.newScore))
    .slice(0, 15);

  return `# Lead quality — old vs new

Policy \`${SCORING_POLICY_VERSION}\` · evaluated as of \`${b.asOfDate}\` · ${b.caseCount} cases.

The "old" column is not a re-run. It is the score the previous system actually
shipped, read from the workbooks. The "new" column is the v3 policy scoring the
same evidence.

## Headline

${table(
  ["Metric", "Old", "New"],
  [
    ["Cases scoring >= 75", b.highScoring.atLeast75, a.classDistribution["TIER_A_LIVE_OPPORTUNITY"] ?? 0],
    ["Cases scoring >= 90", b.highScoring.atLeast90, "—"],
    ["Tier A", "n/a (no class model)", a.tierACount],
    ["Tier A or B", "n/a", a.tierAorBCount],
    [`Gate-pass@10 (share of top 10 passing all 8 gates)`, `${b.gatePassAt10.rate}% (${b.gatePassAt10.passed}/${b.gatePassAt10.of})`, `${a.gatePassAt10.rate}% (${a.gatePassAt10.passed}/${a.gatePassAt10.of})`],
    [`Gate-pass@25`, `${b.gatePassAt25.rate}% (${b.gatePassAt25.passed}/${b.gatePassAt25.of})`, `${a.gatePassAt25.rate}% (${a.gatePassAt25.passed}/${a.gatePassAt25.of})`],
  ]
)}

Both gate-pass figures judge the top of each ranking by the same yardstick: the
eight Tier-A gates. It is a comparison BETWEEN TWO RANKINGS, not a measurement
of whether the leads were real — a case can pass every gate and still have been
a waste of a salesperson's afternoon. It was previously labelled "P@N", which
read as precision and is not.

### Precision and recall against human judgement

${a.humanReview.reportable
  ? `Tier A/B precision ${a.humanReview.tierABPrecision.rate}% (${a.humanReview.tierABPrecision.passed}/${a.humanReview.tierABPrecision.of}), recall ${a.humanReview.tierABRecall.rate}% (${a.humanReview.tierABRecall.passed}/${a.humanReview.tierABRecall.of}), from ${a.humanReview.humanLabelCount} labels by ${a.humanReview.reviewers.join(", ")}.`
  : `**Not reported.** ${a.humanReview.reason}

Every label in \`benchmarks/labels.json\` is derived from the same specification
this scorer implements, so scoring against them would measure the rules against
themselves. No precision or recall figure from this corpus should be quoted
until a reviewer has confirmed real opportunities through
\`npm run benchmark:label\`.`}

## Score distribution

${table(["Band", ...buckets], [["Old", ...buckets.map((k) => b.scoreDistribution[k])], ["New", ...buckets.map((k) => a.scoreDistribution[k])]])}

The old distribution is the compression the prompt describes: mass piled into
75-100 with nothing to separate a live tender from a dealer catalogue.

## Lead classes (new)

${table(["Class", "Count"], Object.entries(a.classDistribution).map(([k, v]) => [k, v]))}

## Evidence quality rates

${table(["Rate", "Value"], Object.entries(a.rates).map(([k, v]) => [k, `${v}%`]))}

## Caps applied

${Object.keys(a.capFrequency).length ? table(["Cap", "Cases"], Object.entries(a.capFrequency).sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, v])) : "_No caps fired._"}

## Gate failures

${Object.keys(a.gateFailureFrequency).length ? table(["Gate", "Failures"], Object.entries(a.gateFailureFrequency).sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, v])) : "_All gates passed everywhere._"}

## Tier-A false positives

Labelled cases promoted to Tier A: ${a.tierAFalsePositives.labelledTierA}.
False positives: ${a.tierAFalsePositives.falsePositives} (${a.tierAFalsePositives.rate}%).

${
  a.tierAFalsePositives.labelledTierA < 10
    ? `> **Coverage warning.** Only ${a.tierAFalsePositives.labelledTierA} Tier-A cases carry a label, so this rate is not statistically meaningful. It is reported for completeness, not as evidence. ${labelled} of ${b.caseCount} cases are labelled overall; the remainder are the manual-review queue.`
    : ""
}

## What the old top 10 actually were

${table(
  ["Case", "Entity", "Old score", "Gates failed under v3"],
  b.top10.map((c) => [c.id, c.entity.slice(0, 44), c.oldScore ?? "—", c.failedGates.length ? c.failedGates.join(", ") : "none"])
)}

## Largest reclassifications

${table(
  ["Case", "Entity", "Old", "New", "Class", "Caps"],
  biggestDrops.map((c) => [c.id, c.entityName.slice(0, 40), c.oldScore ?? "—", c.newScore, c.leadClass, c.caps.join(", ") || "—"])
)}

## Method and limitations

* The benchmark maps workbook rows into scorer inputs heuristically. Each row
  carries a single source link, so corroboration is genuinely absent — which is
  the finding, not an artefact: the old system scored these in the 90s on
  exactly this much evidence.
* The mapping reads only fields a discovery pipeline could observe. It never
  reads a case's label.
* ${labelled} of ${b.caseCount} cases carry a label. Labels come from the export
  workbook's hand-written rejection sheet, from failure patterns the prompt names
  outright, and from the prompt's expired-tender rule applied to a checkable
  date. The remaining cases are an explicit manual-review queue.
* No precision figure here should be read as a production estimate until the
  manual-review queue is labelled.
`;
}

main();
