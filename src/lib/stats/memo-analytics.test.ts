import { describe, expect, it } from "vitest";
import type {
  MemoPair,
  MemoReviewEvent,
  MemoTrainingMode,
  MemoTrainingProgress,
} from "@/db/database";
import {
  buildMemoActivity,
  buildMemoCoverage,
  buildMemoDueForecast,
  buildMemoMostMissed,
  buildMemoPairRows,
  buildMemoStatusBreakdown,
  memoReviewSourceLabel,
  summarizeMemoReviews,
  summarizeMemoSnapshot,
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
): MemoReviewEvent {
  return { id, pairId, mode, timestamp, correct, source };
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
      now,
      14,
      "pair-to-word",
    );
    expect(forecast.overdue).toBe(1);
    expect(forecast.days).toHaveLength(14);
    expect(
      forecast.days.reduce((sum, day) => sum + day.count, 0),
    ).toBe(1);

    const wordForecast = buildMemoDueForecast(
      pairs,
      now,
      14,
      "word-to-pair",
    );
    expect(wordForecast.overdue).toBe(0);
    expect(
      wordForecast.days.reduce((sum, day) => sum + day.count, 0),
    ).toBe(1);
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
