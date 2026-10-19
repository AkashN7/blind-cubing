export interface SolveTrendPoint {
  label: string;
  value: number;
}

export interface TimerTrendSummary {
  recentAverageMs: number | null;
  medianMs: number | null;
  trend: number;
  byDay: SolveTrendPoint[];
  rollingAverages: number[];
  recentBestMs: number | null;
  recentWorstMs: number | null;
}

export function summarizeTimerTrends(values: number[], windowSize = 5): TimerTrendSummary {
  if (values.length === 0) {
    return {
      recentAverageMs: null,
      medianMs: null,
      trend: 0,
      byDay: [],
      rollingAverages: [],
      recentBestMs: null,
      recentWorstMs: null,
    };
  }

  const ordered = [...values].sort((a, b) => a - b);
  const median = ordered[Math.floor(ordered.length / 2)] ?? null;
  const recentWindow = values.slice(-windowSize);
  const recentAverage = recentWindow.reduce((sum, value) => sum + value, 0) / recentWindow.length;
  const recentBest = recentWindow.reduce((best, value) => Math.min(best, value), Number.POSITIVE_INFINITY);
  const recentWorst = recentWindow.reduce((worst, value) => Math.max(worst, value), Number.NEGATIVE_INFINITY);

  const previousWindow = values.slice(-(windowSize * 2), -windowSize);
  const previousAverage = previousWindow.length > 0
    ? previousWindow.reduce((sum, value) => sum + value, 0) / previousWindow.length
    : recentAverage;

  const rollingAverages: number[] = [];
  for (let start = 0; start <= values.length - windowSize; start += 1) {
    const slice = values.slice(start, start + windowSize);
    if (slice.length < windowSize) continue;
    rollingAverages.push(slice.reduce((sum, value) => sum + value, 0) / slice.length);
  }

  const byDay: SolveTrendPoint[] = values.map((value, index) => ({
    label: `S${index + 1}`,
    value,
  }));

  return {
    recentAverageMs: recentAverage,
    medianMs: median,
    trend: previousAverage > 0 ? ((recentAverage - previousAverage) / previousAverage) * 100 : 0,
    byDay,
    rollingAverages,
    recentBestMs: Number.isFinite(recentBest) ? recentBest : null,
    recentWorstMs: Number.isFinite(recentWorst) ? recentWorst : null,
  };
}
