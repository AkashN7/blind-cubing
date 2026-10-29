import { describe, expect, it } from "vitest";
import type { MemoPair, MemoReviewEvent } from "@/db/database";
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

function pair(id: string, overrides: Partial<MemoPair> = {}): MemoPair {
  return {
    id,
    word: `Word ${id}`,
    status: "new",
    correctCount: 0,
    incorrectCount: 0,
    ...overrides,
  };
}

function review(
  id: number,
  pairId: string,
  timestamp: number,
  correct: boolean,
  source: MemoReviewEvent["source"] = "typed",
): MemoReviewEvent {
  return { id, pairId, timestamp, correct, source };
}

describe("memo analytics", () => {
  it("summarizes pairs, due load, and lifetime accuracy", () => {
    const pairs = [
      pair("AB", {
        status: "learning",
        correctCount: 3,
        incorrectCount: 1,
        nextReviewAt: now - 1,
      }),
      pair("AC", {
        status: "mastered",
        correctCount: 5,
        incorrectCount: 0,
        nextReviewAt: now + 3 * DAY_MS,
      }),
      pair("AD"),
    ];

    const snapshot = summarizeMemoSnapshot(pairs, now);
    expect(snapshot).toMatchObject({
      total: 3,
      reviewed: 2,
      newCount: 1,
      dueNow: 1,
      dueSoon: 2,
      lifetimeCorrect: 8,
      lifetimeIncorrect: 1,
    });
    expect(snapshot.masteredRate).toBeCloseTo(1 / 3);
    expect(snapshot.lifetimeAccuracy).toBeCloseTo(8 / 9);

    expect(buildMemoStatusBreakdown(pairs).map((item) => item.count)).toEqual([
      1, 1, 0, 1,
    ]);
  });

  it("summarizes current versus previous review periods", () => {
    const events = [
      review(1, "AB", now - DAY_MS, true),
      review(2, "AB", now - 2 * DAY_MS, false, "reveal"),
      review(3, "AC", now - 40 * DAY_MS, true),
    ];

    const summary = summarizeMemoReviews(events, "30d", now);
    expect(summary.current).toMatchObject({
      total: 2,
      correct: 1,
      incorrect: 1,
      uniquePairs: 1,
      reveals: 1,
    });
    expect(summary.current.accuracy).toBe(0.5);
    expect(summary.previous).toMatchObject({ total: 1, correct: 1 });
  });

  it("builds review activity and a due forecast", () => {
    const events = [
      review(1, "AB", now - DAY_MS, true),
      review(2, "AB", now - DAY_MS, false),
      review(3, "AC", now - 40 * DAY_MS, true),
    ];
    const activity = buildMemoActivity(events, "30d", now);
    expect(activity.points.reduce((sum, point) => sum + point.total, 0)).toBe(2);
    expect(
      activity.points.find((point) => point.total > 0)?.accuracy,
    ).toBe(0.5);

    const forecast = buildMemoDueForecast(
      [
        pair("AB", { nextReviewAt: now - 1 }),
        pair("AC", { nextReviewAt: now + 2 * DAY_MS }),
        pair("AD", { nextReviewAt: now + 20 * DAY_MS }),
      ],
      now,
      14,
    );
    expect(forecast.overdue).toBe(1);
    expect(forecast.days).toHaveLength(14);
    expect(forecast.days.reduce((sum, day) => sum + day.count, 0)).toBe(1);
  });

  it("builds pair rows, coverage, and most-missed rankings", () => {
    const pairs = [
      pair("AB", {
        status: "learning",
        correctCount: 2,
        incorrectCount: 1,
        lastReviewed: now - DAY_MS,
      }),
      pair("AC", { correctCount: 1, incorrectCount: 4 }),
      pair("CI"),
    ];
    const events = [
      review(1, "AB", now - DAY_MS, true),
      review(2, "AB", now - DAY_MS, false),
      review(3, "AC", now - 40 * DAY_MS, false),
    ];

    const rows = buildMemoPairRows(
      pairs,
      events,
      "30d",
      "C",
      "C",
      now,
    );
    const ab = rows.find((row) => row.pair.id === "AB");
    expect(ab).toMatchObject({
      kind: "both",
      attempts: 2,
      correct: 1,
      incorrect: 1,
      lifetimeAccuracy: 2 / 3,
    });

    const coverage = buildMemoCoverage(pairs, "C", "C");
    expect(coverage.edge).toMatchObject({ trained: 1, total: 462 });
    expect(coverage.corner).toMatchObject({ trained: 1, total: 420 });
    expect(coverage.reviewedPairs).toBe(2);

    const missed = buildMemoMostMissed(pairs);
    expect(missed.map((row) => row.pair.id)).toEqual(["AC", "AB"]);
    expect(memoReviewSourceLabel("reveal")).toBe("Revealed");
  });
});
