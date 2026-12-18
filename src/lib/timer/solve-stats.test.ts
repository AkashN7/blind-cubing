import { describe, expect, it } from "vitest";
import {
  applyPenaltyToTime,
  calculateAo5,
  calculateAo12,
  calculateAo50,
  calculateAo100,
  calculateAverageOfN,
  calculateBestRollingAverage,
  calculateMeanOf3,
  formatDuration,
  summarizeTimerStats,
} from "./solve-stats";

describe("timer stats helpers", () => {
  it("formats durations for display", () => {
    expect(formatDuration(1234)).toBe("1.23s");
    expect(formatDuration(75_000)).toBe("1:15.00");
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe("DNF");
  });

  it("applies penalties consistently", () => {
    expect(applyPenaltyToTime(5000, "none")).toBe(5000);
    expect(applyPenaltyToTime(5000, "+2")).toBe(7000);
    expect(applyPenaltyToTime(5000, "DNF")).toBe(Number.POSITIVE_INFINITY);
  });

  it("computes ao5, ao12, and ao100 from a solve set", () => {
    const ao5Values = [1000, 1100, 1150, 1200, 1300];
    const ao12Values = [1000, 1100, 1150, 1170, 1180, 1200, 1210, 1230, 1250, 1280, 1290, 1300];
    const ao100Values = Array.from(
      { length: 100 },
      (_, index) => 1000 + index * 10,
    );

    expect(calculateAo5(ao5Values)).toBeCloseTo(1150, 0);
    expect(calculateAo12(ao12Values)).toBeCloseTo(1206, 0);
    expect(calculateAo100(ao100Values)).toBeCloseTo(1495, 0);
    expect(calculateAo100(ao100Values.slice(1))).toBeNull();
  });

  it("computes ao50 and mean of 3", () => {
    const ao50Values = Array.from(
      { length: 50 },
      (_, index) => 1000 + index * 10,
    );

    expect(calculateAo50(ao50Values)).toBeCloseTo(1245, 0);
    expect(calculateAo50(ao50Values.slice(1))).toBeNull();

    expect(calculateMeanOf3([1000, 2000, 3000])).toBe(2000);
    expect(calculateMeanOf3([1000, 2000, 3000, 4000])).toBe(3000);
    expect(calculateMeanOf3([1000, 2000])).toBeNull();
  });

  it("returns an infinite mean of 3 when the latest window has a DNF", () => {
    expect(
      calculateMeanOf3([1000, 2000, Number.POSITIVE_INFINITY]),
    ).toBe(Number.POSITIVE_INFINITY);
    expect(calculateMeanOf3([1000, 2000, Number.NaN])).toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  it("finds the best finite rolling average and its ending index", () => {
    const times = [1000, 2000, 3000, Number.POSITIVE_INFINITY, 2500];

    expect(calculateBestRollingAverage(times, 3, "mean")).toEqual({
      value: 2000,
      endIndex: 2,
    });
    expect(calculateBestRollingAverage(times, 3)).toEqual({
      value: 2000,
      endIndex: 2,
    });
  });

  it("skips infinite mean windows but trims one DNF in WCA mode", () => {
    const times = [1000, 2000, Number.POSITIVE_INFINITY, 1500, 1600];

    expect(calculateBestRollingAverage(times, 3, "mean")).toEqual({
      value: Number.POSITIVE_INFINITY,
      endIndex: 2,
    });
    expect(calculateBestRollingAverage(times, 3, "wca")).toEqual({
      value: 1600,
      endIndex: 4,
    });
  });

  it("returns infinity at the first window when no finite window exists", () => {
    expect(
      calculateBestRollingAverage(
        [
          Number.POSITIVE_INFINITY,
          Number.POSITIVE_INFINITY,
          Number.POSITIVE_INFINITY,
        ],
        3,
        "mean",
      ),
    ).toEqual({
      value: Number.POSITIVE_INFINITY,
      endIndex: 2,
    });
  });

  it("supports mean mode for small windows and rejects invalid windows", () => {
    expect(calculateBestRollingAverage([5000, 3000, 4000, 2000], 2, "mean")).toEqual({
      value: 3000,
      endIndex: 3,
    });
    expect(calculateBestRollingAverage([1000, 2000, 3000], 2)).toBeNull();
    expect(calculateBestRollingAverage([1000, 2000], 3)).toBeNull();
    expect(calculateBestRollingAverage([1000, 2000, 3000], 0)).toBeNull();
  });

  it("uses the most recent window instead of the best sorted window", () => {
    const values = [100, 200, 300, 400, 500, 600];

    expect(calculateAverageOfN(values, 5)).toBe(400);
    expect(calculateAverageOfN(values, 4)).toBe(450);
    expect(calculateAverageOfN(values, 2)).toBeNull();
  });

  it("treats one DNF as the trimmed worst result and two DNFs as an infinite average", () => {
    const oneDnf = [1000, 1100, 1200, 1300, Number.POSITIVE_INFINITY];
    const twoDnfs = [
      1000,
      1100,
      1200,
      Number.POSITIVE_INFINITY,
      Number.POSITIVE_INFINITY,
    ];

    expect(calculateAo5(oneDnf)).toBe(1200);
    expect(calculateAo5(twoDnfs)).toBe(Number.POSITIVE_INFINITY);
  });

  it("orders timestamped solves chronologically before averaging", () => {
    const summary = summarizeTimerStats([
      { totalTimeMs: 6000, timestamp: 6 },
      { totalTimeMs: 5000, timestamp: 5 },
      { totalTimeMs: 4000, timestamp: 4 },
      { totalTimeMs: 3000, timestamp: 3 },
      { totalTimeMs: 2000, timestamp: 2 },
      { totalTimeMs: 1000, timestamp: 1 },
    ]);

    expect(summary.ao5Ms).toBe(4000);
    expect(summary.ao12Ms).toBeNull();
    expect(summary.ao100Ms).toBeNull();
  });

  it("summarizes DNFs, penalties, and split times", () => {
    const summary = summarizeTimerStats([
      {
        totalTimeMs: 5000,
        memoTimeMs: 2000,
        execTimeMs: 3000,
        timestamp: 1,
      },
      { totalTimeMs: 6000, penalty: "DNF", timestamp: 2 },
      {
        totalTimeMs: 7000,
        penalty: "+2",
        memoTimeMs: 2500,
        execTimeMs: 4500,
        timestamp: 3,
      },
    ]);

    expect(summary.count).toBe(2);
    expect(summary.totalCount).toBe(3);
    expect(summary.bestMs).toBe(5000);
    expect(summary.averageMs).toBe(7000);
    expect(summary.dnfCount).toBe(1);
    expect(summary.dnfRate).toBeCloseTo(1 / 3);
    expect(summary.splitCount).toBe(2);
    expect(summary.averageMemoMs).toBe(2250);
    expect(summary.averageExecMs).toBe(3750);
  });

  it("summarizes best and average solve times", () => {
    const summary = summarizeTimerStats([
      { totalTimeMs: 1100 },
      { totalTimeMs: 1400, penalty: "+2" },
      { totalTimeMs: 1200 },
      { totalTimeMs: 1000, penalty: "DNF" },
    ]);

    expect(summary.bestMs).toBe(1100);
    expect(summary.averageMs).toBe(1900);
    expect(summary.count).toBe(3);
  });
});
