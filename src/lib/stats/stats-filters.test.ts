import { describe, expect, it } from "vitest";
import type {
  Algorithm,
  CubieAttempt,
  MemoPair,
  MemoReviewEvent,
  MemoTrainingProgress,
  ScrambleAttempt,
  Solve,
} from "@/db/database";
import { HINT_OPTIONS, type ActiveFilter } from "@/lib/filters/filter-definitions";
import type {
  AlgorithmAttemptRow,
  AlgorithmLogRow,
  AlgorithmPerformanceRow,
  AlgorithmPerformanceRowV2,
} from "./algorithm-analytics";
import { DEFAULT_STATS_FILTER_STATE } from "./global-filters";
import type { MemoPairRow } from "./memo-analytics";
import {
  applyGlobalAlgorithmFilters,
  applyGlobalCubieFilters,
  applyGlobalMemoReviewFilters,
  applyGlobalScrambleFilters,
  applyGlobalSolveFilters,
  filterAlgorithmAttemptRows,
  filterAlgorithmLogRows,
  filterAlgorithmPerformanceRows,
  filterAlgorithmPerformanceRowsV2,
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

function performanceRowV2(
  overrides: Partial<AlgorithmPerformanceRowV2> = {},
): AlgorithmPerformanceRowV2 {
  return {
    algorithm: algorithm(),
    verification: "valid",
    attempts: 4,
    unassistedAttempts: 3,
    hintedAttempts: 1,
    hintRate: 0.25,
    averageMs: 12_000,
    unassistedAverageMs: 10_000,
    medianMs: 12_000,
    unassistedMedianMs: 10_000,
    hintedMedianMs: 18_000,
    p90Ms: 14_000,
    cv: 0.1,
    bestMs: 9_000,
    lastMs: 10_000,
    lastAt: now,
    moveCount: 4,
    timePerMoveMs: 2_500,
    attemptsSincePb: 0,
    trendSlopeMsPerAttempt: -10,
    stalled: false,
    overdueDays: 0,
    dueNow: false,
    weakSpotScore: 20,
    capturedOutcomeCount: 4,
    capturedPassRate: 0.75,
    stopped: false,
    ...overrides,
  };
}

function logRow(overrides: Partial<AlgorithmLogRow> = {}): AlgorithmLogRow {
  const currentAlgorithm = algorithm();
  const base: AlgorithmLogRow = {
    id: 1,
    solve: solve(),
    timestamp: now,
    algorithmId: currentAlgorithm.id,
    algorithm: currentAlgorithm,
    target: "AB",
    algorithmText: "[R U R', D]",
    algorithmSource: "current",
    algorithmSnapshot: null,
    verification: "valid",
    verificationLabel: "Verified",
    outcome: "success",
    outcomeLabel: "Success",
    hintUsed: false,
    dnf: false,
    penalty: "none",
    durationMs: 10_000,
    intervalBefore: 2,
    sessionId: "session-1",
    sessionName: "Morning drills",
  };
  return { ...base, ...overrides };
}

function memoEvent(
  overrides: Partial<MemoReviewEvent> = {},
): MemoReviewEvent {
  return {
    id: 1,
    pairId: "AB",
    mode: "pair-to-word",
    timestamp: now,
    correct: true,
    source: "typed",
    sessionId: "memo-session-1",
    subsetId: "subset-1",
    ...overrides,
  };
}

function scrambleAttempt(
  overrides: Partial<ScrambleAttempt> = {},
): ScrambleAttempt {
  return {
    id: 1,
    timestamp: now,
    scramble: "R U R'",
    method: "3style",
    buffers: { corner: "C", edge: "A", parityEdgeSwap: "B" },
    edgesInput: "AB",
    cornersInput: "CD",
    flipsInput: "",
    twistsInput: "",
    result: { edges: true, corners: true, flips: true, twists: true, parity: true },
    valid: true,
    errorTypes: [],
    solutionShown: false,
    ...overrides,
  };
}

function cubieAttempt(overrides: Partial<CubieAttempt> = {}): CubieAttempt {
  return {
    id: 1,
    timestamp: now,
    mode: "edge",
    pieceType: "edge",
    markedSticker: "A",
    correctAnswer: "AB",
    userAnswer: "AB",
    correct: true,
    ...overrides,
  };
}

const globalAlgorithms: Algorithm[] = [
  algorithm(),
  algorithm({
    id: "alg-2",
    method: "op",
    pieceType: "corner",
    buffer: "A",
    target: "CD",
    algorithm: "F R U",
    verificationStatus: undefined,
    verifiedAlgorithm: undefined,
  }),
  algorithm({
    id: "alg-3",
    method: "3style",
    pieceType: "corner",
    target: "EF",
    verificationStatus: undefined,
    verifiedAlgorithm: undefined,
  }),
];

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

  it("filters V2 algorithm performance rows including unassisted zero-attempt guards", () => {
    const rows = [
      performanceRowV2(),
      performanceRowV2({
        algorithm: algorithm({
          id: "alg-2",
          method: "m2",
          pieceType: "corner",
          buffer: "A",
          target: "CD",
          algorithm: "M2 U",
        }),
        verification: "unverified",
        attempts: 2,
        unassistedAttempts: 2,
        hintedAttempts: 0,
        hintRate: 0,
      }),
      performanceRowV2({
        algorithm: algorithm({
          id: "alg-3",
          method: "op",
          pieceType: "edge",
          buffer: "C",
          target: "EF",
          algorithm: "R U",
        }),
        verification: "unsupported",
        attempts: 0,
        unassistedAttempts: 0,
        hintedAttempts: 0,
        hintRate: null,
        capturedPassRate: null,
        weakSpotScore: null,
      }),
    ];

    expect(filterAlgorithmPerformanceRowsV2(rows, [])).toHaveLength(3);
    expect(
      filterAlgorithmPerformanceRowsV2(rows, [
        activeFilter("stats_target", "cd, zz"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-2"]);
    expect(
      filterAlgorithmPerformanceRowsV2(rows, [
        activeFilter("stats_algorithm", "r u"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-1", "alg-3"]);
    expect(
      filterAlgorithmPerformanceRowsV2(rows, [
        activeFilter("stats_method", "m2"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-2"]);
    expect(
      filterAlgorithmPerformanceRowsV2(rows, [
        activeFilter("stats_pieceType", "corner"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-2"]);
    expect(
      filterAlgorithmPerformanceRowsV2(rows, [
        activeFilter("stats_verification", "unsupported"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-3"]);
    expect(
      filterAlgorithmPerformanceRowsV2(rows, [
        activeFilter("stats_hint", "clean"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-2"]);
    expect(
      filterAlgorithmPerformanceRowsV2(rows, [
        activeFilter("stats_hint", "hint"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-1"]);
    expect(
      filterAlgorithmPerformanceRowsV2(rows, [
        activeFilter("stats_method", "m2"),
        activeFilter("stats_verification", "unverified"),
      ]).map((row) => row.algorithm.id),
    ).toEqual(["alg-2"]);
  });

  it("filters algorithm log rows by target, algorithm, method, piece, verification, hint, and session", () => {
    const m2Algorithm = algorithm({
      id: "alg-2",
      method: "m2",
      pieceType: "corner",
      buffer: "A",
      target: "CD",
      algorithm: "M2 U",
    });
    const rows = [
      logRow(),
      logRow({
        id: 2,
        algorithmId: "alg-2",
        algorithm: m2Algorithm,
        target: "CD",
        algorithmText: "M2 U",
        verification: "unverified",
        verificationLabel: "Unverified",
        outcome: "revealed",
        outcomeLabel: "Revealed",
        hintUsed: true,
        sessionId: "session-2",
        sessionName: "Evening practice",
        durationMs: null,
      }),
      logRow({
        id: 3,
        algorithmId: "gone",
        algorithm: null,
        target: "XY",
        algorithmText: "Deleted",
        algorithmSource: "deleted",
        verification: null,
        verificationLabel: "Deleted",
        outcome: null,
        outcomeLabel: "Unassisted (legacy)",
        sessionId: "session-2",
        sessionName: "Evening practice",
      }),
    ];

    expect(filterAlgorithmLogRows(rows, [])).toHaveLength(3);
    expect(
      filterAlgorithmLogRows(rows, [activeFilter("stats_target", "cd, zz")]).map(
        (row) => row.id,
      ),
    ).toEqual([2]);
    expect(
      filterAlgorithmLogRows(rows, [
        activeFilter("stats_algorithm", "m2"),
      ]).map((row) => row.id),
    ).toEqual([2]);
    expect(
      filterAlgorithmLogRows(rows, [
        activeFilter("stats_method", "m2"),
      ]).map((row) => row.id),
    ).toEqual([2]);
    expect(
      filterAlgorithmLogRows(rows, [
        activeFilter("stats_pieceType", "corner"),
      ]).map((row) => row.id),
    ).toEqual([2]);
    expect(
      filterAlgorithmLogRows(rows, [
        activeFilter("stats_verification", "valid"),
      ]).map((row) => row.id),
    ).toEqual([1]);
    expect(
      filterAlgorithmLogRows(rows, [
        activeFilter("stats_session", "evening"),
      ]).map((row) => row.id),
    ).toEqual([2, 3]);
    expect(
      filterAlgorithmLogRows(rows, [
        activeFilter("stats_hint", "clean"),
      ]).map((row) => row.id),
    ).toEqual([1, 3]);
    expect(
      filterAlgorithmLogRows(rows, [activeFilter("stats_hint", "hint")]).map(
        (row) => row.id,
      ),
    ).toEqual([2]);
    expect(
      filterAlgorithmLogRows(rows, [
        activeFilter("stats_target", "ab"),
        activeFilter("stats_session", "morning"),
      ]).map((row) => row.id),
    ).toEqual([1]);
    expect(
      filterAlgorithmLogRows(rows, [activeFilter("stats_target", " , ")]),
    ).toHaveLength(3);
  });

  it("labels the stats hint option as Unassisted", () => {
    expect(HINT_OPTIONS.find((option) => option.value === "clean")?.label).toBe(
      "Unassisted",
    );
    expect(HINT_OPTIONS.some((option) => /clean/i.test(option.label))).toBe(
      false,
    );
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

  it("applies global solve filters for session, time, outcome, method, piece, and verification", () => {
    const solves = [
      solve({ id: 1 }),
      solve({
        id: 2,
        sessionId: "session-2",
        timestamp: now - DAY_MS,
        penalty: "DNF",
      }),
      solve({
        id: 3,
        algorithmId: "alg-2",
        timestamp: new Date(2026, 9, 26, 14, 0).getTime(),
      }),
      solve({
        id: 4,
        algorithmId: "alg-3",
        timestamp: new Date(2026, 9, 26, 14, 0).getTime(),
      }),
    ];

    expect(
      applyGlobalSolveFilters(solves, {
        ...DEFAULT_STATS_FILTER_STATE,
        sessionId: "session-2",
      }).map((item) => item.id),
    ).toEqual([2]);
    expect(
      applyGlobalSolveFilters(solves, {
        ...DEFAULT_STATS_FILTER_STATE,
        outcome: "dnf",
      }).map((item) => item.id),
    ).toEqual([2]);
    expect(
      applyGlobalSolveFilters(solves, {
        ...DEFAULT_STATS_FILTER_STATE,
        dayKey: "2026-10-26",
      }).map((item) => item.id),
    ).toEqual([1, 3, 4]);
    expect(
      applyGlobalSolveFilters(solves, {
        ...DEFAULT_STATS_FILTER_STATE,
        weekday: 1,
      }).map((item) => item.id),
    ).toEqual([1, 3, 4]);
    expect(
      applyGlobalSolveFilters(solves, {
        ...DEFAULT_STATS_FILTER_STATE,
        hour: 14,
      }).map((item) => item.id),
    ).toEqual([3, 4]);
    expect(
      applyGlobalSolveFilters(
        solves,
        { ...DEFAULT_STATS_FILTER_STATE, method: "op" },
        { algorithms: globalAlgorithms },
      ).map((item) => item.id),
    ).toEqual([3]);
    expect(
      applyGlobalSolveFilters(
        solves,
        { ...DEFAULT_STATS_FILTER_STATE, pieceType: "corner" },
        { algorithms: globalAlgorithms },
      ).map((item) => item.id),
    ).toEqual([3, 4]);
    expect(
      applyGlobalSolveFilters(
        solves,
        { ...DEFAULT_STATS_FILTER_STATE, verifiedOnly: true },
        { algorithms: globalAlgorithms },
      ).map((item) => item.id),
    ).toEqual([1, 2, 3]);
    expect(
      applyGlobalSolveFilters(
        solves,
        { ...DEFAULT_STATS_FILTER_STATE, subsetId: "subset-1" },
        { subsetItems: ["alg-2"] },
      ).map((item) => item.id),
    ).toEqual([3]);
    expect(
      applyGlobalSolveFilters(
        [
          solve({ id: 10, algorithmId: undefined }),
          solve({
            id: 11,
            trainerType: "timer",
            algorithmId: undefined,
          }),
        ],
        { ...DEFAULT_STATS_FILTER_STATE, subsetId: "subset-1" },
        { subsetItems: ["alg-2"] },
      ).map((item) => item.id),
    ).toEqual([11]);
  });

  it("rejects outcomes that do not apply to memo or scramble rows", () => {
    expect(
      applyGlobalMemoReviewFilters([memoEvent()], {
        ...DEFAULT_STATS_FILTER_STATE,
        outcome: "dnf",
      }),
    ).toEqual([]);
    expect(
      applyGlobalScrambleFilters([scrambleAttempt()], {
        ...DEFAULT_STATS_FILTER_STATE,
        outcome: "correct",
      }),
    ).toEqual([]);
  });

  it("applies global memo review filters for mode, pair, session, subset, time, outcome, and reset epoch", () => {
    const events = [
      memoEvent(),
      memoEvent({
        id: 2,
        pairId: "CD",
        mode: "word-to-pair",
        timestamp: now - DAY_MS,
        correct: false,
        sessionId: "memo-session-2",
        subsetId: "subset-2",
      }),
      memoEvent({
        id: 3,
        timestamp: new Date(2026, 9, 26, 14, 0).getTime(),
        source: "reveal",
        correct: false,
      }),
    ];

    expect(
      applyGlobalMemoReviewFilters(events, {
        ...DEFAULT_STATS_FILTER_STATE,
        memoMode: "word-to-pair",
      }).map((event) => event.id),
    ).toEqual([2]);
    expect(
      applyGlobalMemoReviewFilters(events, {
        ...DEFAULT_STATS_FILTER_STATE,
        pairId: "AB",
      }).map((event) => event.id),
    ).toEqual([1, 3]);
    expect(
      applyGlobalMemoReviewFilters(events, {
        ...DEFAULT_STATS_FILTER_STATE,
        sessionId: "memo-session-2",
      }).map((event) => event.id),
    ).toEqual([2]);
    expect(
      applyGlobalMemoReviewFilters(events, {
        ...DEFAULT_STATS_FILTER_STATE,
        subsetId: "subset-2",
      }).map((event) => event.id),
    ).toEqual([2]);
    expect(
      applyGlobalMemoReviewFilters(events, {
        ...DEFAULT_STATS_FILTER_STATE,
        outcome: "incorrect",
      }).map((event) => event.id),
    ).toEqual([2, 3]);
    expect(
      applyGlobalMemoReviewFilters(events, {
        ...DEFAULT_STATS_FILTER_STATE,
        outcome: "revealed",
      }).map((event) => event.id),
    ).toEqual([3]);
    expect(
      applyGlobalMemoReviewFilters(events, {
        ...DEFAULT_STATS_FILTER_STATE,
        dayKey: "2026-10-26",
      }).map((event) => event.id),
    ).toEqual([1, 3]);

    const resetPair = memoPair({
      resetAt: { "pair-to-word": now - 12 * 60 * 60 * 1000 },
    });
    const resetEvents = [
      memoEvent({ id: 1, timestamp: now - DAY_MS }),
      memoEvent({ id: 2, timestamp: now }),
    ];

    expect(
      applyGlobalMemoReviewFilters(
        resetEvents,
        DEFAULT_STATS_FILTER_STATE,
        { pairs: [resetPair] },
      ).map((event) => event.id),
    ).toEqual([2]);
    expect(
      applyGlobalMemoReviewFilters(
        resetEvents,
        { ...DEFAULT_STATS_FILTER_STATE, includePreReset: true },
        { pairs: [resetPair] },
      ).map((event) => event.id),
    ).toEqual([1, 2]);
  });

  it("applies global algorithm filters for method, piece type, verification, and subsets", () => {
    expect(
      applyGlobalAlgorithmFilters(globalAlgorithms, {
        ...DEFAULT_STATS_FILTER_STATE,
        method: "op",
      }).map((item) => item.id),
    ).toEqual(["alg-2"]);
    expect(
      applyGlobalAlgorithmFilters(globalAlgorithms, {
        ...DEFAULT_STATS_FILTER_STATE,
        pieceType: "corner",
      }).map((item) => item.id),
    ).toEqual(["alg-2", "alg-3"]);
    expect(
      applyGlobalAlgorithmFilters(globalAlgorithms, {
        ...DEFAULT_STATS_FILTER_STATE,
        verifiedOnly: true,
      }).map((item) => item.id),
    ).toEqual(["alg-1", "alg-2"]);
    expect(
      applyGlobalAlgorithmFilters(
        globalAlgorithms,
        { ...DEFAULT_STATS_FILTER_STATE, subsetId: "subset-1" },
        { subsetItems: ["alg-2", "alg-3"] },
      ).map((item) => item.id),
    ).toEqual(["alg-2", "alg-3"]);
  });

  it("applies global scramble filters for method, time, and outcome", () => {
    const attempts = [
      scrambleAttempt(),
      scrambleAttempt({ id: 2, method: "op", timestamp: now - DAY_MS, valid: false }),
      scrambleAttempt({
        id: 3,
        timestamp: new Date(2026, 9, 26, 14, 0).getTime(),
      }),
    ];

    expect(
      applyGlobalScrambleFilters(attempts, {
        ...DEFAULT_STATS_FILTER_STATE,
        method: "op",
      }).map((attempt) => attempt.id),
    ).toEqual([2]);
    expect(
      applyGlobalScrambleFilters(attempts, {
        ...DEFAULT_STATS_FILTER_STATE,
        outcome: "valid",
      }).map((attempt) => attempt.id),
    ).toEqual([1, 3]);
    expect(
      applyGlobalScrambleFilters(attempts, {
        ...DEFAULT_STATS_FILTER_STATE,
        outcome: "fail",
      }).map((attempt) => attempt.id),
    ).toEqual([2]);
    expect(
      applyGlobalScrambleFilters(attempts, {
        ...DEFAULT_STATS_FILTER_STATE,
        dayKey: "2026-10-26",
      }).map((attempt) => attempt.id),
    ).toEqual([1, 3]);
    expect(
      applyGlobalScrambleFilters(attempts, {
        ...DEFAULT_STATS_FILTER_STATE,
        hour: 14,
      }).map((attempt) => attempt.id),
    ).toEqual([3]);
  });

  it("applies global cubie filters for piece type, time, and outcome", () => {
    const attempts = [
      cubieAttempt(),
      cubieAttempt({
        id: 2,
        pieceType: "corner",
        mode: "corner",
        timestamp: now - DAY_MS,
        correct: false,
      }),
      cubieAttempt({
        id: 3,
        timestamp: new Date(2026, 9, 26, 14, 0).getTime(),
        correct: false,
      }),
    ];

    expect(
      applyGlobalCubieFilters(attempts, {
        ...DEFAULT_STATS_FILTER_STATE,
        pieceType: "corner",
      }).map((attempt) => attempt.id),
    ).toEqual([2]);
    expect(
      applyGlobalCubieFilters(attempts, {
        ...DEFAULT_STATS_FILTER_STATE,
        outcome: "correct",
      }).map((attempt) => attempt.id),
    ).toEqual([1]);
    expect(
      applyGlobalCubieFilters(attempts, {
        ...DEFAULT_STATS_FILTER_STATE,
        outcome: "incorrect",
      }).map((attempt) => attempt.id),
    ).toEqual([2, 3]);
    expect(
      applyGlobalCubieFilters(attempts, {
        ...DEFAULT_STATS_FILTER_STATE,
        dayKey: "2026-10-26",
      }).map((attempt) => attempt.id),
    ).toEqual([1, 3]);
    expect(
      applyGlobalCubieFilters(attempts, {
        ...DEFAULT_STATS_FILTER_STATE,
        hour: 14,
      }).map((attempt) => attempt.id),
    ).toEqual([3]);
  });
});
