export type StatsRange =
  | "all"
  | "7d"
  | "30d"
  | "90d"
  | "365d"
  | "week"
  | "ytd"
  | "custom";
export type TimeBucketUnit = "day" | "week" | "month";

export interface StatsRangeOption {
  value: StatsRange;
  label: string;
}

export interface TimeWindow {
  start: number;
  end: number;
}

export interface TimeBucket {
  key: string;
  label: string;
  start: number;
  end: number;
}

export interface TimeBucketSeries {
  unit: TimeBucketUnit;
  buckets: TimeBucket[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const STATS_RANGE_OPTIONS: StatsRangeOption[] = [
  { value: "all", label: "All time" },
  { value: "week", label: "This week" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "365d", label: "Last 365 days" },
  { value: "ytd", label: "Year to date" },
  { value: "custom", label: "Custom range" },
];

export function rangeDurationMs(range: StatsRange): number | null {
  switch (range) {
    case "7d":
      return 7 * DAY_MS;
    case "30d":
      return 30 * DAY_MS;
    case "90d":
      return 90 * DAY_MS;
    case "365d":
      return 365 * DAY_MS;
    default:
      return null;
  }
}

export function resolveTimeWindow(
  range: StatsRange,
  now = Date.now(),
  custom?: { start?: number; end?: number },
): TimeWindow | null {
  switch (range) {
    case "all":
      return null;
    case "week":
      return { start: startOfWeek(now), end: now };
    case "ytd":
      return { start: startOfYear(now), end: now };
    case "custom": {
      const start = resolveCustomStart(custom?.start);
      const end = resolveCustomEnd(custom?.end);
      if (start === null && end === null) return null;
      const resolvedStart = start ?? 0;
      const resolvedEnd = end ?? now;
      if (resolvedStart > resolvedEnd) return null;
      return { start: resolvedStart, end: resolvedEnd };
    }
    default: {
      const duration = rangeDurationMs(range);
      return duration === null ? null : { start: now - duration, end: now };
    }
  }
}

export function resolveCompareWindow(
  primary: TimeWindow | null,
  mode: "previous" | "custom",
  customCompare?: { start?: number; end?: number },
  now = Date.now(),
): TimeWindow | null {
  if (mode === "custom") {
    const start = resolveCustomStart(customCompare?.start);
    const end = resolveCustomEnd(customCompare?.end);
    if (start === null && end === null) return null;
    const resolvedStart = start ?? 0;
    const resolvedEnd = end ?? now;
    if (resolvedStart > resolvedEnd) return null;
    return { start: resolvedStart, end: resolvedEnd };
  }

  if (primary === null) return null;
  const length = primary.end - primary.start;
  if (length <= 0) return null;
  return { start: primary.start - length, end: primary.start - 1 };
}

export function rangeStart(range: StatsRange, now = Date.now()): number | null {
  return resolveTimeWindow(range, now)?.start ?? null;
}

export function isInRange(
  timestamp: number,
  range: StatsRange,
  now = Date.now(),
): boolean {
  const start = rangeStart(range, now);
  return timestamp <= now && (start === null || timestamp >= start);
}

export function filterByRange<T extends { timestamp: number }>(
  items: readonly T[],
  range: StatsRange | TimeWindow,
  now = Date.now(),
): T[] {
  if (typeof range !== "string") {
    return filterByWindow(items, range);
  }

  const window = resolveTimeWindow(range, now);
  if (window === null) {
    return items.filter((item) => item.timestamp <= now);
  }

  return filterByWindow(items, window);
}

export function previousTimeWindow(
  range: StatsRange,
  now = Date.now(),
): TimeWindow | null {
  return resolveCompareWindow(resolveTimeWindow(range, now), "previous");
}

export function filterByWindow<T extends { timestamp: number }>(
  items: readonly T[],
  window: TimeWindow,
): T[] {
  return items.filter(
    (item) => item.timestamp >= window.start && item.timestamp <= window.end,
  );
}

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function startOfWeek(timestamp: number): number {
  const date = new Date(startOfDay(timestamp));
  const daysSinceMonday = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - daysSinceMonday);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function startOfMonth(timestamp: number): number {
  const date = new Date(timestamp);
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
}

function startOfYear(timestamp: number): number {
  const date = new Date(timestamp);
  return new Date(date.getFullYear(), 0, 1).getTime();
}

function endOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + 1);
  return date.getTime() - 1;
}

function resolveCustomStart(value?: number): number | null {
  return typeof value === "number" && Number.isFinite(value)
    ? startOfDay(value)
    : null;
}

function resolveCustomEnd(value?: number): number | null {
  return typeof value === "number" && Number.isFinite(value)
    ? endOfDay(value)
    : null;
}

function normalizeBucketStart(timestamp: number, unit: TimeBucketUnit): number {
  if (unit === "day") return startOfDay(timestamp);
  if (unit === "week") return startOfWeek(timestamp);
  return startOfMonth(timestamp);
}

function nextBucketStart(timestamp: number, unit: TimeBucketUnit): number {
  const date = new Date(timestamp);
  if (unit === "day") {
    date.setDate(date.getDate() + 1);
    return date.getTime();
  }
  if (unit === "week") {
    date.setDate(date.getDate() + 7);
    return date.getTime();
  }
  return new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime();
}

function localKey(timestamp: number, unit: TimeBucketUnit): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  if (unit === "month") return `${year}-${month}`;
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function bucketLabel(timestamp: number, unit: TimeBucketUnit): string {
  if (unit === "month") {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      year: "2-digit",
    }).format(new Date(timestamp));
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(timestamp));
}

export function chooseBucketUnit(spanMs: number): TimeBucketUnit {
  if (spanMs <= 62 * DAY_MS) return "day";
  if (spanMs <= 400 * DAY_MS) return "week";
  return "month";
}

export function buildTimeBuckets(
  range: StatsRange | TimeWindow,
  timestamps: readonly number[],
  now = Date.now(),
): TimeBucketSeries {
  const window = typeof range === "string" ? resolveTimeWindow(range, now) : range;
  const rangeBegin = window?.start ?? null;
  const rangeEnd = window?.end ?? now;
  let earliestTimestamp: number | null = null;
  for (const timestamp of timestamps) {
    if (!Number.isFinite(timestamp)) continue;
    if (earliestTimestamp === null || timestamp < earliestTimestamp) {
      earliestTimestamp = timestamp;
    }
  }
  const startTimestamp = rangeBegin ?? earliestTimestamp;

  if (startTimestamp === null || startTimestamp > rangeEnd) {
    return { unit: "day", buckets: [] };
  }

  const unit = chooseBucketUnit(rangeEnd - startTimestamp);
  const buckets: TimeBucket[] = [];
  let cursor = normalizeBucketStart(startTimestamp, unit);

  while (cursor <= rangeEnd && buckets.length < 1000) {
    const next = nextBucketStart(cursor, unit);
    buckets.push({
      key: localKey(cursor, unit),
      label: bucketLabel(cursor, unit),
      start: cursor,
      end: next - 1,
    });
    cursor = next;
  }

  return { unit, buckets };
}

export function getTimeBucketKey(
  timestamp: number,
  unit: TimeBucketUnit,
): string {
  return localKey(normalizeBucketStart(timestamp, unit), unit);
}

export function getRangeLabel(range: StatsRange): string {
  return (
    STATS_RANGE_OPTIONS.find((option) => option.value === range)?.label ??
    "All time"
  );
}
