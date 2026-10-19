import { describe, expect, it } from "vitest";
import {
  applyPenaltyToTime,
  calculateAo5,
  calculateAo12,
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

  it("computes ao5 and ao12 from a solve set", () => {
    const ao5Values = [1000, 1100, 1150, 1200, 1300];
    const ao12Values = [1000, 1100, 1150, 1170, 1180, 1200, 1210, 1230, 1250, 1280, 1290, 1300];

    expect(calculateAo5(ao5Values)).toBeCloseTo(1150, 0);
    expect(calculateAo12(ao12Values)).toBeCloseTo(1206, 0);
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
