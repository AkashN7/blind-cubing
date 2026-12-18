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
  resolveCompareWindow,
  resolveTimeWindow,
  STATS_RANGE_OPTIONS,
} from "./time-range";

const now = new Date(2026, 9, 26, 15, 30).getTime();
const startOfToday = new Date(2026, 9, 26, 0, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

describe("stats time ranges", () => {
  it("exposes labelled range options and all-time boundaries", () => {
    expect(STATS_RANGE_OPTIONS).toHaveLength(8);
    expect(getRangeLabel("30d")).toBe("Last 30 days");
    expect(getRangeLabel("week")).toBe("This week");
    expect(getRangeLabel("ytd")).toBe("Year to date");
    expect(getRangeLabel("custom")).toBe("Custom range");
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

  it("resolves local calendar week and year-to-date windows", () => {
    expect(resolveTimeWindow("week", now)).toEqual({
      start: new Date(2026, 9, 26, 0, 0).getTime(),
      end: now,
    });

    const wednesday = new Date(2026, 9, 28, 9, 0).getTime();
    expect(resolveTimeWindow("week", wednesday)).toEqual({
      start: new Date(2026, 9, 26, 0, 0).getTime(),
      end: wednesday,
    });

    expect(resolveTimeWindow("ytd", now)).toEqual({
      start: new Date(2026, 0, 1, 0, 0).getTime(),
      end: now,
    });
    expect(resolveTimeWindow("all", now)).toBeNull();
  });

  it("resolves custom windows with timezone-safe day boundaries", () => {
    const start = new Date(2026, 9, 1, 9, 15).getTime();
    const end = new Date(2026, 9, 3, 18, 45).getTime();

    expect(resolveTimeWindow("custom", now, { start, end })).toEqual({
      start: new Date(2026, 9, 1, 0, 0).getTime(),
      end: new Date(2026, 9, 3, 23, 59, 59, 999).getTime(),
    });
    expect(resolveTimeWindow("custom", now)).toBeNull();
    expect(
      resolveTimeWindow("custom", now, { start: end, end: start }),
    ).toBeNull();
  });

  it("fills missing custom bounds from all time and now", () => {
    const start = new Date(2026, 9, 1, 9, 15).getTime();
    const end = new Date(2026, 9, 3, 18, 45).getTime();

    expect(resolveTimeWindow("custom", now, { start })).toEqual({
      start: new Date(2026, 9, 1, 0, 0).getTime(),
      end: now,
    });
    expect(resolveTimeWindow("custom", now, { end })).toEqual({
      start: 0,
      end: new Date(2026, 9, 3, 23, 59, 59, 999).getTime(),
    });
  });

  it("resolves previous and custom compare windows", () => {
    const primary = { start: now - 30 * DAY_MS, end: now };

    expect(resolveCompareWindow(primary, "previous")).toEqual({
      start: now - 60 * DAY_MS,
      end: now - 30 * DAY_MS - 1,
    });
    expect(resolveCompareWindow(null, "previous")).toBeNull();

    expect(
      resolveCompareWindow(primary, "custom", {
        start: new Date(2026, 8, 1, 8, 0).getTime(),
        end: new Date(2026, 8, 2, 8, 0).getTime(),
      }),
    ).toEqual({
      start: new Date(2026, 8, 1, 0, 0).getTime(),
      end: new Date(2026, 8, 2, 23, 59, 59, 999).getTime(),
    });
    expect(resolveCompareWindow(primary, "custom")).toBeNull();
  });

  it("filters and buckets using an explicit window", () => {
    const window = {
      start: now - 2 * DAY_MS,
      end: now - DAY_MS,
    };
    const items = [
      { timestamp: now - 3 * DAY_MS, id: "before" },
      { timestamp: now - 1.5 * DAY_MS, id: "inside" },
      { timestamp: now, id: "after" },
    ];

    expect(filterByRange(items, window).map((item) => item.id)).toEqual([
      "inside",
    ]);

    const series = buildTimeBuckets(
      window,
      items.map((item) => item.timestamp),
      now,
    );
    expect(series.unit).toBe("day");
    expect(series.buckets.at(-1)?.start).toBe(startOfToday - DAY_MS);
  });
});
