import { describe, expect, it } from "vitest";
import {
  buildTimeBuckets,
  chooseBucketUnit,
  filterByRange,
  filterByWindow,
  getRangeLabel,
  getTimeBucketKey,
  previousTimeWindow,
  rangeStart,
  STATS_RANGE_OPTIONS,
} from "./time-range";

const now = new Date(2026, 9, 26, 15, 30).getTime();
const startOfToday = new Date(2026, 9, 26, 0, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

describe("stats time ranges", () => {
  it("exposes labelled range options and all-time boundaries", () => {
    expect(STATS_RANGE_OPTIONS).toHaveLength(5);
    expect(getRangeLabel("30d")).toBe("Last 30 days");
    expect(rangeStart("all", now)).toBeNull();
    expect(rangeStart("7d", now)).toBe(now - 7 * DAY_MS);
  });

  it("filters items to the current range and a previous window", () => {
    const items = [
      { timestamp: now - 45 * DAY_MS, id: "old" },
      { timestamp: now - DAY_MS, id: "recent" },
      { timestamp: now + DAY_MS, id: "future" },
    ];

    expect(filterByRange(items, "30d", now).map((item) => item.id)).toEqual([
      "recent",
    ]);

    const previous = previousTimeWindow("30d", now);
    expect(previous).not.toBeNull();
    expect(previous?.end).toBe(rangeStart("30d", now)! - 1);
    expect(filterByWindow(items, previous!).map((item) => item.id)).toEqual([
      "old",
    ]);
    expect(previousTimeWindow("all", now)).toBeNull();
  });

  it("builds local day buckets for a 30 day range", () => {
    const series = buildTimeBuckets("30d", [now - DAY_MS], now);
    expect(series.unit).toBe("day");
    expect(series.buckets.length).toBeGreaterThanOrEqual(30);
    expect(series.buckets.at(-1)?.start).toBe(startOfToday);
    expect(new Set(series.buckets.map((bucket) => bucket.key)).size).toBe(
      series.buckets.length,
    );
  });

  it("uses weekly and monthly buckets and handles empty all-time data", () => {
    expect(chooseBucketUnit(30 * DAY_MS)).toBe("day");
    expect(chooseBucketUnit(100 * DAY_MS)).toBe("week");
    expect(chooseBucketUnit(500 * DAY_MS)).toBe("month");
    expect(buildTimeBuckets("all", [], now).buckets).toEqual([]);

    const yearly = buildTimeBuckets("365d", [now], now);
    expect(yearly.unit).toBe("week");
    expect(yearly.buckets.length).toBeGreaterThan(50);
  });

  it("keys timestamps by their bucket start", () => {
    expect(getTimeBucketKey(now, "day")).toBe("2026-10-26");
    expect(getTimeBucketKey(now, "month")).toBe("2026-10");
  });
});
