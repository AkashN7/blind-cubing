import { describe, expect, it } from "vitest";
import type { ScrambleAttempt, Solve } from "@/db/database";
import {
  SCRAMBLE_ERROR_TYPES,
  summarizeScrambleAttempts,
} from "./scramble-analytics";

function attempt(
  overrides: Partial<ScrambleAttempt> = {},
): ScrambleAttempt {
  return {
    timestamp: 1_000,
    scramble: "R U",
    method: "3style",
    buffers: { corner: "C", edge: "C", parityEdgeSwap: "B" },
    edgesInput: "JV",
    cornersInput: "BA",
    flipsInput: "",
    twistsInput: "",
    result: {
      edges: true,
      corners: true,
      flips: true,
      twists: true,
      parity: true,
    },
    valid: true,
    errorTypes: [],
    elapsedMs: 10_000,
    solutionShown: false,
    ...overrides,
  };
}

function solve(
  timestamp: number,
  penalty: Solve["penalty"],
): Solve {
  return {
    sessionId: "timer-session",
    trainerType: "timer",
    timestamp,
    totalTimeMs: 20_000,
    penalty,
  };
}

function localDay(day: number): number {
  return new Date(2026, 9, 10 + day, 12, 0).getTime();
}

describe("summarizeScrambleAttempts", () => {
  it("returns safe null defaults for an empty sample", () => {
    const summary = summarizeScrambleAttempts([]);

    expect(summary.total).toBe(0);
    expect(summary.validCount).toBe(0);
    expect(summary.validAccuracy).toBeNull();
    expect(summary.solutionShownCount).toBe(0);
    expect(summary.solutionShownRate).toBeNull();
    expect(summary.capturedElapsedCount).toBe(0);
    expect(summary.medianElapsedMs).toBeNull();
    expect(summary.p90ElapsedMs).toBeNull();
    expect(summary.sectionAccuracy).toEqual({
      edges: { correct: 0, total: 0, accuracy: null },
      corners: { correct: 0, total: 0, accuracy: null },
      flips: { correct: 0, total: 0, accuracy: null },
      twists: { correct: 0, total: 0, accuracy: null },
      parity: { correct: 0, total: 0, accuracy: null },
    });
    expect(
      Object.values(summary.errorTaxonomyCounts).every(
        (count) => count === 0,
      ),
    ).toBe(true);
    expect(
      Object.values(summary.errorTaxonomyRates).every(
        (rate) => rate === null,
      ),
    ).toBe(true);
    expect(summary.methodAndBufferBreakdown).toEqual([]);
    expect(summary.timerDnfCorrelation).toEqual({
      sampleDays: 0,
      scrambleValidRate: null,
      timerDnfRate: null,
      correlation: null,
    });
  });

  it("summarizes validity, section accuracy, and the error taxonomy", () => {
    const attempts = [
      attempt({
        timestamp: nowBase(3),
        elapsedMs: 10_000,
        solutionShown: false,
        valid: true,
      }),
      attempt({
        timestamp: nowBase(2),
        elapsedMs: 20_000,
        solutionShown: true,
        valid: false,
        errorTypes: ["wrong_target", "missed_flip"],
        result: {
          edges: false,
          corners: true,
          flips: false,
          twists: true,
          parity: true,
        },
      }),
      attempt({
        timestamp: nowBase(1),
        elapsedMs: 30_000,
        solutionShown: true,
        valid: false,
        errorTypes: ["wrong_target", "parity"],
        result: {
          edges: false,
          corners: false,
          flips: true,
          twists: true,
          parity: false,
        },
      }),
      attempt({
        timestamp: nowBase(0),
        elapsedMs: undefined,
        solutionShown: false,
        valid: true,
      }),
    ];

    const summary = summarizeScrambleAttempts(attempts);

    expect(summary.total).toBe(4);
    expect(summary.validCount).toBe(2);
    expect(summary.validAccuracy).toBe(0.5);
    expect(summary.solutionShownCount).toBe(2);
    expect(summary.solutionShownRate).toBe(0.5);
    expect(summary.capturedElapsedCount).toBe(3);
    expect(summary.medianElapsedMs).toBe(20_000);
    expect(summary.p90ElapsedMs).toBeNull();
    expect(summary.sectionAccuracy).toEqual({
      edges: { correct: 2, total: 4, accuracy: 0.5 },
      corners: { correct: 3, total: 4, accuracy: 0.75 },
      flips: { correct: 3, total: 4, accuracy: 0.75 },
      twists: { correct: 4, total: 4, accuracy: 1 },
      parity: { correct: 3, total: 4, accuracy: 0.75 },
    });
    expect(summary.errorTaxonomyCounts).toEqual({
      wrong_target: 2,
      missed_flip: 1,
      extra_flip: 0,
      twist_direction: 0,
      missed_twist: 0,
      extra_twist: 0,
      parity: 1,
      invalid_cycle: 0,
      invalid_input: 0,
    });
    expect(summary.errorTaxonomyRates).toEqual({
      wrong_target: 0.5,
      missed_flip: 0.25,
      extra_flip: 0,
      twist_direction: 0,
      missed_twist: 0,
      extra_twist: 0,
      parity: 0.25,
      invalid_cycle: 0,
      invalid_input: 0,
    });
    expect(
      SCRAMBLE_ERROR_TYPES.every((type) =>
        Number.isFinite(summary.errorTaxonomyCounts[type]),
      ),
    ).toBe(true);
  });

  it("reports p90 elapsed once at least 20 latencies are captured", () => {
    const attempts = Array.from({ length: 20 }, (_, index) =>
      attempt({
        elapsedMs: (index + 1) * 1000,
      }),
    );

    const summary = summarizeScrambleAttempts(attempts);

    expect(summary.capturedElapsedCount).toBe(20);
    expect(summary.medianElapsedMs).toBe(10_500);
    expect(summary.p90ElapsedMs).toBeCloseTo(18_100, 6);
  });

  it("groups method and buffer breakdown rows by attempts", () => {
    const attempts: ScrambleAttempt[] = [];
    for (let index = 0; index < 20; index += 1) {
      attempts.push(
        attempt({
          method: "op",
          buffers: { corner: "A", edge: "A", parityEdgeSwap: "B" },
          elapsedMs: (index + 1) * 1000,
          valid: index < 15,
        }),
      );
    }
    attempts.push(
      attempt({
        method: "3style",
        buffers: { corner: "C", edge: "C", parityEdgeSwap: "B" },
        elapsedMs: 10_000,
        valid: true,
        solutionShown: false,
      }),
      attempt({
        method: "3style",
        buffers: { corner: "C", edge: "C", parityEdgeSwap: "B" },
        elapsedMs: 30_000,
        valid: false,
        solutionShown: true,
        errorTypes: ["wrong_target"],
      }),
      attempt({
        method: "m2",
        buffers: { corner: "A", edge: "U", parityEdgeSwap: "D" },
        elapsedMs: 5000,
        valid: true,
        solutionShown: false,
      }),
    );

    const rows = summarizeScrambleAttempts(attempts).methodAndBufferBreakdown;

    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      method: "op",
      cornerBuffer: "A",
      edgeBuffer: "A",
      parityEdgeSwap: "B",
      attempts: 20,
      validCount: 15,
      validAccuracy: 0.75,
      solutionShownRate: 0,
      medianElapsedMs: 10_500,
    });
    expect(rows[0].p90ElapsedMs).toBeCloseTo(18_100, 6);
    expect(rows[1]).toMatchObject({
      method: "3style",
      cornerBuffer: "C",
      edgeBuffer: "C",
      parityEdgeSwap: "B",
      attempts: 2,
      validCount: 1,
      validAccuracy: 0.5,
      solutionShownRate: 0.5,
      medianElapsedMs: 20_000,
      p90ElapsedMs: null,
    });
    expect(rows[2]).toMatchObject({
      method: "m2",
      cornerBuffer: "A",
      edgeBuffer: "U",
      parityEdgeSwap: "D",
      attempts: 1,
      validAccuracy: 1,
      solutionShownRate: 0,
      medianElapsedMs: 5000,
      p90ElapsedMs: null,
    });
  });

  it("summarizes correlation with daily timer DNF rate", () => {
    // Day 0: 1/1 valid; day 1: 1/2 valid; day 2: 0/1 valid.
    const attempts = [
      attempt({ timestamp: localDay(0), valid: true }),
      attempt({ timestamp: localDay(1), valid: true }),
      attempt({ timestamp: localDay(1), valid: false }),
      attempt({ timestamp: localDay(2), valid: false }),
    ];
    const timerSolves = [
      solve(localDay(0), "none"),
      solve(localDay(0), "none"),
      solve(localDay(1), "none"),
      solve(localDay(1), "DNF"),
      solve(localDay(2), "DNF"),
      solve(localDay(2), "DNF"),
    ];

    const correlation = summarizeScrambleAttempts(
      attempts,
      timerSolves,
    ).timerDnfCorrelation;

    expect(correlation.sampleDays).toBe(3);
    expect(correlation.scrambleValidRate).toBeCloseTo(0.5, 6);
    expect(correlation.timerDnfRate).toBeCloseTo(0.5, 6);
    expect(correlation.correlation).toBeCloseTo(-1, 6);
  });

  it("requires at least three shared days for correlation", () => {
    const attempts = [
      attempt({ timestamp: localDay(0), valid: true }),
      attempt({ timestamp: localDay(1), valid: false }),
    ];
    const timerSolves = [
      solve(localDay(0), "none"),
      solve(localDay(1), "DNF"),
    ];

    const correlation = summarizeScrambleAttempts(
      attempts,
      timerSolves,
    ).timerDnfCorrelation;

    expect(correlation.sampleDays).toBe(2);
    expect(correlation.correlation).toBeNull();
  });
});

function nowBase(offsetDays: number): number {
  return new Date(2026, 9, 20 + offsetDays, 12, 0).getTime();
}
