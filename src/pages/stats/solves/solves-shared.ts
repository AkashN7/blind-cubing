import type { Solve } from "@/db/database";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import { formatDateShort, formatDateTime, formatPercent } from "@/lib/stats/format";
import type { StatsRange } from "@/lib/stats/time-range";
import { formatDuration } from "@/lib/timer/solve-stats";
import type { StatsData } from "../stats-data";

export type SolvesMode = "all" | "single" | "multi";

export interface SolvesSubtabProps {
  data: StatsData;
  solves: Solve[];
  compareSolves?: Solve[];
  compareLabel?: string;
  mode: SolvesMode;
  range: StatsRange;
  now: number;
  filters?: StatsFilterState;
  onUpdateFilters?: (next: StatsFilterState) => void;
}

export function formatMs(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  return formatDuration(value);
}

export function formatSignedMs(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}${formatDuration(Math.abs(value))}`;
}

export function formatSignedPercentPoints(
  value: number | null | undefined,
  digits = 1,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  const rounded = Number((value * 100).toFixed(digits));
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toFixed(digits)} pp`;
}

export function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

export function hasCapturedSplit(solve: Solve): boolean {
  return (
    Number.isFinite(solve.memoTimeMs) &&
    (solve.memoTimeMs ?? 0) > 0 &&
    Number.isFinite(solve.execTimeMs) &&
    (solve.execTimeMs ?? 0) > 0
  );
}

export { formatDateShort, formatDateTime, formatPercent };
