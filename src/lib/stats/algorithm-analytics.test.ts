import { describe, expect, it } from "vitest";
import type { Algorithm, Solve } from "@/db/database";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import { getPossiblePairLetters } from "@/lib/training/possible-pairs";
import {
  analyzeAlgorithmLapsesAndAdherence,
  buildAlgorithmActivity,
  buildAlgorithmAttemptRows,
  buildAlgorithmCoverageMatrix,
  buildAlgorithmDistribution,
  buildAlgorithmDrillRecommendations,
  buildAlgorithmLogRows,
  buildAlgorithmMethodCounts,
  buildAlgorithmPerformanceRows,
  buildAlgorithmPerformanceRowsV2,
  buildAlgorithmRetentionByInterval,
  buildAlgorithmStatusBreakdown,
  buildAlgorithmVerificationBreakdown,
  compareAlgorithmMethodsAndBuffers,
  expectedTargetsForGroup,
  getAlgorithmAttemptOutcomeLabel,
  getAlgorithmVerificationLabel,
  summarizeAlgorithmAttempts,
  summarizeAlgorithmAttemptsV2,
  summarizeAlgorithms,
} from "./algorithm-analytics";

const now = new Date(2026, 9, 26, 12, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

function algorithm(id: string, overrides: Partial<Algorithm> = {}): Algorithm {
  return {
    id,
    method: "3style",
    pieceType: "edge",
    buffer: "C",
    target: "AB",
    algorithm: "[R U R', D]",
    status: "learning",
    ...overrides,
  };
}

function attempt(overrides: Partial<Solve> = {}): Solve {
  return {
    sessionId: "algorithm-session",
    trainerType: "algorithm",
    algorithmId: "alg-1",
    timestamp: now - DAY_MS,
    totalTimeMs: 10_000,
    penalty: "none",
    ...overrides,
  };
}

describe("algorithm analytics", () => {
  it("summarizes catalogue status and verification coverage", () => {
    const algorithms = [
      algorithm("alg-1", {
        status: "mastered",
        verificationStatus: "valid",
        verifiedAlgorithm: "[R U R', D]",
      }),
      algorithm("alg-2", {
        status: "reviewing",
        verificationStatus: "invalid",
        verifiedAlgorithm: "[R U R', D]",
      }),
      algorithm("alg-3", { status: "new" }),
      algorithm("alg-4", {
        method: "op",
        status: "learning",
        verificationStatus: "valid",
        verifiedAlgorithm: "[R U R', D]",
      }),
    ];

    const snapshot = summarizeAlgorithms(algorithms, now);
    expect(snapshot).toMatchObject({
      total: 4,
      newCount: 1,
      valid: 1,
      invalid: 1,
      unverified: 1,
      unsupported: 1,
    });
    expect(snapshot.masteredRate).toBe(0.25);
    expect(buildAlgorithmStatusBreakdown(algorithms).map((row) => row.count)).toEqual([
      1, 1, 1, 1,
    ]);
    expect(
      buildAlgorithmVerificationBreakdown(algorithms).map((row) => row.count),
    ).toEqual([1, 1, 1, 1]);
  });

  it("summarizes attempt speed, hints, and DNFs", () => {
    const summary = summarizeAlgorithmAttempts([
      attempt({ id: 1 }),
      attempt({ id: 2, totalTimeMs: 20_000, hintUsed: true }),
      attempt({ id: 3, penalty: "DNF" }),
    ]);

    expect(summary).toMatchObject({
      total: 3,
      clean: 2,
      hinted: 1,
      dnfCount: 1,
      averageMs: 15_000,
      cleanAverageMs: 10_000,
      medianMs: 15_000,
      bestMs: 10_000,
      uniqueAlgorithms: 1,
    });
    expect(summary.hintRate).toBeCloseTo(1 / 3);
  });

  it("builds per-algorithm performance rows", () => {
    const algorithms = [algorithm("alg-1"), algorithm("alg-2")];
    const rows = buildAlgorithmPerformanceRows(
      algorithms,
      [
        attempt({ id: 1, totalTimeMs: 10_000 }),
        attempt({ id: 2, totalTimeMs: 20_000, hintUsed: true }),
        attempt({
          id: 3,
          algorithmId: "alg-2",
          totalTimeMs: 30_000,
          hintUsed: true,
        }),
      ],
      "30d",
      now,
    );

    expect(rows[0]).toMatchObject({
      attempts: 2,
      cleanAttempts: 1,
      hintedAttempts: 1,
      cleanAverageMs: 10_000,
      bestMs: 10_000,
      lastMs: 10_000,
      stopped: false,
    });
    expect(rows[0].hintRate).toBe(0.5);
    expect(rows[1]).toMatchObject({
      attempts: 1,
      cleanAttempts: 0,
      hintedAttempts: 1,
      stopped: true,
    });
  });

  it("builds activity, attempt rows, and method counts including orphans", () => {
    const algorithms = [algorithm("alg-1")];
    const attempts = [
      attempt({ id: 1, totalTimeMs: 10_000 }),
      attempt({ id: 2, algorithmId: "missing", totalTimeMs: 20_000 }),
      attempt({ id: 3, timestamp: now - 40 * DAY_MS }),
    ];

    const activity = buildAlgorithmActivity(attempts, "30d", now);
    expect(activity.points.reduce((sum, point) => sum + point.attempts, 0)).toBe(
      2,
    );

    const rows = buildAlgorithmAttemptRows(
      attempts,
      algorithms,
    );
    expect(rows).toHaveLength(3);
    expect(rows.at(-1)?.id).toBe(3);
    expect(rows.find((row) => row.id === 2)).toMatchObject({
      algorithm: null,
      algorithmTarget: "missing",
      method: null,
    });

    const methods = buildAlgorithmMethodCounts(attempts, algorithms);
    expect(methods.map((row) => row.method).sort()).toEqual([
      "3style",
      "unlinked",
    ]);
  });

  it("builds coverage groups with expected targets and uncovered pairs", () => {
    const algorithms = [
      algorithm("edge-ab", {
        target: "AB",
        status: "mastered",
        verificationStatus: "valid",
        verifiedAlgorithm: "[R U R', D]",
      }),
      algorithm("edge-ba", {
        target: "BA",
        status: "learning",
        verificationStatus: "invalid",
        verifiedAlgorithm: "[R U R', D]",
      }),
      algorithm("corner-bc", {
        pieceType: "corner",
        buffer: "A",
        target: "BC",
        status: "new",
        verificationStatus: "unverified",
      }),
      algorithm("op-a", {
        method: "op",
        pieceType: "edge",
        buffer: "C",
        target: "A",
        status: "new",
      }),
    ];
    const edgeLetters = getPossiblePairLetters("edge", "C");
    const edgeExpected = expectedTargetsForGroup("3style", "edge", "C").length;
    const cornerExpected = expectedTargetsForGroup(
      "3style",
      "corner",
      "A",
    ).length;
    const groups = buildAlgorithmCoverageMatrix(algorithms, {
      primaryMethod: "3style",
      cornerBuffer: "A",
      edgeBuffer: "C",
    });

    const edge3style = groups.find((group) => group.key === "3style:edge:C");
    expect(edge3style).toBeDefined();
    expect(edge3style?.expectedCount).toBe(edgeExpected);
    expect(edge3style?.presentCount).toBe(2);
    expect(edge3style?.coveredCount).toBe(2);
    expect(edge3style?.coverageRate).toBeCloseTo(2 / edgeExpected);
    expect(edge3style?.learnedCount).toBe(2);
    expect(edge3style?.masteredCount).toBe(1);
    expect(edge3style?.verifiedValidCount).toBe(1);
    expect(edge3style?.verifiedInvalidCount).toBe(1);
    expect(edge3style?.uncoveredTargets).not.toContain("AB");
    expect(edge3style?.uncoveredTargets).not.toContain("BA");
    expect(edge3style?.expectedTargets).not.toContain("CI");
    expect(edge3style?.uncoveredTargets).toHaveLength(edgeExpected - 2);

    const corner3style = groups.find(
      (group) => group.key === "3style:corner:A",
    );
    expect(corner3style?.presentCount).toBe(1);
    expect(corner3style?.coveredCount).toBe(1);
    expect(corner3style?.verifiedUnverifiedCount).toBe(1);
    expect(corner3style?.expectedCount).toBe(cornerExpected);
    expect(corner3style?.expectedTargets).not.toContain("CJ");
    expect(corner3style?.uncoveredTargets).not.toContain("BC");

    const cornerConfiguredOnly = buildAlgorithmCoverageMatrix([], {
      primaryMethod: "3style",
      cornerBuffer: "A",
      edgeBuffer: "C",
    });
    expect(cornerConfiguredOnly).toHaveLength(2);
    expect(
      cornerConfiguredOnly.every(
        (group) =>
          group.presentCount === 0 &&
          group.expectedCount > 0 &&
          group.uncoveredTargets.length === group.expectedCount &&
          group.coverageRate === 0,
      ),
    ).toBe(true);

    const opEdge = groups.find((group) => group.key === "op:edge:C");
    expect(opEdge?.expectedCount).toBe(edgeLetters.length);
    expect(opEdge?.coveredCount).toBe(1);
    expect(opEdge?.verifiedUnsupportedCount).toBe(1);
    expect(opEdge?.uncoveredTargets).not.toContain("A");
  });

  it("ignores non-algorithm solves in V2 summaries", () => {
    const attempts = [
      attempt({ id: 1, totalTimeMs: 10_000 }),
      attempt({ id: 2, totalTimeMs: 20_000 }),
      attempt({
        id: 3,
        trainerType: "timer",
        algorithmId: undefined,
        totalTimeMs: 5_000,
      }),
    ];

    expect(summarizeAlgorithmAttemptsV2(attempts)).toMatchObject({
      total: 2,
      medianMs: 15_000,
      bestMs: 10_000,
    });
  });

  it("keeps legacy attempts without outcome capture-dependent", () => {
    const legacy = [
      attempt({ id: 1, totalTimeMs: 10_000 }),
      attempt({ id: 2, totalTimeMs: 12_000 }),
      attempt({ id: 3, totalTimeMs: 20_000, hintUsed: true }),
    ];
    const summary = summarizeAlgorithmAttemptsV2(legacy);

    expect(summary).toMatchObject({
      total: 3,
      unassistedCount: 2,
      hintedCount: 1,
      capturedOutcomeCount: 0,
      passCount: 0,
      failCount: 0,
      revealedCount: 0,
      trueRetention: null,
      medianMs: 12_000,
      bestMs: 10_000,
      unassistedMedianMs: 11_000,
      hintedMedianMs: 20_000,
      unassistedP90Ms: null,
    });
    expect(summary.hintRate).toBeCloseTo(1 / 3);
    expect(summary.cv).not.toBeNull();

    const withOutcomes = [
      attempt({ id: 1, totalTimeMs: 10_000, outcome: "success" }),
      attempt({ id: 2, totalTimeMs: 9_000, outcome: "fail" }),
      attempt({ id: 3, totalTimeMs: 11_000, outcome: "revealed" }),
      attempt({
        id: 4,
        totalTimeMs: 12_000,
        hintUsed: true,
        outcome: "success",
      }),
    ];
    const outcomeSummary = summarizeAlgorithmAttemptsV2(withOutcomes);
    expect(outcomeSummary).toMatchObject({
      total: 4,
      unassistedCount: 1,
      hintedCount: 2,
      capturedOutcomeCount: 4,
      passCount: 2,
      failCount: 1,
      revealedCount: 1,
      unassistedMedianMs: 10_000,
      hintedMedianMs: 11_500,
    });
    expect(outcomeSummary.trueRetention).toBe(0.5);
  });

  it("filters verified-only attempts to valid and unsupported methods", () => {
    const algorithms = [
      algorithm("valid-alg", {
        verificationStatus: "valid",
        verifiedAlgorithm: "[R U R', D]",
      }),
      algorithm("unverified-alg"),
      algorithm("invalid-alg", {
        verificationStatus: "invalid",
        verifiedAlgorithm: "[R U R', D]",
      }),
      algorithm("op-alg", {
        method: "op",
        verificationStatus: "valid",
        verifiedAlgorithm: "[R U R', D]",
      }),
    ];
    const attempts = [
      attempt({ id: 1, algorithmId: "valid-alg", totalTimeMs: 10_000 }),
      attempt({ id: 2, algorithmId: "unverified-alg", totalTimeMs: 11_000 }),
      attempt({ id: 3, algorithmId: "invalid-alg", totalTimeMs: 12_000 }),
      attempt({ id: 4, algorithmId: "op-alg", totalTimeMs: 13_000 }),
      attempt({ id: 5, algorithmId: "missing-alg", totalTimeMs: 14_000 }),
    ];

    expect(
      summarizeAlgorithmAttemptsV2(attempts, {
        verifiedOnly: true,
        algorithms,
      }),
    ).toMatchObject({ total: 2, medianMs: 11_500 });
    expect(
      summarizeAlgorithmAttemptsV2(attempts, {
        verifiedOnly: false,
        algorithms,
      }),
    ).toMatchObject({ total: 5 });
  });

  it("computes V2 performance metrics, PB stagnation, and weak spot scores", () => {
    const algorithms = [
      algorithm("linear", {
        algorithm: "R U R' U'",
        verificationStatus: "valid",
        verifiedAlgorithm: "R U R' U'",
      }),
      algorithm("stalled", {
        nextReviewAt: now + DAY_MS,
      }),
      algorithm("due", {
        nextReviewAt: now - 2 * DAY_MS,
        verificationStatus: "valid",
        verifiedAlgorithm: "[R U R', D]",
      }),
      algorithm("captured", {
        verificationStatus: "valid",
        verifiedAlgorithm: "[R U R', D]",
      }),
      algorithm("legacy", {
        verificationStatus: "valid",
        verifiedAlgorithm: "[R U R', D]",
      }),
    ];

    const linearAttempts = Array.from({ length: 20 }, (_, index) =>
      attempt({
        id: index + 1,
        algorithmId: "linear",
        timestamp: now - (20 - index) * DAY_MS,
        totalTimeMs: 23_000 - index * 1_000,
        outcome: "success",
      }),
    );
    const stalledTimes = [
      8_000, 8_100, 8_200, 9_000, 10_000, 11_000, 12_000, 13_000,
    ];
    const stalledAttempts = stalledTimes.map((time, index) =>
      attempt({
        id: 100 + index,
        algorithmId: "stalled",
        timestamp: now - (8 - index) * DAY_MS,
        totalTimeMs: time,
      }),
    );
    const capturedAttempts = [
      attempt({ id: 200, algorithmId: "captured", outcome: "success" }),
      attempt({ id: 201, algorithmId: "captured", outcome: "success" }),
      attempt({ id: 202, algorithmId: "captured", outcome: "success" }),
      attempt({ id: 203, algorithmId: "captured", outcome: "fail" }),
      attempt({ id: 204, algorithmId: "captured", outcome: "revealed" }),
    ];
    const legacyAttempts = [
      attempt({ id: 300, algorithmId: "legacy" }),
      attempt({ id: 301, algorithmId: "legacy" }),
      attempt({ id: 302, algorithmId: "legacy" }),
    ];
    const dueAttempts = [
      attempt({ id: 400, algorithmId: "due", outcome: "success" }),
    ];

    const rows = buildAlgorithmPerformanceRowsV2(
      algorithms,
      [
        ...linearAttempts,
        ...stalledAttempts,
        ...capturedAttempts,
        ...legacyAttempts,
        ...dueAttempts,
      ],
      now,
    );

    const linear = rows.find((row) => row.algorithm.id === "linear");
    expect(linear).toMatchObject({
      attempts: 20,
      unassistedAttempts: 20,
      hintedAttempts: 0,
      moveCount: 4,
      medianMs: 13_500,
      unassistedMedianMs: 13_500,
      p90Ms: 21_100,
      attemptsSincePb: 0,
      stalled: false,
      capturedOutcomeCount: 20,
      capturedPassRate: 1,
    });
    expect(linear?.timePerMoveMs).toBeCloseTo(13_500 / 4);
    expect(linear?.cv).not.toBeNull();
    expect(linear?.trendSlopeMsPerAttempt).toBeLessThan(0);
    expect(linear?.weakSpotScore).not.toBeNull();

    const stalled = rows.find((row) => row.algorithm.id === "stalled");
    expect(stalled).toMatchObject({
      attempts: 8,
      attemptsSincePb: 7,
      stalled: true,
    });
    expect(stalled?.trendSlopeMsPerAttempt).toBeGreaterThan(0);

    const captured = rows.find((row) => row.algorithm.id === "captured");
    expect(captured).toMatchObject({
      capturedOutcomeCount: 5,
      capturedPassRate: 0.6,
    });

    const legacy = rows.find((row) => row.algorithm.id === "legacy");
    expect(legacy).toMatchObject({
      capturedOutcomeCount: 0,
      capturedPassRate: null,
      stalled: false,
    });
    expect(legacy?.weakSpotScore).not.toBeNull();

    const due = rows.find((row) => row.algorithm.id === "due");
    expect(due?.dueNow).toBe(true);
    expect(due?.overdueDays).toBeCloseTo(2);
    expect(due?.weakSpotScore).toBeNull();
  });

  it("recommends due, stalled, weak, and unverified algorithms", () => {
    const algorithms = [
      algorithm("due", {
        target: "AB",
        nextReviewAt: now - DAY_MS,
        verificationStatus: "valid",
        verifiedAlgorithm: "[R U R', D]",
      }),
      algorithm("stalled", {
        target: "AC",
        nextReviewAt: now + DAY_MS,
        verificationStatus: "valid",
        verifiedAlgorithm: "[R U R', D]",
      }),
      algorithm("weak", {
        target: "AD",
        nextReviewAt: now + DAY_MS,
        verificationStatus: "valid",
        verifiedAlgorithm: "[R U R', D]",
      }),
      algorithm("unverified", {
        target: "AE",
        nextReviewAt: now + DAY_MS,
        algorithm: "[R U R', D]",
      }),
      algorithm("invalid", {
        target: "AF",
        nextReviewAt: now + DAY_MS,
        verificationStatus: "invalid",
        verifiedAlgorithm: "[R U R', D]",
      }),
    ];
    const stalledTimes = [
      8_000, 8_100, 8_200, 9_000, 10_000, 11_000, 12_000, 13_000,
    ];
    const attempts = [
      attempt({ id: 1, algorithmId: "due", outcome: "success" }),
      ...stalledTimes.map((time, index) =>
        attempt({
          id: 10 + index,
          algorithmId: "stalled",
          timestamp: now - (8 - index) * DAY_MS,
          totalTimeMs: time,
          outcome: "success",
        }),
      ),
      ...[20_000, 21_000, 22_000].map((time, index) =>
        attempt({
          id: 30 + index,
          algorithmId: "weak",
          timestamp: now - (3 - index) * DAY_MS,
          totalTimeMs: time,
          hintUsed: true,
          outcome: "success",
        }),
      ),
      attempt({ id: 40, algorithmId: "unverified", outcome: "success" }),
      attempt({ id: 41, algorithmId: "invalid", outcome: "success" }),
    ];

    const rows = buildAlgorithmPerformanceRowsV2(algorithms, attempts, now);
    const recommendations = buildAlgorithmDrillRecommendations(rows, now);
    expect(recommendations.map((item) => item.reason)).toEqual([
      "due",
      "stalled",
      "weak",
      "unverified-valid",
    ]);
    expect(recommendations.map((item) => item.algorithm.id)).toEqual([
      "due",
      "stalled",
      "weak",
      "unverified",
    ]);
    expect(
      recommendations.every(
        (item) =>
          item.route ===
          `/algorithms/train?alg=${encodeURIComponent(item.algorithm.id)}`,
      ),
    ).toBe(true);
    expect(buildAlgorithmDrillRecommendations(rows, now, 2)).toHaveLength(2);
  });

  it("builds time distribution and method/buffer comparisons", () => {
    const algorithms = [
      algorithm("edge-1", {
        method: "3style",
        pieceType: "edge",
        buffer: "C",
      }),
      algorithm("corner-1", {
        method: "3style",
        pieceType: "corner",
        buffer: "A",
      }),
      algorithm("op-1", {
        method: "op",
        pieceType: "edge",
        buffer: "C",
      }),
    ];
    const attempts = [
      attempt({ id: 1, algorithmId: "edge-1", totalTimeMs: 10_000, outcome: "success" }),
      attempt({ id: 2, algorithmId: "edge-1", totalTimeMs: 20_000, hintUsed: true }),
      attempt({ id: 3, algorithmId: "corner-1", totalTimeMs: 30_000, outcome: "fail" }),
      attempt({ id: 4, algorithmId: "op-1", totalTimeMs: 40_000, outcome: "success" }),
      attempt({ id: 5, algorithmId: "missing", totalTimeMs: 50_000, outcome: "success" }),
      attempt({
        id: 6,
        trainerType: "timer",
        algorithmId: undefined,
        totalTimeMs: 60_000,
      }),
    ];

    const distribution = buildAlgorithmDistribution(attempts, 2);
    expect(distribution).toHaveLength(2);
    expect(distribution.map((bin) => bin.count)).toEqual([2, 3]);
    expect(distribution[0].lowerMs).toBe(10_000);
    expect(distribution[1].upperMs).toBe(50_000);
    expect(buildAlgorithmDistribution([])).toEqual([]);
    expect(
      buildAlgorithmDistribution([
        attempt({ id: 1, totalTimeMs: 5_000 }),
        attempt({ id: 2, totalTimeMs: 5_000 }),
      ]),
    ).toEqual([
      { index: 0, lowerMs: 5_000, upperMs: 5_000, count: 2 },
    ]);

    const comparison = compareAlgorithmMethodsAndBuffers(algorithms, attempts);
    expect(comparison.map((row) => row.key).sort()).toEqual([
      "3style:corner:A",
      "3style:edge:C",
      "op:edge:C",
      "unlinked",
    ]);
    const edgeGroup = comparison.find((row) => row.key === "3style:edge:C");
    expect(edgeGroup).toMatchObject({
      method: "3style",
      methodLabel: METHOD_LABELS["3style"],
      pieceType: "edge",
      buffer: "C",
      attempts: 2,
      unassistedAttempts: 1,
      hintedAttempts: 1,
      hintRate: 0.5,
      medianMs: 15_000,
    });
    expect(comparison.find((row) => row.key === "unlinked")).toMatchObject({
      methodLabel: "Deleted algorithms",
      attempts: 1,
    });
  });

  it("buckets algorithm retention by interval with sample-size guards", () => {
    const capturedNew = Array.from({ length: 30 }, (_, index) =>
      attempt({
        id: index + 1,
        outcome:
          index < 27 ? "success" : index < 29 ? "fail" : "revealed",
        intervalBefore: 0,
      }),
    );
    const capturedMature = Array.from({ length: 3 }, (_, index) =>
      attempt({
        id: 100 + index,
        outcome: index === 0 ? "fail" : "success",
        intervalBefore: 25,
      }),
    );
    const uncaptured = [
      attempt({ id: 200, outcome: "success" }),
      attempt({ id: 201, intervalBefore: 2 }),
      attempt({ id: 202 }),
    ];

    const retention = buildAlgorithmRetentionByInterval([
      ...capturedNew,
      ...capturedMature,
      ...uncaptured,
    ]);
    expect(retention).toMatchObject({
      totalCount: 36,
      capturedCount: 33,
    });
    const newBucket = retention.buckets.find((bucket) => bucket.key === "new");
    expect(newBucket).toMatchObject({
      label: "New (0d)",
      attempts: 30,
      passCount: 27,
      failCount: 2,
      revealedCount: 1,
      sufficient: true,
      required: 30,
    });
    expect(newBucket?.passRate).toBeCloseTo(27 / 30);

    const matureBucket = retention.buckets.find(
      (bucket) => bucket.key === "21d+",
    );
    expect(matureBucket).toMatchObject({
      attempts: 3,
      passCount: 2,
      failCount: 1,
      sufficient: false,
      passRate: null,
    });
    expect(
      retention.buckets
        .filter((bucket) => bucket.key !== "new" && bucket.key !== "21d+")
        .every((bucket) => bucket.attempts === 0 && bucket.passRate === null),
    ).toBe(true);
  });

  it("labels verification states and attempt outcomes without legacy wording", () => {
    expect(getAlgorithmVerificationLabel("valid")).toBe("Verified");
    expect(getAlgorithmVerificationLabel("invalid")).toBe("Invalid");
    expect(getAlgorithmVerificationLabel("unverified")).toBe("Unverified");
    expect(getAlgorithmVerificationLabel("unsupported")).toBe("Unsupported");

    expect(getAlgorithmAttemptOutcomeLabel({ outcome: "success" })).toBe(
      "Success",
    );
    expect(getAlgorithmAttemptOutcomeLabel({ outcome: "fail" })).toBe("Fail");
    expect(getAlgorithmAttemptOutcomeLabel({ outcome: "revealed" })).toBe(
      "Revealed",
    );
    expect(getAlgorithmAttemptOutcomeLabel({ hintUsed: true })).toBe("Revealed");
    expect(getAlgorithmAttemptOutcomeLabel({ hintUsed: false })).toBe(
      "Unassisted (legacy)",
    );
    expect(getAlgorithmAttemptOutcomeLabel({})).toBe("Unassisted (legacy)");
  });

  it("measures lapses, recovery, and guarded rates from captured outcomes", () => {
    const base = now - 10 * DAY_MS;
    const attempts = [
      attempt({
        id: 1,
        algorithmId: "alg-a",
        timestamp: base + 1000,
        intervalBefore: 2,
        outcome: "fail",
      }),
      attempt({
        id: 2,
        algorithmId: "alg-a",
        timestamp: base + 2000,
        intervalBefore: 5,
        outcome: "success",
      }),
      attempt({
        id: 3,
        algorithmId: "alg-a",
        timestamp: base + 3000,
        intervalBefore: 0,
        outcome: "revealed",
      }),
      attempt({
        id: 4,
        algorithmId: "alg-a",
        timestamp: base + 4000,
        intervalBefore: 3,
        outcome: "success",
      }),
      attempt({
        id: 5,
        algorithmId: "alg-b",
        timestamp: base + 1000,
        intervalBefore: 1,
        outcome: "revealed",
      }),
      attempt({
        id: 6,
        algorithmId: "alg-b",
        timestamp: base + 2000,
        intervalBefore: 2,
        outcome: "fail",
      }),
      attempt({
        id: 7,
        algorithmId: "alg-b",
        timestamp: base + 3000,
        intervalBefore: 4,
        outcome: "fail",
      }),
      attempt({
        id: 8,
        algorithmId: "alg-b",
        timestamp: base + 4000,
        outcome: "success",
      }),
      attempt({ id: 9, algorithmId: "alg-c", timestamp: base + 5000 }),
      attempt({
        id: 10,
        trainerType: "timer",
        algorithmId: undefined,
        timestamp: base + 6000,
      }),
    ];

    const lapses = analyzeAlgorithmLapsesAndAdherence(attempts);
    expect(lapses).toMatchObject({
      totalCount: 9,
      outcomeCapturedCount: 8,
      intervalCapturedCount: 7,
      lapseOpportunities: 6,
      lapses: 4,
      recoveryOpportunities: 5,
      recoveries: 3,
    });
    expect(lapses.lapseRate).toBeCloseTo(4 / 6);
    expect(lapses.recoveryRate).toBeCloseTo(3 / 5);

    expect(
      analyzeAlgorithmLapsesAndAdherence([
        attempt({ id: 20, timestamp: base }),
        attempt({ id: 21, timestamp: base + 1000 }),
      ]),
    ).toEqual({
      totalCount: 2,
      outcomeCapturedCount: 0,
      intervalCapturedCount: 0,
      lapseOpportunities: 0,
      lapses: 0,
      lapseRate: null,
      recoveryOpportunities: 0,
      recoveries: 0,
      recoveryRate: null,
    });
  });

  it("builds algorithm log rows with snapshots, current, deleted, sessions, and duration guards", () => {
    const base = now - DAY_MS;
    const algorithms = [
      algorithm("current", {
        target: "AB",
        algorithm: "R U R'",
        verificationStatus: "valid",
        verifiedAlgorithm: "R U R'",
      }),
      algorithm("snapshotted", {
        target: "AC",
        algorithm: "CURRENT TEXT",
        verificationStatus: "invalid",
        verifiedAlgorithm: "CURRENT TEXT",
      }),
    ];
    const sessions = [
      {
        id: "session-1",
        name: "Morning drills",
        trainerType: "algorithm" as const,
        createdAt: base,
        lastUsedAt: now,
      },
    ];
    const attempts = [
      attempt({
        id: 1,
        algorithmId: "snapshotted",
        algorithmSnapshot: "R U",
        timestamp: base + 1000,
        totalTimeMs: 4000,
        hintUsed: true,
        outcome: "revealed",
        intervalBefore: 2,
        sessionId: "session-1",
      }),
      attempt({
        id: 2,
        algorithmId: "current",
        timestamp: base + 2000,
        totalTimeMs: 5000,
        outcome: "success",
        sessionId: "session-1",
      }),
      attempt({
        id: 3,
        algorithmId: "current",
        timestamp: base + 3000,
        totalTimeMs: 6000,
        sessionId: "session-1",
      }),
      attempt({
        id: 4,
        algorithmId: "missing-id",
        timestamp: base + 4000,
        totalTimeMs: 7000,
        sessionId: "unknown-session",
      }),
      attempt({
        id: 5,
        algorithmId: "current",
        timestamp: base + 5000,
        totalTimeMs: 0,
        hintUsed: true,
        sessionId: "session-1",
      }),
      attempt({
        id: 6,
        algorithmId: "current",
        timestamp: base + 6000,
        totalTimeMs: 8000,
        penalty: "DNF",
        outcome: "fail",
        sessionId: "session-1",
      }),
      attempt({
        id: 7,
        trainerType: "timer",
        algorithmId: undefined,
        timestamp: base + 7000,
      }),
    ];

    const rows = buildAlgorithmLogRows(attempts, algorithms, sessions);
    expect(rows.map((row) => row.id)).toEqual([6, 5, 4, 3, 2, 1]);

    expect(rows.find((row) => row.id === 1)).toMatchObject({
      target: "AC",
      algorithmText: "R U",
      algorithmSnapshot: "R U",
      algorithmSource: "snapshot",
      verification: "invalid",
      verificationLabel: "Invalid",
      outcome: "revealed",
      outcomeLabel: "Revealed",
      hintUsed: true,
      durationMs: 4000,
      intervalBefore: 2,
      sessionName: "Morning drills",
    });
    expect(rows.find((row) => row.id === 2)).toMatchObject({
      target: "AB",
      algorithmText: "R U R'",
      algorithmSource: "current",
      verification: "valid",
      verificationLabel: "Verified",
      outcomeLabel: "Success",
      durationMs: 5000,
      sessionName: "Morning drills",
    });
    expect(rows.find((row) => row.id === 3)).toMatchObject({
      outcome: null,
      outcomeLabel: "Unassisted (legacy)",
      durationMs: 6000,
    });
    expect(rows.find((row) => row.id === 4)).toMatchObject({
      algorithm: null,
      algorithmId: "missing-id",
      target: "missing-id",
      algorithmText: "Deleted",
      algorithmSource: "deleted",
      verification: null,
      verificationLabel: "Deleted",
      outcomeLabel: "Unassisted (legacy)",
      sessionName: "unknown-session",
    });
    expect(rows.find((row) => row.id === 5)).toMatchObject({
      hintUsed: true,
      outcomeLabel: "Revealed",
      durationMs: null,
    });
    expect(rows.find((row) => row.id === 6)).toMatchObject({
      dnf: true,
      penalty: "DNF",
      outcomeLabel: "Fail",
      durationMs: Number.POSITIVE_INFINITY,
    });
  });
});
