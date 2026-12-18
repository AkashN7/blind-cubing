export function formatPercent(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return "--";
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatSignedPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "--";
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

export function formatDateShort(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(timestamp));
}

export function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

export function formatDueDate(timestamp: number | undefined): string {
  if (timestamp === undefined) return "Not scheduled";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(timestamp));
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat().format(value);
}

export function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  if (ordered.length % 2 === 1) return ordered[middle];
  return (ordered[middle - 1] + ordered[middle]) / 2;
}

export function standardDeviation(values: readonly number[]): number | null {
  if (values.length < 2) return null;
  const mean = average(values);
  if (mean === null) return null;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    values.length;
  return Math.sqrt(variance);
}

export function percentChange(
  current: number | null,
  previous: number | null,
): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

export function percentile(values: readonly number[], p: number): number | null {
  if (!Number.isFinite(p) || p < 0 || p > 100) return null;

  const ordered = values
    .filter((value) => Number.isFinite(value))
    .sort((left, right) => left - right);
  if (ordered.length === 0) return null;

  const rank = (p / 100) * (ordered.length - 1);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  if (lower === upper) return ordered[lower];

  return (
    ordered[lower] +
    (ordered[upper] - ordered[lower]) * (rank - lower)
  );
}

export function interquartileRange(values: readonly number[]): number | null {
  const p25 = percentile(values, 25);
  const p75 = percentile(values, 75);
  if (p25 === null || p75 === null) return null;
  return p75 - p25;
}

export function coefficientOfVariation(
  values: readonly number[],
): number | null {
  const finiteValues = values.filter((value) => Number.isFinite(value));
  if (finiteValues.length < 2) return null;

  const mean = average(finiteValues);
  if (mean === null || mean === 0) return null;

  const deviation = standardDeviation(finiteValues);
  if (deviation === null) return null;

  return deviation / mean;
}

export function percentagePointChange(
  currentRate: number | null,
  previousRate: number | null,
): number | null {
  if (
    currentRate === null ||
    previousRate === null ||
    !Number.isFinite(currentRate) ||
    !Number.isFinite(previousRate)
  ) {
    return null;
  }

  return (currentRate - previousRate) * 100;
}

export function formatPercentagePointDelta(
  points: number | null,
  digits = 1,
): string {
  if (points === null || !Number.isFinite(points)) return "--";

  const rounded = Number(points.toFixed(digits));
  const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
  return `${sign}${Math.abs(rounded).toFixed(digits)} pp`;
}
