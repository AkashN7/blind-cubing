export interface TimerSolveLike {
  totalTimeMs: number;
  penalty?: "none" | "+2" | "DNF";
}

export function applyPenaltyToTime(totalMs: number, penalty: "none" | "+2" | "DNF"): number {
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

export function calculateAo5(solves: number[]): number | null {
  const valid = solves.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  if (valid.length < 5) return null;

  const window = valid.slice(Math.max(valid.length - 5, 0));
  const trimmed = window.slice(1, 4);
  return trimmed.reduce((sum, value) => sum + value, 0) / trimmed.length;
}

export function calculateAo12(solves: number[]): number | null {
  const valid = solves.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  if (valid.length < 12) return null;

  const window = valid.slice(Math.max(valid.length - 12, 0));
  const trimmed = window.slice(1, 11);
  return trimmed.reduce((sum, value) => sum + value, 0) / trimmed.length;
}

export function summarizeTimerStats(solves: TimerSolveLike[]) {
  const numeric = solves
    .filter((solve) => solve.penalty !== "DNF")
    .map((solve) => applyPenaltyToTime(solve.totalTimeMs, solve.penalty ?? "none"))
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);

  const bestMs = numeric.length > 0 ? numeric[0] : null;
  const avgMs = numeric.length > 0 ? numeric.reduce((sum, value) => sum + value, 0) / numeric.length : null;
  const ao5Ms = calculateAo5(numeric);
  const ao12Ms = calculateAo12(numeric);

  return {
    count: numeric.length,
    bestMs,
    averageMs: avgMs,
    ao5Ms,
    ao12Ms,
  };
}
