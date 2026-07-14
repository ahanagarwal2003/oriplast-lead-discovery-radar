// Interpretable logistic-regression scaffold (v3, Phase 8). This is the path
// that REPLACES the rule weights once enough labelled accounts exist — but it
// refuses to "train" on insufficient or heavily-biased data and falls back to
// the rule model. Everything stays explainable: coefficients are per-feature
// weights, surfaced as factors. Self-contained (no ML dependency); deterministic
// (zero-initialised weights, fixed iterations).

import { prisma } from "@/lib/prisma";
import { MIN_LABELLED_ACCOUNTS, type PropensityInputs } from "./propensity";

export const FEATURE_KEYS = [
  "fitScore", "activeSignalCount", "windowKnown", "productBreadth",
  "hasWebsite", "hasContacts", "yearsOperating", "branchCount", "isCustomerOrRepeat",
] as const;

// Normalise inputs to a comparable 0–1-ish feature vector (order = FEATURE_KEYS).
export function featureVector(i: PropensityInputs): number[] {
  return [
    Math.max(0, Math.min(1, i.fitScore / 100)),
    Math.min(1, i.activeSignalCount / 5),
    i.windowKnown ? 1 : 0,
    Math.min(1, i.productBreadth / 6),
    i.hasWebsite ? 1 : 0,
    i.hasContacts ? 1 : 0,
    Math.min(1, (i.yearsOperating ?? 0) / 20),
    Math.min(1, (i.branchCount ?? 0) / 5),
    i.isCustomerOrRepeat ? 1 : 0,
  ];
}

export function sigmoid(z: number): number {
  if (z >= 0) return 1 / (1 + Math.exp(-z));
  const e = Math.exp(z);
  return e / (1 + e);
}

export interface StandardizedData {
  X: number[][];
  means: number[];
  stds: number[];
}

export function standardize(X: number[][]): StandardizedData {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const means = Array(d).fill(0);
  const stds = Array(d).fill(1);
  for (let j = 0; j < d; j++) {
    let m = 0;
    for (let i = 0; i < n; i++) m += X[i][j];
    m /= n || 1;
    let v = 0;
    for (let i = 0; i < n; i++) v += (X[i][j] - m) ** 2;
    v = Math.sqrt(v / (n || 1)) || 1;
    means[j] = m;
    stds[j] = v;
  }
  const Xs = X.map((row) => row.map((x, j) => (x - means[j]) / stds[j]));
  return { X: Xs, means, stds };
}

export interface LogisticModel {
  weights: number[];
  bias: number;
  means: number[];
  stds: number[];
}

// Batch gradient-descent logistic regression. Deterministic: weights start at 0.
export function fitLogistic(X: number[][], y: number[], opts?: { iterations?: number; lr?: number; l2?: number }): LogisticModel {
  const iterations = opts?.iterations ?? 400;
  const lr = opts?.lr ?? 0.3;
  const l2 = opts?.l2 ?? 0.01;
  const { X: Xs, means, stds } = standardize(X);
  const n = Xs.length;
  const d = Xs[0]?.length ?? 0;
  const weights = Array(d).fill(0);
  let bias = 0;

  for (let it = 0; it < iterations; it++) {
    const gw = Array(d).fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      const z = bias + Xs[i].reduce((s, x, j) => s + x * weights[j], 0);
      const err = sigmoid(z) - y[i];
      for (let j = 0; j < d; j++) gw[j] += err * Xs[i][j];
      gb += err;
    }
    for (let j = 0; j < d; j++) weights[j] -= lr * (gw[j] / n + l2 * weights[j]);
    bias -= lr * (gb / n);
  }
  return { weights, bias, means, stds };
}

export function predictLogistic(rawFeatures: number[], model: LogisticModel): number {
  const z = model.bias + rawFeatures.reduce((s, x, j) => s + ((x - model.means[j]) / model.stds[j]) * model.weights[j], 0);
  return sigmoid(z);
}

// ---------------------------------------------------- training readiness gate
export interface ReadinessCounts {
  recordCount: number;
  positives: number;
  negatives: number;
}

export interface TrainingReadiness extends ReadinessCounts {
  ready: boolean;
  reasons: string[];
}

const MIN_PER_CLASS = 30;
const MIN_MINORITY_FRACTION = 0.15;

// Pure gate — refuses training on insufficient or heavily-biased data.
export function assessReadiness(c: ReadinessCounts): TrainingReadiness {
  const reasons: string[] = [];
  if (c.recordCount < MIN_LABELLED_ACCOUNTS) reasons.push(`Only ${c.recordCount} labelled account(s); need ≥${MIN_LABELLED_ACCOUNTS}.`);
  if (c.positives < MIN_PER_CLASS) reasons.push(`Only ${c.positives} positive example(s); need ≥${MIN_PER_CLASS}.`);
  if (c.negatives < MIN_PER_CLASS) reasons.push(`Only ${c.negatives} negative example(s); need ≥${MIN_PER_CLASS}.`);
  const minority = c.recordCount ? Math.min(c.positives, c.negatives) / c.recordCount : 0;
  if (c.recordCount && minority < MIN_MINORITY_FRACTION) reasons.push(`Class imbalance too high (minority ${(minority * 100).toFixed(0)}% < ${MIN_MINORITY_FRACTION * 100}%).`);
  return { ...c, ready: reasons.length === 0, reasons };
}

// Positive = an account whose lead reached approval/export; negative = rejected.
async function labelledCounts(): Promise<ReadinessCounts> {
  const [positives, negatives] = await Promise.all([
    prisma.company.count({ where: { leads: { some: { status: { in: ["APPROVED_FOR_OUTREACH", "EXPORTED"] } } } } }),
    prisma.company.count({ where: { leads: { some: { status: "REJECTED" } }, NOT: { leads: { some: { status: { in: ["APPROVED_FOR_OUTREACH", "EXPORTED"] } } } } } }),
  ]);
  return { recordCount: positives + negatives, positives, negatives };
}

export async function assessTrainingReadiness(): Promise<TrainingReadiness> {
  return assessReadiness(await labelledCounts());
}

// Guarded training. Refuses (no LOGISTIC model created) unless the data is ready;
// the rule model stays active in that case.
export async function trainLogisticModel(): Promise<{ ok: true; version: string; metrics: Record<string, number> } | { ok: false; reasons: string[] }> {
  const readiness = await assessTrainingReadiness();
  if (!readiness.ready) return { ok: false, reasons: readiness.reasons };

  // (When ready) build the training matrix from labelled accounts + fit.
  // Left minimal here — activated once real labelled history exists.
  const rows = await prisma.company.findMany({
    where: { OR: [{ leads: { some: { status: { in: ["APPROVED_FOR_OUTREACH", "EXPORTED"] } } } }, { leads: { some: { status: "REJECTED" } } }] },
    include: { leads: { include: { evidenceSignals: true, contacts: true, historicalRequirements: true } }, industryCodes: { include: { industryCode: { include: { productFits: true } } } } },
    take: 5000,
  });
  const X: number[][] = [];
  const y: number[] = [];
  for (const a of rows) {
    const relevant = new Set<string>();
    for (const l of a.industryCodes) for (const pf of l.industryCode.productFits) relevant.add(pf.product);
    const carried = a.productsCarried ? (JSON.parse(a.productsCarried) as string[]) : [];
    X.push(
      featureVector({
        fitScore: a.fitScore,
        activeSignalCount: a.leads.reduce((s, l) => s + l.evidenceSignals.filter((e) => e.status !== "DISMISSED").length, 0),
        windowKnown: a.leads.some((l) => l.procurementWindow !== "UNKNOWN"),
        productBreadth: Math.max(relevant.size, carried.length),
        hasWebsite: Boolean(a.website || a.domain),
        hasContacts: a.leads.some((l) => l.contacts.length > 0),
        yearsOperating: a.yearsOperating,
        branchCount: a.branchCount,
        isCustomerOrRepeat: a.leads.some((l) => l.historicalRequirements.some((h) => h.isRecurring)),
      })
    );
    y.push(a.leads.some((l) => ["APPROVED_FOR_OUTREACH", "EXPORTED"].includes(l.status)) ? 1 : 0);
  }

  const model = fitLogistic(X, y);
  // Simple in-sample accuracy as a smoke metric (real validation once labelled).
  let correct = 0;
  for (let i = 0; i < X.length; i++) correct += (predictLogistic(X[i], model) >= 0.5 ? 1 : 0) === y[i] ? 1 : 0;
  const accuracy = X.length ? correct / X.length : 0;

  const version = `logistic-${readiness.recordCount}`;
  await prisma.propensityModel.updateMany({ where: { isActive: true }, data: { isActive: false } });
  await prisma.propensityModel.upsert({
    where: { version },
    update: { isActive: true, weights: JSON.stringify(model), validationMetrics: JSON.stringify({ accuracy }), trainingRecordCount: readiness.recordCount, trainingDate: new Date() },
    create: {
      version, modelType: "LOGISTIC", targetVariable: "PROBABILITY_OF_QUALIFYING",
      features: JSON.stringify(FEATURE_KEYS), weights: JSON.stringify(model),
      validationMetrics: JSON.stringify({ accuracy }), trainingRecordCount: readiness.recordCount,
      trainingDate: new Date(), isActive: true, dataQualityWarning: null,
    },
  });
  return { ok: true, version, metrics: { accuracy: Math.round(accuracy * 100) / 100 } };
}

// The active LOGISTIC model, if one is live; else null (→ rule fallback).
export async function activeLogisticModel(): Promise<{ version: string; model: LogisticModel } | null> {
  const row = await prisma.propensityModel.findFirst({ where: { isActive: true, modelType: "LOGISTIC" } });
  if (!row?.weights) return null;
  try {
    return { version: row.version, model: JSON.parse(row.weights) as LogisticModel };
  } catch {
    return null;
  }
}
