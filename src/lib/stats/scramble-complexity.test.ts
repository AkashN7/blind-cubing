import { describe, expect, it } from "vitest";
import type { ScrambleAttempt, Solve } from "@/db/database";
import {
  analyzeScrambleComplexity,
  analyzeSolvesComplexityBatch,
  summarizeScrambleAdjustedSolves,
  summarizeScrambleTrainerCorrelation,
  type ScrambleAdjustedSeriesPoint,
  type ScrambleComplexityMetrics,
} from "./scramble-complexity";

const now = new Date(2026, 9, 26, 12, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;
const PURE_CORNER_TWIST =
  "R' U (R2' U' R2 U') R' U (R U R' U') (R2 U' R2 U)";
const PURE_EDGE_FLIP = "M' U M' U M' U2 M U M U M U2";

function solve(
  id: number | undefined,
  scramble: string | undefined,
  overrides: Partial<Solve> = {},
): Solve {
  return {
    id,
    sessionId: "session-1",
    trainerType: "timer",
    timestamp: now,
    totalTimeMs: 20_000,
    scramble,
    penalty: "none",
    ...overrides,
  };
}

function metrics(
  overrides: Partial<ScrambleComplexityMetrics> = {},
): ScrambleComplexityMetrics {
  return {
    totalTargets: 12,
    edgeTargets: 6,
    cornerTargets: 6,
    edgeCycles: 1,
    cornerCycles: 1,
    edgeBreakIns: 0,
    cornerBreakIns: 1,
    edgeFlips: 0,
    cornerTwists: 0,
    parity: false,
    complexityScore: 13.5,
    bucket: "light",
    ...overrides,
  };
}

describe("analyzeScrambleComplexity", () => {
  it("returns zero targets for the solved state", async () => {
    const result = await analyzeScrambleComplexity("", "3style");

    expect(result).toEqual({
      totalTargets: 0,
      edgeTargets: 0,
      cornerTargets: 0,
      edgeCycles: 0,
      cornerCycles: 0,
      edgeBreakIns: 0,
      cornerBreakIns: 0,
      edgeFlips: 0,
      cornerTwists: 0,
      parity: false,
      complexityScore: 0,
      bucket: "light",
    });
  });

  it("counts targets, cycles, and break-ins for R U", async () => {
    const result = await analyzeScrambleComplexity("R U", "3style");

    expect(result).toEqual({
      totalTargets: 12,
      edgeTargets: 6,
      cornerTargets: 6,
      edgeCycles: 1,
      cornerCycles: 1,
      edgeBreakIns: 0,
      cornerBreakIns: 1,
      edgeFlips: 0,
      cornerTwists: 0,
      parity: false,
      complexityScore: 13.5,
      bucket: "light",
    });
  });

  it("accounts for parity and break-ins on U", async () => {
    const result = await analyzeScrambleComplexity("U", "3style");

    expect(result).toEqual({
      totalTargets: 7,
      edgeTargets: 4,
      cornerTargets: 3,
      edgeCycles: 2,
      cornerCycles: 1,
      edgeBreakIns: 1,
      cornerBreakIns: 0,
      edgeFlips: 0,
      cornerTwists: 0,
      parity: true,
      complexityScore: 10.5,
      bucket: "light",
    });
  });

  it("counts corner twists and edge flips", async () => {
    const twist = await analyzeScrambleComplexity(
      PURE_CORNER_TWIST,
      "3style",
    );
    expect(twist).toMatchObject({
      totalTargets: 2,
      cornerTwists: 2,
      cornerTargets: 0,
      edgeTargets: 0,
      parity: false,
      complexityScore: 5,
      bucket: "light",
    });

    const flip = await analyzeScrambleComplexity(PURE_EDGE_FLIP, "3style");
    expect(flip).toMatchObject({
      totalTargets: 1,
      edgeFlips: 1,
      cornerTwists: 0,
      edgeTargets: 0,
      cornerTargets: 0,
      parity: false,
      complexityScore: 2.5,
      bucket: "light",
    });
  });

  it("caches by scramble, method, buffers, and parity swap", async () => {
    const first = await analyzeScrambleComplexity("R U", "3style");
    const cached = await analyzeScrambleComplexity("R U", "3style");
    expect(cached).toBe(first);

    const otherMethod = await analyzeScrambleComplexity("R U", "op");
    expect(otherMethod).not.toBe(first);

    const defaultSwap = await analyzeScrambleComplexity("U", "3style");
    const customSwap = await analyzeScrambleComplexity("U", "3style", {
      parityEdgeSwap: "D",
    });
    expect(customSwap).not.toBe(defaultSwap);
    expect(customSwap.parity).toBe(true);
  });
});

describe("analyzeSolvesComplexityBatch", () => {
  it("skips missing scrambles and reports chunked progress", async () => {
    const solves = [
      solve(1, "R U", { timestamp: now - 2 * DAY_MS }),
      solve(2, undefined, { timestamp: now - DAY_MS }),
      solve(3, "   ", { timestamp: now }),
      solve(undefined, "U"),
      solve(4, "U"),
    ];
    const progress: Array<[number, number]> = [];

    const result = await analyzeSolvesComplexityBatch(
      solves,
      { method: "3style" },
      {
        chunkSize: 1,
        onProgress: (done, total) => progress.push([done, total]),
      },
    );

    expect(result.size).toBe(2);
    expect(result.get(1)).toEqual(
      await analyzeScrambleComplexity("R U", "3style"),
    );
    expect(result.get(4)).toEqual(
      await analyzeScrambleComplexity("U", "3style"),
    );
    expect(result.has(2)).toBe(false);
    expect(result.has(3)).toBe(false);
    expect(progress).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });

  it("passes explicit buffers through to each scramble analysis", async () => {
    const buffers = { corner: "A", edge: "U", parityEdgeSwap: "D" } as const;
    const result = await analyzeSolvesComplexityBatch(
      [solve(10, "U")],
      { method: "3style", buffers },
    );

    expect(result.get(10)).toEqual(
      await analyzeScrambleComplexity("U", "3style", buffers),
    );
  });

  it("skips invalid scrambles without failing the rest of the batch", async () => {
    const result = await analyzeSolvesComplexityBatch(
      [
        solve(1, "R U"),
        solve(2, "Z"),
        solve(3, "U"),
      ],
      { method: "3style" },
    );

    expect(result.size).toBe(2);
    expect(result.has(1)).toBe(true);
    expect(result.has(2)).toBe(false);
    expect(result.has(3)).toBe(true);
  });

  it("stops between chunks and returns partial results when aborted", async () => {
    const controller = new AbortController();
    const progress: Array<[number, number]> = [];
    const solves = [
      solve(1, "R U"),
      solve(2, "U"),
      solve(3, "R"),
      solve(4, "F"),
    ];

    const result = await analyzeSolvesComplexityBatch(
      solves,
      { method: "3style" },
      {
        chunkSize: 2,
        signal: controller.signal,
        onProgress: (done, total) => {
          progress.push([done, total]);
          if (done === 2) controller.abort();
        },
      },
    );

    expect(progress).toEqual([[2, 4]]);
    expect(Array.from(result.keys()).sort()).toEqual([1, 2]);
  });

  it("returns an empty map immediately when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    const result = await analyzeSolvesComplexityBatch(
      [solve(1, "R U")],
      { method: "3style" },
      { signal: controller.signal },
    );

    expect(result.size).toBe(0);
  });
});

describe("summarizeScrambleAdjustedSolves", () => {
  it("returns empty summaries when there are no matched solves", () => {
    const summary = summarizeScrambleAdjustedSolves(
      [solve(1, "R U")],
      new Map(),
    );

    expect(summary).toEqual({
      timePerTargetMs: null,
      medianByComplexityBucket: {
        light: null,
        standard: null,
        heavy: null,
      },
      dnfRateByComplexityBucket: {
        light: null,
        standard: null,
        heavy: null,
      },
      adjustedSeries: [],
    });
  });

  it("computes time per target, bucket medians, DNF rates, and sorted series", () => {
    const solves = [
      solve(4, "heavy", {
        timestamp: now - DAY_MS,
        totalTimeMs: 43_000,
        penalty: "+2",
      }),
      solve(1, "light", {
        timestamp: now - 4 * DAY_MS,
        totalTimeMs: 20_000,
      }),
      solve(2, "light-dnf", {
        timestamp: now - 3 * DAY_MS,
        totalTimeMs: 30_000,
        penalty: "DNF",
      }),
      solve(3, "standard", {
        timestamp: now - 2 * DAY_MS,
        totalTimeMs: 40_000,
      }),
      solve(5, "unmapped", { timestamp: now }),
      solve(undefined, "no-id", { timestamp: now }),
    ];
    const complexityMap = new Map<number, ScrambleComplexityMetrics>([
      [1, metrics({ totalTargets: 10, bucket: "light" })],
      [2, metrics({ totalTargets: 10, bucket: "light" })],
      [3, metrics({ totalTargets: 20, bucket: "standard" })],
      [4, metrics({ totalTargets: 30, bucket: "heavy", complexityScore: 36 })],
    ]);

    const summary = summarizeScrambleAdjustedSolves(solves, complexityMap);

    expect(summary.timePerTargetMs).toBe(2000);
    expect(summary.medianByComplexityBucket).toEqual({
      light: 2000,
      standard: 2000,
      heavy: 1500,
    });
    expect(summary.dnfRateByComplexityBucket).toEqual({
      light: 0.5,
      standard: 0,
      heavy: 0,
    });
    expect(summary.adjustedSeries.map((point) => point.solveId)).toEqual([
      1, 2, 3, 4,
    ]);

    expect(summary.adjustedSeries[0]).toMatchObject({
      solveId: 1,
      bucket: "light",
      totalTargets: 10,
      dnf: false,
      timeMs: 20_000,
      timePerTargetMs: 2000,
    });
    expect(summary.adjustedSeries[1]).toMatchObject({
      solveId: 2,
      dnf: true,
      timePerTargetMs: null,
    });
    expect(summary.adjustedSeries[2]).toMatchObject({
      solveId: 3,
      bucket: "standard",
      timePerTargetMs: 2000,
    });
    expect(summary.adjustedSeries[3]).toMatchObject({
      solveId: 4,
      timestamp: now - DAY_MS,
      bucket: "heavy",
      totalTargets: 30,
      complexityScore: 36,
      dnf: false,
      timeMs: 45_000,
      timePerTargetMs: 1500,
    });
  });
});

function seriesPoint(
  timestamp: number,
  timePerTargetMs: number | null,
  solveId: number,
): ScrambleAdjustedSeriesPoint {
  return {
    solveId,
    timestamp,
    bucket: "light",
    totalTargets: 10,
    complexityScore: 10,
    dnf: timePerTargetMs === null,
    timeMs: timePerTargetMs === null ? 30_000 : timePerTargetMs * 10,
    timePerTargetMs,
  };
}

function attempt(
  timestamp: number,
  valid: boolean,
  id: number,
): ScrambleAttempt {
  return {
    id,
    timestamp,
    scramble: "R U",
    method: "3style",
    buffers: { corner: "C", edge: "C", parityEdgeSwap: "B" },
    edgesInput: "",
    cornersInput: "",
    flipsInput: "",
    twistsInput: "",
    result: {
      edges: valid,
      corners: valid,
      flips: valid,
      twists: valid,
      parity: valid,
    },
    valid,
    errorTypes: valid ? [] : ["wrong_target"],
    solutionShown: false,
  };
}

describe("summarizeScrambleTrainerCorrelation", () => {
  it("correlates daily timer time per target with Scramble Trainer accuracy", () => {
    const day2 = now + DAY_MS;
    const day3 = now + 2 * DAY_MS;
    const day4 = now + 3 * DAY_MS;
    const series = [
      seriesPoint(now, 1000, 1),
      seriesPoint(day2, null, 2),
      seriesPoint(day2, 2000, 3),
      seriesPoint(day3, 3000, 4),
    ];
    const attempts = [
      attempt(now, true, 1),
      attempt(now, false, 2),
      attempt(day2, true, 3),
      attempt(day2, true, 4),
      attempt(day2, true, 5),
      attempt(day2, false, 6),
      attempt(day3, true, 7),
      attempt(day3, true, 8),
      attempt(day4, true, 9),
      attempt(day4, false, 10),
    ];

    const summary = summarizeScrambleTrainerCorrelation(series, attempts);

    expect(summary.sampleDays).toBe(3);
    expect(summary.timerTimePerTargetMs).toBe(2000);
    expect(summary.scrambleAccuracy).toBeCloseTo(0.7);
    expect(summary.correlation).toBeCloseTo(1);
  });

  it("requires at least 3 shared days and ignores timer-only days", () => {
    const day2 = now + DAY_MS;
    const day3 = now + 2 * DAY_MS;
    const series = [
      seriesPoint(now, 1000, 1),
      seriesPoint(day2, 2000, 2),
      seriesPoint(day3, 3000, 3),
    ];
    const attempts = [
      attempt(now, true, 1),
      attempt(day2, true, 2),
      attempt(day2, false, 3),
    ];

    const summary = summarizeScrambleTrainerCorrelation(series, attempts);

    expect(summary.sampleDays).toBe(2);
    expect(summary.correlation).toBeNull();

    const empty = summarizeScrambleTrainerCorrelation([], []);
    expect(empty).toEqual({
      sampleDays: 0,
      timerTimePerTargetMs: null,
      scrambleAccuracy: null,
      correlation: null,
    });
  });
});
