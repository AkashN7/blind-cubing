import type {
  Algorithm,
  BldMethod,
  CubieAttempt,
  MemoPair,
  MemoReviewEvent,
  PieceType,
  ScrambleAttempt,
  Solve,
} from "@/db/database";
import {
  memoPairSupportsMode,
  memoReviewMode,
  MEMO_TRAINING_MODES,
  resolveMemoProgress,
} from "@/lib/memo/memo-progress";
import {
  parseSpeffzLetter,
  type SpeffzLetter,
} from "@/lib/cube/speffz";
import {
  applyPenaltyToTime,
  calculateBestRollingAverage,
  formatDuration,
} from "@/lib/timer/solve-stats";
import {
  expectedTargetsForGroup,
  summarizeAlgorithms,
} from "./algorithm-analytics";
import {
  formatPercentagePointDelta,
  formatPercent,
  formatSignedPercent,
  median,
  percentChange,
  percentagePointChange,
} from "./format";
import { summarizeMemoSnapshot } from "./memo-analytics";
import {
  MIN_PERCENTILES_N,
  MIN_RETENTION_BUCKET_N,
} from "./sample-size";
import {
  buildTimeBuckets,
  filterByRange,
  getTimeBucketKey,
  type StatsRange,
  type TimeBucketUnit,
  type TimeWindow,
} from "./time-range";
import { summarizeTimerMode } from "./timer-analytics";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEAK_PAIR_HALF_LIFE_MS = 14 * DAY_MS;
const STALLED_ALGORITHM_AFTER_MS = 14 * DAY_MS;

export interface TrainingActivityPoint {
  key: string;
  label: string;
  timer: number;
  algorithm: number;
  memo: number;
  total: number;
}

export interface TrainingActivity {
  unit: TimeBucketUnit;
  points: TrainingActivityPoint[];
}

export interface OverviewCoverageSettings {
  primaryMethod: BldMethod;
  cornerBuffer: SpeffzLetter;
  edgeBuffer: SpeffzLetter;
}

export interface OverviewData {
  timerSolves: readonly Solve[];
  algorithmAttempts: readonly Solve[];
  memoPairs: readonly MemoPair[];
  algorithms: readonly Algorithm[];
  memoReviews: readonly MemoReviewEvent[];
  scrambleAttempts?: readonly ScrambleAttempt[];
  cubieAttempts?: readonly CubieAttempt[];
  coverageSettings?: OverviewCoverageSettings;
}

export function buildTrainingActivity(
  timerSolves: readonly Solve[],
  algorithmSolves: readonly Solve[],
  memoReviews: readonly MemoReviewEvent[],
  range: StatsRange | TimeWindow,
  now = Date.now(),
): TrainingActivity {
  const timers = filterByRange(
    timerSolves.filter((solve) => solve.trainerType === "timer"),
    range,
    now,
  );
  const algorithms = filterByRange(
    algorithmSolves.filter((solve) => solve.trainerType === "algorithm"),
    range,
    now,
  );
  const memos = filterByRange(memoReviews, range, now);
  const timestamps = [
    ...timers.map((solve) => solve.timestamp),
    ...algorithms.map((solve) => solve.timestamp),
    ...memos.map((review) => review.timestamp),
  ];
  const { unit, buckets } = buildTimeBuckets(range, timestamps, now);
  const pointByKey = new Map(
    buckets.map((bucket) => [
      bucket.key,
      {
        key: bucket.key,
        label: bucket.label,
        timer: 0,
        algorithm: 0,
        memo: 0,
        total: 0,
      },
    ]),
  );

  const add = (timestamp: number, kind: "timer" | "algorithm" | "memo") => {
    const key = getTimeBucketKey(timestamp, unit);
    const point = pointByKey.get(key);
    if (!point) return;
    point[kind] += 1;
    point.total += 1;
  };

  for (const solve of timers) add(solve.timestamp, "timer");
  for (const solve of algorithms) add(solve.timestamp, "algorithm");
  for (const review of memos) add(review.timestamp, "memo");

  return { unit, points: Array.from(pointByKey.values()) };
}

function inWindow(
  timestamp: number,
  window: TimeWindow | null,
  now: number,
): boolean {
  if (window === null) return timestamp <= now;
  return timestamp >= window.start && timestamp <= window.end;
}

function isCapturedDuration(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

interface TimerWindowStats {
  total: number;
  validCount: number;
  dnfCount: number;
  dnfRate: number | null;
  validTimes: number[];
  medianTimeMs: number | null;
  practiceMs: number;
  memoShare: number | null;
  splitCount: number;
}

function timerWindowStats(
  data: OverviewData,
  window: TimeWindow | null,
  now: number,
): TimerWindowStats {
  const solves = data.timerSolves.filter(
    (solve) =>
      solve.trainerType === "timer" &&
      inWindow(solve.timestamp, window, now),
  );
  const effectiveTimes = solves.map((solve) =>
    applyPenaltyToTime(solve.totalTimeMs, solve.penalty),
  );
  const validTimes = effectiveTimes.filter(
    (value) => Number.isFinite(value) && value > 0,
  );
  const dnfCount = solves.filter((solve) => solve.penalty === "DNF").length;
  const multi = summarizeTimerMode(solves, "multi");

  return {
    total: solves.length,
    validCount: solves.length - dnfCount,
    dnfCount,
    dnfRate: solves.length > 0 ? dnfCount / solves.length : null,
    validTimes,
    medianTimeMs: median(validTimes),
    practiceMs: validTimes.reduce((sum, value) => sum + value, 0),
    memoShare: multi.memoShare,
    splitCount: multi.splitCount,
  };
}

interface AlgorithmWindowStats {
  total: number;
  hinted: number;
  hintRate: number | null;
  practiceMs: number;
}

function algorithmWindowStats(
  data: OverviewData,
  window: TimeWindow | null,
  now: number,
): AlgorithmWindowStats {
  const attempts = data.algorithmAttempts.filter(
    (attempt) =>
      attempt.trainerType === "algorithm" &&
      inWindow(attempt.timestamp, window, now),
  );
  const hinted = attempts.filter((attempt) => attempt.hintUsed).length;
  const practiceMs = attempts
    .map((attempt) => applyPenaltyToTime(attempt.totalTimeMs, attempt.penalty))
    .filter((value) => Number.isFinite(value) && value > 0)
    .reduce((sum, value) => sum + value, 0);

  return {
    total: attempts.length,
    hinted,
    hintRate: attempts.length > 0 ? hinted / attempts.length : null,
    practiceMs,
  };
}

interface MemoWindowStats {
  total: number;
  correct: number;
  rate: number | null;
  elapsedMs: number;
  elapsedMissing: number;
}

function memoWindowStats(
  data: OverviewData,
  window: TimeWindow | null,
  now: number,
): MemoWindowStats {
  const reviews = data.memoReviews.filter((review) =>
    inWindow(review.timestamp, window, now),
  );
  const correct = reviews.filter((review) => review.correct).length;
  let elapsedMs = 0;
  let elapsedMissing = 0;
  for (const review of reviews) {
    if (isCapturedDuration(review.elapsedMs)) {
      elapsedMs += review.elapsedMs;
    } else {
      elapsedMissing += 1;
    }
  }

  return {
    total: reviews.length,
    correct,
    rate: reviews.length > 0 ? correct / reviews.length : null,
    elapsedMs,
    elapsedMissing,
  };
}

export interface HeroMetric {
  value: number | null;
  previous: number | null;
  deltaPercent: number | null;
  deltaPoints: number | null;
  n: number;
  previousN: number;
}

export interface OverviewHeroMetrics {
  validSolves: HeroMetric;
  medianTimeMs: HeroMetric;
  dnfRate: HeroMetric;
  memoShare: HeroMetric;
  practiceMinutes: HeroMetric;
  dueReviews: { total: number; memo: number; algorithms: number };
  memoLatencyCaptured: boolean;
  memoLatencyMissingCount: number;
}

function heroMetric(
  current: number | null,
  previous: number | null,
  n: number,
  previousN: number,
  kind: "rate" | "time" | "count",
): HeroMetric {
  return {
    value: current,
    previous,
    deltaPercent:
      current === null || previous === null
        ? null
        : percentChange(current, previous),
    deltaPoints:
      kind === "rate" ? percentagePointChange(current, previous) : null,
    n,
    previousN,
  };
}

export interface OverviewCompareData {
  timerSolves: readonly Solve[];
  algorithmAttempts: readonly Solve[];
  memoReviews: readonly MemoReviewEvent[];
  window?: TimeWindow | null;
}

export function buildOverviewHeroMetrics(
  data: OverviewData,
  primaryWindow: TimeWindow | null,
  compareWindow: TimeWindow | null,
  now = Date.now(),
  compareData?: OverviewCompareData | null,
): OverviewHeroMetrics {
  const timer = timerWindowStats(data, primaryWindow, now);
  const algorithm = algorithmWindowStats(data, primaryWindow, now);
  const memo = memoWindowStats(data, primaryWindow, now);
  const hasCompare = compareData !== undefined && compareData !== null;
  const previousTimer = hasCompare
    ? timerWindowStats(
        { ...data, timerSolves: compareData.timerSolves },
        compareData.window ?? null,
        now,
      )
    : compareWindow === null
      ? null
      : timerWindowStats(data, compareWindow, now);
  const previousAlgorithm = hasCompare
    ? algorithmWindowStats(
        { ...data, algorithmAttempts: compareData.algorithmAttempts },
        compareData.window ?? null,
        now,
      )
    : compareWindow === null
      ? null
      : algorithmWindowStats(data, compareWindow, now);
  const previousMemo = hasCompare
    ? memoWindowStats(
        { ...data, memoReviews: compareData.memoReviews },
        compareData.window ?? null,
        now,
      )
    : compareWindow === null
      ? null
      : memoWindowStats(data, compareWindow, now);

  const practiceMs = timer.practiceMs + algorithm.practiceMs + memo.elapsedMs;
  const previousPracticeMs =
    previousTimer && previousAlgorithm && previousMemo
      ? previousTimer.practiceMs +
        previousAlgorithm.practiceMs +
        previousMemo.elapsedMs
      : null;
  const memoSnapshot = summarizeMemoSnapshot(data.memoPairs, now);
  const algorithmSnapshot = summarizeAlgorithms(data.algorithms, now);

  return {
    validSolves: heroMetric(
      timer.validCount,
      previousTimer?.validCount ?? null,
      timer.total,
      previousTimer?.total ?? 0,
      "count",
    ),
    medianTimeMs: heroMetric(
      timer.medianTimeMs,
      previousTimer?.medianTimeMs ?? null,
      timer.validTimes.length,
      previousTimer?.validTimes.length ?? 0,
      "time",
    ),
    dnfRate: heroMetric(
      timer.dnfRate,
      previousTimer?.dnfRate ?? null,
      timer.total,
      previousTimer?.total ?? 0,
      "rate",
    ),
    memoShare: heroMetric(
      timer.memoShare,
      previousTimer?.memoShare ?? null,
      timer.splitCount,
      previousTimer?.splitCount ?? 0,
      "rate",
    ),
    practiceMinutes: heroMetric(
      practiceMs / 60_000,
      previousPracticeMs === null ? null : previousPracticeMs / 60_000,
      timer.total + algorithm.total + memo.total,
      (previousTimer?.total ?? 0) +
        (previousAlgorithm?.total ?? 0) +
        (previousMemo?.total ?? 0),
      "count",
    ),
    dueReviews: {
      total: memoSnapshot.dueNow + algorithmSnapshot.dueNow,
      memo: memoSnapshot.dueNow,
      algorithms: algorithmSnapshot.dueNow,
    },
    memoLatencyCaptured: memo.elapsedMissing === 0,
    memoLatencyMissingCount: memo.elapsedMissing,
  };
}

function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function addLocalDays(timestamp: number, days: number): number {
  const date = new Date(timestamp);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

function localDayKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export interface CalendarHeatmapDay {
  dayKey: string;
  total: number;
  timer: number;
  memo: number;
  algorithm: number;
  scramble: number;
  cubie: number;
  minutes: number;
  level: 0 | 1 | 2 | 3 | 4;
}

function heatLevel(total: number, maxTotal: number): 0 | 1 | 2 | 3 | 4 {
  if (total <= 0 || maxTotal <= 0) return 0;
  const ratio = total / maxTotal;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

export function buildCalendarHeatmap(
  data: OverviewData,
  months = 6,
  now = Date.now(),
): CalendarHeatmapDay[] {
  const safeMonths = Number.isFinite(months) ? Math.max(1, Math.floor(months)) : 6;
  const endDay = startOfLocalDay(now);
  const startDate = new Date(endDay);
  startDate.setDate(1);
  startDate.setMonth(startDate.getMonth() - (safeMonths - 1));
  const startDay = startDate.getTime();

  const days: CalendarHeatmapDay[] = [];
  const dayByKey = new Map<string, CalendarHeatmapDay>();
  const minutesMsByKey = new Map<string, number>();
  for (let cursor = startDay; cursor <= endDay; cursor = addLocalDays(cursor, 1)) {
    const key = localDayKey(cursor);
    const day: CalendarHeatmapDay = {
      dayKey: key,
      total: 0,
      timer: 0,
      memo: 0,
      algorithm: 0,
      scramble: 0,
      cubie: 0,
      minutes: 0,
      level: 0,
    };
    days.push(day);
    dayByKey.set(key, day);
    minutesMsByKey.set(key, 0);
  }

  const addDuration = (key: string, durationMs: number | undefined) => {
    if (!isCapturedDuration(durationMs)) return;
    minutesMsByKey.set(key, (minutesMsByKey.get(key) ?? 0) + durationMs);
  };

  for (const solve of data.timerSolves) {
    if (solve.trainerType !== "timer") continue;
    if (solve.timestamp < startDay || solve.timestamp > now) continue;
    const key = localDayKey(solve.timestamp);
    const day = dayByKey.get(key);
    if (!day) continue;
    day.timer += 1;
    day.total += 1;
    const effective = applyPenaltyToTime(solve.totalTimeMs, solve.penalty);
    if (Number.isFinite(effective) && effective > 0) {
      addDuration(key, effective);
    }
  }

  for (const attempt of data.algorithmAttempts) {
    if (attempt.trainerType !== "algorithm") continue;
    if (attempt.timestamp < startDay || attempt.timestamp > now) continue;
    const key = localDayKey(attempt.timestamp);
    const day = dayByKey.get(key);
    if (!day) continue;
    day.algorithm += 1;
    day.total += 1;
    const effective = applyPenaltyToTime(attempt.totalTimeMs, attempt.penalty);
    if (Number.isFinite(effective) && effective > 0) {
      addDuration(key, effective);
    }
  }

  for (const review of data.memoReviews) {
    if (review.timestamp < startDay || review.timestamp > now) continue;
    const key = localDayKey(review.timestamp);
    const day = dayByKey.get(key);
    if (!day) continue;
    day.memo += 1;
    day.total += 1;
    addDuration(key, review.elapsedMs);
  }

  for (const attempt of data.scrambleAttempts ?? []) {
    if (attempt.timestamp < startDay || attempt.timestamp > now) continue;
    const key = localDayKey(attempt.timestamp);
    const day = dayByKey.get(key);
    if (!day) continue;
    day.scramble += 1;
    day.total += 1;
    addDuration(key, attempt.elapsedMs);
  }

  for (const attempt of data.cubieAttempts ?? []) {
    if (attempt.timestamp < startDay || attempt.timestamp > now) continue;
    const key = localDayKey(attempt.timestamp);
    const day = dayByKey.get(key);
    if (!day) continue;
    day.cubie += 1;
    day.total += 1;
    addDuration(key, attempt.elapsedMs);
  }

  const maxTotal = days.reduce((max, day) => Math.max(max, day.total), 0);
  for (const day of days) {
    day.minutes = (minutesMsByKey.get(day.dayKey) ?? 0) / 60_000;
    day.level = heatLevel(day.total, maxTotal);
  }

  return days;
}

export type WhatChangedDeltaUnit = "percentage-points" | "percent";

export interface WhatChangedInsight {
  id: string;
  metric: string;
  headline: string;
  detail: string;
  current: number;
  previous: number;
  delta: number;
  deltaUnit: WhatChangedDeltaUnit;
  deltaLabel: string;
  durationDeltaMs?: number;
  currentN: number;
  previousN: number;
  requiredN: number;
  lowN: boolean;
  caveat?: string;
}

interface InsightEntry {
  insight: WhatChangedInsight;
  score: number;
}

function lowNSampleFactor(lowN: boolean): number {
  return lowN ? 0.35 : 1;
}

function lowNCaveat(
  lowN: boolean,
  currentN: number,
  previousN: number,
  requiredN: number,
): string | undefined {
  if (!lowN) return undefined;
  return `Small sample (n=${currentN} vs ${previousN}; need at least ${requiredN} per period), treat cautiously.`;
}

export function buildWhatChangedInsights(
  data: OverviewData,
  primaryWindow: TimeWindow | null,
  compareWindow: TimeWindow | null,
  now = Date.now(),
  compareData?: OverviewCompareData | null,
): WhatChangedInsight[] {
  const hasCompare = compareData !== undefined && compareData !== null;
  if (compareWindow === null && !hasCompare) return [];

  const currentTimer = timerWindowStats(data, primaryWindow, now);
  const previousTimer = hasCompare
    ? timerWindowStats(
        { ...data, timerSolves: compareData.timerSolves },
        compareData.window ?? null,
        now,
      )
    : timerWindowStats(data, compareWindow, now);
  const currentMemo = memoWindowStats(data, primaryWindow, now);
  const previousMemo = hasCompare
    ? memoWindowStats(
        { ...data, memoReviews: compareData.memoReviews },
        compareData.window ?? null,
        now,
      )
    : memoWindowStats(data, compareWindow, now);
  const currentAlgorithm = algorithmWindowStats(data, primaryWindow, now);
  const previousAlgorithm = hasCompare
    ? algorithmWindowStats(
        { ...data, algorithmAttempts: compareData.algorithmAttempts },
        compareData.window ?? null,
        now,
      )
    : algorithmWindowStats(data, compareWindow, now);
  const candidates: InsightEntry[] = [];

  if (
    currentTimer.dnfRate !== null &&
    previousTimer.dnfRate !== null &&
    currentTimer.total > 0 &&
    previousTimer.total > 0
  ) {
    const delta =
      percentagePointChange(currentTimer.dnfRate, previousTimer.dnfRate) ?? 0;
    const lowN =
      currentTimer.total < MIN_PERCENTILES_N ||
      previousTimer.total < MIN_PERCENTILES_N;
    const deltaLabel = formatPercentagePointDelta(delta);
    const direction =
      delta > 0 ? "DNF rate is up" : delta < 0 ? "DNF rate is down" : "DNF rate is unchanged";
    candidates.push({
      score: Math.abs(delta) * lowNSampleFactor(lowN),
      insight: {
        id: "timer-dnf-rate",
        metric: "DNF rate",
        headline: direction,
        detail: `DNF rate moved from ${formatPercent(previousTimer.dnfRate, 1)} to ${formatPercent(currentTimer.dnfRate, 1)} (${deltaLabel}) across ${previousTimer.total} vs ${currentTimer.total} solves.`,
        current: currentTimer.dnfRate,
        previous: previousTimer.dnfRate,
        delta,
        deltaUnit: "percentage-points",
        deltaLabel,
        currentN: currentTimer.total,
        previousN: previousTimer.total,
        requiredN: MIN_PERCENTILES_N,
        lowN,
        caveat: lowNCaveat(
          lowN,
          currentTimer.total,
          previousTimer.total,
          MIN_PERCENTILES_N,
        ),
      },
    });
  }

  if (
    currentTimer.medianTimeMs !== null &&
    previousTimer.medianTimeMs !== null
  ) {
    const deltaPercent = percentChange(
      currentTimer.medianTimeMs,
      previousTimer.medianTimeMs,
    );
    if (deltaPercent !== null) {
      const lowN =
        currentTimer.validTimes.length < MIN_PERCENTILES_N ||
        previousTimer.validTimes.length < MIN_PERCENTILES_N;
      const deltaLabel = formatSignedPercent(deltaPercent);
      const direction =
        deltaPercent < 0
          ? "Median solve time improved"
          : deltaPercent > 0
            ? "Median solve time slowed"
            : "Median solve time is unchanged";
      candidates.push({
        score: Math.abs(deltaPercent) * lowNSampleFactor(lowN),
        insight: {
          id: "timer-median-time",
          metric: "Median time",
          headline: direction,
          detail: `Median solve time moved from ${formatDuration(previousTimer.medianTimeMs)} to ${formatDuration(currentTimer.medianTimeMs)} (${deltaLabel}) across ${previousTimer.validTimes.length} vs ${currentTimer.validTimes.length} valid solves.`,
          current: currentTimer.medianTimeMs,
          previous: previousTimer.medianTimeMs,
          delta: deltaPercent,
          deltaUnit: "percent",
          deltaLabel,
          durationDeltaMs:
            currentTimer.medianTimeMs - previousTimer.medianTimeMs,
          currentN: currentTimer.validTimes.length,
          previousN: previousTimer.validTimes.length,
          requiredN: MIN_PERCENTILES_N,
          lowN,
          caveat: lowNCaveat(
            lowN,
            currentTimer.validTimes.length,
            previousTimer.validTimes.length,
            MIN_PERCENTILES_N,
          ),
        },
      });
    }
  }

  if (
    currentMemo.rate !== null &&
    previousMemo.rate !== null &&
    currentMemo.total > 0 &&
    previousMemo.total > 0
  ) {
    const delta = percentagePointChange(currentMemo.rate, previousMemo.rate) ?? 0;
    const lowN =
      currentMemo.total < MIN_RETENTION_BUCKET_N ||
      previousMemo.total < MIN_RETENTION_BUCKET_N;
    const deltaLabel = formatPercentagePointDelta(delta);
    const direction =
      delta > 0
        ? "Memo retention improved"
        : delta < 0
          ? "Memo retention declined"
          : "Memo retention is unchanged";
    candidates.push({
      score: Math.abs(delta) * lowNSampleFactor(lowN),
      insight: {
        id: "memo-retention",
        metric: "Memo retention",
        headline: direction,
        detail: `Memo review accuracy moved from ${formatPercent(previousMemo.rate, 1)} to ${formatPercent(currentMemo.rate, 1)} (${deltaLabel}) across ${previousMemo.total} vs ${currentMemo.total} reviews.`,
        current: currentMemo.rate,
        previous: previousMemo.rate,
        delta,
        deltaUnit: "percentage-points",
        deltaLabel,
        currentN: currentMemo.total,
        previousN: previousMemo.total,
        requiredN: MIN_RETENTION_BUCKET_N,
        lowN,
        caveat: lowNCaveat(
          lowN,
          currentMemo.total,
          previousMemo.total,
          MIN_RETENTION_BUCKET_N,
        ),
      },
    });
  }

  if (
    currentAlgorithm.hintRate !== null &&
    previousAlgorithm.hintRate !== null &&
    currentAlgorithm.total > 0 &&
    previousAlgorithm.total > 0
  ) {
    const delta =
      percentagePointChange(
        currentAlgorithm.hintRate,
        previousAlgorithm.hintRate,
      ) ?? 0;
    const lowN =
      currentAlgorithm.total < MIN_PERCENTILES_N ||
      previousAlgorithm.total < MIN_PERCENTILES_N;
    const deltaLabel = formatPercentagePointDelta(delta);
    const direction =
      delta > 0
        ? "Algorithm hint rate increased"
        : delta < 0
          ? "Algorithm hint rate decreased"
          : "Algorithm hint rate is unchanged";
    candidates.push({
      score: Math.abs(delta) * lowNSampleFactor(lowN),
      insight: {
        id: "algorithm-hint-rate",
        metric: "Algorithm hint rate",
        headline: direction,
        detail: `Algorithm hint rate moved from ${formatPercent(previousAlgorithm.hintRate, 1)} to ${formatPercent(currentAlgorithm.hintRate, 1)} (${deltaLabel}) across ${previousAlgorithm.total} vs ${currentAlgorithm.total} attempts.`,
        current: currentAlgorithm.hintRate,
        previous: previousAlgorithm.hintRate,
        delta,
        deltaUnit: "percentage-points",
        deltaLabel,
        currentN: currentAlgorithm.total,
        previousN: previousAlgorithm.total,
        requiredN: MIN_PERCENTILES_N,
        lowN,
        caveat: lowNCaveat(
          lowN,
          currentAlgorithm.total,
          previousAlgorithm.total,
          MIN_PERCENTILES_N,
        ),
      },
    });
  }

  return candidates
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.insight.id.localeCompare(right.insight.id),
    )
    .slice(0, 3)
    .map((entry) => entry.insight);
}

export type FocusNextKind =
  | "due_memo"
  | "weak_pair"
  | "due_algorithm"
  | "stalled_algorithm"
  | "uncovered_targets";

export interface FocusNextItem {
  id: string;
  kind: FocusNextKind;
  priority: number;
  title: string;
  detail: string;
  count: number;
  route: string;
  pairId?: string;
  algorithmId?: string;
}

interface WeakPairEntry {
  pair: MemoPair;
  score: number;
  incorrectCount: number;
}

function decayWeight(ageMs: number): number {
  return Math.pow(0.5, Math.max(0, ageMs) / WEAK_PAIR_HALF_LIFE_MS);
}

function rankRecencyWeightedWeakPairs(
  data: OverviewData,
  now: number,
): WeakPairEntry[] {
  const pairById = new Map(data.memoPairs.map((pair) => [pair.id, pair]));
  const eventsByPair = new Map<string, MemoReviewEvent[]>();
  for (const review of data.memoReviews) {
    if (review.timestamp > now) continue;
    const pair = pairById.get(review.pairId);
    const resetAt = pair?.resetAt?.[memoReviewMode(review)];
    if (resetAt !== undefined && review.timestamp < resetAt) continue;
    const group = eventsByPair.get(review.pairId) ?? [];
    group.push(review);
    eventsByPair.set(review.pairId, group);
  }

  const entries: WeakPairEntry[] = [];
  for (const pair of data.memoPairs) {
    const events = eventsByPair.get(pair.id) ?? [];
    let eventScore = 0;
    let incorrectCount = 0;
    for (const review of events) {
      if (review.correct && review.source !== "reveal") continue;
      incorrectCount += 1;
      eventScore += decayWeight(now - review.timestamp);
    }

    let lifetimeIncorrect = 0;
    let latestReviewed: number | undefined;
    for (const mode of MEMO_TRAINING_MODES) {
      if (!memoPairSupportsMode(pair, mode)) continue;
      const progress = resolveMemoProgress(pair, mode);
      lifetimeIncorrect += progress.incorrectCount;
      if (
        progress.lastReviewed !== undefined &&
        (latestReviewed === undefined ||
          progress.lastReviewed > latestReviewed)
      ) {
        latestReviewed = progress.lastReviewed;
      }
    }

    let score = eventScore;
    if (score === 0 && lifetimeIncorrect > 0) {
      score =
        lifetimeIncorrect *
        (latestReviewed === undefined ? 0.25 : decayWeight(now - latestReviewed));
      incorrectCount = lifetimeIncorrect;
    }
    if (score <= 0) continue;
    entries.push({ pair, score, incorrectCount });
  }

  return entries.sort(
    (left, right) =>
      right.score - left.score ||
      left.pair.id.localeCompare(right.pair.id),
  );
}

interface UncoveredTargetSummary {
  totalUncovered: number;
  totalExpected: number;
  groups: string[];
}

function summarizeUncoveredTargets(data: OverviewData): UncoveredTargetSummary {
  interface Group {
    pieceType: PieceType;
    buffer: SpeffzLetter;
    present: Set<string>;
  }
  const groups = new Map<string, Group>();
  const ensureGroup = (pieceType: PieceType, buffer: SpeffzLetter) => {
    const key = `${pieceType}:${buffer}`;
    const existing = groups.get(key);
    if (existing) return existing;
    const created = { pieceType, buffer, present: new Set<string>() };
    groups.set(key, created);
    return created;
  };

  if (data.coverageSettings?.primaryMethod === "3style") {
    ensureGroup("edge", data.coverageSettings.edgeBuffer);
    ensureGroup("corner", data.coverageSettings.cornerBuffer);
  }

  for (const algorithm of data.algorithms) {
    if (algorithm.method !== "3style") continue;
    const buffer = parseSpeffzLetter(algorithm.buffer);
    if (!buffer) continue;
    const group = ensureGroup(algorithm.pieceType, buffer);
    const target = algorithm.target.trim().toUpperCase();
    if (target) group.present.add(target);
  }

  let totalUncovered = 0;
  let totalExpected = 0;
  const details: string[] = [];
  for (const group of groups.values()) {
    const expectedTargets = expectedTargetsForGroup(
      "3style",
      group.pieceType,
      group.buffer,
    );
    const coveredCount = expectedTargets.filter((target) =>
      group.present.has(target),
    ).length;
    const expectedCount = expectedTargets.length;
    totalExpected += expectedCount;
    totalUncovered += expectedCount - coveredCount;
    details.push(
      `${group.pieceType} (${group.buffer}): ${coveredCount}/${expectedCount}`,
    );
  }

  return { totalUncovered, totalExpected, groups: details };
}

export function buildFocusNextItems(
  data: OverviewData,
  now = Date.now(),
): FocusNextItem[] {
  const items: FocusNextItem[] = [];
  const memoSnapshot = summarizeMemoSnapshot(data.memoPairs, now);
  const algorithmSnapshot = summarizeAlgorithms(data.algorithms, now);

  if (memoSnapshot.dueNow > 0) {
    items.push({
      id: "due-memo-reviews",
      kind: "due_memo",
      priority: 120 + Math.min(memoSnapshot.dueNow, 20),
      title: `${memoSnapshot.dueNow} memo review(s) due`,
      detail: `${memoSnapshot.dueNow} memo review(s) are due now across active directions.`,
      count: memoSnapshot.dueNow,
      route: "/memo/train",
    });
  }

  if (algorithmSnapshot.dueNow > 0) {
    items.push({
      id: "due-algorithm-reviews",
      kind: "due_algorithm",
      priority: 105 + Math.min(algorithmSnapshot.dueNow, 20),
      title: `${algorithmSnapshot.dueNow} algorithm review(s) due`,
      detail: `${algorithmSnapshot.dueNow} algorithm(s) are scheduled for review now.`,
      count: algorithmSnapshot.dueNow,
      route: "/algorithms/train",
    });
  }

  const attemptsByAlgorithm = new Map<string, Solve[]>();
  for (const attempt of data.algorithmAttempts) {
    if (attempt.trainerType !== "algorithm" || !attempt.algorithmId) continue;
    const group = attemptsByAlgorithm.get(attempt.algorithmId) ?? [];
    group.push(attempt);
    attemptsByAlgorithm.set(attempt.algorithmId, group);
  }

  const stalledAlgorithms = data.algorithms
    .map((algorithm) => {
      const attempts = attemptsByAlgorithm.get(algorithm.id) ?? [];
      const hinted = attempts.filter((attempt) => attempt.hintUsed).length;
      const allHinted = attempts.length > 0 && hinted === attempts.length;
      const active =
        algorithm.status === "learning" || algorithm.status === "reviewing";
      const due =
        algorithm.nextReviewAt !== undefined &&
        Number.isFinite(algorithm.nextReviewAt) &&
        algorithm.nextReviewAt <= now;
      const stale =
        algorithm.lastReviewed === undefined ||
        now - algorithm.lastReviewed > STALLED_ALGORITHM_AFTER_MS;
      return { algorithm, attempts: attempts.length, allHinted, stalled: active && !due && (allHinted || stale) };
    })
    .filter((entry) => entry.stalled)
    .sort(
      (left, right) =>
        Number(right.allHinted) - Number(left.allHinted) ||
        left.algorithm.id.localeCompare(right.algorithm.id),
    )
    .slice(0, 2);

  for (const entry of stalledAlgorithms) {
    items.push({
      id: `stalled-algorithm-${entry.algorithm.id}`,
      kind: "stalled_algorithm",
      priority: 90 + (entry.allHinted ? 5 : 0),
      title: `Stalled algorithm ${entry.algorithm.target}`,
      detail: `${entry.algorithm.pieceType} ${entry.algorithm.target} (${entry.algorithm.method}) has ${entry.attempts} recorded attempt(s) and ${
        entry.allHinted ? "only hinted recent attempts" : "no recent review"
      }.`,
      count: 1,
      route: `/algorithms/train?alg=${encodeURIComponent(entry.algorithm.id)}`,
      algorithmId: entry.algorithm.id,
    });
  }

  const weakPairs = rankRecencyWeightedWeakPairs(data, now).slice(0, 2);
  for (const entry of weakPairs) {
    const word = entry.pair.word.trim();
    items.push({
      id: `weak-pair-${entry.pair.id}`,
      kind: "weak_pair",
      priority: 75 + Math.min(15, Math.round(entry.score * 10)),
      title: `Weak memo pair ${entry.pair.id}${word ? ` · ${word}` : ""}`,
      detail: `${entry.incorrectCount} recent miss(es) make this pair worth reviewing next.`,
      count: entry.incorrectCount,
      route: `/memo/train?pairId=${encodeURIComponent(entry.pair.id)}`,
      pairId: entry.pair.id,
    });
  }

  const uncovered = summarizeUncoveredTargets(data);
  if (uncovered.totalUncovered > 0) {
    items.push({
      id: "uncovered-algorithm-targets",
      kind: "uncovered_targets",
      priority: 60,
      title: `${uncovered.totalUncovered} uncovered 3-Style target(s)`,
      detail: `Coverage: ${uncovered.groups.join("; ")}.`,
      count: uncovered.totalUncovered,
      route: "/algorithms/train?method=3style",
    });
  }

  return items.sort(
    (left, right) =>
      right.priority - left.priority || left.id.localeCompare(right.id),
  );
}

export interface DueReadinessSplit {
  dueNow: number;
  overdue: number;
  next7Days: number;
  next14Days: number;
}

export interface DueReadinessSummary {
  memo: DueReadinessSplit;
  algorithms: DueReadinessSplit;
  total: DueReadinessSplit;
}

function emptyReadinessSplit(): DueReadinessSplit {
  return { dueNow: 0, overdue: 0, next7Days: 0, next14Days: 0 };
}

function addScheduledTimestamp(
  split: DueReadinessSplit,
  timestamp: number,
  now: number,
): void {
  if (!Number.isFinite(timestamp)) return;
  if (timestamp <= now) split.dueNow += 1;
  if (timestamp < now - DAY_MS) split.overdue += 1;
  if (timestamp > now && timestamp <= now + 7 * DAY_MS) split.next7Days += 1;
  if (timestamp > now && timestamp <= now + 14 * DAY_MS) split.next14Days += 1;
}

export function buildDueReadinessSummary(
  memoPairs: readonly MemoPair[],
  algorithms: readonly Algorithm[],
  now = Date.now(),
): DueReadinessSummary {
  const memo = emptyReadinessSplit();
  const algorithmSplit = emptyReadinessSplit();

  for (const pair of memoPairs) {
    for (const mode of MEMO_TRAINING_MODES) {
      if (!memoPairSupportsMode(pair, mode)) continue;
      const progress = resolveMemoProgress(pair, mode);
      if (progress.nextReviewAt === undefined) continue;
      addScheduledTimestamp(memo, progress.nextReviewAt, now);
    }
  }

  for (const algorithm of algorithms) {
    if (algorithm.nextReviewAt === undefined) continue;
    addScheduledTimestamp(algorithmSplit, algorithm.nextReviewAt, now);
  }

  const total: DueReadinessSplit = {
    dueNow: memo.dueNow + algorithmSplit.dueNow,
    overdue: memo.overdue + algorithmSplit.overdue,
    next7Days: memo.next7Days + algorithmSplit.next7Days,
    next14Days: memo.next14Days + algorithmSplit.next14Days,
  };

  return { memo, algorithms: algorithmSplit, total };
}

export type PbKind = "single" | "mo3" | "ao5" | "ao12" | "ao50" | "ao100";

export interface PbMilestone {
  kind: PbKind;
  valueMs: number | null;
  timestamp: number | null;
  dayKey: string | null;
}

export interface MilestonesAndStreaks {
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  pbs: Record<PbKind, PbMilestone>;
}

function emptyPb(kind: PbKind): PbMilestone {
  return { kind, valueMs: null, timestamp: null, dayKey: null };
}

function pbAtSolve(
  kind: PbKind,
  valueMs: number,
  solve: Solve | undefined,
): PbMilestone {
  if (!solve) return emptyPb(kind);
  return {
    kind,
    valueMs,
    timestamp: solve.timestamp,
    dayKey: localDayKey(solve.timestamp),
  };
}

function rollingPb(
  kind: PbKind,
  count: number,
  mode: "wca" | "mean",
  effectiveTimes: readonly number[],
  orderedSolves: readonly Solve[],
): PbMilestone {
  const best = calculateBestRollingAverage(effectiveTimes, count, mode);
  if (best === null || !Number.isFinite(best.value)) return emptyPb(kind);
  return pbAtSolve(kind, best.value, orderedSolves[best.endIndex]);
}

export function buildMilestonesAndStreaks(
  timerSolves: readonly Solve[],
  memoReviews: readonly MemoReviewEvent[],
  algorithmAttempts: readonly Solve[],
  now = Date.now(),
): MilestonesAndStreaks {
  const currentTimerSolves = timerSolves.filter(
    (solve) => solve.trainerType === "timer" && solve.timestamp <= now,
  );
  const activeDaySet = new Set<number>();
  const addActiveTimestamp = (timestamp: number) => {
    if (timestamp > now) return;
    activeDaySet.add(startOfLocalDay(timestamp));
  };
  for (const solve of currentTimerSolves) addActiveTimestamp(solve.timestamp);
  for (const review of memoReviews) addActiveTimestamp(review.timestamp);
  for (const attempt of algorithmAttempts) addActiveTimestamp(attempt.timestamp);

  const activeDays = Array.from(activeDaySet).sort((left, right) => left - right);
  let longestStreak = 0;
  let run = 0;
  let previousDay: number | null = null;
  for (const day of activeDays) {
    if (previousDay !== null && day === addLocalDays(previousDay, 1)) {
      run += 1;
    } else {
      run = 1;
    }
    longestStreak = Math.max(longestStreak, run);
    previousDay = day;
  }

  const today = startOfLocalDay(now);
  let anchor = today;
  if (!activeDaySet.has(anchor)) {
    const yesterday = addLocalDays(today, -1);
    if (activeDaySet.has(yesterday)) anchor = yesterday;
  }
  let currentStreak = 0;
  if (activeDaySet.has(anchor)) {
    let cursor = anchor;
    while (activeDaySet.has(cursor)) {
      currentStreak += 1;
      cursor = addLocalDays(cursor, -1);
    }
  }

  const orderedSolves = [...currentTimerSolves].sort(
    (left, right) =>
      left.timestamp - right.timestamp || (left.id ?? 0) - (right.id ?? 0),
  );
  const effectiveTimes = orderedSolves.map((solve) =>
    applyPenaltyToTime(solve.totalTimeMs, solve.penalty),
  );

  let bestSingle: number | null = null;
  let bestSingleIndex = -1;
  for (let index = 0; index < effectiveTimes.length; index += 1) {
    const value = effectiveTimes[index];
    if (!Number.isFinite(value) || value <= 0) continue;
    if (bestSingle === null || value < bestSingle) {
      bestSingle = value;
      bestSingleIndex = index;
    }
  }

  const pbs: Record<PbKind, PbMilestone> = {
    single:
      bestSingle === null
        ? emptyPb("single")
        : pbAtSolve("single", bestSingle, orderedSolves[bestSingleIndex]),
    mo3: rollingPb("mo3", 3, "mean", effectiveTimes, orderedSolves),
    ao5: rollingPb("ao5", 5, "wca", effectiveTimes, orderedSolves),
    ao12: rollingPb("ao12", 12, "wca", effectiveTimes, orderedSolves),
    ao50: rollingPb("ao50", 50, "wca", effectiveTimes, orderedSolves),
    ao100: rollingPb("ao100", 100, "wca", effectiveTimes, orderedSolves),
  };

  return {
    activeDays: activeDays.length,
    currentStreak,
    longestStreak,
    pbs,
  };
}
