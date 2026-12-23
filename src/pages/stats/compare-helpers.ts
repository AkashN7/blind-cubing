import {
  formatCount,
  formatPercent,
  formatPercentagePointDelta,
  formatSignedPercent,
  percentChange,
  percentagePointChange,
} from "@/lib/stats/format";
import { formatDuration } from "@/lib/timer/solve-stats";
import type { MetricCompare } from "./StatsUi";

function formatDurationOrDash(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  return formatDuration(value);
}

export function formatSignedDurationMs(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  const rounded = Math.round(value);
  if (rounded === 0) return "0.00s";
  const sign = rounded > 0 ? "+" : "-";
  return `${sign}${formatDuration(Math.abs(rounded))}`;
}

export function buildDurationCompare(
  currentMs: number | null,
  baselineMs: number | null,
  currentN: number,
  baselineN: number,
  options: {
    baselineLabel?: string;
    lowerIsBetter?: boolean;
  } = {},
): MetricCompare {
  const diff =
    currentMs !== null &&
    baselineMs !== null &&
    Number.isFinite(currentMs) &&
    Number.isFinite(baselineMs)
      ? currentMs - baselineMs
      : null;
  const pct = percentChange(currentMs, baselineMs);
  const deltaText =
    diff === null
      ? "--"
      : pct !== null
        ? `${formatSignedDurationMs(diff)} (${formatSignedPercent(pct)})`
        : formatSignedDurationMs(diff);

  return {
    baselineValue: formatDurationOrDash(baselineMs),
    baselineLabel: options.baselineLabel,
    deltaText,
    deltaNumeric: diff,
    deltaThreshold: 0.5,
    lowerIsBetter: options.lowerIsBetter ?? true,
    currentN,
    baselineN,
  };
}

export function buildRateCompare(
  currentRate: number | null,
  baselineRate: number | null,
  currentN: number,
  baselineN: number,
  options: {
    baselineLabel?: string;
    lowerIsBetter?: boolean;
    digits?: number;
  } = {},
): MetricCompare {
  const digits = options.digits ?? 1;
  const pp = percentagePointChange(currentRate, baselineRate);
  return {
    baselineValue: formatPercent(baselineRate, digits),
    baselineLabel: options.baselineLabel,
    deltaText: formatPercentagePointDelta(pp, digits),
    deltaNumeric: pp,
    deltaThreshold: 0.05,
    lowerIsBetter: options.lowerIsBetter ?? false,
    currentN,
    baselineN,
  };
}

export function buildCountCompare(
  currentValue: number | null,
  baselineValue: number | null,
  currentN: number,
  baselineN: number,
  options: {
    baselineLabel?: string;
    lowerIsBetter?: boolean;
    digits?: number;
    suffix?: string;
  } = {},
): MetricCompare {
  const digits = options.digits ?? 0;
  const suffix = options.suffix ? ` ${options.suffix}` : "";
  const formatVal = (value: number | null) => {
    if (value === null || !Number.isFinite(value)) return "--";
    return digits === 0
      ? `${formatCount(Math.round(value))}${suffix}`
      : `${value.toFixed(digits)}${suffix}`;
  };
  const diff =
    currentValue !== null &&
    baselineValue !== null &&
    Number.isFinite(currentValue) &&
    Number.isFinite(baselineValue)
      ? currentValue - baselineValue
      : null;
  const pct = percentChange(currentValue, baselineValue);
  const signedDiff =
    diff === null
      ? "--"
      : digits === 0
        ? `${diff > 0 ? "+" : diff < 0 ? "-" : ""}${formatCount(Math.abs(Math.round(diff)))}`
        : `${diff > 0 ? "+" : diff < 0 ? "-" : ""}${Math.abs(diff).toFixed(digits)}${suffix}`;
  const deltaText =
    diff !== null && pct !== null
      ? `${signedDiff} (${formatSignedPercent(pct)})`
      : signedDiff;

  return {
    baselineValue: formatVal(baselineValue),
    baselineLabel: options.baselineLabel,
    deltaText,
    deltaNumeric: diff,
    deltaThreshold: digits === 0 ? 0.5 : 0.05,
    lowerIsBetter: options.lowerIsBetter ?? false,
    currentN,
    baselineN,
  };
}
