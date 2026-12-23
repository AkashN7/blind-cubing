import type { MemoReviewEvent, MemoTrainingMode } from "@/db/database";
import type { SpeffzLetter } from "@/lib/cube/speffz";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import type { StatsRange, TimeWindow } from "@/lib/stats/time-range";
import { formatPercent } from "@/lib/stats/format";
import { formatDuration } from "@/lib/timer/solve-stats";
import type { StatsData } from "../stats-data";

export const MEMO_SUBTABS = [
  "load",
  "retention",
  "pair-map",
  "directions",
  "log",
] as const;

export type MemoSubTab = (typeof MEMO_SUBTABS)[number];

export const MEMO_SUBTAB_LABELS: Record<MemoSubTab, string> = {
  load: "Load",
  retention: "Retention",
  "pair-map": "Pair map",
  directions: "Directions & weak spots",
  log: "Log",
};

const MEMO_SUBTAB_ALIASES: Record<string, MemoSubTab> = {
  load: "load",
  forecast: "load",
  "load & forecast": "load",
  "load-and-forecast": "load",
  retention: "retention",
  "true-vs-assisted-retention": "retention",
  "true vs assisted retention": "retention",
  "pair-map": "pair-map",
  "pair map": "pair-map",
  matrix: "pair-map",
  "pair matrix": "pair-map",
  heatmap: "pair-map",
  directions: "directions",
  "directions & weak spots": "directions",
  "directions-and-weak-spots": "directions",
  "weak-spots": "directions",
  "weak spots": "directions",
  asymmetry: "directions",
  log: "log",
  "review-log": "log",
  "review log": "log",
};

export function normalizeMemoSubTab(value: string | undefined): MemoSubTab | null {
  if (!value) return null;
  return MEMO_SUBTAB_ALIASES[value.trim().toLowerCase()] ?? null;
}

export const DEFAULT_MEMO_SUBTAB: MemoSubTab = "load";

export const NOT_CAPTURED = "Not captured";

export function formatMemoLatency(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return NOT_CAPTURED;
  }
  return formatDuration(value);
}

export function formatMemoInterval(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return NOT_CAPTURED;
  }
  return `${Number(value.toFixed(2))} d`;
}

export function formatMemoPercent(
  value: number | null | undefined,
  digits = 1,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  return formatPercent(value, digits);
}

export function formatSignedPoints(
  value: number | null | undefined,
  digits = 1,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  const rounded = Number(value.toFixed(digits));
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toFixed(digits)} pp`;
}

export function formatSignedLatency(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  const rounded = Math.round(value);
  const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
  return `${sign}${formatDuration(Math.abs(rounded))}`;
}

export function directionLabel(mode: MemoTrainingMode): string {
  return mode === "pair-to-word" ? "Pair → Word" : "Word → Pair";
}

export interface MemoSubtabProps {
  data: StatsData;
  direction: MemoTrainingMode;
  range: StatsRange;
  now: number;
  cornerBuffer: SpeffzLetter;
  edgeBuffer: SpeffzLetter;
  includePreReset: boolean;
  activeFilters: StatsFilterState;
  onUpdateFilters: (next: StatsFilterState) => void;
  onSelectPair: (pairId: string) => void;
  onClearPair: () => void;
  /** Reset-filtered events for the active direction, without the date range. */
  allDirectionEvents: MemoReviewEvent[];
  /** Reset- and range-filtered events for the active direction. */
  rangeDirectionEvents: MemoReviewEvent[];
  /** Reset-filtered events for both directions, within the date range. */
  rangeGlobalEvents: MemoReviewEvent[];
  /** Reset-filtered events for both directions, without the date range. */
  allGlobalEvents: MemoReviewEvent[];
  /** Reset- and window-filtered comparison events for the active direction. */
  compareDirectionEvents?: MemoReviewEvent[];
  /** Reset- and window-filtered comparison events for both directions. */
  compareGlobalEvents?: MemoReviewEvent[];
  compareWindow?: TimeWindow | null;
  compareLabel?: string;
}
