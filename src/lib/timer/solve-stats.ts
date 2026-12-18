export type TimerPenalty = "none" | "+2" | "DNF";

export interface TimerSolveLike {
  totalTimeMs: number;
  penalty?: TimerPenalty;
  timestamp?: number;
  memoTimeMs?: number;
  execTimeMs?: number;
}

export function applyPenaltyToTime(
  totalMs: number,
  penalty: TimerPenalty,
): number {
  if (penalty === "+2") return totalMs + 2000;
  if (penalty === "DNF") return Number.POSITIVE_INFINITY;
  return totalMs;
}

export function formatDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    if (durationMs === Number.POSITIVE_INFINITY) return "DNF";
    return "0.00s";
  }

  if (durationMs >= 60_000) {
    const minutes = Math.floor(durationMs / 60_000);
    const seconds = (durationMs % 60_000) / 1000;
    return `${minutes}:${seconds.toFixed(2).padStart(5, "0")}`;
  }

  return `${(durationMs / 1000).toFixed(2)}s`;
}

export function calculateAverageOfN(
  solves: readonly number[],
  count: number,
): number | null {
  if (solves.length < count || count < 3) return null;

  const window = solves.slice(-count).sort((left, right) => left - right);
  const trimmed = window.slice(1, -1);
  if (trimmed.length === 0) return null;
  if (trimmed.some((value) => !Number.isFinite(value))) {
    return Number.POSITIVE_INFINITY;
  }

  return trimmed.reduce((sum, value) => sum + value, 0) / trimmed.length;
}

export function calculateAo5(solves: readonly number[]): number | null {
  return calculateAverageOfN(solves, 5);
}

export function calculateMeanOf3(solves: readonly number[]): number | null {
  if (solves.length < 3) return null;

  const window = solves.slice(-3);
  if (window.some((value) => !Number.isFinite(value))) {
    return Number.POSITIVE_INFINITY;
  }

  return window.reduce((sum, value) => sum + value, 0) / window.length;
}

export function calculateAo50(solves: readonly number[]): number | null {
  return calculateAverageOfN(solves, 50);
}

export function calculateAo12(solves: readonly number[]): number | null {
  return calculateAverageOfN(solves, 12);
}

export function calculateAo100(solves: readonly number[]): number | null {
  return calculateAverageOfN(solves, 100);
}

export function calculateBestRollingAverage(
  effectiveTimes: readonly number[],
  count: number,
  mode: "wca" | "mean" = "wca",
): { value: number; endIndex: number } | null {
  if (!Number.isInteger(count) || count <= 0) return null;
  if (effectiveTimes.length < count) return null;
  if (mode === "wca" && count < 3) return null;

  let best: { value: number; endIndex: number } | null = null;
  for (let endIndex = count - 1; endIndex < effectiveTimes.length; endIndex += 1) {
    const window = effectiveTimes.slice(endIndex - count + 1, endIndex + 1);
    const value =
      mode === "mean"
        ? averageOf(window)
        : calculateAverageOfN(window, count);
    if (value === null || !Number.isFinite(value)) continue;
    if (best === null || value < best.value) {
      best = { value, endIndex };
    }
  }

  return best ?? { value: Number.POSITIVE_INFINITY, endIndex: count - 1 };
}

function orderSolves(solves: readonly TimerSolveLike[]): TimerSolveLike[] {
  const withTimestamps = solves.every(
    (solve) => typeof solve.timestamp === "number",
  );
  if (!withTimestamps) return [...solves];

  return [...solves].sort(
    (left, right) => (left.timestamp ?? 0) - (right.timestamp ?? 0),
  );
}

function averageOf(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function summarizeTimerStats(solves: readonly TimerSolveLike[]) {
  const ordered = orderSolves(solves);
  const effectiveTimes = ordered.map((solve) =>
    applyPenaltyToTime(solve.totalTimeMs, solve.penalty ?? "none"),
  );
  const validTimes = effectiveTimes.filter(
    (value) => Number.isFinite(value) && value > 0,
  );
  const dnfCount = effectiveTimes.filter(
    (value) => value === Number.POSITIVE_INFINITY,
  ).length;
  const splitSolves = ordered.filter(
    (solve) =>
      solve.penalty !== "DNF" &&
      Number.isFinite(solve.memoTimeMs) &&
      Number.isFinite(solve.execTimeMs) &&
      (solve.memoTimeMs ?? 0) > 0 &&
      (solve.execTimeMs ?? 0) > 0,
  );
  const sortedValidTimes = [...validTimes].sort((left, right) => left - right);

  return {
    count: validTimes.length,
    totalCount: ordered.length,
    bestMs: sortedValidTimes[0] ?? null,
    averageMs: averageOf(validTimes),
    ao5Ms: calculateAo5(effectiveTimes),
    ao12Ms: calculateAo12(effectiveTimes),
    ao100Ms: calculateAo100(effectiveTimes),
    dnfCount,
    dnfRate: ordered.length > 0 ? dnfCount / ordered.length : 0,
    averageMemoMs: averageOf(
      splitSolves.map((solve) => solve.memoTimeMs ?? 0),
    ),
    averageExecMs: averageOf(
      splitSolves.map((solve) => solve.execTimeMs ?? 0),
    ),
    splitCount: splitSolves.length,
  };
}

export type TimerStatsSummary = ReturnType<typeof summarizeTimerStats>;
