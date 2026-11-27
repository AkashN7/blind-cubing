import { describe, expect, it } from "vitest";
import type { MemoReviewEvent, Solve } from "@/db/database";
import { buildTrainingActivity } from "./overview";

const now = new Date(2026, 9, 26, 12, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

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
