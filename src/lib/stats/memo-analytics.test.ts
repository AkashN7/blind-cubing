import { describe, expect, it } from "vitest";
import type {
  MemoPair,
  MemoReviewEvent,
  MemoTrainingMode,
  MemoTrainingProgress,
  Session,
} from "@/db/database";
import {
  analyzeMemoLapsesAndAdherence,
  analyzeMemoSittingFatigue,
  buildMemoActivity,
  buildMemoCoverage,
  buildMemoDirectionAsymmetry,
  buildMemoDueForecast,
  buildMemoMostMissed,
  buildMemoPairMatrix,
  buildMemoPairRows,
  buildMemoRetentionCurve,
  buildMemoRetentionTrend,
  buildMemoReviewRows,
  buildMemoStatusBreakdown,
  buildRetentionByInterval,
  filterMemoEventsByResetEpoch,
  findMostImprovedPairs,
  memoReviewSourceLabel,
  rankWeakMemoPairs,
  summarizeMemoConfusion,
  summarizeMemoLatencyAndEfficiency,
  summarizeMemoReviews,
  summarizeMemoSnapshot,
  summarizeTrueVsAssistedRetention,
} from "./memo-analytics";

const now = new Date(2026, 9, 26, 12, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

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

type PairOverrides = {
  word?: string;
  "pair-to-word"?: Partial<MemoTrainingProgress>;
  "word-to-pair"?: Partial<MemoTrainingProgress>;
};

function pair(id: string, overrides: PairOverrides = {}): MemoPair {
  return {
    id,
    word: overrides.word ?? `Word ${id}`,
    progress: {
      "pair-to-word": progress(overrides["pair-to-word"]),
      "word-to-pair": progress(overrides["word-to-pair"]),
    },
  };
}

function review(
  id: number,
  pairId: string,
  timestamp: number,
  correct: boolean,
  mode: MemoTrainingMode = "pair-to-word",
  source: MemoReviewEvent["source"] = "typed",
  extra: Partial<MemoReviewEvent> = {},
): MemoReviewEvent {
  return {
    id,
    pairId,
    mode,
    timestamp,
    correct,
    source,
    ...extra,
  };
}

describe("memo analytics", () => {
  it("summarizes each direction independently and combines them on request", () => {
    const pairs = [
      pair("AB", {
        "pair-to-word": {
          status: "learning",
          correctCount: 3,
          incorrectCount: 1,
          nextReviewAt: now - 1,
        },
        "word-to-pair": {
          status: "reviewing",
          correctCount: 1,
          incorrectCount: 0,
          nextReviewAt: now + 3 * DAY_MS,
        },
      }),
      pair("AC", {
        "pair-to-word": {
          status: "mastered",
          correctCount: 5,
          incorrectCount: 0,
          nextReviewAt: now + 3 * DAY_MS,
        },
      }),
      pair("AD", { word: "" }),
    ];

    const pairToWord = summarizeMemoSnapshot(pairs, now, "pair-to-word");
    expect(pairToWord).toMatchObject({
      total: 3,
      reviewed: 2,
      newCount: 1,
      dueNow: 1,
      dueSoon: 2,
      lifetimeCorrect: 8,
      lifetimeIncorrect: 1,
    });
    expect(pairToWord.masteredRate).toBeCloseTo(1 / 3);
    expect(pairToWord.lifetimeAccuracy).toBeCloseTo(8 / 9);

    const wordToPair = summarizeMemoSnapshot(pairs, now, "word-to-pair");
    expect(wordToPair).toMatchObject({
      total: 2,
      reviewed: 1,
      newCount: 1,
      dueNow: 0,
      dueSoon: 1,
      lifetimeCorrect: 1,
      lifetimeIncorrect: 0,
    });

    const combined = summarizeMemoSnapshot(pairs, now);
    expect(combined).toMatchObject({
      total: 5,
      reviewed: 3,
      newCount: 2,
      dueNow: 1,
      dueSoon: 3,
      lifetimeCorrect: 9,
      lifetimeIncorrect: 1,
    });
    expect(combined.masteredRate).toBeCloseTo(1 / 5);
    expect(combined.lifetimeAccuracy).toBeCloseTo(9 / 10);

    expect(
      buildMemoStatusBreakdown(pairs, "pair-to-word").map((item) => item.count),
    ).toEqual([1, 1, 0, 1]);
    expect(
      buildMemoStatusBreakdown(pairs, "word-to-pair").map((item) => item.count),
    ).toEqual([1, 0, 1, 0]);
  });

  it("summarizes reviews for the selected direction and for both directions", () => {
    const events = [
      review(1, "AB", now - DAY_MS, true),
      review(2, "AB", now - 2 * DAY_MS, false, "pair-to-word", "reveal"),
      review(3, "AB", now - DAY_MS, true, "word-to-pair"),
      review(4, "AC", now - 40 * DAY_MS, true),
    ];

    const pairToWord = summarizeMemoReviews(
      events,
      "30d",
      now,
      "pair-to-word",
    );
    expect(pairToWord.current).toMatchObject({
      total: 2,
      correct: 1,
      incorrect: 1,
      uniquePairs: 1,
      reveals: 1,
    });
    expect(pairToWord.current.accuracy).toBe(0.5);
    expect(pairToWord.previous).toMatchObject({ total: 1, correct: 1 });

    const wordToPair = summarizeMemoReviews(
      events,
      "30d",
      now,
      "word-to-pair",
    );
    expect(wordToPair.current).toMatchObject({ total: 1, correct: 1 });

    const combined = summarizeMemoReviews(events, "30d", now);
    expect(combined.current).toMatchObject({
      total: 3,
      correct: 2,
      incorrect: 1,
    });
  });

  it("builds direction-specific activity and due forecasts", () => {
    const events = [
      review(1, "AB", now - DAY_MS, true),
      review(2, "AB", now - DAY_MS, false),
      review(3, "AC", now - DAY_MS, true, "word-to-pair"),
      review(4, "AC", now - 40 * DAY_MS, true),
    ];
    const pairToWord = buildMemoActivity(
      events,
      "30d",
      now,
      "pair-to-word",
    );
    expect(
      pairToWord.points.reduce((sum, point) => sum + point.total, 0),
    ).toBe(2);
    expect(
      pairToWord.points.find((point) => point.total > 0)?.accuracy,
    ).toBe(0.5);

    const combined = buildMemoActivity(events, "30d", now);
    expect(
      combined.points.reduce((sum, point) => sum + point.total, 0),
    ).toBe(3);

    const pairs = [
      pair("AB", {
        "pair-to-word": { nextReviewAt: now - 1 },
        "word-to-pair": { nextReviewAt: now + 2 * DAY_MS },
      }),
      pair("AC", { "pair-to-word": { nextReviewAt: now + 2 * DAY_MS } }),
      pair("AD", {
        word: "",
        "pair-to-word": { nextReviewAt: now + 20 * DAY_MS },
        "word-to-pair": { nextReviewAt: now - 1 },
      }),
    ];
    const forecast = buildMemoDueForecast(
      pairs,
      "pair-to-word",
      now,
      14,
    );
    expect(forecast.overdue).toBe(1);
    expect(forecast.days).toHaveLength(14);
    expect(
      forecast.days.reduce((sum, day) => sum + day.count, 0),
    ).toBe(1);

    const wordForecast = buildMemoDueForecast(
      pairs,
      "word-to-pair",
      now,
      14,
    );
    expect(wordForecast.overdue).toBe(0);
    expect(
      wordForecast.days.reduce((sum, day) => sum + day.count, 0),
    ).toBe(1);
  });

  it("counts a pair due exactly now as overdue without also forecasting it today", () => {
    const pairs = [
      pair("AB", { "pair-to-word": { nextReviewAt: now } }),
    ];
    const forecast = buildMemoDueForecast(pairs, "pair-to-word", now, 3);

    expect(forecast.overdue).toBe(1);
    expect(forecast.days[0].count).toBe(0);
    expect(forecast.backlogVsCapacity.backlogCount).toBe(1);
  });

  it("builds pair rows, coverage, and most-missed rankings per direction", () => {
    const pairs = [
      pair("AB", {
        "pair-to-word": {
          status: "learning",
          correctCount: 2,
          incorrectCount: 1,
          lastReviewed: now - DAY_MS,
        },
        "word-to-pair": {
          correctCount: 1,
          incorrectCount: 2,
          lastReviewed: now - DAY_MS,
        },
      }),
      pair("AC", {
        "pair-to-word": { correctCount: 1, incorrectCount: 4 },
      }),
      pair("CI"),
    ];
    const events = [
      review(1, "AB", now - DAY_MS, true),
      review(2, "AB", now - DAY_MS, false),
      review(3, "AB", now - DAY_MS, true, "word-to-pair"),
      review(4, "AC", now - 40 * DAY_MS, false),
    ];

    const rows = buildMemoPairRows(
      pairs,
      events,
      "30d",
      "C",
      "C",
      now,
      "pair-to-word",
    );
    const ab = rows.find((row) => row.pair.id === "AB");
    expect(ab).toMatchObject({
      kind: "both",
      attempts: 2,
      correct: 1,
      incorrect: 1,
      lifetimeAccuracy: 2 / 3,
    });

    const wordRows = buildMemoPairRows(
      pairs,
      events,
      "30d",
      "C",
      "C",
      now,
      "word-to-pair",
    );
    expect(
      wordRows.find((row) => row.pair.id === "AB"),
    ).toMatchObject({
      attempts: 1,
      correct: 1,
      incorrect: 0,
      lifetimeAccuracy: 1 / 3,
    });

    const coverage = buildMemoCoverage(
      pairs,
      "C",
      "C",
      "pair-to-word",
    );
    expect(coverage.edge).toMatchObject({ trained: 1, total: 462 });
    expect(coverage.corner).toMatchObject({ trained: 1, total: 420 });
    expect(coverage.reviewedPairs).toBe(2);

    expect(
      buildMemoMostMissed(pairs, 10, "pair-to-word").map(
        (row) => row.pair.id,
      ),
    ).toEqual(["AC", "AB"]);
    expect(
      buildMemoMostMissed(pairs, 10, "word-to-pair").map(
        (row) => row.pair.id,
      ),
    ).toEqual(["AB"]);
    expect(
      buildMemoMostMissed(pairs).map((row) => row.pair.id),
    ).toEqual(["AC", "AB"]);
    expect(memoReviewSourceLabel("reveal")).toBe("Revealed");
  });
});

describe("memo analytics extensions", () => {
  it("filters memo events by reset epoch per direction and can include pre-reset history", () => {
    const resetPairToWord = now - 5 * DAY_MS;
    const resetWordToPair = now - 2 * DAY_MS;
    const pairs = [
      {
        ...pair("AB"),
        resetAt: {
          "pair-to-word": resetPairToWord,
          "word-to-pair": resetWordToPair,
        },
      },
    ];
    const events = [
      review(1, "AB", now - 10 * DAY_MS, true),
      review(2, "AB", now - 4 * DAY_MS, false),
      review(3, "AB", now - DAY_MS, true),
      review(4, "AB", now - 3 * DAY_MS, true, "word-to-pair"),
      review(5, "AB", now - DAY_MS, true, "word-to-pair"),
    ];

    expect(
      filterMemoEventsByResetEpoch(events, pairs, "pair-to-word").map(
        (event) => event.id,
      ),
    ).toEqual([2, 3]);
    expect(
      filterMemoEventsByResetEpoch(events, pairs, "pair-to-word", true).map(
        (event) => event.id,
      ),
    ).toEqual([1, 2, 3]);
    expect(
      filterMemoEventsByResetEpoch(events, pairs, "word-to-pair").map(
        (event) => event.id,
      ),
    ).toEqual([5]);
    expect(
      filterMemoEventsByResetEpoch(events, pairs, "word-to-pair", true).map(
        (event) => event.id,
      ),
    ).toEqual([4, 5]);
  });

  it("separates typed-only from all-review retention and never pools directions", () => {
    const events = [
      review(1, "AB", now - 10_000, true, "pair-to-word", "typed"),
      review(2, "AB", now - 9_000, true, "pair-to-word", "typed"),
      review(3, "AB", now - 8_000, false, "pair-to-word", "typed"),
      review(4, "AB", now - 7_000, false, "pair-to-word", "reveal"),
      review(5, "AB", now - 6_000, false, "pair-to-word", "reveal"),
      review(6, "AB", now - 5_000, true, "word-to-pair", "typed"),
    ];

    const pairToWord = summarizeTrueVsAssistedRetention(
      events,
      "pair-to-word",
    );
    expect(pairToWord).toMatchObject({
      typedAttempts: 3,
      typedCorrect: 2,
      totalAttempts: 5,
      allCorrect: 2,
      revealCount: 2,
    });
    expect(pairToWord.typedOnlyAccuracy).toBeCloseTo(2 / 3);
    expect(pairToWord.allReviewAccuracy).toBeCloseTo(2 / 5);
    expect(pairToWord.revealRate).toBeCloseTo(0.4);

    const wordToPair = summarizeTrueVsAssistedRetention(events, "word-to-pair");
    expect(wordToPair).toMatchObject({
      typedAttempts: 1,
      typedCorrect: 1,
      totalAttempts: 1,
      allCorrect: 1,
      revealCount: 0,
    });
    expect(wordToPair.typedOnlyAccuracy).toBe(1);
  });

  it("never counts a reveal as correct even if a legacy row stored correct=true", () => {
    const events = [
      review(1, "AB", now - 10_000, true, "pair-to-word", "typed"),
      review(2, "AB", now - 9_000, true, "pair-to-word", "reveal"),
    ];

    const summary = summarizeTrueVsAssistedRetention(events, "pair-to-word");
    expect(summary).toMatchObject({
      typedAttempts: 1,
      typedCorrect: 1,
      totalAttempts: 2,
      allCorrect: 1,
      revealCount: 1,
    });
    expect(summary.allReviewAccuracy).toBe(0.5);

    const trend = buildMemoRetentionTrend(
      events,
      "7d",
      now,
      "pair-to-word",
    );
    const point = trend.points.find((candidate) => candidate.allAttempts > 0);
    expect(point).toMatchObject({
      allAttempts: 2,
      allCorrect: 1,
      revealCount: 1,
      revealRate: 0.5,
    });

    const matrix = buildMemoPairMatrix([pair("AB")], events, "pair-to-word", now);
    expect(matrix.cells[0][1]).toMatchObject({
      attempts: 2,
      typedAccuracy: 1,
      allAccuracy: 0.5,
    });
  });

  it("builds an ordered 24x24 matrix where AB and BA stay distinct", () => {
    const pairs = [pair("AB"), pair("BA"), pair("AC")];
    const events = [
      review(1, "AB", now - DAY_MS, true, "pair-to-word", "typed", {
        elapsedMs: 1000,
      }),
      review(2, "BA", now - DAY_MS, false, "pair-to-word", "typed", {
        elapsedMs: 2000,
      }),
      review(3, "AB", now - DAY_MS, false, "pair-to-word", "reveal", {
        elapsedMs: 500,
      }),
      review(4, "BA", now - DAY_MS, true, "word-to-pair", "typed"),
    ];

    const matrix = buildMemoPairMatrix(pairs, events, "pair-to-word", now);
    expect(matrix.cells).toHaveLength(24);
    expect(matrix.cells[0]).toHaveLength(24);

    const ab = matrix.cells[0][1];
    const ba = matrix.cells[1][0];
    expect(ab).toMatchObject({
      first: "A",
      second: "B",
      pairId: "AB",
      exists: true,
      sameLetter: false,
      attempts: 2,
    });
    expect(ba).toMatchObject({
      first: "B",
      second: "A",
      pairId: "BA",
      exists: true,
      sameLetter: false,
      attempts: 1,
    });
    expect(ab.typedAccuracy).toBe(1);
    expect(ab.allAccuracy).toBe(0.5);
    expect(ab.medianElapsedMs).toBe(1000);
    expect(ab.leechScore).toBeGreaterThan(0);
    expect(ba.typedAccuracy).toBe(0);
    expect(ba.medianElapsedMs).toBe(2000);
    expect(matrix.cells[0][0]).toMatchObject({
      pairId: "AA",
      sameLetter: true,
      exists: false,
    });

    expect(matrix.firstLetterMarginals).toHaveLength(24);
    expect(matrix.secondLetterMarginals).toHaveLength(24);
    expect(
      matrix.firstLetterMarginals.find((entry) => entry.letter === "A"),
    ).toMatchObject({ attempts: 2, accuracy: 0.5 });
    expect(
      matrix.secondLetterMarginals.find((entry) => entry.letter === "A"),
    ).toMatchObject({ attempts: 1, accuracy: 0 });
  });

  it("adds overdue age buckets and backlog vs capacity to the due forecast", () => {
    const pairs = [
      pair("AB", {
        "pair-to-word": { nextReviewAt: now - 2 * 60 * 60 * 1000 },
      }),
      pair("AC", { "pair-to-word": { nextReviewAt: now - 2 * DAY_MS } }),
      pair("AD", { "pair-to-word": { nextReviewAt: now - 5 * DAY_MS } }),
      pair("AE", { "pair-to-word": { nextReviewAt: now - 10 * DAY_MS } }),
      pair("AF", { "pair-to-word": { nextReviewAt: now + 2 * DAY_MS } }),
    ];
    const events = Array.from({ length: 28 }, (_, index) =>
      review(
        index + 1,
        "AB",
        now - 12 * DAY_MS + index * 60_000,
        true,
        "pair-to-word",
      ),
    );

    const forecast = buildMemoDueForecast(
      pairs,
      "pair-to-word",
      now,
      14,
      events,
    );

    expect(forecast.overdue).toBe(4);
    expect(forecast.overdueAgeBuckets.map((bucket) => bucket.count)).toEqual([
      1, 1, 1, 1,
    ]);
    expect(forecast.days).toHaveLength(14);
    expect(forecast.backlogVsCapacity).toMatchObject({
      backlogCount: 5,
      recentDailyThroughput: 2,
      capacityPerWeek: 14,
    });
    expect(forecast.backlogVsCapacity.daysToClear).toBeCloseTo(2.5);
  });

  it("computes per-pair direction asymmetry for typed accuracy and latency", () => {
    const pairs = [pair("AB"), pair("AC")];
    let id = 1;
    const events: MemoReviewEvent[] = [
      review(id++, "AB", now - 3_000, true, "pair-to-word", "typed", {
        elapsedMs: 1000,
      }),
      review(id++, "AB", now - 2_000, true, "pair-to-word", "typed", {
        elapsedMs: 1000,
      }),
      review(id++, "AB", now - 1_000, false, "pair-to-word", "typed", {
        elapsedMs: 1000,
      }),
      review(id++, "AB", now - 3_000, true, "word-to-pair", "typed", {
        elapsedMs: 2000,
      }),
      review(id++, "AB", now - 2_000, true, "word-to-pair", "typed", {
        elapsedMs: 2000,
      }),
      review(id++, "AB", now - 1_000, true, "word-to-pair", "typed", {
        elapsedMs: 2000,
      }),
      review(id++, "AC", now - 2_000, true, "pair-to-word", "typed"),
      review(id++, "AC", now - 1_000, true, "pair-to-word", "typed"),
      review(id++, "AC", now - 2_000, true, "word-to-pair", "typed"),
      review(id++, "AC", now - 1_000, true, "word-to-pair", "typed"),
    ];

    const rows = buildMemoDirectionAsymmetry(pairs, events, 3);
    expect(rows).toHaveLength(1);
    expect(rows[0].pairId).toBe("AB");
    expect(rows[0].accuracyGapPoints).toBeCloseTo((2 / 3 - 1) * 100);
    expect(rows[0].latencyGapMs).toBe(-1000);
  });

  it("ranks weak pairs with recency decay and finds most-improved pairs", () => {
    const pairs = [
      pair("AB", {
        "pair-to-word": {
          status: "learning",
          nextReviewAt: now - 5 * DAY_MS,
        },
      }),
      pair("AC", {
        "pair-to-word": {
          status: "learning",
          nextReviewAt: now - 5 * DAY_MS,
        },
      }),
      pair("AD", { "pair-to-word": { status: "mastered" } }),
      pair("AE"),
    ];
    const events = [
      review(1, "AB", now - DAY_MS, false),
      review(2, "AB", now - 2 * DAY_MS, false),
      review(3, "AB", now - 3 * DAY_MS, false),
      review(4, "AC", now - 60 * DAY_MS, false),
      review(5, "AC", now - 61 * DAY_MS, false),
      review(6, "AC", now - 62 * DAY_MS, false),
      review(7, "AD", now - DAY_MS, true),
      review(8, "AD", now - 2 * DAY_MS, true),
      review(9, "AD", now - 3 * DAY_MS, true),
      review(10, "AE", now - DAY_MS, false),
      review(11, "AE", now - 2 * DAY_MS, false),
    ];

    const ranked = rankWeakMemoPairs(pairs, events, "pair-to-word", now);
    expect(ranked.map((row) => row.pair.id)).toEqual(["AB", "AC", "AD"]);
    expect(ranked[0].leechScore).toBeGreaterThan(ranked[1].leechScore);
    expect(ranked[1].leechScore).toBeGreaterThan(ranked[2].leechScore);
    expect(ranked[0].overdueDays).toBeCloseTo(5);

    const resetPairs = [
      {
        ...pair("AB"),
        resetAt: { "pair-to-word": now - 2 * DAY_MS },
      },
    ];
    const resetEvents = [
      review(1, "AB", now - 5 * DAY_MS, false),
      review(2, "AB", now - DAY_MS, false),
    ];
    expect(
      rankWeakMemoPairs(resetPairs, resetEvents, "pair-to-word", now, {
        minAttempts: 1,
      }).map((row) => row.attempts),
    ).toEqual([1]);
    expect(
      rankWeakMemoPairs(resetPairs, resetEvents, "pair-to-word", now, {
        minAttempts: 1,
        includePreReset: true,
      }).map((row) => row.attempts),
    ).toEqual([2]);

    const improvedPairs = [pair("AB"), pair("BA")];
    const improvedEvents = [
      review(1, "AB", now - 20 * DAY_MS, true, "pair-to-word", "typed", {
        elapsedMs: 2000,
      }),
      review(
        2,
        "AB",
        now - 20 * DAY_MS + 1,
        false,
        "pair-to-word",
        "typed",
        { elapsedMs: 2000 },
      ),
      review(
        3,
        "AB",
        now - 20 * DAY_MS + 2,
        false,
        "pair-to-word",
        "typed",
        { elapsedMs: 2000 },
      ),
      review(4, "AB", now - 5 * DAY_MS, true, "pair-to-word", "typed", {
        elapsedMs: 1000,
      }),
      review(
        5,
        "AB",
        now - 5 * DAY_MS + 1,
        true,
        "pair-to-word",
        "typed",
        { elapsedMs: 1000 },
      ),
      review(
        6,
        "AB",
        now - 5 * DAY_MS + 2,
        true,
        "pair-to-word",
        "typed",
        { elapsedMs: 1000 },
      ),
      review(7, "BA", now - 20 * DAY_MS, true, "pair-to-word", "typed", {
        elapsedMs: 1000,
      }),
      review(
        8,
        "BA",
        now - 20 * DAY_MS + 1,
        true,
        "pair-to-word",
        "typed",
        { elapsedMs: 1000 },
      ),
      review(
        9,
        "BA",
        now - 20 * DAY_MS + 2,
        true,
        "pair-to-word",
        "typed",
        { elapsedMs: 1000 },
      ),
      review(10, "BA", now - 5 * DAY_MS, false, "pair-to-word", "typed", {
        elapsedMs: 2000,
      }),
      review(
        11,
        "BA",
        now - 5 * DAY_MS + 1,
        false,
        "pair-to-word",
        "typed",
        { elapsedMs: 2000 },
      ),
      review(
        12,
        "BA",
        now - 5 * DAY_MS + 2,
        false,
        "pair-to-word",
        "typed",
        { elapsedMs: 2000 },
      ),
    ];

    const improved = findMostImprovedPairs(
      improvedPairs,
      improvedEvents,
      "pair-to-word",
      now,
    );
    expect(improved.map((row) => row.pair.id)).toEqual(["AB"]);
    expect(improved[0].accuracyGainPoints).toBeCloseTo((1 - 1 / 3) * 100);
    expect(improved[0].latencyGainMs).toBe(1000);
  });

  it("buckets retention by captured interval and reports coverage", () => {
    const events: MemoReviewEvent[] = [];
    let id = 1;
    for (let index = 0; index < 30; index += 1) {
      events.push(
        review(
          id++,
          "AB",
          now - index * 60_000,
          index % 3 !== 0,
          "pair-to-word",
          "typed",
          { intervalBefore: 0 },
        ),
      );
    }
    for (let index = 0; index < 5; index += 1) {
      events.push(
        review(id++, "AB", now - index * 60_000, true, "pair-to-word", "typed", {
          intervalBefore: 3,
        }),
      );
    }
    events.push(
      review(id++, "AB", now, false, "pair-to-word", "typed", {
        intervalBefore: 90,
        scheduledIntervalDays: 60,
      }),
    );
    events.push(
      review(id++, "AB", now, true, "pair-to-word", "typed"),
    );
    events.push(
      review(id++, "AB", now, true, "word-to-pair", "typed", {
        intervalBefore: 0,
      }),
    );

    const retention = buildRetentionByInterval(events, "pair-to-word");
    expect(retention.totalCount).toBe(37);
    expect(retention.capturedCount).toBe(36);

    const byKey = new Map(
      retention.buckets.map((bucket) => [bucket.key, bucket]),
    );
    expect(byKey.get("new")).toMatchObject({
      attempts: 30,
      correct: 20,
      sufficient: true,
    });
    expect(byKey.get("new")?.accuracy).toBeCloseTo(20 / 30);
    expect(byKey.get("lt1d")).toMatchObject({
      attempts: 0,
      sufficient: false,
      accuracy: null,
    });
    expect(byKey.get("1-6d")).toMatchObject({ attempts: 5, sufficient: false });
    expect(byKey.get("1-6d")?.accuracy).toBeNull();
    expect(byKey.get("21d+")).toMatchObject({ attempts: 1, sufficient: false });
  });

  it("summarizes latency efficiency and speed-accuracy quadrants", () => {
    const events: MemoReviewEvent[] = [];
    let id = 1;
    for (let index = 0; index < 20; index += 1) {
      events.push(
        review(
          id++,
          "AB",
          now - index * 60_000,
          index < 15,
          "pair-to-word",
          "typed",
          { elapsedMs: 1000 },
        ),
      );
    }
    for (let index = 0; index < 3; index += 1) {
      events.push(
        review(id++, "CD", now - index * 60_000, true, "pair-to-word", "typed", {
          elapsedMs: 2000,
        }),
      );
    }
    events.push(review(id++, "AB", now, true, "pair-to-word", "typed"));
    events.push(
      review(id++, "AB", now, true, "word-to-pair", "typed", {
        elapsedMs: 100,
      }),
    );

    const efficiency = summarizeMemoLatencyAndEfficiency(
      events,
      "pair-to-word",
    );
    expect(efficiency.totalCount).toBe(24);
    expect(efficiency.capturedCount).toBe(23);
    expect(efficiency.medianElapsedMs).toBe(1000);
    expect(efficiency.p90ElapsedMs).toBeCloseTo(1800);
    expect(efficiency.correctPerMinute).toBeCloseTo(18 / (26000 / 60_000));
    expect(efficiency.quadrants).toEqual({
      "fast-accurate": 0,
      "slow-accurate": 1,
      "fast-inaccurate": 1,
      "slow-inaccurate": 0,
    });
    expect(
      efficiency.pairQuadrants.find((row) => row.pairId === "AB"),
    ).toMatchObject({ attempts: 20, quadrant: "fast-inaccurate" });
    expect(
      efficiency.pairQuadrants.find((row) => row.pairId === "CD"),
    ).toMatchObject({ attempts: 3, quadrant: "slow-accurate" });
  });

  it("analyzes lapses, late reviews, and recovery after failure", () => {
    const events = [
      review(1, "AB", now - 600_000, false, "pair-to-word", "typed", {
        intervalBefore: 2,
      }),
      review(2, "AB", now - 500_000, true, "pair-to-word", "typed", {
        intervalBefore: 2,
      }),
      review(3, "AB", now - 400_000, false, "pair-to-word", "typed", {
        intervalBefore: 2,
        scheduledIntervalDays: 1,
      }),
      review(4, "AB", now - 300_000, true, "pair-to-word", "typed", {
        intervalBefore: 3,
        scheduledIntervalDays: 1,
      }),
      review(5, "AB", now - 200_000, true, "pair-to-word", "typed", {
        intervalBefore: 1,
        scheduledIntervalDays: 1,
      }),
      review(6, "AB", now - 100_000, true, "pair-to-word", "typed", {
        intervalBefore: 0.5,
        scheduledIntervalDays: 1,
      }),
      review(7, "AB", now - 50_000, true, "pair-to-word", "typed", {
        intervalBefore: 0.5,
      }),
      review(8, "AB", now, true, "word-to-pair", "typed", {
        intervalBefore: 2,
      }),
    ];

    const lapses = analyzeMemoLapsesAndAdherence(events, "pair-to-word");
    expect(lapses).toMatchObject({
      totalCount: 7,
      intervalCapturedCount: 7,
      lapseOpportunities: 5,
      lapses: 2,
      scheduledCapturedCount: 4,
      lateReviewCount: 2,
      onTimeReviewCount: 2,
      recoveryOpportunities: 2,
      recoveries: 2,
    });
    expect(lapses.lapseRate).toBeCloseTo(2 / 5);
    expect(lapses.lateReviewRate).toBeCloseTo(0.5);
    expect(lapses.meanLateDays).toBeCloseTo(1.5);
    expect(lapses.recoveryRate).toBe(1);
  });

  it("measures sitting fatigue by order, sitting index, and time of day", () => {
    const base = new Date(2026, 9, 26, 10, 0).getTime();
    const events = [
      review(1, "AB", base, true, "pair-to-word", "typed", {
        orderIndex: 0,
        elapsedMs: 1000,
      }),
      review(2, "AB", base + 5 * 60_000, false, "pair-to-word", "typed", {
        orderIndex: 1,
        elapsedMs: 3000,
      }),
      review(3, "AB", base + 10 * 60_000, true, "pair-to-word", "typed", {
        orderIndex: 2,
        elapsedMs: 2000,
      }),
      review(4, "AB", base + 40 * 60_000, true, "pair-to-word", "typed", {
        orderIndex: 0,
        elapsedMs: 1500,
      }),
      review(5, "AB", base + 45 * 60_000, true, "pair-to-word", "typed", {
        orderIndex: 1,
        elapsedMs: 2500,
      }),
    ];

    const fatigue = analyzeMemoSittingFatigue(events, "pair-to-word");
    expect(fatigue.totalCount).toBe(5);
    expect(fatigue.capturedCount).toBe(5);

    expect(
      fatigue.byOrderIndex.find((bucket) => bucket.key === "0"),
    ).toMatchObject({
      attempts: 2,
      correct: 2,
      accuracy: 1,
      medianElapsedMs: 1250,
    });
    expect(
      fatigue.byOrderIndex.find((bucket) => bucket.key === "1"),
    ).toMatchObject({
      attempts: 2,
      correct: 1,
      accuracy: 0.5,
      medianElapsedMs: 2750,
    });
    expect(
      fatigue.bySittingIndex.map((bucket) => bucket.attempts),
    ).toEqual([2, 2, 1]);
    expect(fatigue.byTimeOfDay).toHaveLength(24);
    expect(
      fatigue.byTimeOfDay.find((bucket) => bucket.key === "10"),
    ).toMatchObject({
      attempts: 5,
      correct: 4,
      accuracy: 0.8,
      medianElapsedMs: 2000,
      sufficient: false,
    });
  });

  it("builds a direction-isolated consecutive retention trend with typed and all-review accuracy", () => {
    const events = [
      review(1, "AB", now - 2 * DAY_MS, true, "pair-to-word", "typed"),
      review(2, "AB", now - 2 * DAY_MS, false, "pair-to-word", "reveal"),
      review(3, "AB", now - DAY_MS, false, "pair-to-word", "typed"),
      review(4, "AB", now - DAY_MS, true, "word-to-pair", "typed"),
    ];

    const trend = buildMemoRetentionTrend(
      events,
      "7d",
      now,
      "pair-to-word",
    );
    expect(trend.summary).toMatchObject({
      typedAttempts: 2,
      typedCorrect: 1,
      totalAttempts: 3,
      allCorrect: 1,
      revealCount: 1,
    });
    const points = trend.points.filter((point) => point.allAttempts > 0);
    expect(points).toHaveLength(2);
    expect(points[0]).toMatchObject({
      typedAttempts: 1,
      typedCorrect: 1,
      allAttempts: 2,
      allCorrect: 1,
      revealCount: 1,
    });
    expect(points[0].typedAccuracy).toBe(1);
    expect(points[0].allAccuracy).toBe(0.5);
    expect(points[0].revealRate).toBe(0.5);
    expect(points[1]).toMatchObject({
      typedAttempts: 1,
      typedCorrect: 0,
      allAttempts: 1,
      allCorrect: 0,
    });
    expect(points[1].typedAccuracy).toBe(0);
    expect(points[1].revealRate).toBe(0);
  });

  it("excludes pre-reset reviews by default and includes them on request", () => {
    const resetAt = now - 2 * DAY_MS;
    const pairs = [
      {
        ...pair("AB", {
          "pair-to-word": { nextReviewAt: now - DAY_MS },
        }),
        resetAt: { "pair-to-word": resetAt },
      },
    ];
    const events = [
      review(1, "AB", resetAt - DAY_MS, false, "pair-to-word", "typed", {
        elapsedMs: 5000,
      }),
      review(2, "AB", resetAt - DAY_MS + 1, false, "word-to-pair", "typed", {
        elapsedMs: 5000,
      }),
      review(3, "AB", resetAt + 1000, true, "pair-to-word", "typed", {
        elapsedMs: 1000,
      }),
      review(4, "AB", resetAt + 2000, true, "pair-to-word", "typed", {
        elapsedMs: 1200,
      }),
      review(5, "AB", resetAt + 3000, true, "pair-to-word", "typed", {
        elapsedMs: 1400,
      }),
      review(6, "AB", resetAt + 4000, true, "word-to-pair", "typed", {
        elapsedMs: 2000,
      }),
      review(7, "AB", resetAt + 5000, true, "word-to-pair", "typed", {
        elapsedMs: 2200,
      }),
      review(8, "AB", resetAt + 6000, true, "word-to-pair", "typed", {
        elapsedMs: 2400,
      }),
    ];

    const defaultMatrix = buildMemoPairMatrix(
      pairs,
      events,
      "pair-to-word",
      now,
    );
    expect(defaultMatrix.cells[0][1].attempts).toBe(3);
    expect(defaultMatrix.cells[0][1].medianElapsedMs).toBe(1200);
    const allMatrix = buildMemoPairMatrix(
      pairs,
      events,
      "pair-to-word",
      now,
      true,
    );
    expect(allMatrix.cells[0][1].attempts).toBe(4);
    expect(allMatrix.cells[0][1].medianElapsedMs).toBe(1300);

    const asymmetry = buildMemoDirectionAsymmetry(pairs, events, 3);
    expect(asymmetry).toHaveLength(1);
    expect(asymmetry[0].accuracyGapPoints).toBe(25);
    expect(asymmetry[0].latencyGapMs).toBe(-1100);
    const allAsymmetry = buildMemoDirectionAsymmetry(pairs, events, 3, true);
    expect(allAsymmetry).toHaveLength(1);
    expect(allAsymmetry[0].accuracyGapPoints).toBe(0);
    expect(allAsymmetry[0].latencyGapMs).toBe(-1000);

    const forecast = buildMemoDueForecast(
      pairs,
      "pair-to-word",
      now,
      7,
      events,
    );
    expect(forecast.backlogVsCapacity.recentDailyThroughput).toBeCloseTo(3 / 14);
    const allForecast = buildMemoDueForecast(
      pairs,
      "pair-to-word",
      now,
      7,
      events,
      true,
    );
    expect(allForecast.backlogVsCapacity.recentDailyThroughput).toBeCloseTo(
      4 / 14,
    );
  });

  it("includes captured latency and due state for weak rows and fatigue sample requirements", () => {
    const pairs = [
      pair("AB", {
        "pair-to-word": { nextReviewAt: now - DAY_MS },
      }),
    ];
    const events = [
      review(1, "AB", now - 3 * 60_000, false, "pair-to-word", "typed", {
        elapsedMs: 1000,
        orderIndex: 0,
      }),
      review(2, "AB", now - 2 * 60_000, true, "pair-to-word", "typed", {
        elapsedMs: 3000,
        orderIndex: 1,
      }),
      review(3, "AB", now - 60_000, true, "pair-to-word", "reveal", {
        elapsedMs: 9000,
        orderIndex: 2,
      }),
      review(4, "AB", now - 50_000, true, "pair-to-word", "typed", {
        orderIndex: 0,
      }),
    ];

    const weak = rankWeakMemoPairs(pairs, events, "pair-to-word", now, {
      minAttempts: 1,
    });
    expect(weak[0]).toMatchObject({
      attempts: 4,
      typedAttempts: 3,
      medianElapsedMs: 2000,
      dueNow: true,
      overdueDays: 1,
    });

    const fatigue = analyzeMemoSittingFatigue(events, "pair-to-word");
    expect(fatigue.byOrderIndex[0]).toMatchObject({
      capturedCount: 1,
      required: 3,
      sufficient: false,
    });
  });

  it("builds full review log rows with nulls for uncaptured fields", () => {
    const pairs = [pair("AB", { word: "Alien" })];
    const sessions: Session[] = [
      {
        id: "s1",
        name: "Memo Session",
        trainerType: "memo",
        createdAt: now - DAY_MS,
        lastUsedAt: now,
      },
    ];
    const events = [
      review(1, "AB", now - 1000, true, "pair-to-word", "typed", {
        elapsedMs: 1200,
        intervalBefore: 2,
        scheduledIntervalDays: 3,
        wordSnapshot: "Apple",
        answer: "Apple",
        sessionId: "s1",
        subsetId: "sub",
        orderIndex: 0,
      }),
      review(2, "ZZ", now - 2000, false, "pair-to-word", "reveal"),
    ];

    const rows = buildMemoReviewRows(
      events,
      new Map(pairs.map((entry) => [entry.id, entry])),
      new Map(sessions.map((entry) => [entry.id, entry])),
    );

    expect(rows.map((row) => row.timestamp)).toEqual([now - 1000, now - 2000]);
    expect(rows[0]).toMatchObject({
      pairId: "AB",
      pairWord: "Alien",
      wordSnapshot: "Apple",
      answer: "Apple",
      elapsedMs: 1200,
      intervalBefore: 2,
      scheduledIntervalDays: 3,
      sessionId: "s1",
      sessionName: "Memo Session",
      subsetId: "sub",
      orderIndex: 0,
      pairExists: true,
      source: "typed",
      correct: true,
    });
    expect(rows[1]).toMatchObject({
      pairId: "ZZ",
      pairWord: null,
      wordSnapshot: null,
      answer: null,
      elapsedMs: null,
      intervalBefore: null,
      scheduledIntervalDays: null,
      sessionId: null,
      sessionName: null,
      pairExists: false,
      source: "reveal",
      correct: false,
    });
  });
});

describe("advanced memo analytics", () => {
  it("adds Wilson confidence intervals only to sufficient retention buckets", () => {
    const events: MemoReviewEvent[] = [];
    let id = 1;
    for (let index = 0; index < 30; index += 1) {
      events.push(
        review(id++, "AB", now - index * 60_000, index < 27, "pair-to-word", "typed", {
          intervalBefore: 3,
        }),
      );
    }
    for (let index = 0; index < 30; index += 1) {
      events.push(
        review(id++, "AB", now - index * 60_000, index < 15, "pair-to-word", "typed", {
          intervalBefore: 14,
        }),
      );
    }
    for (let index = 0; index < 10; index += 1) {
      events.push(
        review(id++, "AB", now - index * 60_000, true, "pair-to-word", "typed", {
          intervalBefore: 0.5,
        }),
      );
    }

    const retention = buildRetentionByInterval(events, "pair-to-word");
    const byKey = new Map(retention.buckets.map((bucket) => [bucket.key, bucket]));
    const oneToSix = byKey.get("1-6d");
    const sevenToTwenty = byKey.get("7-20d");
    const twelveHour = byKey.get("lt1d");

    expect(oneToSix?.sufficient).toBe(true);
    expect(oneToSix?.accuracy).toBeCloseTo(0.9);
    expect(oneToSix?.ciLow).not.toBeNull();
    expect(oneToSix?.ciHigh).not.toBeNull();
    expect(oneToSix?.ciLow ?? 1).toBeLessThan(0.9);
    expect(oneToSix?.ciHigh ?? 0).toBeGreaterThan(0.9);
    expect(oneToSix?.ciLow ?? -1).toBeGreaterThan(0.7);
    expect(oneToSix?.ciHigh ?? 2).toBeLessThan(0.99);
    expect(oneToSix?.meanIntervalDays).toBe(3);
    expect(sevenToTwenty?.accuracy).toBeCloseTo(0.5);
    expect(sevenToTwenty?.ciLow ?? 1).toBeLessThan(0.5);
    expect(sevenToTwenty?.ciHigh ?? 0).toBeGreaterThan(0.5);
    expect(sevenToTwenty?.meanIntervalDays).toBe(14);
    expect(twelveHour).toMatchObject({
      attempts: 10,
      sufficient: false,
      accuracy: null,
      ciLow: null,
      ciHigh: null,
      meanIntervalDays: 0.5,
    });
  });

  it("clamps Wilson intervals at 0 and 1 for perfect buckets", () => {
    const events = Array.from({ length: 30 }, (_, index) =>
      review(index + 1, "AB", now - index * 60_000, true, "pair-to-word", "typed", {
        intervalBefore: 3,
      }),
    );
    const allCorrect = buildRetentionByInterval(events, "pair-to-word");
    const correctBucket = allCorrect.buckets.find(
      (bucket) => bucket.key === "1-6d",
    );
    expect(correctBucket?.accuracy).toBe(1);
    expect(correctBucket?.ciLow).not.toBeNull();
    expect(correctBucket?.ciLow ?? 1).toBeLessThan(1);
    expect(correctBucket?.ciLow ?? 0).toBeGreaterThan(0.8);
    expect(correctBucket?.ciHigh).toBe(1);

    const allWrong = buildRetentionByInterval(
      events.map((event) => ({ ...event, correct: false })),
      "pair-to-word",
    );
    const wrongBucket = allWrong.buckets.find(
      (bucket) => bucket.key === "1-6d",
    );
    expect(wrongBucket?.accuracy).toBe(0);
    expect(wrongBucket?.ciLow).toBe(0);
    expect(wrongBucket?.ciHigh ?? 0).toBeGreaterThan(0);
    expect(wrongBucket?.ciHigh ?? 1).toBeLessThan(0.2);
  });

  it("builds a retention curve, estimates half-life, and gates the late-review penalty", () => {
    const events: MemoReviewEvent[] = [];
    let id = 1;
    for (let index = 0; index < 30; index += 1) {
      events.push(
        review(id++, "AB", now - index * 60_000, index < 27, "pair-to-word", "typed", {
          intervalBefore: 3,
          scheduledIntervalDays: 3,
        }),
      );
    }
    for (let index = 0; index < 30; index += 1) {
      events.push(
        review(id++, "AB", now - index * 60_000, index < 15, "pair-to-word", "typed", {
          intervalBefore: 14,
          scheduledIntervalDays: 14,
        }),
      );
    }
    for (let index = 0; index < 10; index += 1) {
      events.push(
        review(id++, "AB", now - index * 60_000, index < 2, "pair-to-word", "typed", {
          intervalBefore: 21,
          scheduledIntervalDays: 14,
        }),
      );
    }

    const curve = buildMemoRetentionCurve(events, "pair-to-word");

    expect(curve.sufficientBucketCount).toBe(2);
    expect(curve.points.map((point) => point.key)).toEqual([
      "1-6d",
      "7-20d",
    ]);
    expect(curve.points[0]).toMatchObject({
      meanIntervalDays: 3,
      accuracy: 0.9,
    });
    expect(curve.points[1]).toMatchObject({
      meanIntervalDays: 14,
      accuracy: 0.5,
    });
    expect(curve.points[0].ciLow).not.toBeNull();
    expect(curve.points[0].ciHigh).not.toBeNull();
    expect(curve.halfLifeDays).toBeCloseTo(12.97, 1);
    expect(curve.onTimeReviewCount).toBe(60);
    expect(curve.lateReviewCount).toBe(10);
    expect(curve.onTimeAccuracy).toBeCloseTo(0.7);
    expect(curve.lateAccuracy).toBeCloseTo(0.2);
    expect(curve.lateReviewPenalty).toBeCloseTo(0.5);
  });

  it("guards half-life and late-review penalty when gate thresholds are not met", () => {
    const onTimeOnly = Array.from({ length: 30 }, (_, index) =>
      review(index + 1, "AB", now - index * 60_000, true, "pair-to-word", "typed", {
        intervalBefore: 3,
        scheduledIntervalDays: 3,
      }),
    );
    const curve = buildMemoRetentionCurve(onTimeOnly, "pair-to-word");
    expect(curve.sufficientBucketCount).toBe(1);
    expect(curve.halfLifeDays).toBeNull();
    expect(curve.lateAccuracy).toBeNull();
    expect(curve.lateReviewPenalty).toBeNull();

    const tooFewScheduled = Array.from({ length: 30 }, (_, index) =>
      review(index + 1, "AB", now - index * 60_000, index < 27, "pair-to-word", "typed", {
        intervalBefore: 3,
        ...(index < 25
          ? { scheduledIntervalDays: index < 20 ? 3 : 2 }
          : {}),
      }),
    );
    const gated = buildMemoRetentionCurve(tooFewScheduled, "pair-to-word");
    expect(gated.points).toHaveLength(1);
    expect(gated.onTimeAccuracy).not.toBeNull();
    expect(gated.lateAccuracy).not.toBeNull();
    expect(gated.lateReviewPenalty).toBeNull();
  });

  it("aggregates confused typed answers case-insensitively by direction", () => {
    const pairs = [
      pair("AB", { word: "Apple" }),
      pair("BA", { word: "Banana" }),
    ];
    const events = [
      review(1, "AB", now - 5000, false, "pair-to-word", "typed", {
        wordSnapshot: "Apple",
        answer: "Aple",
      }),
      review(2, "AB", now - 4000, false, "pair-to-word", "typed", {
        wordSnapshot: "apple",
        answer: "aple",
      }),
      review(3, "AB", now - 3000, false, "pair-to-word", "typed", {
        answer: "Aple",
      }),
      review(4, "BA", now - 2000, false, "pair-to-word", "typed", {
        answer: "Nana",
      }),
      review(5, "BA", now - 1500, false, "pair-to-word", "typed"),
      review(6, "AB", now - 1000, true, "pair-to-word", "typed", {
        answer: "Apple",
      }),
      review(7, "AB", now - 900, false, "pair-to-word", "reveal", {
        answer: "Apple",
      }),
      review(8, " ab ", now - 800, false, "word-to-pair", "typed", {
        answer: "AC",
      }),
    ];

    const pairToWord = summarizeMemoConfusion(
      events,
      pairs,
      "pair-to-word",
    );
    expect(pairToWord.typedCount).toBe(6);
    expect(pairToWord.typedIncorrectCount).toBe(5);
    expect(pairToWord.capturedAnswerCount).toBe(4);
    expect(pairToWord.missingAnswerCount).toBe(1);
    expect(pairToWord.totalConfusions).toBe(4);
    expect(pairToWord.rows.map((row) => [row.expected, row.answer, row.count])).toEqual([
      ["Apple", "Aple", 3],
      ["Banana", "Nana", 1],
    ]);
    expect(pairToWord.rows[0]).toMatchObject({
      mode: "pair-to-word",
      share: 0.75,
      latestTimestamp: now - 3000,
    });

    const limited = summarizeMemoConfusion(events, pairs, "pair-to-word", 1);
    expect(limited.rows).toHaveLength(1);
    expect(limited.rows[0].answer).toBe("Aple");

    const wordToPair = summarizeMemoConfusion(events, pairs, "word-to-pair");
    expect(wordToPair.typedIncorrectCount).toBe(1);
    expect(wordToPair.rows[0]).toMatchObject({
      mode: "word-to-pair",
      expected: "AB",
      answer: "AC",
      count: 1,
      share: 1,
    });
  });

  it("reports missing captured answers instead of fabricating confusion rows", () => {
    const events = [
      review(1, "AB", now - 1000, false, "pair-to-word", "typed"),
      review(2, "AB", now - 500, false, "pair-to-word", "typed", {
        answer: "   ",
      }),
    ];
    const summary = summarizeMemoConfusion(events, [pair("AB")], "pair-to-word");

    expect(summary).toEqual({
      typedCount: 2,
      typedIncorrectCount: 2,
      capturedAnswerCount: 0,
      missingAnswerCount: 2,
      totalConfusions: 0,
      rows: [],
    });
  });
});
