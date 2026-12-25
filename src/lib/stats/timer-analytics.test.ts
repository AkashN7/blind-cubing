import { describe, expect, it } from "vitest";
import type { Session, Solve } from "@/db/database";
import {
  analyzeSittingDynamics,
  analyzeTimerTimeOfDay,
  buildTimerActivity,
  buildTimerAttemptSeries,
  buildTimerCompetitionSeries,
  buildTimerDistribution,
  buildTimerMilestones,
  buildTimerSessionSummaries,
  buildTimerSolveRows,
  buildTimerSplitSeries,
  calculateTimerTrendPercent,
  classifyTimerMode,
  groupTimerSittings,
  simulateTimerCompetition,
  summarizeMemoExecDecomposition,
  summarizeTimerMode,
  summarizeTimerRisk,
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

  it("adds rolling stats and PB flags and keeps PB markers when downsampling", () => {
    const simple = [10_000, 11_000, 12_000, 13_000, 14_000].map(
      (totalTimeMs, index) =>
        solve({
          timestamp: now - (5 - index) * 60_000,
          totalTimeMs,
        }),
    );
    const points = buildTimerAttemptSeries(simple, "single");
    expect(points.map((point) => point.isSinglePb)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(points[2]?.mo3Ms).toBe(11_000);
    expect(points[4]?.ao5Ms).toBe(12_000);
    expect(points[4]?.isAo5Pb).toBe(true);
    expect(points[4]?.rollingMeanMs).toBe(12_000);
    expect(points[4]?.rollingMedianMs).toBe(12_000);
    expect(points[4]?.rollingP25Ms).toBe(11_000);
    expect(points[4]?.rollingP75Ms).toBe(13_000);
    expect(points[4]?.ao50Ms).toBeNull();
    expect(points[4]?.ao100Ms).toBeNull();

    const hundred = Array.from({ length: 100 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: now - (100 - index) * 1000,
        totalTimeMs: 10_000,
      }),
    );
    const longSeries = buildTimerAttemptSeries(hundred, "single");
    expect(longSeries[11]?.isAo12Pb).toBe(true);
    expect(longSeries[49]?.ao50Ms).toBe(10_000);
    expect(longSeries[49]?.ao100Ms).toBeNull();
    expect(longSeries[99]?.ao100Ms).toBe(10_000);

    const marked = Array.from({ length: 30 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: now - (30 - index) * 60_000,
        totalTimeMs:
          index === 0
            ? 15_000
            : index === 15
              ? 10_000
              : 16_000 + index * 100,
      }),
    );
    const sampled = buildTimerAttemptSeries(marked, "single", 6);
    expect(sampled.length).toBeLessThanOrEqual(6);
    const pbPoint = sampled.find((point) => point.solveId === 16);
    expect(pbPoint).toBeDefined();
    expect(pbPoint?.isSinglePb).toBe(true);
    expect(pbPoint?.timeMs).toBe(10_000);
  });

  it("computes guarded percentiles, spread, blow-ups, and tail loss", () => {
    const linear = Array.from({ length: 20 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: now - (20 - index) * 1000,
        totalTimeMs: (index + 1) * 1000,
      }),
    );
    const risk = summarizeTimerRisk(linear, "single");
    expect(risk.sampleSize).toBe(20);
    expect(risk.p10Ms).toBeCloseTo(2900);
    expect(risk.p50Ms).toBeCloseTo(10_500);
    expect(risk.p90Ms).toBeCloseTo(18_100);
    expect(risk.p95Ms).toBeCloseTo(19_050);
    expect(risk.p99Ms).toBeNull();
    expect(risk.iqrMs).toBeCloseTo(9500);
    expect(risk.p90ToP50Ratio).toBeCloseTo(18_100 / 10_500);
    expect(risk.blowUpThresholdMs).toBeCloseTo(15_750);
    expect(risk.blowUpRate).toBeCloseTo(5 / 20);
    expect(risk.tailLossMs).toBeCloseTo(0);
    expect(risk.cv).not.toBeNull();
    expect(risk.currentDnfFreeStreak).toBe(20);
    expect(risk.bestDnfFreeStreak).toBe(20);
    expect(risk.cleanRoundProbability).toBe(1);
    expect(risk.maxDnfCluster).toBe(0);

    const hundred = Array.from({ length: 100 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: now - (100 - index) * 1000,
        totalTimeMs: 10_000,
      }),
    );
    expect(summarizeTimerRisk(hundred, "single").p99Ms).toBe(10_000);

    const small = summarizeTimerRisk(hundred.slice(0, 5), "single");
    expect(small.p10Ms).toBeNull();
    expect(small.p50Ms).toBeNull();
    expect(small.p95Ms).toBeNull();
    expect(small.iqrMs).toBeNull();
    expect(small.p99Ms).toBeNull();
    expect(small.blowUpThresholdMs).toBe(15_000);
    expect(small.blowUpRate).toBe(0);
    expect(small.tailLossMs).toBe(0);
  });

  it("tracks DNF streaks and clean-round probability chronologically", () => {
    const penalties = [
      "DNF",
      "DNF",
      "none",
      "none",
      "DNF",
      "none",
      "DNF",
      "DNF",
      "DNF",
      "none",
      "none",
      "none",
      "DNF",
      "none",
      "none",
      "none",
      "none",
      "none",
      "none",
      "none",
    ] as const;
    const solves = penalties.map((penalty, index) =>
      solve({
        id: index + 1,
        timestamp: now - (20 - index) * 1000,
        penalty,
        totalTimeMs: 10_000,
      }),
    );
    const risk = summarizeTimerRisk(solves, "single");
    expect(risk.dnfRate).toBeCloseTo(7 / 20);
    expect(risk.currentDnfFreeStreak).toBe(7);
    expect(risk.bestDnfFreeStreak).toBe(7);
    expect(risk.maxDnfCluster).toBe(3);
    expect(risk.cleanRoundProbability).toBeCloseTo(0.65 ** 3);
  });

  it("decomposes only multi-phase splits and correlates memo with execution", () => {
    const multi = Array.from({ length: 20 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: now - (30 - index) * 60_000,
        timerMode: "multi",
        totalTimeMs: 3000 + index * 100 + (5000 + index * 200),
        memoTimeMs: 3000 + index * 100,
        execTimeMs: 5000 + index * 200,
      }),
    );
    const allSolves = [
      ...multi,
      solve({
        id: 100,
        timestamp: now - 60_000,
        timerMode: "single",
        totalTimeMs: 99_000,
        memoTimeMs: 99_000,
        execTimeMs: 1000,
      }),
      solve({
        id: 101,
        timestamp: now - 50_000,
        timerMode: "multi",
        totalTimeMs: 10_000,
        memoTimeMs: 4000,
        execTimeMs: 0,
      }),
      solve({
        id: 102,
        timestamp: now - 40_000,
        timerMode: "multi",
        totalTimeMs: 14_000,
        memoTimeMs: 5000,
        execTimeMs: 9000,
        penalty: "DNF",
      }),
    ];
    const decomposition = summarizeMemoExecDecomposition(allSolves);
    expect(decomposition.sampleSize).toBe(21);
    expect(decomposition.memoMedianMs).toBe(4000);
    expect(decomposition.execMedianMs).not.toBeNull();
    expect(decomposition.memoP90Ms).not.toBeNull();
    expect(decomposition.memoIqrMs).not.toBeNull();
    expect(decomposition.execP90Ms).not.toBeNull();
    expect(decomposition.execIqrMs).not.toBeNull();
    expect(decomposition.memoCv).not.toBeNull();
    expect(decomposition.execCv).not.toBeNull();
    expect(decomposition.memoShareMedian).not.toBeNull();
    expect(decomposition.memoShareTrendSlope).not.toBeNull();
    expect(decomposition.pearsonR).toBeGreaterThan(0.98);
    expect(decomposition.scatterPoints).toHaveLength(21);
    expect(decomposition.scatterPoints[0]).toMatchObject({
      index: 1,
      solveId: 1,
      memoTimeMs: 3000,
      execTimeMs: 5000,
      dnf: false,
      penalty: "none",
    });
    expect(decomposition.scatterPoints[20]).toMatchObject({
      index: 21,
      solveId: 102,
      dnf: true,
      penalty: "DNF",
    });
    expect(
      decomposition.scatterPoints.some((point) => point.solveId === 100),
    ).toBe(false);
    expect(
      decomposition.scatterPoints.some((point) => point.solveId === 101),
    ).toBe(false);
  });

  it("groups solves into sittings when gaps exceed the threshold", () => {
    const base = now - 10 * 60 * 60 * 1000;
    const minute = 60_000;
    const solves = [
      solve({ id: 5, timestamp: base + 111 * minute, totalTimeMs: 14_000 }),
      solve({ id: 1, timestamp: base, totalTimeMs: 10_000 }),
      solve({
        id: 3,
        timestamp: base + 20 * minute,
        totalTimeMs: 30_000,
        penalty: "DNF",
      }),
      solve({ id: 2, timestamp: base + 10 * minute, totalTimeMs: 20_000 }),
      solve({ id: 4, timestamp: base + 65 * minute, totalTimeMs: 12_000 }),
    ];

    const sittings = groupTimerSittings(solves);
    expect(sittings).toHaveLength(2);
    expect(sittings[0]).toMatchObject({
      sittingIndex: 1,
      startedAt: base,
      endedAt: base + 65 * minute,
      solveCount: 4,
      validCount: 3,
      dnfCount: 1,
      medianMs: 12_000,
      bestMs: 10_000,
      gapBeforeMs: null,
    });
    expect(sittings[1]).toMatchObject({
      sittingIndex: 2,
      startedAt: base + 111 * minute,
      endedAt: base + 111 * minute,
      solveCount: 1,
      validCount: 1,
      dnfCount: 0,
      medianMs: 14_000,
      bestMs: 14_000,
      gapBeforeMs: 46 * minute,
    });
  });

  it("computes warm-up, fatigue slope, optimal length, and sitting recency", () => {
    const base = now - 5 * 60 * 60 * 1000;
    const minute = 60_000;
    const timesOne = [10_000, 9_000, 9_000, 10_000, 11_000, 12_000];
    const timesTwo = [8_000, 8_000, 9_000, 10_000, 11_000, 12_000];
    const solves = [
      ...timesOne.map((totalTimeMs, index) =>
        solve({
          id: index + 1,
          timestamp: base + index * minute,
          totalTimeMs,
        }),
      ),
      ...timesTwo.map((totalTimeMs, index) =>
        solve({
          id: index + 100,
          timestamp: base + 60 * minute + index * minute,
          totalTimeMs,
        }),
      ),
    ];
    const lastTimestamp = base + 65 * minute;
    const dynamics = analyzeSittingDynamics(
      solves,
      45 * minute,
      lastTimestamp + 5 * minute,
    );

    expect(dynamics.sittingCount).toBe(2);
    expect(dynamics.warmUpCurve).toHaveLength(6);
    expect(dynamics.warmUpCurve[0]).toMatchObject({
      solveIndex: 1,
      count: 2,
      validCount: 2,
      dnfCount: 0,
      medianMs: 9000,
      dnfRate: 0,
    });
    expect(dynamics.warmUpCurve[1]?.medianMs).toBe(8500);
    expect(dynamics.warmUpCurve[3]?.medianMs).toBe(10_000);
    expect(dynamics.fatigueSlopeMsPerSolve).toBeCloseTo(1000);
    expect(dynamics.optimalSittingLength).toEqual({
      solveCount: 6,
      sittingCount: 2,
      validCount: 12,
      medianMs: 10_000,
    });
    expect(dynamics.timeSinceLastSittingMs).toBe(5 * minute);

    const empty = analyzeSittingDynamics([], 45 * minute, now);
    expect(empty).toMatchObject({
      sittingCount: 0,
      warmUpCurve: [],
      fatigueSlopeMsPerSolve: null,
      optimalSittingLength: null,
      timeSinceLastSittingMs: null,
    });
  });

  it("buckets local hour and weekday with a guarded best hour", () => {
    const hourFourteen = Array.from({ length: 20 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: new Date(2026, 9, 26, 14, index).getTime(),
        totalTimeMs: 10_000,
        penalty: index === 0 ? "DNF" : "none",
      }),
    );
    const hourNine = Array.from({ length: 20 }, (_, index) =>
      solve({
        id: index + 100,
        timestamp: new Date(2026, 9, 26, 9, index).getTime(),
        totalTimeMs: 8000,
      }),
    );

    const analysis = analyzeTimerTimeOfDay([...hourFourteen, ...hourNine]);
    expect(analysis.hours).toHaveLength(24);
    expect(analysis.weekdays).toHaveLength(7);
    expect(analysis.hours[14]).toMatchObject({
      hour: 14,
      count: 20,
      validCount: 19,
      medianMs: 10_000,
      dnfRate: 0.05,
    });
    expect(analysis.hours[9]).toMatchObject({
      hour: 9,
      count: 20,
      validCount: 20,
      medianMs: 8000,
      dnfRate: 0,
    });
    expect(analysis.hours[0]).toMatchObject({
      hour: 0,
      count: 0,
      validCount: 0,
      medianMs: null,
      dnfRate: 0,
    });
    const weekday = new Date(2026, 9, 26).getDay();
    expect(analysis.weekdays[weekday]).toMatchObject({
      weekday,
      count: 40,
      validCount: 39,
      dnfRate: 1 / 40,
    });
    expect(analysis.bestHour).toBe(9);

    const sparse = Array.from({ length: 19 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: new Date(2026, 9, 26, 10, index).getTime(),
        totalTimeMs: 10_000,
      }),
    );
    expect(analyzeTimerTimeOfDay(sparse).bestHour).toBeNull();
  });

  it("guards best hour by valid sample count rather than including DNFs", () => {
    const mostlyDnf = Array.from({ length: 20 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: new Date(2026, 9, 26, 8, index).getTime(),
        totalTimeMs: 1_000,
        penalty: index === 0 ? "none" : "DNF",
      }),
    );
    const validHour = Array.from({ length: 20 }, (_, index) =>
      solve({
        id: 100 + index,
        timestamp: new Date(2026, 9, 26, 10, index).getTime(),
        totalTimeMs: 5_000,
      }),
    );

    expect(
      analyzeTimerTimeOfDay([...mostlyDnf, ...validHour]).bestHour,
    ).toBe(10);
  });

  it("builds PB history and sub-X milestones with gaps between PBs", () => {
    const base = new Date(2026, 0, 1, 12, 0, 0, 0).getTime();
    const solves = Array.from({ length: 101 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: base + index * DAY_MS,
        totalTimeMs: index === 100 ? 50_000 : 70_000,
      }),
    );

    const milestones = buildTimerMilestones(solves);
    const singles = milestones.pbHistory.filter(
      (item) => item.kind === "single",
    );
    expect(singles).toHaveLength(2);
    expect(singles[0]).toMatchObject({
      kind: "single",
      valueMs: 70_000,
      solveIndex: 1,
      solvesSinceLastPb: null,
      daysSinceLastPb: null,
    });
    expect(singles[1]).toMatchObject({
      kind: "single",
      valueMs: 50_000,
      solveIndex: 101,
      solvesSinceLastPb: 100,
      daysSinceLastPb: 100,
    });
    expect(singles[1]?.dayKey).toBeTruthy();
    expect(
      milestones.pbHistory.find((item) => item.kind === "mo3")?.solveIndex,
    ).toBe(3);
    expect(
      milestones.pbHistory.find((item) => item.kind === "ao5")?.solveIndex,
    ).toBe(5);
    expect(
      milestones.pbHistory.find((item) => item.kind === "ao12")?.solveIndex,
    ).toBe(12);
    expect(
      milestones.pbHistory.find((item) => item.kind === "ao50")?.solveIndex,
    ).toBe(50);
    expect(
      milestones.pbHistory.find((item) => item.kind === "ao100"),
    ).toMatchObject({ valueMs: 70_000, solveIndex: 100 });

    const mo3Records = milestones.pbHistory.filter(
      (item) => item.kind === "mo3",
    );
    expect(mo3Records).toHaveLength(2);
    expect(mo3Records[1]?.solveIndex).toBe(101);
    expect(mo3Records[1]?.valueMs).toBeCloseTo(190_000 / 3);

    expect(milestones.subXMilestones.map((item) => item.label)).toEqual([
      "Sub-120s",
      "Sub-90s",
      "Sub-60s",
    ]);
    expect(milestones.subXMilestones[0]).toMatchObject({
      thresholdMs: 120_000,
      valueMs: 70_000,
      solveIndex: 1,
    });
    expect(milestones.subXMilestones[2]).toMatchObject({
      thresholdMs: 60_000,
      valueMs: 50_000,
      solveIndex: 101,
    });
  });
});

describe("timer competition analytics", () => {
  it("builds rolling bo3, mo3, DNF rate, and clean-round probability", () => {
    const solves = [
      solve({ id: 4, timestamp: now + 3_000, totalTimeMs: 5_000, penalty: "+2" }),
      solve({ id: 1, timestamp: now, totalTimeMs: 10_000 }),
      solve({ id: 2, timestamp: now + 1_000, totalTimeMs: 20_000 }),
      solve({ id: 3, timestamp: now + 2_000, totalTimeMs: 30_000 }),
    ];

    const series = buildTimerCompetitionSeries(solves);

    expect(series.map((point) => point.index)).toEqual([1, 2, 3, 4]);
    expect(series.map((point) => point.solveId)).toEqual([1, 2, 3, 4]);
    expect(series[0]).toMatchObject({
      bo3Ms: null,
      mo3Ms: null,
      dnfRate: 0,
      cleanRoundProbability: 1,
    });
    expect(series[1]).toMatchObject({ bo3Ms: null, mo3Ms: null });
    expect(series[2].bo3Ms).toBe(10_000);
    expect(series[2].mo3Ms).toBe(20_000);
    expect(series[3].bo3Ms).toBe(7_000);
    expect(series[3].mo3Ms).toBeCloseTo((20_000 + 30_000 + 7_000) / 3);
    expect(series[3].dnfRate).toBe(0);

    const withDnf = buildTimerCompetitionSeries(
      [
        solve({ id: 1, timestamp: now, totalTimeMs: 30_000 }),
        solve({ id: 2, timestamp: now + 1_000, totalTimeMs: 20_000 }),
        solve({ id: 3, timestamp: now + 2_000, totalTimeMs: 10_000 }),
        solve({ id: 4, timestamp: now + 3_000, totalTimeMs: 5_000, penalty: "DNF" }),
        solve({ id: 5, timestamp: now + 4_000, totalTimeMs: 6_000, penalty: "DNF" }),
        solve({ id: 6, timestamp: now + 5_000, totalTimeMs: 7_000, penalty: "DNF" }),
      ],
      undefined,
      2,
    );
    expect(withDnf[2]).toMatchObject({ bo3Ms: 10_000, mo3Ms: 20_000 });
    expect(withDnf[3]).toMatchObject({
      bo3Ms: 10_000,
      mo3Ms: null,
      dnfRate: 0.5,
      cleanRoundProbability: 0.125,
    });
    expect(withDnf[4]).toMatchObject({
      bo3Ms: 10_000,
      mo3Ms: null,
      dnfRate: 1,
      cleanRoundProbability: 0,
    });
    expect(withDnf[5]).toMatchObject({
      bo3Ms: null,
      mo3Ms: null,
      dnfRate: 1,
      cleanRoundProbability: 0,
    });
  });

  it("filters competition series by timer mode and preserves window bounds", () => {
    const solves = [
      solve({ id: 1, timestamp: now, totalTimeMs: 10_000, timerMode: "single" }),
      solve({
        id: 2,
        timestamp: now + 1_000,
        totalTimeMs: 20_000,
        timerMode: "multi",
        memoTimeMs: 8_000,
        execTimeMs: 12_000,
      }),
      solve({ id: 3, timestamp: now + 2_000, totalTimeMs: 5_000, penalty: "DNF", timerMode: "single" }),
    ];

    const singles = buildTimerCompetitionSeries(solves, "single", 1);
    expect(singles).toHaveLength(2);
    expect(singles[0]).toMatchObject({ solveId: 1, dnfRate: 0 });
    expect(singles[1]).toMatchObject({
      solveId: 3,
      bo3Ms: null,
      mo3Ms: null,
      dnfRate: 1,
      cleanRoundProbability: 0,
    });
  });

  it("simulates seeded best-of-3 competition rounds deterministically", () => {
    const solves = [
      solve({ id: 1, timestamp: now, totalTimeMs: 15_000 }),
      solve({ id: 2, timestamp: now + 1_000, totalTimeMs: 15_000 }),
      solve({ id: 3, timestamp: now + 2_000, totalTimeMs: 15_000 }),
    ];

    const first = simulateTimerCompetition(solves, {
      simulations: 200,
      seed: 42,
    });
    const second = simulateTimerCompetition(solves, {
      simulations: 200,
      seed: 42,
    });

    expect(second).toEqual(first);
    expect(first).toMatchObject({
      sampleSize: 3,
      validSampleSize: 3,
      dnfRate: 0,
      simulations: 200,
      seed: 42,
      successRate: 1,
      cleanRate: 1,
      meanBestMs: 15_000,
    });
    expect(first.bestTimePercentiles).toEqual({
      p10Ms: 15_000,
      p25Ms: 15_000,
      p50Ms: 15_000,
      p75Ms: 15_000,
      p90Ms: 15_000,
    });
  });

  it("samples empirical DNF rate and valid times for simulation outcomes", () => {
    const solves = [
      solve({ id: 1, timestamp: now, totalTimeMs: 10_000 }),
      solve({ id: 2, timestamp: now + 1_000, totalTimeMs: 5_000, penalty: "DNF" }),
    ];

    const simulation = simulateTimerCompetition(solves, { simulations: 2000 });

    expect(simulation.sampleSize).toBe(2);
    expect(simulation.validSampleSize).toBe(1);
    expect(simulation.dnfRate).toBe(0.5);
    expect(simulation.successRate).not.toBeNull();
    expect(simulation.cleanRate).not.toBeNull();
    expect(simulation.successRate ?? 0).toBeCloseTo(7 / 8, 1);
    expect(simulation.cleanRate ?? 0).toBeCloseTo(1 / 8, 1);
    expect(simulation.successRate ?? 0).toBeGreaterThan(
      simulation.cleanRate ?? 0,
    );
    expect(simulation.meanBestMs).toBe(10_000);
    expect(simulation.bestTimePercentiles.p50Ms).toBe(10_000);
    expect(simulation.bestTimePercentiles.p10Ms).toBe(10_000);
    expect(simulation.bestTimePercentiles.p90Ms).toBe(10_000);
  });

  it("handles empty, all-DNF, and mode-filtered simulation inputs", () => {
    const empty = simulateTimerCompetition([], { simulations: 50 });
    expect(empty).toMatchObject({
      sampleSize: 0,
      validSampleSize: 0,
      dnfRate: null,
      simulations: 50,
      successRate: null,
      cleanRate: null,
      meanBestMs: null,
    });
    expect(empty.bestTimePercentiles.p50Ms).toBeNull();

    const allDnf = simulateTimerCompetition(
      [
        solve({ id: 1, timestamp: now, penalty: "DNF" }),
        solve({ id: 2, timestamp: now + 1_000, penalty: "DNF" }),
      ],
      { simulations: 50 },
    );
    expect(allDnf).toMatchObject({
      sampleSize: 2,
      validSampleSize: 0,
      dnfRate: 1,
      successRate: 0,
      cleanRate: 0,
      meanBestMs: null,
    });

    const filtered = simulateTimerCompetition(
      [
        solve({ id: 1, timestamp: now, totalTimeMs: 12_000, timerMode: "single" }),
        solve({
          id: 2,
          timestamp: now + 1_000,
          totalTimeMs: 20_000,
          penalty: "DNF",
          timerMode: "multi",
          memoTimeMs: 8_000,
          execTimeMs: 12_000,
        }),
      ],
      { mode: "single", simulations: 20 },
    );
    expect(filtered).toMatchObject({
      sampleSize: 1,
      validSampleSize: 1,
      dnfRate: 0,
      successRate: 1,
      cleanRate: 1,
      meanBestMs: 12_000,
    });
  });
});
