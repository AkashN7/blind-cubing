import { describe, expect, it } from "vitest";
import type {
  Algorithm,
  MemoPair,
  MemoTrainingProgress,
  Solve,
} from "@/db/database";
import type { ActiveFilter } from "@/lib/filters/filter-definitions";
import type { AlgorithmAttemptRow, AlgorithmPerformanceRow } from "./algorithm-analytics";
import type { MemoPairRow } from "./memo-analytics";
import {
  filterAlgorithmAttemptRows,
  filterAlgorithmPerformanceRows,
  filterMemoPairRows,
  filterTimerSessionRows,
  filterTimerSolveRows,
} from "./stats-filters";
import type { TimerSessionSummary, TimerSolveRow } from "./timer-analytics";

const now = new Date(2026, 9, 26, 12, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

function activeFilter(key: string, value: string): ActiveFilter {
  return { key, value };
}

function progress(
  overrides: Partial<MemoTrainingProgress> = {},
): MemoTrainingProgress {
  return {
    status: "new",
    interval: 0,
    easeFactor: 2.5,
    repetitions: 0,
    correctCount: 0,
    incorrectCount: 0,
    ...overrides,
  };
}

function memoPair(overrides: Partial<MemoPair> = {}): MemoPair {
  return {
    id: "AB",
    word: "Apple",
    progress: {
      "pair-to-word": progress({
        status: "learning",
        correctCount: 2,
        incorrectCount: 1,
        lastReviewed: now - DAY_MS,
        nextReviewAt: now - 1,
      }),
      "word-to-pair": progress(),
    },
    ...overrides,
  };
}

function memoRow(overrides: Partial<MemoPairRow> = {}): MemoPairRow {
  return {
    pair: memoPair(),
    kind: "edge",
    attempts: 3,
    correct: 2,
    incorrect: 1,
    accuracy: 2 / 3,
    lifetimeAccuracy: 2 / 3,
    incorrectCount: 1,
    correctCount: 2,
    status: "learning",
    due: true,
    nextReviewAt: now - 1,
    lastReviewed: now - DAY_MS,
    ...overrides,
  };
}

function algorithm(overrides: Partial<Algorithm> = {}): Algorithm {
  return {
    id: "alg-1",
    method: "3style",
    pieceType: "edge",
    buffer: "C",
    target: "AB",
    algorithm: "[R U R', D]",
    status: "reviewing",
    verificationStatus: "valid",
    verifiedAlgorithm: "[R U R', D]",
    ...overrides,
  };
}

function performanceRow(
  overrides: Partial<AlgorithmPerformanceRow> = {},
): AlgorithmPerformanceRow {
  return {
    algorithm: algorithm(),
    attempts: 4,
    cleanAttempts: 3,
    hintedAttempts: 1,
    hintRate: 0.25,
    averageMs: 12_000,
    cleanAverageMs: 10_000,
    bestMs: 9_000,
    lastMs: 10_000,
    lastAt: now,
    stopped: false,
    verification: "valid",
    ...overrides,
  };
}

function solve(overrides: Partial<Solve> = {}): Solve {
  return {
    id: 1,
    sessionId: "session-1",
    trainerType: "algorithm",
    algorithmId: "alg-1",
    timestamp: now,
    totalTimeMs: 10_000,
    penalty: "none",
    ...overrides,
  };
}

function attemptRow(
  overrides: Partial<AlgorithmAttemptRow> = {},
): AlgorithmAttemptRow {
  return {
    id: 1,
    solve: solve(),
    algorithm: algorithm(),
    algorithmTarget: "AB",
    method: "3style",
    pieceType: "edge",
    hintUsed: false,
    dnf: false,
    effectiveMs: 10_000,
    timestamp: now,
    ...overrides,
  };
}

const memoRows = [
  memoRow(),
  memoRow({
    pair: memoPair({
      id: "CD",
      word: "Candy",
      progress: {
        "pair-to-word": progress(),
        "word-to-pair": progress(),
      },
    }),
    kind: "corner",
    status: "new",
    due: false,
    nextReviewAt: undefined,
    lastReviewed: undefined,
  }),
  memoRow({
    pair: memoPair({
      id: "EF",
      word: "Elephant",
      progress: {
        "pair-to-word": progress({
          status: "mastered",
          correctCount: 2,
          incorrectCount: 1,
          lastReviewed: now - DAY_MS,
          nextReviewAt: now + DAY_MS,
        }),
        "word-to-pair": progress(),
      },
    }),
    kind: "both",
    status: "mastered",
    due: false,
    nextReviewAt: now + DAY_MS,
  }),
];

const performanceRows = [
  performanceRow(),
  performanceRow({
    algorithm: algorithm({
      id: "alg-2",
      method: "op",
      pieceType: "corner",
      buffer: "A",
      target: "CD",
      algorithm: "F R U",
      verificationStatus: undefined,
      verifiedAlgorithm: undefined,
    }),
    hintedAttempts: 0,
    hintRate: 0,
    verification: "unsupported",
  }),
];

const attemptRows = [
  attemptRow(),
  attemptRow({
    id: 2,
    solve: solve({ id: 2, hintUsed: true }),
    algorithm: algorithm({
      id: "alg-2",
      method: "m2",
      pieceType: "corner",
      target: "CD",
      algorithm: "M2 U M2",
      verificationStatus: undefined,
      verifiedAlgorithm: undefined,
    }),
    algorithmTarget: "CD",
    method: "m2",
    pieceType: "corner",
    hintUsed: true,
    effectiveMs: 12_000,
  }),
];

const timerSolve = (overrides: Partial<Solve> = {}): Solve =>
  solve({ trainerType: "timer", algorithmId: undefined, timerMode: "single", ...overrides });

const sessionSummaries: TimerSessionSummary[] = [
  {
    id: "session-1",
    name: "Algorithms",
    count: 2,
    bestMs: 9_000,
    averageMs: 10_000,
    medianMs: 10_000,
    ao12Ms: 10_000,
    dnfRate: 0,
    lastAt: now,
  },
  {
    id: "session-2",
    name: "Practice",
    count: 1,
    bestMs: 20_000,
    averageMs: 20_000,
    medianMs: 20_000,
    ao12Ms: null,
    dnfRate: 0,
    lastAt: now - DAY_MS,
  },
];

const solveRows: TimerSolveRow[] = [
  {
    id: 1,
    solve: timerSolve(),
    sessionName: "Algorithms",
    mode: "single",
    effectiveMs: 10_000,
    timestamp: now,
    dnf: false,
    memoTimeMs: null,
    execTimeMs: null,
  },
  {
    id: 2,
    solve: timerSolve({ id: 2, sessionId: "session-2" }),
    sessionName: "Practice",
    mode: "single",
    effectiveMs: 20_000,
    timestamp: now - DAY_MS,
    dnf: false,
    memoTimeMs: null,
    execTimeMs: null,
  },
];

describe("stats filters", () => {
  it("filters memo pair rows by pair, word, kind, status, and due state", () => {
    expect(filterMemoPairRows(memoRows, [])).toHaveLength(3);
    expect(
      filterMemoPairRows(memoRows, [activeFilter("stats_pair", "c")]).map(
        (row) => row.pair.id,
      ),
    ).toEqual(["CD"]);
    expect(
      filterMemoPairRows(memoRows, [activeFilter("stats_word", "app")]).map(
        (row) => row.pair.id,
      ),
    ).toEqual(["AB"]);
    expect(
      filterMemoPairRows(memoRows, [activeFilter("stats_kind", "corner")]).map(
        (row) => row.pair.id,
      ),
    ).toEqual(["CD"]);
    expect(
      filterMemoPairRows(memoRows, [activeFilter("stats_status", "mastered")]).map(
        (row) => row.pair.id,
      ),
    ).toEqual(["EF"]);
    expect(
      filterMemoPairRows(memoRows, [activeFilter("stats_due", "due")]).map(
        (row) => row.pair.id,
      ),
    ).toEqual(["AB"]);
    expect(
      filterMemoPairRows(memoRows, [activeFilter("stats_due", "scheduled")]).map(
        (row) => row.pair.id,
      ),
    ).toEqual(["AB", "EF"]);
    expect(
      filterMemoPairRows(memoRows, [activeFilter("stats_due", "unscheduled")]).map(
        (row) => row.pair.id,
      ),
    ).toEqual(["CD"]);
  });

  it("matches any comma-separated stats text filter value", () => {
    expect(
      filterMemoPairRows(memoRows, [activeFilter("stats_pair", "a, c")]).map(
        (row) => row.pair.id,
      ),
    ).toEqual(["AB", "CD"]);
    expect(
      filterMemoPairRows(memoRows, [activeFilter("stats_word", "app, can")]).map(
        (row) => row.pair.id,
      ),
    ).toEqual(["AB", "CD"]);

    expect(
      filterAlgorithmPerformanceRows(performanceRows, [
        activeFilter("stats_target", "ab, cd"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-1", "alg-2"]);
    expect(
      filterAlgorithmPerformanceRows(performanceRows, [
        activeFilter("stats_algorithm", "r u, f r"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-1", "alg-2"]);

    expect(
      filterAlgorithmAttemptRows(attemptRows, [
        activeFilter("stats_target", "ab, cd"),
      ]).map((row) => row.id),
    ).toEqual([1, 2]);
    expect(
      filterAlgorithmAttemptRows(attemptRows, [
        activeFilter("stats_algorithm", "r u, m2"),
      ]).map((row) => row.id),
    ).toEqual([1, 2]);

    expect(
      filterTimerSessionRows(sessionSummaries, [
        activeFilter("stats_session", "algo, prac"),
      ]).map((row) => row.id),
    ).toEqual(["session-1", "session-2"]);
    expect(
      filterTimerSolveRows(solveRows, [
        activeFilter("stats_session", "algo, prac"),
      ]).map((row) => row.id),
    ).toEqual([1, 2]);
  });

  it("ignores empty comma-separated stats filter terms", () => {
    expect(
      filterMemoPairRows(memoRows, [activeFilter("stats_pair", " , ")]),
    ).toHaveLength(3);
  });

  it("filters algorithm performance rows by columns and hint usage", () => {
    expect(filterAlgorithmPerformanceRows(performanceRows, [])).toHaveLength(2);
    expect(
      filterAlgorithmPerformanceRows(performanceRows, [
        activeFilter("stats_target", "ab"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-1"]);
    expect(
      filterAlgorithmPerformanceRows(performanceRows, [
        activeFilter("stats_algorithm", "f r u"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-2"]);
    expect(
      filterAlgorithmPerformanceRows(performanceRows, [
        activeFilter("stats_method", "3style"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-1"]);
    expect(
      filterAlgorithmPerformanceRows(performanceRows, [
        activeFilter("stats_pieceType", "corner"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-2"]);
    expect(
      filterAlgorithmPerformanceRows(performanceRows, [
        activeFilter("stats_verification", "unsupported"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-2"]);
    expect(
      filterAlgorithmPerformanceRows(performanceRows, [
        activeFilter("stats_hint", "clean"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-2"]);
    expect(
      filterAlgorithmPerformanceRows(performanceRows, [
        activeFilter("stats_hint", "hint"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-1"]);
  });

  it("filters algorithm attempt rows by target, method, and hint", () => {
    expect(filterAlgorithmAttemptRows(attemptRows, [])).toHaveLength(2);
    expect(
      filterAlgorithmAttemptRows(attemptRows, [
        activeFilter("stats_target", "cd"),
      ]).map((row) => row.id),
    ).toEqual([2]);
    expect(
      filterAlgorithmAttemptRows(attemptRows, [
        activeFilter("stats_algorithm", "m2 u"),
      ]).map((row) => row.id),
    ).toEqual([2]);
    expect(
      filterAlgorithmAttemptRows(attemptRows, [
        activeFilter("stats_method", "3style"),
      ]).map((row) => row.id),
    ).toEqual([1]);
    expect(
      filterAlgorithmAttemptRows(attemptRows, [
        activeFilter("stats_pieceType", "corner"),
      ]).map((row) => row.id),
    ).toEqual([2]);
    expect(
      filterAlgorithmAttemptRows(attemptRows, [
        activeFilter("stats_hint", "hint"),
      ]).map((row) => row.id),
    ).toEqual([2]);
  });

  it("filters timer sessions and solves by session name", () => {
    expect(filterTimerSessionRows(sessionSummaries, [])).toHaveLength(2);
    expect(
      filterTimerSessionRows(sessionSummaries, [
        activeFilter("stats_session", "prac"),
      ]).map((row) => row.id),
    ).toEqual(["session-2"]);
    expect(filterTimerSolveRows(solveRows, [])).toHaveLength(2);
    expect(
      filterTimerSolveRows(solveRows, [
        activeFilter("stats_session", "algo"),
      ]).map((row) => row.id),
    ).toEqual([1]);
  });
});
