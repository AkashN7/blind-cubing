import { describe, expect, it } from "vitest";
import type { Solve } from "@/db/database";
import {
  analyzeScrambleComplexity,
  analyzeSolvesComplexityBatch,
  summarizeScrambleAdjustedSolves,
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
