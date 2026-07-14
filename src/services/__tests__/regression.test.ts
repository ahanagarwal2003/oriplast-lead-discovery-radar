import { describe, it, expect } from "vitest";
import { sigmoid, standardize, fitLogistic, predictLogistic, assessReadiness, featureVector } from "../regression";

describe("sigmoid", () => {
  it("maps 0 → 0.5 and is monotonic + bounded", () => {
    expect(sigmoid(0)).toBeCloseTo(0.5, 6);
    expect(sigmoid(100)).toBeGreaterThan(0.99);
    expect(sigmoid(-100)).toBeLessThan(0.01);
    expect(sigmoid(1)).toBeGreaterThan(sigmoid(0));
  });
});

describe("standardize", () => {
  it("centres each column to ~0 mean", () => {
    const { X } = standardize([[1, 10], [2, 20], [3, 30]]);
    const colMean = (j: number) => X.reduce((s, r) => s + r[j], 0) / X.length;
    expect(colMean(0)).toBeCloseTo(0, 6);
    expect(colMean(1)).toBeCloseTo(0, 6);
  });
});

describe("fitLogistic on a linearly separable dataset", () => {
  it("learns to separate the classes with high accuracy", () => {
    // feature 0 cleanly separates: low → 0, high → 1
    const X: number[][] = [];
    const y: number[] = [];
    for (let i = 0; i < 40; i++) { X.push([0.1 + (i % 5) * 0.02, 0.5]); y.push(0); }
    for (let i = 0; i < 40; i++) { X.push([0.8 + (i % 5) * 0.02, 0.5]); y.push(1); }
    const model = fitLogistic(X, y, { iterations: 500, lr: 0.5 });
    let correct = 0;
    for (let i = 0; i < X.length; i++) correct += (predictLogistic(X[i], model) >= 0.5 ? 1 : 0) === y[i] ? 1 : 0;
    expect(correct / X.length).toBeGreaterThan(0.95);
    // and it is deterministic (zero-init weights)
    const model2 = fitLogistic(X, y, { iterations: 500, lr: 0.5 });
    expect(model2.weights).toEqual(model.weights);
  });
});

describe("assessReadiness — the training gate", () => {
  it("refuses below the labelled-account floor", () => {
    const r = assessReadiness({ recordCount: 50, positives: 25, negatives: 25 });
    expect(r.ready).toBe(false);
    expect(r.reasons.join(" ")).toMatch(/labelled account/);
  });

  it("refuses on class imbalance even with enough records", () => {
    const r = assessReadiness({ recordCount: 300, positives: 10, negatives: 290 });
    expect(r.ready).toBe(false);
    expect(r.reasons.join(" ")).toMatch(/positive example|imbalance/i);
  });

  it("is ready with enough balanced records", () => {
    const r = assessReadiness({ recordCount: 300, positives: 130, negatives: 170 });
    expect(r.ready).toBe(true);
    expect(r.reasons).toEqual([]);
  });

  it("refuses empty data (the go-live state)", () => {
    expect(assessReadiness({ recordCount: 0, positives: 0, negatives: 0 }).ready).toBe(false);
  });
});

describe("featureVector", () => {
  it("produces a 9-length normalised vector in [0,1]", () => {
    const v = featureVector({ fitScore: 80, activeSignalCount: 3, windowKnown: true, productBreadth: 4, hasWebsite: true, hasContacts: false, yearsOperating: 10, branchCount: 2, isCustomerOrRepeat: false });
    expect(v).toHaveLength(9);
    expect(v.every((x) => x >= 0 && x <= 1)).toBe(true);
    expect(v[0]).toBeCloseTo(0.8, 6);
  });
});
