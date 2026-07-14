// Account propensity scoring (v3, Phase 7). An explainable weighted model that
// predicts conversion likelihood from an account's structure and signals. It is
// ADVISORY ONLY: it never sets an opportunity priority band and can never make a
// lead Immediate-Hot — current evidence + a plausible procurement window remain
// mandatory for that (enforced by scoring.ts, untouched).
//
// This is the rule-based MVP. A logistic-regression model (Phase 8) replaces the
// weights once enough labelled accounts exist; until then every output carries a
// dataQualityWarning. Outputs stay explainable — top positive/negative factors.

import { prisma } from "@/lib/prisma";

// Practical minimum labelled-account count before a trained model is meaningful.
export const MIN_LABELLED_ACCOUNTS = 200;

export interface PropensityInputs {
  fitScore: number; // 0–100 structural fit
  activeSignalCount: number; // buying signals across the account's leads
  windowKnown: boolean;
  productBreadth: number; // distinct relevant product categories
  hasWebsite: boolean; // digital-activity proxy
  hasContacts: boolean; // enrichment completeness
  yearsOperating: number | null;
  branchCount: number | null;
  isCustomerOrRepeat: boolean;
}

export interface PropensityProbabilities {
  qualify: number;
  quote: number;
  firstOrder180: number;
  repeat: number;
  expectedOppValueBand: "HIGH" | "MEDIUM" | "LOW";
  expectedAccountValueBand: "HIGH" | "MEDIUM" | "LOW";
}

export interface PropensityResult {
  score: number; // 0–100 (advisory)
  components: { fit: number; buying: number; commercial: number; actionability: number };
  probabilities: PropensityProbabilities;
  topPositiveFactors: string[];
  topNegativeFactors: string[];
  confidence: number;
}

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const r2 = (n: number) => Math.round(n * 100) / 100;

export function computePropensity(inputs: PropensityInputs): PropensityResult {
  const factors: { label: string; points: number; positive: boolean }[] = [];

  // Fit /40
  const fitPts = Math.round(0.4 * clamp(inputs.fitScore));
  factors.push({ label: `Structural fit ${inputs.fitScore}`, points: fitPts, positive: fitPts >= 20 });

  // Buying signals /20
  const signalPts = Math.min(15, inputs.activeSignalCount * 5);
  const windowPts = inputs.windowKnown ? 5 : 0;
  const buyingPts = Math.min(20, signalPts + windowPts);
  factors.push({ label: `${inputs.activeSignalCount} active buying signal(s)`, points: signalPts, positive: signalPts > 0 });
  factors.push({ label: inputs.windowKnown ? "Procurement window known" : "Procurement window unknown", points: windowPts, positive: inputs.windowKnown });

  // Commercial /20
  const breadthPts = Math.min(12, inputs.productBreadth * 3);
  const repeatPts = inputs.isCustomerOrRepeat ? 8 : 0;
  const commercialPts = Math.min(20, breadthPts + repeatPts);
  factors.push({ label: `Product breadth ${inputs.productBreadth}`, points: breadthPts, positive: breadthPts > 0 });
  factors.push({ label: inputs.isCustomerOrRepeat ? "Existing/repeat relationship" : "No repeat history", points: repeatPts, positive: inputs.isCustomerOrRepeat });

  // Actionability /20
  const digitalPts = (inputs.hasWebsite ? 5 : 0) + (inputs.hasContacts ? 5 : 0);
  const years = inputs.yearsOperating ?? 0;
  const longevityPts = years >= 10 ? 5 : years >= 3 ? 3 : 0;
  const branches = inputs.branchCount ?? 0;
  const branchPts = branches >= 3 ? 5 : branches >= 1 ? 2 : 0;
  const actionPts = Math.min(20, digitalPts + longevityPts + branchPts);
  factors.push({ label: inputs.hasContacts ? "Contacts on file" : "No contacts yet", points: inputs.hasContacts ? 5 : 0, positive: inputs.hasContacts });
  factors.push({ label: inputs.hasWebsite ? "Has website (digital presence)" : "No website found", points: inputs.hasWebsite ? 5 : 0, positive: inputs.hasWebsite });
  factors.push({ label: `${years || "?"}y operating`, points: longevityPts, positive: longevityPts > 0 });

  const score = clamp(fitPts + buyingPts + commercialPts + actionPts);

  // Probabilities — monotonic, conservatively calibrated for a rule model.
  const qualify = r2(Math.min(0.9, score / 100 * 0.9));
  const quote = r2(qualify * 0.7);
  const firstOrder180 = r2(qualify * 0.4);
  const repeat = r2(firstOrder180 * 0.6);
  const valueBand = (p: number): "HIGH" | "MEDIUM" | "LOW" => (p >= 14 ? "HIGH" : p >= 7 ? "MEDIUM" : "LOW");

  const sorted = [...factors].sort((a, b) => b.points - a.points);
  const topPositiveFactors = sorted.filter((f) => f.positive && f.points > 0).slice(0, 3).map((f) => `${f.label} (+${f.points})`);
  const topNegativeFactors = factors.filter((f) => !f.positive).slice(0, 3).map((f) => f.label);

  // Confidence capped for an unlabelled rule model.
  const confidence = r2(Math.min(0.7, 0.3 + 0.004 * score));

  return {
    score,
    components: { fit: fitPts, buying: buyingPts, commercial: commercialPts, actionability: actionPts },
    probabilities: { qualify, quote, firstOrder180, repeat, expectedOppValueBand: valueBand(commercialPts), expectedAccountValueBand: valueBand(commercialPts + (repeatPts ? 4 : 0)) },
    topPositiveFactors,
    topNegativeFactors,
    confidence,
  };
}

// Ensure the active rule model exists; returns its version.
export async function ensureRuleModel(): Promise<{ version: string; dataQualityWarning: string }> {
  const labelled = await prisma.company.count({ where: { lifecycleStage: { in: ["QUALIFIED", "EXPORTED"] } } });
  const warning =
    labelled < MIN_LABELLED_ACCOUNTS
      ? `Rule-based score — only ${labelled} labelled account(s) (<${MIN_LABELLED_ACCOUNTS}). Not a trained model; do not treat as calibrated.`
      : `Rule model — ${labelled} labelled accounts available; regression training can be evaluated (Phase 8).`;
  const version = "rule-v1";
  await prisma.propensityModel.upsert({
    where: { version },
    update: { dataQualityWarning: warning, isActive: true, trainingRecordCount: labelled },
    create: {
      version,
      modelType: "RULE",
      targetVariable: "PROBABILITY_OF_QUALIFYING",
      features: JSON.stringify(["fitScore", "activeSignalCount", "windowKnown", "productBreadth", "hasWebsite", "hasContacts", "yearsOperating", "branchCount", "isCustomerOrRepeat"]),
      isActive: true,
      trainingRecordCount: labelled,
      dataQualityWarning: warning,
    },
  });
  return { version, dataQualityWarning: warning };
}

// Gather inputs from the DB, compute, and persist to Company + a snapshot.
export async function recomputePropensity(companyId: string): Promise<PropensityResult> {
  const account = await prisma.company.findUniqueOrThrow({
    where: { id: companyId },
    include: {
      industryCodes: { include: { industryCode: { include: { productFits: true } } } },
      leads: { include: { evidenceSignals: { where: { status: { not: "DISMISSED" } } }, historicalRequirements: true, contacts: true } },
    },
  });

  const activeSignalCount = account.leads.reduce((s, l) => s + l.evidenceSignals.length, 0);
  const windowKnown = account.leads.some((l) => l.procurementWindow !== "UNKNOWN");
  const relevant = new Set<string>();
  for (const l of account.industryCodes) for (const pf of l.industryCode.productFits) relevant.add(pf.product);
  const carried = account.productsCarried ? (JSON.parse(account.productsCarried) as string[]) : [];
  const productBreadth = Math.max(relevant.size, carried.length);
  const hasContacts = account.leads.some((l) => l.contacts.length > 0) || Boolean(account.email || account.phone);
  const isCustomerOrRepeat = account.leads.some((l) => l.historicalRequirements.some((h) => h.isRecurring)) || account.lifecycleStage === "EXPORTED";

  const propInputs: PropensityInputs = {
    fitScore: account.fitScore,
    activeSignalCount,
    windowKnown,
    productBreadth,
    hasWebsite: Boolean(account.website || account.domain),
    hasContacts,
    yearsOperating: account.yearsOperating,
    branchCount: account.branchCount,
    isCustomerOrRepeat,
  };
  // Rule result always computed — it supplies the explainable factor breakdown.
  const result = computePropensity(propInputs);

  // If a trained logistic model is active, its probability drives the score;
  // the rule factors are retained for explainability. Otherwise, rule fallback.
  let version: string;
  let dataQualityWarning: string;
  const { activeLogisticModel, featureVector, predictLogistic } = await import("./regression");
  const logistic = await activeLogisticModel();
  if (logistic) {
    const prob = predictLogistic(featureVector(propInputs), logistic.model);
    result.score = Math.round(prob * 100);
    result.probabilities.qualify = Math.round(prob * 100) / 100;
    result.probabilities.quote = Math.round(prob * 0.7 * 100) / 100;
    result.probabilities.firstOrder180 = Math.round(prob * 0.4 * 100) / 100;
    result.probabilities.repeat = Math.round(prob * 0.4 * 0.6 * 100) / 100;
    result.confidence = 0.75;
    version = logistic.version;
    dataQualityWarning = "";
  } else {
    const rule = await ensureRuleModel();
    version = rule.version;
    dataQualityWarning = rule.dataQualityWarning;
  }

  await prisma.company.update({
    where: { id: companyId },
    data: { propensityScore: result.score, propensityModelVersion: version, propensityConfidence: result.confidence },
  });
  await prisma.propensityScoreSnapshot.create({
    data: {
      companyId,
      modelVersion: version,
      propensityScore: result.score,
      probabilities: JSON.stringify(result.probabilities),
      topPositiveFactors: JSON.stringify(result.topPositiveFactors),
      topNegativeFactors: JSON.stringify(result.topNegativeFactors),
      confidence: result.confidence,
      dataQualityWarning,
    },
  });

  return result;
}

export async function recomputeAllPropensity(limit = 1000): Promise<number> {
  const accounts = await prisma.company.findMany({ where: { lifecycleStage: { notIn: ["REJECTED"] } }, select: { id: true }, take: limit });
  for (const a of accounts) await recomputePropensity(a.id);
  return accounts.length;
}
