import type { Penalty, Session, Solve, TimerMode } from "@/db/database";
import {
  applyPenaltyToTime,
  calculateAverageOfN,
  summarizeTimerStats,
  type TimerStatsSummary,
} from "@/lib/timer/solve-stats";
import {
  average,
  median,
  percentChange,
  standardDeviation,
} from "./format";
import {
  buildTimeBuckets,
  filterByRange,
  getTimeBucketKey,
  type StatsRange,
  type TimeBucketUnit,
} from "./time-range";

export interface TimerModeSummary extends TimerStatsSummary {
  medianMs: number | null;
  standardDeviationMs: number | null;
  totalPracticeMs: number;
  memoShare: number | null;
}

export interface TimerAttemptPoint {
  index: number;
  timestamp: number;
  solveId?: number;
  sessionId: string;
  timeMs: number | null;
  effectiveMs: number;
  memoTimeMs: number | null;
  execTimeMs: number | null;
  penalty: Penalty;
  dnf: boolean;
  rollingMeanMs: number | null;
  ao5Ms: number | null;
  ao12Ms: number | null;
}

export interface TimerSplitPoint {
  index: number;
  timestamp: number;
  memoTimeMs: number;
  execTimeMs: number;
}

export interface TimerDistributionBin {
  index: number;
  lowerMs: number;
  upperMs: number;
  count: number;
}

export interface TimerActivityPoint {
  key: string;
  label: string;
  attempts: number;
  practiceMs: number;
  dnfCount: number;
}

export interface TimerActivity {
  unit: TimeBucketUnit;
  points: TimerActivityPoint[];
}

export interface TimerSessionSummary {
  id: string;
  name: string;
  count: number;
  bestMs: number | null;
  averageMs: number | null;
  medianMs: number | null;
  ao12Ms: number | null;
  dnfRate: number;
  lastAt: number;
}

export interface TimerSolveRow {
  id?: number;
  solve: Solve;
  sessionName: string;
  mode: TimerMode;
  effectiveMs: number;
  timestamp: number;
  dnf: boolean;
  memoTimeMs: number | null;
  execTimeMs: number | null;
}

export function classifyTimerMode(
  solve: Pick<Solve, "timerMode" | "memoTimeMs" | "execTimeMs">,
): TimerMode {
  if (solve.timerMode === "single" || solve.timerMode === "multi") {
    return solve.timerMode;
  }
  const hasMemo = Number.isFinite(solve.memoTimeMs) && (solve.memoTimeMs ?? 0) > 0;
  const hasExec = Number.isFinite(solve.execTimeMs) && (solve.execTimeMs ?? 0) > 0;
  return hasMemo && hasExec ? "multi" : "single";
}

function filterByMode(
  solves: readonly Solve[],
  mode?: TimerMode,
): Solve[] {
  return mode
    ? solves.filter((solve) => classifyTimerMode(solve) === mode)
    : [...solves];
}

function sortChronologically(solves: readonly Solve[]): Solve[] {
  return [...solves].sort(
    (left, right) =>
      left.timestamp - right.timestamp || (left.id ?? 0) - (right.id ?? 0),
  );
}

function validEffectiveTimes(solves: readonly Solve[]): number[] {
  return solves
    .map((solve) => applyPenaltyToTime(solve.totalTimeMs, solve.penalty))
    .filter((value) => Number.isFinite(value) && value > 0);
}

export function summarizeTimerMode(
  solves: readonly Solve[],
  mode?: TimerMode,
): TimerModeSummary {
  const modeSolves = filterByMode(solves, mode);
  const summary = summarizeTimerStats(modeSolves);
  const validTimes = validEffectiveTimes(modeSolves);
  const splitSolves = modeSolves.filter(
    (solve) =>
      solve.penalty !== "DNF" &&
      Number.isFinite(solve.memoTimeMs) &&
      Number.isFinite(solve.execTimeMs) &&
      (solve.memoTimeMs ?? 0) > 0 &&
      (solve.execTimeMs ?? 0) > 0,
  );
  const totalMemo = splitSolves.reduce(
    (sum, solve) => sum + (solve.memoTimeMs ?? 0),
    0,
  );
  const totalExec = splitSolves.reduce(
    (sum, solve) => sum + (solve.execTimeMs ?? 0),
    0,
  );

  return {
    ...summary,
    medianMs: median(validTimes),
    standardDeviationMs: standardDeviation(validTimes),
    totalPracticeMs: validTimes.reduce((sum, value) => sum + value, 0),
    memoShare:
      totalMemo + totalExec > 0 ? totalMemo / (totalMemo + totalExec) : null,
  };
}

function downsample<T>(items: readonly T[], maxPoints: number): T[] {
  if (items.length <= maxPoints || maxPoints < 2) return [...items];
  const result: T[] = [];
  const step = (items.length - 1) / (maxPoints - 1);
  for (let index = 0; index < maxPoints; index += 1) {
    result.push(items[Math.round(index * step)]);
  }
  return result;
}

function finiteOrNull(value: number | null): number | null {
  return value !== null && Number.isFinite(value) ? value : null;
}

export function buildTimerAttemptSeries(
  solves: readonly Solve[],
  mode?: TimerMode,
  maxPoints = 400,
): TimerAttemptPoint[] {
  const ordered = sortChronologically(filterByMode(solves, mode));
  const effectiveTimes = ordered.map((solve) =>
    applyPenaltyToTime(solve.totalTimeMs, solve.penalty),
  );

  const points = ordered.map((solve, index) => {
    const effectiveMs = effectiveTimes[index];
    const rollingWindow = effectiveTimes
      .slice(Math.max(0, index - 11), index + 1)
      .filter((value) => Number.isFinite(value) && value > 0);
    const rollingMeanMs = average(rollingWindow);
    const ao5Ms = finiteOrNull(
      calculateAverageOfN(effectiveTimes.slice(0, index + 1), 5),
    );
    const ao12Ms = finiteOrNull(
      calculateAverageOfN(effectiveTimes.slice(0, index + 1), 12),
    );

    return {
      index: index + 1,
      timestamp: solve.timestamp,
      solveId: solve.id,
      sessionId: solve.sessionId,
      timeMs: Number.isFinite(effectiveMs) ? effectiveMs : null,
      effectiveMs,
      memoTimeMs: solve.memoTimeMs ?? null,
      execTimeMs: solve.execTimeMs ?? null,
      penalty: solve.penalty,
      dnf: solve.penalty === "DNF",
      rollingMeanMs,
      ao5Ms,
      ao12Ms,
    } satisfies TimerAttemptPoint;
  });

  return downsample(points, maxPoints);
}

export function buildTimerSplitSeries(
  solves: readonly Solve[],
  maxPoints = 300,
): TimerSplitPoint[] {
  const points = sortChronologically(
    solves.filter(
      (solve) =>
        classifyTimerMode(solve) === "multi" &&
        solve.penalty !== "DNF" &&
        Number.isFinite(solve.memoTimeMs) &&
        Number.isFinite(solve.execTimeMs) &&
        (solve.memoTimeMs ?? 0) > 0 &&
        (solve.execTimeMs ?? 0) > 0,
    ),
  ).map((solve, index) => ({
    index: index + 1,
    timestamp: solve.timestamp,
    memoTimeMs: solve.memoTimeMs ?? 0,
    execTimeMs: solve.execTimeMs ?? 0,
  }));

  return downsample(points, maxPoints);
}

export function buildTimerDistribution(
  solves: readonly Solve[],
  mode?: TimerMode,
  binCount = 10,
): TimerDistributionBin[] {
  const values = validEffectiveTimes(filterByMode(solves, mode)).sort(
    (left, right) => left - right,
  );
  if (values.length === 0) return [];

  const minimum = values[0];
  const maximum = values[values.length - 1];
  if (minimum === maximum) {
    return [
      {
        index: 0,
        lowerMs: minimum,
        upperMs: maximum,
        count: values.length,
      },
    ];
  }

  const count = Math.max(2, Math.min(20, binCount));
  const width = (maximum - minimum) / count;
  const bins = Array.from({ length: count }, (_, index) => ({
    index,
    lowerMs: minimum + width * index,
    upperMs: minimum + width * (index + 1),
    count: 0,
  }));

  for (const value of values) {
    const rawIndex = Math.floor((value - minimum) / width);
    const index = Math.min(count - 1, Math.max(0, rawIndex));
    bins[index].count += 1;
  }

  return bins;
}

export function buildTimerActivity(
  solves: readonly Solve[],
  mode: TimerMode | undefined,
  range: StatsRange,
  now = Date.now(),
): TimerActivity {
  const filtered = filterByRange(filterByMode(solves, mode), range, now);
  const { unit, buckets } = buildTimeBuckets(
    range,
    filtered.map((solve) => solve.timestamp),
    now,
  );
  const pointByKey = new Map(
    buckets.map((bucket) => [
      bucket.key,
      {
        key: bucket.key,
        label: bucket.label,
        attempts: 0,
        practiceMs: 0,
        dnfCount: 0,
      },
    ]),
  );

  for (const solve of filtered) {
    const key = getTimeBucketKey(solve.timestamp, unit);
    const point = pointByKey.get(key);
    if (!point) continue;
    point.attempts += 1;
    if (solve.penalty === "DNF") {
      point.dnfCount += 1;
    } else {
      const effective = applyPenaltyToTime(solve.totalTimeMs, solve.penalty);
      if (Number.isFinite(effective) && effective > 0) {
        point.practiceMs += effective;
      }
    }
  }

  return { unit, points: Array.from(pointByKey.values()) };
}

export function buildTimerSessionSummaries(
  solves: readonly Solve[],
  sessions: readonly Session[],
): TimerSessionSummary[] {
  const nameById = new Map(sessions.map((session) => [session.id, session.name]));
  const grouped = new Map<string, Solve[]>();

  for (const solve of solves) {
    const group = grouped.get(solve.sessionId) ?? [];
    group.push(solve);
    grouped.set(solve.sessionId, group);
  }

  return Array.from(grouped.entries())
    .map(([id, sessionSolves]) => {
      const ordered = sortChronologically(sessionSolves);
      const summary = summarizeTimerStats(ordered);
      const validTimes = validEffectiveTimes(ordered);
      return {
        id,
        name: nameById.get(id) ?? "Deleted session",
        count: ordered.length,
        bestMs: summary.bestMs,
        averageMs: summary.averageMs,
        medianMs: median(validTimes),
        ao12Ms: summary.ao12Ms,
        dnfRate: summary.dnfRate,
        lastAt: ordered[ordered.length - 1]?.timestamp ?? 0,
      };
    })
    .sort((left, right) => right.lastAt - left.lastAt);
}

export function buildTimerSolveRows(
  solves: readonly Solve[],
  sessions: readonly Session[],
): TimerSolveRow[] {
  const nameById = new Map(sessions.map((session) => [session.id, session.name]));

  return [...solves]
    .sort((left, right) => right.timestamp - left.timestamp)
    .map((solve) => ({
      id: solve.id,
      solve,
      sessionName: nameById.get(solve.sessionId) ?? "Deleted session",
      mode: classifyTimerMode(solve),
      effectiveMs: applyPenaltyToTime(solve.totalTimeMs, solve.penalty),
      timestamp: solve.timestamp,
      dnf: solve.penalty === "DNF",
      memoTimeMs: solve.memoTimeMs ?? null,
      execTimeMs: solve.execTimeMs ?? null,
    }));
}

export function calculateTimerTrendPercent(
  solves: readonly Solve[],
  mode?: TimerMode,
): number | null {
  const values = validEffectiveTimes(
    sortChronologically(filterByMode(solves, mode)),
  );
  if (values.length < 6) return null;
  const recent = values.slice(-12);
  const previous = values.slice(-24, -12);
  if (previous.length < 3) return null;
  return percentChange(average(recent), average(previous));
}
