import type { Penalty, Session, Solve, TimerMode } from "@/db/database";
import {
  applyPenaltyToTime,
  calculateAverageOfN,
  calculateMeanOf3,
  summarizeTimerStats,
  type TimerStatsSummary,
} from "@/lib/timer/solve-stats";
import {
  average,
  coefficientOfVariation,
  median,
  percentChange,
  percentile,
  standardDeviation,
} from "./format";
import {
  checkSampleSize,
  MIN_P99_N,
  MIN_PERCENTILES_N,
  MIN_TIME_OF_DAY_N,
} from "./sample-size";
import {
  buildTimeBuckets,
  filterByRange,
  getTimeBucketKey,
  type StatsRange,
  type TimeBucketUnit,
} from "./time-range";

const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_SITTING_GAP_MS = 45 * 60 * 1000;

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
  rollingMedianMs: number | null;
  rollingP25Ms: number | null;
  rollingP75Ms: number | null;
  mo3Ms: number | null;
  ao5Ms: number | null;
  ao12Ms: number | null;
  ao50Ms: number | null;
  ao100Ms: number | null;
  isSinglePb: boolean;
  isAo5Pb: boolean;
  isAo12Pb: boolean;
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

function selectEvenly(indices: readonly number[], count: number): number[] {
  if (count <= 0 || indices.length === 0) return [];
  if (count >= indices.length) return [...indices];
  if (count === 1) return [indices[Math.floor((indices.length - 1) / 2)]];
  const selected: number[] = [];
  const step = (indices.length - 1) / (count - 1);
  for (let position = 0; position < count; position += 1) {
    selected.push(indices[Math.round(position * step)]);
  }
  return Array.from(new Set(selected));
}

function downsamplePreservingPinned<T>(
  items: readonly T[],
  maxPoints: number,
  isPinned: (item: T) => boolean,
): T[] {
  if (items.length <= maxPoints || maxPoints < 2) return [...items];
  const pinnedIndices: number[] = [];
  const unpinnedIndices: number[] = [];
  items.forEach((item, index) => {
    if (isPinned(item)) {
      pinnedIndices.push(index);
    } else {
      unpinnedIndices.push(index);
    }
  });
  if (pinnedIndices.length === 0) return downsample(items, maxPoints);
  if (pinnedIndices.length >= maxPoints) {
    return pinnedIndices.map((index) => items[index]);
  }
  const selected = selectEvenly(
    unpinnedIndices,
    maxPoints - pinnedIndices.length,
  );
  return [...pinnedIndices, ...selected]
    .sort((left, right) => left - right)
    .map((index) => items[index]);
}

function finiteOrNull(value: number | null): number | null {
  return value !== null && Number.isFinite(value) ? value : null;
}

function buildAttemptPoints(
  ordered: readonly Solve[],
  effectiveTimes: readonly number[],
): TimerAttemptPoint[] {
  let bestSingle: number | null = null;
  let bestAo5: number | null = null;
  let bestAo12: number | null = null;

  return ordered.map((solve, index) => {
    const prefix = effectiveTimes.slice(0, index + 1);
    const effectiveMs = effectiveTimes[index];
    const rollingWindow = prefix
      .slice(Math.max(0, index - 11))
      .filter((value) => Number.isFinite(value) && value > 0);
    const rollingMeanMs = average(rollingWindow);
    const rollingMedianMs = median(rollingWindow);
    const rollingP25Ms = percentile(rollingWindow, 25);
    const rollingP75Ms = percentile(rollingWindow, 75);
    const mo3Ms = finiteOrNull(calculateMeanOf3(prefix));
    const ao5Ms = finiteOrNull(calculateAverageOfN(prefix, 5));
    const ao12Ms = finiteOrNull(calculateAverageOfN(prefix, 12));
    const ao50Ms = finiteOrNull(calculateAverageOfN(prefix, 50));
    const ao100Ms = finiteOrNull(calculateAverageOfN(prefix, 100));

    const isSinglePb =
      Number.isFinite(effectiveMs) &&
      effectiveMs > 0 &&
      (bestSingle === null || effectiveMs < bestSingle);
    if (isSinglePb) bestSingle = effectiveMs;

    const isAo5Pb =
      ao5Ms !== null && (bestAo5 === null || ao5Ms < bestAo5);
    if (isAo5Pb) bestAo5 = ao5Ms;

    const isAo12Pb =
      ao12Ms !== null && (bestAo12 === null || ao12Ms < bestAo12);
    if (isAo12Pb) bestAo12 = ao12Ms;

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
      rollingMedianMs,
      rollingP25Ms,
      rollingP75Ms,
      mo3Ms,
      ao5Ms,
      ao12Ms,
      ao50Ms,
      ao100Ms,
      isSinglePb,
      isAo5Pb,
      isAo12Pb,
    } satisfies TimerAttemptPoint;
  });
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
  const points = buildAttemptPoints(ordered, effectiveTimes);
  return downsamplePreservingPinned(
    points,
    maxPoints,
    (point) => point.isSinglePb || point.isAo5Pb || point.isAo12Pb,
  );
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

function guardedPercentile(
  values: readonly number[],
  p: number,
  required: number,
): number | null {
  if (!checkSampleSize(values.length, required).sufficient) return null;
  return percentile(values, p);
}

function guardedIqr(values: readonly number[]): number | null {
  if (!checkSampleSize(values.length, MIN_PERCENTILES_N).sufficient) {
    return null;
  }
  const p25 = percentile(values, 25);
  const p75 = percentile(values, 75);
  if (p25 === null || p75 === null) return null;
  return p75 - p25;
}

export interface TimerRiskSummary {
  sampleSize: number;
  totalCount: number;
  dnfRate: number | null;
  p10Ms: number | null;
  p25Ms: number | null;
  p50Ms: number | null;
  p75Ms: number | null;
  p90Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  iqrMs: number | null;
  cv: number | null;
  p90ToP50Ratio: number | null;
  blowUpThresholdMs: number | null;
  blowUpRate: number | null;
  tailLossMs: number | null;
  currentDnfFreeStreak: number;
  bestDnfFreeStreak: number;
  cleanRoundProbability: number | null;
  maxDnfCluster: number;
}

export function summarizeTimerRisk(
  solves: readonly Solve[],
  mode?: TimerMode,
): TimerRiskSummary {
  const ordered = sortChronologically(filterByMode(solves, mode));
  const validTimes = validEffectiveTimes(ordered);
  const p10Ms = guardedPercentile(validTimes, 10, MIN_PERCENTILES_N);
  const p25Ms = guardedPercentile(validTimes, 25, MIN_PERCENTILES_N);
  const p50Ms = guardedPercentile(validTimes, 50, MIN_PERCENTILES_N);
  const p75Ms = guardedPercentile(validTimes, 75, MIN_PERCENTILES_N);
  const p90Ms = guardedPercentile(validTimes, 90, MIN_PERCENTILES_N);
  const p95Ms = guardedPercentile(validTimes, 95, MIN_PERCENTILES_N);
  const p99Ms = guardedPercentile(validTimes, 99, MIN_P99_N);
  const medianMs = median(validTimes);
  const meanMs = average(validTimes);
  const blowUpThresholdMs =
    medianMs === null ? null : medianMs * 1.5;
  const blowUpCount =
    blowUpThresholdMs === null
      ? 0
      : validTimes.filter((value) => value > blowUpThresholdMs).length;

  let dnfCount = 0;
  let currentDnfFreeStreak = 0;
  let bestDnfFreeStreak = 0;
  let dnfCluster = 0;
  let maxDnfCluster = 0;
  for (const solve of ordered) {
    if (solve.penalty === "DNF") {
      dnfCount += 1;
      currentDnfFreeStreak = 0;
      dnfCluster += 1;
      maxDnfCluster = Math.max(maxDnfCluster, dnfCluster);
    } else {
      currentDnfFreeStreak += 1;
      bestDnfFreeStreak = Math.max(
        bestDnfFreeStreak,
        currentDnfFreeStreak,
      );
      dnfCluster = 0;
    }
  }
  const dnfRate = ordered.length > 0 ? dnfCount / ordered.length : null;

  return {
    sampleSize: validTimes.length,
    totalCount: ordered.length,
    dnfRate,
    p10Ms,
    p25Ms,
    p50Ms,
    p75Ms,
    p90Ms,
    p95Ms,
    p99Ms,
    iqrMs: guardedIqr(validTimes),
    cv: coefficientOfVariation(validTimes),
    p90ToP50Ratio:
      p90Ms !== null && p50Ms !== null && p50Ms > 0 ? p90Ms / p50Ms : null,
    blowUpThresholdMs,
    blowUpRate:
      blowUpThresholdMs !== null && validTimes.length > 0
        ? blowUpCount / validTimes.length
        : null,
    tailLossMs:
      meanMs !== null && medianMs !== null ? meanMs - medianMs : null,
    currentDnfFreeStreak,
    bestDnfFreeStreak,
    cleanRoundProbability:
      dnfRate === null ? null : (1 - dnfRate) ** 3,
    maxDnfCluster,
  };
}

export interface MemoExecScatterPoint {
  index: number;
  solveId?: number;
  timestamp: number;
  memoTimeMs: number;
  execTimeMs: number;
  dnf: boolean;
  penalty: Penalty;
}

export interface MemoExecDecomposition {
  sampleSize: number;
  memoMedianMs: number | null;
  memoP90Ms: number | null;
  memoIqrMs: number | null;
  memoCv: number | null;
  execMedianMs: number | null;
  execP90Ms: number | null;
  execIqrMs: number | null;
  execCv: number | null;
  memoShareMedian: number | null;
  memoShareTrendSlope: number | null;
  pearsonR: number | null;
  scatterPoints: MemoExecScatterPoint[];
}

function linearSlope(
  xs: readonly number[],
  ys: readonly number[],
): number | null {
  if (xs.length !== ys.length || xs.length < 2) return null;
  const meanX = average(xs);
  const meanY = average(ys);
  if (meanX === null || meanY === null) return null;

  let numerator = 0;
  let denominator = 0;
  for (let index = 0; index < xs.length; index += 1) {
    const dx = xs[index] - meanX;
    numerator += dx * (ys[index] - meanY);
    denominator += dx * dx;
  }
  return denominator > 0 ? numerator / denominator : null;
}

function pearsonCorrelation(
  xs: readonly number[],
  ys: readonly number[],
): number | null {
  if (xs.length !== ys.length || xs.length < 2) return null;
  const meanX = average(xs);
  const meanY = average(ys);
  if (meanX === null || meanY === null) return null;

  let numerator = 0;
  let sumX2 = 0;
  let sumY2 = 0;
  for (let index = 0; index < xs.length; index += 1) {
    const dx = xs[index] - meanX;
    const dy = ys[index] - meanY;
    numerator += dx * dy;
    sumX2 += dx * dx;
    sumY2 += dy * dy;
  }
  if (sumX2 === 0 || sumY2 === 0) return null;
  const r = numerator / Math.sqrt(sumX2 * sumY2);
  return Math.max(-1, Math.min(1, r));
}

export function summarizeMemoExecDecomposition(
  solves: readonly Solve[],
): MemoExecDecomposition {
  const ordered = sortChronologically(solves).filter(
    (solve) =>
      classifyTimerMode(solve) === "multi" &&
      Number.isFinite(solve.memoTimeMs) &&
      Number.isFinite(solve.execTimeMs) &&
      (solve.memoTimeMs ?? 0) > 0 &&
      (solve.execTimeMs ?? 0) > 0,
  );
  const memoTimes = ordered.map((solve) => solve.memoTimeMs as number);
  const execTimes = ordered.map((solve) => solve.execTimeMs as number);
  const memoShares = ordered.map((_, index) => {
    const memo = memoTimes[index];
    const exec = execTimes[index];
    return memo / (memo + exec);
  });
  const solveIndices = ordered.map((_, index) => index);

  return {
    sampleSize: ordered.length,
    memoMedianMs: median(memoTimes),
    memoP90Ms: guardedPercentile(memoTimes, 90, MIN_PERCENTILES_N),
    memoIqrMs: guardedIqr(memoTimes),
    memoCv: coefficientOfVariation(memoTimes),
    execMedianMs: median(execTimes),
    execP90Ms: guardedPercentile(execTimes, 90, MIN_PERCENTILES_N),
    execIqrMs: guardedIqr(execTimes),
    execCv: coefficientOfVariation(execTimes),
    memoShareMedian: median(memoShares),
    memoShareTrendSlope: linearSlope(solveIndices, memoShares),
    pearsonR: pearsonCorrelation(memoTimes, execTimes),
    scatterPoints: ordered.map((solve, index) => ({
      index: index + 1,
      solveId: solve.id,
      timestamp: solve.timestamp,
      memoTimeMs: memoTimes[index],
      execTimeMs: execTimes[index],
      dnf: solve.penalty === "DNF",
      penalty: solve.penalty,
    })),
  };
}

export interface SittingSummary {
  sittingIndex: number;
  startedAt: number;
  endedAt: number;
  solveCount: number;
  validCount: number;
  dnfCount: number;
  medianMs: number | null;
  bestMs: number | null;
  gapBeforeMs: number | null;
}

function splitSittingGroups(
  solves: readonly Solve[],
  gapMs: number,
): Solve[][] {
  const ordered = sortChronologically(solves);
  const groups: Solve[][] = [];
  let previousTimestamp: number | null = null;

  for (const solve of ordered) {
    if (
      groups.length === 0 ||
      previousTimestamp === null ||
      solve.timestamp - previousTimestamp > gapMs
    ) {
      groups.push([solve]);
    } else {
      groups[groups.length - 1].push(solve);
    }
    previousTimestamp = solve.timestamp;
  }

  return groups;
}

export function groupTimerSittings(
  solves: readonly Solve[],
  gapMs = DEFAULT_SITTING_GAP_MS,
): SittingSummary[] {
  const groups = splitSittingGroups(solves, gapMs);
  let previousEnd: number | null = null;

  return groups.map((group, index) => {
    const validTimes = validEffectiveTimes(group);
    const dnfCount = group.filter(
      (solve) => solve.penalty === "DNF",
    ).length;
    const startedAt = group[0].timestamp;
    const endedAt = group[group.length - 1].timestamp;
    const summary: SittingSummary = {
      sittingIndex: index + 1,
      startedAt,
      endedAt,
      solveCount: group.length,
      validCount: validTimes.length,
      dnfCount,
      medianMs: median(validTimes),
      bestMs:
        validTimes.length > 0
          ? validTimes.reduce((best, value) => Math.min(best, value), validTimes[0])
          : null,
      gapBeforeMs:
        index === 0 || previousEnd === null ? null : startedAt - previousEnd,
    };
    previousEnd = endedAt;
    return summary;
  });
}

export interface SittingWarmUpPoint {
  solveIndex: number;
  count: number;
  validCount: number;
  dnfCount: number;
  medianMs: number | null;
  dnfRate: number;
}

export interface OptimalSittingLength {
  solveCount: number;
  sittingCount: number;
  validCount: number;
  medianMs: number | null;
}

export interface SittingDynamics {
  sittingCount: number;
  warmUpCurve: SittingWarmUpPoint[];
  fatigueSlopeMsPerSolve: number | null;
  optimalSittingLength: OptimalSittingLength | null;
  timeSinceLastSittingMs: number | null;
}

export function analyzeSittingDynamics(
  solves: readonly Solve[],
  gapMs = DEFAULT_SITTING_GAP_MS,
  now = Date.now(),
): SittingDynamics {
  const ordered = sortChronologically(solves);
  const groups = splitSittingGroups(ordered, gapMs);
  const maxSittingLength = groups.reduce(
    (maximum, group) => Math.max(maximum, group.length),
    0,
  );
  const warmUpCurve: SittingWarmUpPoint[] = [];

  for (let position = 1; position <= maxSittingLength; position += 1) {
    const positionSolves = groups
      .map((group) => group[position - 1])
      .filter((solve): solve is Solve => solve !== undefined);
    const validTimes = validEffectiveTimes(positionSolves);
    const dnfCount = positionSolves.filter(
      (solve) => solve.penalty === "DNF",
    ).length;
    warmUpCurve.push({
      solveIndex: position,
      count: positionSolves.length,
      validCount: validTimes.length,
      dnfCount,
      medianMs: median(validTimes),
      dnfRate:
        positionSolves.length > 0 ? dnfCount / positionSolves.length : 0,
    });
  }

  const fatiguePoints = warmUpCurve.filter(
    (point): point is SittingWarmUpPoint & { medianMs: number } =>
      point.solveIndex > 3 && point.medianMs !== null,
  );
  const fatigueSlopeMsPerSolve = linearSlope(
    fatiguePoints.map((point) => point.solveIndex),
    fatiguePoints.map((point) => point.medianMs),
  );

  const lengths = new Map<number, { sittingCount: number; solves: Solve[] }>();
  for (const group of groups) {
    const entry = lengths.get(group.length) ?? {
      sittingCount: 0,
      solves: [],
    };
    entry.sittingCount += 1;
    entry.solves.push(...group);
    lengths.set(group.length, entry);
  }
  let optimalSittingLength: OptimalSittingLength | null = null;
  let bestMedian = Number.POSITIVE_INFINITY;
  for (const [solveCount, entry] of lengths) {
    const validTimes = validEffectiveTimes(entry.solves);
    const medianMs = median(validTimes);
    if (medianMs === null) continue;
    const candidate: OptimalSittingLength = {
      solveCount,
      sittingCount: entry.sittingCount,
      validCount: validTimes.length,
      medianMs,
    };
    if (
      medianMs < bestMedian ||
      (medianMs === bestMedian &&
        optimalSittingLength !== null &&
        (entry.sittingCount > optimalSittingLength.sittingCount ||
          (entry.sittingCount === optimalSittingLength.sittingCount &&
            solveCount < optimalSittingLength.solveCount)))
    ) {
      bestMedian = medianMs;
      optimalSittingLength = candidate;
    }
  }

  const lastSitting = groups[groups.length - 1];
  const lastSolve = lastSitting?.[lastSitting.length - 1];
  const timeSinceLastSittingMs =
    lastSolve === undefined ? null : Math.max(0, now - lastSolve.timestamp);

  return {
    sittingCount: groups.length,
    warmUpCurve,
    fatigueSlopeMsPerSolve,
    optimalSittingLength,
    timeSinceLastSittingMs,
  };
}

export interface TimerTimeOfDayHourBucket {
  hour: number;
  count: number;
  validCount: number;
  medianMs: number | null;
  dnfRate: number;
}

export interface TimerTimeOfDayWeekdayBucket {
  weekday: number;
  count: number;
  validCount: number;
  medianMs: number | null;
  dnfRate: number;
}

export interface TimerTimeOfDayAnalysis {
  hours: TimerTimeOfDayHourBucket[];
  weekdays: TimerTimeOfDayWeekdayBucket[];
  bestHour: number | null;
}

interface RawTimeBucket {
  times: number[];
  count: number;
  dnfCount: number;
}

function emptyRawTimeBucket(): RawTimeBucket {
  return { times: [], count: 0, dnfCount: 0 };
}

function finalizeTimeBucket(bucket: RawTimeBucket): {
  count: number;
  validCount: number;
  medianMs: number | null;
  dnfRate: number;
} {
  return {
    count: bucket.count,
    validCount: bucket.times.length,
    medianMs: median(bucket.times),
    dnfRate: bucket.count > 0 ? bucket.dnfCount / bucket.count : 0,
  };
}

export function analyzeTimerTimeOfDay(
  solves: readonly Solve[],
): TimerTimeOfDayAnalysis {
  const hourRaw = Array.from({ length: 24 }, () => emptyRawTimeBucket());
  const weekdayRaw = Array.from({ length: 7 }, () => emptyRawTimeBucket());

  for (const solve of solves) {
    const date = new Date(solve.timestamp);
    const hourBucket = hourRaw[date.getHours()];
    const weekdayBucket = weekdayRaw[date.getDay()];
    const effective = applyPenaltyToTime(solve.totalTimeMs, solve.penalty);
    const dnf = solve.penalty === "DNF";

    for (const bucket of [hourBucket, weekdayBucket]) {
      bucket.count += 1;
      if (dnf) bucket.dnfCount += 1;
      if (Number.isFinite(effective) && effective > 0) {
        bucket.times.push(effective);
      }
    }
  }

  const hours: TimerTimeOfDayHourBucket[] = hourRaw.map((bucket, hour) => ({
    hour,
    ...finalizeTimeBucket(bucket),
  }));
  const weekdays: TimerTimeOfDayWeekdayBucket[] = weekdayRaw.map(
    (bucket, weekday) => ({
      weekday,
      ...finalizeTimeBucket(bucket),
    }),
  );

  let bestHour: number | null = null;
  let bestMedian = Number.POSITIVE_INFINITY;
  for (const bucket of hours) {
    if (!checkSampleSize(bucket.validCount, MIN_TIME_OF_DAY_N).sufficient) {
      continue;
    }
    if (bucket.medianMs === null) continue;
    if (bucket.medianMs < bestMedian) {
      bestMedian = bucket.medianMs;
      bestHour = bucket.hour;
    }
  }

  return { hours, weekdays, bestHour };
}

export type TimerMilestoneKind =
  | "single"
  | "mo3"
  | "ao5"
  | "ao12"
  | "ao50"
  | "ao100";

const TIMER_MILESTONE_KINDS: readonly TimerMilestoneKind[] = [
  "single",
  "mo3",
  "ao5",
  "ao12",
  "ao50",
  "ao100",
];

const MILESTONE_KIND_ORDER: Record<TimerMilestoneKind, number> = {
  single: 0,
  mo3: 1,
  ao5: 2,
  ao12: 3,
  ao50: 4,
  ao100: 5,
};

export interface TimerPbMilestone {
  kind: TimerMilestoneKind;
  valueMs: number;
  timestamp: number;
  dayKey: string;
  solveIndex: number;
  solvesSinceLastPb: number | null;
  daysSinceLastPb: number | null;
}

export interface TimerSubXMilestone {
  thresholdMs: number;
  label: string;
  valueMs: number;
  timestamp: number;
  dayKey: string;
  solveIndex: number;
}

export interface TimerMilestones {
  pbHistory: TimerPbMilestone[];
  subXMilestones: TimerSubXMilestone[];
}

function localDayKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function buildRollingValues(
  effectiveTimes: readonly number[],
  count: number,
  mode: "mean" | "wca",
): (number | null)[] {
  return effectiveTimes.map((_, index) => {
    if (index + 1 < count) return null;
    const prefix = effectiveTimes.slice(0, index + 1);
    const raw =
      mode === "mean"
        ? calculateMeanOf3(prefix)
        : calculateAverageOfN(prefix, count);
    return finiteOrNull(raw);
  });
}

function buildPbHistoryForKind(
  kind: TimerMilestoneKind,
  ordered: readonly Solve[],
  values: readonly (number | null)[],
): TimerPbMilestone[] {
  const records: TimerPbMilestone[] = [];
  let best: number | null = null;
  let previous: TimerPbMilestone | null = null;

  values.forEach((value, index) => {
    if (value === null || !Number.isFinite(value) || value <= 0) return;
    if (best !== null && value >= best) return;
    best = value;
    const timestamp = ordered[index].timestamp;
    const current: TimerPbMilestone = {
      kind,
      valueMs: value,
      timestamp,
      dayKey: localDayKey(timestamp),
      solveIndex: index + 1,
      solvesSinceLastPb:
        previous === null ? null : index + 1 - previous.solveIndex,
      daysSinceLastPb:
        previous === null
          ? null
          : (timestamp - previous.timestamp) / DAY_MS,
    };
    records.push(current);
    previous = current;
  });

  return records;
}

export const TIMER_COMPETITION_WINDOW = 20;
export const TIMER_COMPETITION_SIMULATIONS = 2000;
export const TIMER_COMPETITION_SEED = 0x5eed1234;

export interface TimerCompetitionPoint {
  index: number;
  timestamp: number;
  solveId?: number;
  bo3Ms: number | null;
  mo3Ms: number | null;
  dnfRate: number;
  cleanRoundProbability: number;
}

export function buildTimerCompetitionSeries(
  solves: readonly Solve[],
  mode?: TimerMode,
  windowSize = TIMER_COMPETITION_WINDOW,
): TimerCompetitionPoint[] {
  const ordered = sortChronologically(filterByMode(solves, mode));
  const effectiveTimes = ordered.map((solve) =>
    applyPenaltyToTime(solve.totalTimeMs, solve.penalty),
  );
  const window = Number.isFinite(windowSize)
    ? Math.max(1, Math.floor(windowSize))
    : TIMER_COMPETITION_WINDOW;
  const recentDnf: number[] = [];

  return ordered.map((solve, index) => {
    const prefix = effectiveTimes.slice(0, index + 1);
    const lastThree = prefix.slice(-3);
    const bo3Ms =
      lastThree.length < 3
        ? null
        : finiteOrNull(
            lastThree
              .filter((value) => Number.isFinite(value) && value > 0)
              .reduce<number | null>(
                (best, value) => (best === null ? value : Math.min(best, value)),
                null,
              ),
          );
    const mo3Ms = finiteOrNull(calculateMeanOf3(prefix));

    recentDnf.push(solve.penalty === "DNF" ? 1 : 0);
    if (recentDnf.length > window) recentDnf.shift();
    const dnfRate =
      recentDnf.reduce((sum, value) => sum + value, 0) / recentDnf.length;

    return {
      index: index + 1,
      timestamp: solve.timestamp,
      solveId: solve.id,
      bo3Ms,
      mo3Ms,
      dnfRate,
      cleanRoundProbability: (1 - dnfRate) ** 3,
    };
  });
}

export interface TimerCompetitionBestTimePercentiles {
  p10Ms: number | null;
  p25Ms: number | null;
  p50Ms: number | null;
  p75Ms: number | null;
  p90Ms: number | null;
}

export interface TimerCompetitionSimulationOptions {
  mode?: TimerMode;
  simulations?: number;
  seed?: number;
}

export interface TimerCompetitionSimulation {
  sampleSize: number;
  validSampleSize: number;
  dnfRate: number | null;
  simulations: number;
  seed: number;
  successRate: number | null;
  cleanRate: number | null;
  meanBestMs: number | null;
  bestTimePercentiles: TimerCompetitionBestTimePercentiles;
}

function createSeededRandom(seed: number): () => number {
  let state = (Number.isFinite(seed) ? Math.trunc(seed) : TIMER_COMPETITION_SEED) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function simulateTimerCompetition(
  solves: readonly Solve[],
  options: TimerCompetitionSimulationOptions = {},
): TimerCompetitionSimulation {
  const ordered = sortChronologically(filterByMode(solves, options.mode));
  const validTimes = validEffectiveTimes(ordered);
  const dnfCount = ordered.length - validTimes.length;
  const dnfRate = ordered.length > 0 ? dnfCount / ordered.length : null;
  const simulations = Math.max(
    1,
    Math.min(
      100_000,
      Math.floor(
        Number.isFinite(options.simulations)
          ? (options.simulations as number)
          : TIMER_COMPETITION_SIMULATIONS,
      ),
    ),
  );
  const seed = (options.seed ?? TIMER_COMPETITION_SEED) >>> 0;
  const random = createSeededRandom(seed);

  if (ordered.length === 0 || dnfRate === null) {
    return {
      sampleSize: ordered.length,
      validSampleSize: validTimes.length,
      dnfRate: null,
      simulations,
      seed,
      successRate: null,
      cleanRate: null,
      meanBestMs: null,
      bestTimePercentiles: {
        p10Ms: null,
        p25Ms: null,
        p50Ms: null,
        p75Ms: null,
        p90Ms: null,
      },
    };
  }

  let successfulRounds = 0;
  let cleanRounds = 0;
  const bestTimes: number[] = [];

  for (let simulation = 0; simulation < simulations; simulation += 1) {
    let allValid = true;
    let hasValid = false;
    let bestMs: number | null = null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const isDnf =
        validTimes.length === 0 ? true : random() < dnfRate;
      if (isDnf) {
        allValid = false;
        continue;
      }
      const selected =
        validTimes[Math.min(validTimes.length - 1, Math.floor(random() * validTimes.length))];
      hasValid = true;
      bestMs = bestMs === null ? selected : Math.min(bestMs, selected);
    }

    if (hasValid && bestMs !== null) {
      successfulRounds += 1;
      bestTimes.push(bestMs);
    }
    if (allValid) cleanRounds += 1;
  }

  return {
    sampleSize: ordered.length,
    validSampleSize: validTimes.length,
    dnfRate,
    simulations,
    seed,
    successRate: successfulRounds / simulations,
    cleanRate: cleanRounds / simulations,
    meanBestMs: average(bestTimes),
    bestTimePercentiles: {
      p10Ms: percentile(bestTimes, 10),
      p25Ms: percentile(bestTimes, 25),
      p50Ms: percentile(bestTimes, 50),
      p75Ms: percentile(bestTimes, 75),
      p90Ms: percentile(bestTimes, 90),
    },
  };
}

export function buildTimerMilestones(
  solves: readonly Solve[],
): TimerMilestones {
  const ordered = sortChronologically(solves);
  const effectiveTimes = ordered.map((solve) =>
    applyPenaltyToTime(solve.totalTimeMs, solve.penalty),
  );
  const singleValues = effectiveTimes.map((value) =>
    Number.isFinite(value) && value > 0 ? value : null,
  );
  const valuesByKind: Record<TimerMilestoneKind, (number | null)[]> = {
    single: singleValues,
    mo3: buildRollingValues(effectiveTimes, 3, "mean"),
    ao5: buildRollingValues(effectiveTimes, 5, "wca"),
    ao12: buildRollingValues(effectiveTimes, 12, "wca"),
    ao50: buildRollingValues(effectiveTimes, 50, "wca"),
    ao100: buildRollingValues(effectiveTimes, 100, "wca"),
  };
  const pbHistory = TIMER_MILESTONE_KINDS.flatMap((kind) =>
    buildPbHistoryForKind(kind, ordered, valuesByKind[kind]),
  ).sort(
    (left, right) =>
      left.timestamp - right.timestamp ||
      MILESTONE_KIND_ORDER[left.kind] - MILESTONE_KIND_ORDER[right.kind] ||
      left.solveIndex - right.solveIndex,
  );

  const subXMilestones: TimerSubXMilestone[] = [];
  for (const thresholdMs of [120_000, 90_000, 60_000, 45_000, 30_000]) {
    const index = effectiveTimes.findIndex(
      (value) =>
        Number.isFinite(value) && value > 0 && value < thresholdMs,
    );
    if (index === -1) continue;
    const timestamp = ordered[index].timestamp;
    subXMilestones.push({
      thresholdMs,
      label: `Sub-${thresholdMs / 1000}s`,
      valueMs: effectiveTimes[index],
      timestamp,
      dayKey: localDayKey(timestamp),
      solveIndex: index + 1,
    });
  }

  return { pbHistory, subXMilestones };
}
