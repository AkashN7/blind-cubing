import { describe, expect, it } from "vitest";
import { summarizeTimerTrends } from "./trend-analytics";

describe("summarizeTimerTrends", () => {
  it("creates rolling averages and recent summary metrics", () => {
    const result = summarizeTimerTrends([1000, 1200, 1300, 1400, 1500, 1700], 3);

    expect(result.recentAverageMs).toBeCloseTo(1533.3333333333333, 5);
    expect(result.recentBestMs).toBe(1400);
    expect(result.recentWorstMs).toBe(1700);
    expect(result.rollingAverages.length).toBeGreaterThan(0);
    expect(result.rollingAverages.at(-1)).toBeCloseTo(1533.3333333333333, 5);
  });

  it("returns empty values for no data", () => {
    const result = summarizeTimerTrends([]);

    expect(result.recentAverageMs).toBeNull();
    expect(result.medianMs).toBeNull();
    expect(result.rollingAverages).toEqual([]);
  });
});
