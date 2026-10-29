import { describe, expect, it } from "vitest";
import type { Session, Solve } from "@/db/database";
import {
  buildTimerActivity,
  buildTimerAttemptSeries,
  buildTimerDistribution,
  buildTimerSessionSummaries,
  buildTimerSolveRows,
  buildTimerSplitSeries,
  calculateTimerTrendPercent,
  classifyTimerMode,
  summarizeTimerMode,
} from "./timer-analytics";

const now = new Date(2026, 9, 26, 12, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

function solve(overrides: Partial<Solve> = {}): Solve {
  return {
    sessionId: "session-1",
    trainerType: "timer",
    timestamp: now - DAY_MS,
    totalTimeMs: 10_000,
    penalty: "none",
    ...overrides,
  };
}

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: "session-1",
    name: "Practice",
    trainerType: "timer",
    createdAt: now - 10 * DAY_MS,
    lastUsedAt: now,
    ...overrides,
  };
}

describe("timer analytics", () => {
  it("classifies explicit and legacy timer modes", () => {
    expect(classifyTimerMode(solve({ timerMode: "single" }))).toBe("single");
    expect(
      classifyTimerMode(
        solve({ timerMode: "single", memoTimeMs: 4000, execTimeMs: 6000 }),
      ),
    ).toBe("single");
    expect(
      classifyTimerMode(solve({ memoTimeMs: 4000, execTimeMs: 6000 })),
    ).toBe("multi");
    expect(classifyTimerMode(solve())).toBe("single");
  });

  it("summarizes only the requested mode", () => {
    const solves = [
      solve({ totalTimeMs: 10_000, timerMode: "single" }),
      solve({ totalTimeMs: 20_000, timerMode: "single" }),
      solve({
        totalTimeMs: 30_000,
        timerMode: "multi",
        memoTimeMs: 12_000,
        execTimeMs: 18_000,
      }),
    ];

    const singles = summarizeTimerMode(solves, "single");
    expect(singles.totalCount).toBe(2);
    expect(singles.averageMs).toBe(15_000);
    expect(singles.medianMs).toBe(15_000);
    expect(singles.totalPracticeMs).toBe(30_000);
    expect(singles.memoShare).toBeNull();

    const multi = summarizeTimerMode(solves, "multi");
    expect(multi.totalCount).toBe(1);
    expect(multi.averageMemoMs).toBe(12_000);
    expect(multi.averageExecMs).toBe(18_000);
    expect(multi.memoShare).toBe(0.4);
  });

  it("builds attempt points with penalties, rolling averages, and downsizing", () => {
    const solves = Array.from({ length: 20 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: now - (20 - index) * 1000,
        totalTimeMs: 10_000 + index * 1000,
        penalty: index === 19 ? "DNF" : index === 18 ? "+2" : "none",
      }),
    );

    const points = buildTimerAttemptSeries(solves, "single", 10);
    expect(points).toHaveLength(10);
    expect(points.at(-1)?.dnf).toBe(true);
    expect(points.at(-1)?.timeMs).toBeNull();

    const full = buildTimerAttemptSeries(solves, "single");
    expect(full[17].timeMs).toBe(27_000);
    expect(full[18].timeMs).toBe(30_000);
    expect(full[5].rollingMeanMs).toBe(12_500);
    expect(full[11].ao12Ms).toBe(15_500);
  });

  it("builds split series only for valid multi solves", () => {
    const points = buildTimerSplitSeries([
      solve({
        timerMode: "multi",
        memoTimeMs: 5000,
        execTimeMs: 7000,
      }),
      solve({ timerMode: "multi", memoTimeMs: 5000, execTimeMs: 0 }),
      solve({
        timerMode: "multi",
        memoTimeMs: 5000,
        execTimeMs: 7000,
        penalty: "DNF",
      }),
    ]);

    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ memoTimeMs: 5000, execTimeMs: 7000 });
  });

  it("builds a distribution whose bins total every valid solve", () => {
    const bins = buildTimerDistribution(
      [
        solve({ totalTimeMs: 10_000 }),
        solve({ totalTimeMs: 15_000 }),
        solve({ totalTimeMs: 20_000 }),
        solve({ penalty: "DNF" }),
      ],
      "single",
      4,
    );

    expect(bins).toHaveLength(4);
    expect(bins.reduce((sum, bin) => sum + bin.count, 0)).toBe(3);
  });

  it("builds activity and session summaries in range", () => {
    const solves = [
      solve({ timestamp: now - DAY_MS, totalTimeMs: 10_000 }),
      solve({ timestamp: now - 2 * DAY_MS, totalTimeMs: 20_000 }),
      solve({ timestamp: now - 40 * DAY_MS, totalTimeMs: 30_000 }),
    ];
    const activity = buildTimerActivity(solves, "single", "30d", now);
    expect(activity.points.reduce((sum, point) => sum + point.attempts, 0)).toBe(
      2,
    );
    expect(
      activity.points.reduce((sum, point) => sum + point.practiceMs, 0),
    ).toBe(30_000);

    const sessions = buildTimerSessionSummaries(
      solves,
      [session(), session({ id: "another", name: "Sprint" })],
    );
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      id: "session-1",
      name: "Practice",
      count: 3,
      bestMs: 10_000,
      averageMs: 20_000,
      medianMs: 20_000,
    });
  });

  it("builds newest-first solve rows and a recent trend", () => {
    const rows = buildTimerSolveRows(
      [
        solve({ id: 1, timestamp: now - 2000, totalTimeMs: 10_000 }),
        solve({ id: 2, timestamp: now - 1000, totalTimeMs: 20_000 }),
      ],
      [session()],
    );
    expect(rows.map((row) => row.id)).toEqual([2, 1]);
    expect(rows[0].sessionName).toBe("Practice");

    const improving = Array.from({ length: 24 }, (_, index) =>
      solve({
        timestamp: now - (24 - index) * 1000,
        totalTimeMs: 20_000 - index * 500,
      }),
    );
    expect(calculateTimerTrendPercent(improving)).toBeLessThan(0);
    expect(calculateTimerTrendPercent(improving.slice(0, 5))).toBeNull();
  });
});
