import { describe, expect, it } from "vitest";
import type { Algorithm, Solve } from "@/db/database";
import {
  buildAlgorithmActivity,
  buildAlgorithmAttemptRows,
  buildAlgorithmMethodCounts,
  buildAlgorithmPerformanceRows,
  buildAlgorithmStatusBreakdown,
  buildAlgorithmVerificationBreakdown,
  summarizeAlgorithmAttempts,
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
});
