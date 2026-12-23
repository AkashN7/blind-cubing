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
import { expectedTargetsForGroup } from "./algorithm-analytics";
import {
  buildCalendarHeatmap,
  buildDueReadinessSummary,
  buildFocusNextItems,
  buildMilestonesAndStreaks,
  buildOverviewHeroMetrics,
  buildTrainingActivity,
  buildWhatChangedInsights,
  type OverviewData,
} from "./overview";

const now = new Date(2026, 9, 26, 12, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

function localDayKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dayAtOffset(days: number, hour = 12): number {
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date.getTime();
}

function solve(
  trainerType: Solve["trainerType"],
  timestamp: number,
): Solve {
  return {
    sessionId: "session-1",
    trainerType,
    timestamp,
    totalTimeMs: 10_000,
    penalty: "none",
  };
}

function solveWith(overrides: Partial<Solve>): Solve {
  return {
    sessionId: "session-1",
    trainerType: "timer",
    timestamp: now - 1_000,
    totalTimeMs: 10_000,
    penalty: "none",
    ...overrides,
  };
}

function review(id: number, timestamp: number): MemoReviewEvent {
  return {
    id,
    pairId: "AB",
    mode: "pair-to-word",
    timestamp,
    correct: true,
    source: "typed",
  };
}

function reviewWith(overrides: Partial<MemoReviewEvent>): MemoReviewEvent {
  return {
    id: 1,
    pairId: "AB",
    mode: "pair-to-word",
    timestamp: now - 1_000,
    correct: true,
    source: "typed",
    ...overrides,
  };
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

function memoPair(
  id: string,
  word: string,
  overrides: Partial<MemoPair> = {},
): MemoPair {
  return {
    id,
    word,
    progress: {
      "pair-to-word": progress(),
      "word-to-pair": progress(),
    },
    ...overrides,
  };
}

function algorithm(
  id: string,
  overrides: Partial<Algorithm> = {},
): Algorithm {
  return {
    id,
    method: "3style",
    pieceType: "edge",
    buffer: "C",
    target: "AB",
    algorithm: "U R U'",
    status: "learning",
    ...overrides,
  };
}

function scrambleAttempt(overrides: Partial<ScrambleAttempt> = {}): ScrambleAttempt {
  return {
    id: 1,
    timestamp: now - 60_000,
    scramble: "R U R' U'",
    method: "3style",
    buffers: { corner: "C", edge: "C", parityEdgeSwap: "B" },
    edgesInput: "",
    cornersInput: "",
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
    solutionShown: false,
    ...overrides,
  };
}

function cubieAttempt(overrides: Partial<CubieAttempt> = {}): CubieAttempt {
  return {
    id: 1,
    timestamp: now - 60_000,
    mode: "edge",
    pieceType: "edge",
    markedSticker: "A",
    correctAnswer: "AB",
    userAnswer: "AB",
    correct: true,
    ...overrides,
  };
}

function overviewData(overrides: Partial<OverviewData> = {}): OverviewData {
  return {
    timerSolves: [],
    algorithmAttempts: [],
    memoPairs: [],
    algorithms: [],
    memoReviews: [],
    ...overrides,
  };
}

describe("overview activity", () => {
  it("combines timer, algorithm, and memo activity within the range", () => {
    const activity = buildTrainingActivity(
      [
        solve("timer", now - DAY_MS),
        solve("timer", now - 40 * DAY_MS),
        solve("scramble", now - DAY_MS),
      ],
      [solve("algorithm", now - DAY_MS)],
      [review(1, now - DAY_MS), review(2, now - 40 * DAY_MS)],
      "30d",
      now,
    );

    expect(activity.points.reduce((sum, point) => sum + point.timer, 0)).toBe(1);
    expect(
      activity.points.reduce((sum, point) => sum + point.algorithm, 0),
    ).toBe(1);
    expect(activity.points.reduce((sum, point) => sum + point.memo, 0)).toBe(1);
    expect(activity.points.reduce((sum, point) => sum + point.total, 0)).toBe(3);
  });
});

describe("overview hero metrics", () => {
  it("builds current and previous hero metrics with split-aware memo share", () => {
    const primaryWindow = { start: now - 7 * DAY_MS, end: now };
    const compareWindow = {
      start: now - 14 * DAY_MS,
      end: now - 7 * DAY_MS - 1,
    };
    const duePair = memoPair("AB", "Cat", {
      progress: {
        "pair-to-word": progress({ nextReviewAt: now - 1_000 }),
        "word-to-pair": progress(),
      },
    });
    const dueAlgorithm = algorithm("alg-due", {
      nextReviewAt: now - 2_000,
    });

    const hero = buildOverviewHeroMetrics(
      overviewData({
        timerSolves: [
          solveWith({
            timestamp: now - DAY_MS,
            timerMode: "multi",
            totalTimeMs: 10_000,
            memoTimeMs: 4_000,
            execTimeMs: 6_000,
          }),
          solveWith({
            timestamp: now - 2 * DAY_MS,
            totalTimeMs: 8_000,
          }),
          solveWith({
            timestamp: now - 3 * DAY_MS,
            totalTimeMs: 9_000,
            penalty: "DNF",
          }),
          solveWith({
            timestamp: now - 8 * DAY_MS,
            totalTimeMs: 12_000,
          }),
        ],
        algorithmAttempts: [
          solveWith({
            trainerType: "algorithm",
            timestamp: now - DAY_MS,
            totalTimeMs: 20_000,
          }),
          solveWith({
            trainerType: "algorithm",
            timestamp: now - 8 * DAY_MS,
            totalTimeMs: 30_000,
          }),
        ],
        memoPairs: [duePair],
        algorithms: [dueAlgorithm],
        memoReviews: [
          reviewWith({
            timestamp: now - DAY_MS,
            elapsedMs: 3_000,
          }),
          reviewWith({
            id: 2,
            timestamp: now - 2 * DAY_MS,
            elapsedMs: undefined,
          }),
          reviewWith({
            id: 3,
            timestamp: now - 8 * DAY_MS,
            elapsedMs: 6_000,
          }),
        ],
      }),
      primaryWindow,
      compareWindow,
      now,
    );

    expect(hero.validSolves.value).toBe(2);
    expect(hero.validSolves.previous).toBe(1);
    expect(hero.validSolves.deltaPercent).toBe(100);
    expect(hero.medianTimeMs.value).toBe(9_000);
    expect(hero.medianTimeMs.previous).toBe(12_000);
    expect(hero.medianTimeMs.deltaPercent).toBeCloseTo(-25);
    expect(hero.dnfRate.value).toBeCloseTo(1 / 3);
    expect(hero.dnfRate.previous).toBe(0);
    expect(hero.dnfRate.deltaPoints).toBeCloseTo((1 / 3) * 100);
    expect(hero.memoShare.value).toBeCloseTo(0.4);
    expect(hero.memoShare.n).toBe(1);
    expect(hero.memoShare.previous).toBeNull();
    expect(hero.practiceMinutes.value).toBeCloseTo(41_000 / 60_000);
    expect(hero.practiceMinutes.previous).toBeCloseTo(48_000 / 60_000);
    expect(hero.dueReviews).toEqual({ total: 2, memo: 1, algorithms: 1 });
    expect(hero.memoLatencyCaptured).toBe(false);
    expect(hero.memoLatencyMissingCount).toBe(1);
  });
});

describe("overview calendar heatmap", () => {
  it("buckets daily activity, minutes, and heat levels", () => {
    const today = dayAtOffset(0, 12);
    const twoDaysAgo = dayAtOffset(-2, 12);
    const days = buildCalendarHeatmap(
      overviewData({
        timerSolves: [
          solveWith({
            timestamp: now - 60_000,
            totalTimeMs: 60_000,
          }),
          solveWith({
            timestamp: twoDaysAgo,
            totalTimeMs: 10_000,
          }),
        ],
        algorithmAttempts: [
          solveWith({
            trainerType: "algorithm",
            timestamp: now - 60_000,
            totalTimeMs: 20_000,
          }),
        ],
        memoReviews: [
          reviewWith({
            timestamp: now - 60_000,
            elapsedMs: 30_000,
          }),
        ],
        scrambleAttempts: [
          scrambleAttempt({ timestamp: now - 60_000, elapsedMs: 15_000 }),
        ],
        cubieAttempts: [
          cubieAttempt({ id: 1, timestamp: now - 60_000, elapsedMs: 10_000 }),
          cubieAttempt({ id: 2, timestamp: now - 60_000 }),
        ],
      }),
      6,
      now,
    );

    expect(days.length).toBeGreaterThan(150);
    expect(days[days.length - 1]?.dayKey).toBe(localDayKey(today));

    const todayBucket = days.find(
      (day) => day.dayKey === localDayKey(today),
    );
    expect(todayBucket).toMatchObject({
      total: 6,
      timer: 1,
      memo: 1,
      algorithm: 1,
      scramble: 1,
      cubie: 2,
      level: 4,
    });
    expect(todayBucket?.minutes).toBeCloseTo(135_000 / 60_000);

    const earlierBucket = days.find(
      (day) => day.dayKey === localDayKey(twoDaysAgo),
    );
    expect(earlierBucket?.total).toBe(1);
    expect(earlierBucket?.timer).toBe(1);
    expect(earlierBucket?.level).toBe(1);

    const emptyBucket = days.find(
      (day) => day.dayKey === localDayKey(dayAtOffset(-1, 12)),
    );
    expect(emptyBucket).toMatchObject({ total: 0, minutes: 0, level: 0 });
  });
});

describe("overview what changed insights", () => {
  const primaryWindow = { start: now - 7 * DAY_MS, end: now };
  const compareWindow = {
    start: now - 14 * DAY_MS,
    end: now - 7 * DAY_MS - 1,
  };

  it("uses percentage points for rate deltas and ranks the top insights", () => {
    const currentTimer = Array.from({ length: 20 }, (_, index) =>
      solveWith({
        timestamp: now - DAY_MS - index,
        penalty: index < 5 ? "DNF" : "none",
      }),
    );
    const previousTimer = Array.from({ length: 20 }, (_, index) =>
      solveWith({
        timestamp: now - 8 * DAY_MS - index,
        penalty: index < 1 ? "DNF" : "none",
      }),
    );
    const currentMemo = Array.from({ length: 30 }, (_, index) =>
      reviewWith({
        id: index + 1,
        timestamp: now - DAY_MS - index,
        correct: index < 15,
      }),
    );
    const previousMemo = Array.from({ length: 30 }, (_, index) =>
      reviewWith({
        id: index + 100,
        timestamp: now - 8 * DAY_MS - index,
        correct: index < 27,
      }),
    );
    const currentAlgorithm = Array.from({ length: 20 }, (_, index) =>
      solveWith({
        trainerType: "algorithm",
        timestamp: now - DAY_MS - index,
        hintUsed: index < 10,
      }),
    );
    const previousAlgorithm = Array.from({ length: 20 }, (_, index) =>
      solveWith({
        trainerType: "algorithm",
        timestamp: now - 8 * DAY_MS - index,
        hintUsed: false,
      }),
    );

    const insights = buildWhatChangedInsights(
      overviewData({
        timerSolves: [...currentTimer, ...previousTimer],
        memoReviews: [...currentMemo, ...previousMemo],
        algorithmAttempts: [...currentAlgorithm, ...previousAlgorithm],
      }),
      primaryWindow,
      compareWindow,
      now,
    );

    expect(insights).toHaveLength(3);
    expect(insights.map((insight) => insight.id)).toEqual([
      "algorithm-hint-rate",
      "memo-retention",
      "timer-dnf-rate",
    ]);
    expect(insights[0]?.delta).toBeCloseTo(50);
    expect(insights[0]?.deltaUnit).toBe("percentage-points");
    expect(insights[0]?.deltaLabel).toContain("pp");
    expect(insights[0]?.currentN).toBe(20);
    expect(insights[0]?.previousN).toBe(20);
    expect(insights[0]?.lowN).toBe(false);

    const memo = insights.find((insight) => insight.id === "memo-retention");
    expect(memo?.delta).toBeCloseTo(-40);
    expect(memo?.deltaUnit).toBe("percentage-points");
    expect(memo?.deltaLabel).toContain("pp");
    expect(memo?.currentN).toBe(30);
    expect(memo?.previousN).toBe(30);
    expect(memo?.lowN).toBe(false);

    const dnf = insights.find((insight) => insight.id === "timer-dnf-rate");
    expect(dnf?.delta).toBeCloseTo(20);
    expect(dnf?.deltaUnit).toBe("percentage-points");
    expect(dnf?.deltaLabel).toContain("pp");
    expect(dnf?.lowN).toBe(false);
  });

  it("flags low sample sizes and returns no insights without a comparison window", () => {
    const insights = buildWhatChangedInsights(
      overviewData({
        timerSolves: [
          solveWith({ timestamp: now - DAY_MS, penalty: "DNF" }),
          solveWith({ timestamp: now - DAY_MS - 1 }),
          solveWith({ timestamp: now - 8 * DAY_MS }),
          solveWith({ timestamp: now - 8 * DAY_MS - 1 }),
        ],
      }),
      primaryWindow,
      compareWindow,
      now,
    );

    const dnf = insights.find((insight) => insight.id === "timer-dnf-rate");
    expect(dnf?.lowN).toBe(true);
    expect(dnf?.requiredN).toBe(20);
    expect(dnf?.caveat).toBeTruthy();

    expect(
      buildWhatChangedInsights(
        overviewData({ timerSolves: [solveWith({ timestamp: now - DAY_MS })] }),
        primaryWindow,
        null,
        now,
      ),
    ).toEqual([]);
  });
});

describe("overview focus next", () => {
  it("ranks due reviews, weak pairs, stalled algorithms, and uncovered targets", () => {
    const items = buildFocusNextItems(
      overviewData({
        memoPairs: [
          memoPair("AB", "Cat", {
            progress: {
              "pair-to-word": progress({
                nextReviewAt: now - 1_000,
                incorrectCount: 2,
                lastReviewed: now - DAY_MS,
              }),
              "word-to-pair": progress(),
            },
          }),
          memoPair("CD", "Dog", {
            progress: {
              "pair-to-word": progress({ nextReviewAt: now + 3 * DAY_MS }),
              "word-to-pair": progress(),
            },
          }),
        ],
        memoReviews: [
          reviewWith({
            id: 1,
            pairId: "AB",
            timestamp: now - DAY_MS,
            correct: false,
          }),
          reviewWith({
            id: 2,
            pairId: "AB",
            timestamp: now - 2 * DAY_MS,
            correct: false,
          }),
        ],
        algorithms: [
          algorithm("alg-due", {
            nextReviewAt: now - 1_000,
            status: "learning",
          }),
          algorithm("alg-stalled", {
            status: "reviewing",
            nextReviewAt: now + 5 * DAY_MS,
            lastReviewed: now - 30 * DAY_MS,
          }),
          algorithm("alg-new", {
            status: "new",
          }),
        ],
      }),
      now,
    );

    const kinds = items.map((item) => item.kind);
    expect(kinds).toContain("due_memo");
    expect(kinds).toContain("due_algorithm");
    expect(kinds).toContain("stalled_algorithm");
    expect(kinds).toContain("weak_pair");
    expect(kinds).toContain("uncovered_targets");

    for (let index = 1; index < items.length; index += 1) {
      expect(items[index - 1]!.priority).toBeGreaterThanOrEqual(
        items[index]!.priority,
      );
    }

    const dueMemo = items.find((item) => item.kind === "due_memo");
    expect(dueMemo).toMatchObject({ count: 1, route: "/memo/train" });

    const dueAlgorithm = items.find((item) => item.kind === "due_algorithm");
    expect(dueAlgorithm).toMatchObject({
      count: 1,
      route: "/algorithms/train",
    });

    const stalled = items.find((item) => item.kind === "stalled_algorithm");
    expect(stalled?.route).toContain("/algorithms/train?alg=alg-stalled");
    expect(stalled?.algorithmId).toBe("alg-stalled");

    const weakPair = items.find((item) => item.kind === "weak_pair");
    expect(weakPair).toMatchObject({
      count: 2,
      pairId: "AB",
      route: "/memo/train?pairId=AB",
    });

    const uncovered = items.find((item) => item.kind === "uncovered_targets");
    expect(uncovered?.count).toBeGreaterThan(0);
    expect(uncovered?.route).toContain("/algorithms/train");
  });

  it("ignores pre-reset memo reviews when ranking weak pairs", () => {
    const items = buildFocusNextItems(
      overviewData({
        memoPairs: [
          memoPair("AB", "Cat", {
            resetAt: { "pair-to-word": now - DAY_MS },
          }),
        ],
        memoReviews: [
          reviewWith({
            id: 1,
            pairId: "AB",
            mode: "pair-to-word",
            timestamp: now - 2 * DAY_MS,
            correct: false,
          }),
        ],
      }),
      now,
    );

    expect(items.find((item) => item.kind === "weak_pair")).toBeUndefined();
  });

  it("reports uncovered 3-Style targets for configured buffers and excludes same-piece pairs", () => {
    const items = buildFocusNextItems(
      overviewData({
        coverageSettings: {
          primaryMethod: "3style",
          cornerBuffer: "A",
          edgeBuffer: "C",
        },
      }),
      now,
    );

    const edgeExpected = expectedTargetsForGroup("3style", "edge", "C");
    const cornerExpected = expectedTargetsForGroup("3style", "corner", "A");
    expect(edgeExpected).not.toContain("CI");
    expect(cornerExpected).not.toContain("CJ");

    const uncovered = items.find((item) => item.kind === "uncovered_targets");
    expect(uncovered?.count).toBe(
      edgeExpected.length + cornerExpected.length,
    );
    expect(uncovered?.detail).toContain(
      `edge (C): 0/${edgeExpected.length}`,
    );
    expect(uncovered?.detail).toContain(
      `corner (A): 0/${cornerExpected.length}`,
    );
  });
});

describe("overview due readiness", () => {
  it("splits due, overdue, and upcoming reviews between memo and algorithms", () => {
    const summary = buildDueReadinessSummary(
      [
        memoPair("AB", "Cat", {
          progress: {
            "pair-to-word": progress({
              nextReviewAt: now - 2 * DAY_MS,
            }),
            "word-to-pair": progress({
              nextReviewAt: now + 3 * DAY_MS,
            }),
          },
        }),
        memoPair("CD", "Dog", {
          progress: {
            "pair-to-word": progress({
              nextReviewAt: now + 10 * DAY_MS,
            }),
            "word-to-pair": progress(),
          },
        }),
      ],
      [
        algorithm("alg-1", { nextReviewAt: now - 1_000 }),
        algorithm("alg-2", { nextReviewAt: now + 5 * DAY_MS }),
        algorithm("alg-3", { nextReviewAt: now + 12 * DAY_MS }),
      ],
      now,
    );

    expect(summary.memo).toEqual({
      dueNow: 1,
      overdue: 1,
      next7Days: 1,
      next14Days: 2,
    });
    expect(summary.algorithms).toEqual({
      dueNow: 1,
      overdue: 0,
      next7Days: 1,
      next14Days: 2,
    });
    expect(summary.total).toEqual({
      dueNow: 2,
      overdue: 1,
      next7Days: 2,
      next14Days: 4,
    });
  });
});

describe("overview milestones and streaks", () => {
  it("computes active days, streaks, and PB milestones with dates", () => {
    const timerSolves = [
      solveWith({ timestamp: dayAtOffset(-6), totalTimeMs: 20_000 }),
      solveWith({ timestamp: dayAtOffset(-5), totalTimeMs: 19_000 }),
      solveWith({ timestamp: dayAtOffset(-2), totalTimeMs: 12_000 }),
      solveWith({ timestamp: dayAtOffset(-1), totalTimeMs: 10_000 }),
      solveWith({ timestamp: dayAtOffset(0), totalTimeMs: 8_000 }),
    ];
    const result = buildMilestonesAndStreaks(
      timerSolves,
      [reviewWith({ id: 1, timestamp: dayAtOffset(-1) })],
      [
        solveWith({
          trainerType: "algorithm",
          timestamp: dayAtOffset(0),
        }),
      ],
      now,
    );

    expect(result.activeDays).toBe(5);
    expect(result.currentStreak).toBe(3);
    expect(result.longestStreak).toBe(3);

    expect(result.pbs.single.valueMs).toBe(8_000);
    expect(result.pbs.single.timestamp).toBe(dayAtOffset(0));
    expect(result.pbs.single.dayKey).toBe(localDayKey(dayAtOffset(0)));
    expect(result.pbs.mo3.valueMs).toBe(10_000);
    expect(result.pbs.ao5.valueMs).toBeCloseTo(41_000 / 3);
    expect(result.pbs.ao12.valueMs).toBeNull();
    expect(result.pbs.ao50.valueMs).toBeNull();
    expect(result.pbs.ao100.valueMs).toBeNull();
  });

  it("ignores future and non-timer solves for streaks and PBs", () => {
    const result = buildMilestonesAndStreaks(
      [
        solveWith({ timestamp: dayAtOffset(-2), totalTimeMs: 20_000 }),
        solveWith({ timestamp: now + DAY_MS, totalTimeMs: 1_000 }),
        solveWith({
          trainerType: "algorithm",
          timestamp: dayAtOffset(-1),
          totalTimeMs: 2_000,
        }),
      ],
      [],
      [],
      now,
    );

    expect(result.activeDays).toBe(1);
    expect(result.pbs.single).toMatchObject({
      valueMs: 20_000,
      timestamp: dayAtOffset(-2),
    });
  });

  it("supports compareData override for collection-vs-collection overview metrics and insights", () => {
    const primarySolves = [
      solveWith({ sessionId: "s1", timestamp: dayAtOffset(-1), totalTimeMs: 16_000 }),
      solveWith({ sessionId: "s1", timestamp: dayAtOffset(-2), totalTimeMs: 18_000 }),
    ];
    const compareSolves = [
      solveWith({ sessionId: "s2", timestamp: dayAtOffset(-1), totalTimeMs: 24_000 }),
      solveWith({ sessionId: "s2", timestamp: dayAtOffset(-2), totalTimeMs: 26_000 }),
    ];

    const data = overviewData({ timerSolves: primarySolves });
    const compareOverride = {
      timerSolves: compareSolves,
      algorithmAttempts: [],
      memoReviews: [],
      window: null,
    };

    const hero = buildOverviewHeroMetrics(data, null, null, now, compareOverride);
    expect(hero.medianTimeMs.value).toBe(17_000);
    expect(hero.medianTimeMs.previous).toBe(25_000);
    expect(hero.medianTimeMs.n).toBe(2);
    expect(hero.medianTimeMs.previousN).toBe(2);

    const insights = buildWhatChangedInsights(data, null, null, now, compareOverride);
    expect(insights.some((insight) => insight.id === "timer-median-time")).toBe(
      true,
    );
  });
});
