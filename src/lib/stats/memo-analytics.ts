import type {
  MemoPair,
  MemoReviewEvent,
  MemoReviewSource,
  MemoTrainingMode,
  MemoTrainingProgress,
  Session,
} from "@/db/database";
import type { ReviewStatus } from "@/lib/algorithms/spaced-repetition";
import { SPEFFZ_LETTERS, type SpeffzLetter } from "@/lib/cube/speffz";
import {
  MEMO_TRAINING_MODES,
  memoPairSupportsMode,
  memoReviewMode,
  resolveMemoProgress,
} from "@/lib/memo/memo-progress";
import {
  getPossiblePairLetters,
  isPairPossible,
} from "@/lib/training/possible-pairs";
import { average, median, percentile } from "./format";
import {
  MIN_PAIR_ATTEMPTS_DEFAULT,
  MIN_PERCENTILES_N,
  MIN_RETENTION_BUCKET_N,
  MIN_TIME_OF_DAY_N,
} from "./sample-size";
import {
  buildTimeBuckets,
  filterByRange,
  filterByWindow,
  getTimeBucketKey,
  previousTimeWindow,
  type StatsRange,
  type TimeBucketUnit,
  type TimeWindow,
} from "./time-range";

export type MemoPairKind = "edge" | "corner" | "both" | "other";

export interface MemoSnapshot {
  total: number;
  reviewed: number;
  newCount: number;
  dueNow: number;
  dueSoon: number;
  masteredRate: number | null;
  lifetimeCorrect: number;
  lifetimeIncorrect: number;
  lifetimeAccuracy: number | null;
}

export interface MemoStatusCount {
  status: ReviewStatus;
  label: string;
  count: number;
}

export interface MemoReviewPeriodSummary {
  total: number;
  correct: number;
  incorrect: number;
  accuracy: number | null;
  uniquePairs: number;
  reveals: number;
}

export interface MemoReviewSummary {
  current: MemoReviewPeriodSummary;
  previous: MemoReviewPeriodSummary | null;
}

export interface MemoActivityPoint {
  key: string;
  label: string;
  correct: number;
  incorrect: number;
  total: number;
  accuracy: number | null;
}

export interface MemoActivity {
  unit: TimeBucketUnit;
  points: MemoActivityPoint[];
}

export interface MemoDueDay {
  key: string;
  label: string;
  count: number;
  start: number;
  end: number;
}

export interface MemoDueForecast {
  overdue: number;
  days: MemoDueDay[];
  overdueAgeBuckets: MemoOverdueAgeBucket[];
  backlogVsCapacity: MemoBacklogVsCapacity;
}

export interface MemoOverdueAgeBucket {
  key: "lt1d" | "1-3d" | "3-7d" | "7d+";
  label: string;
  count: number;
}

export interface MemoBacklogVsCapacity {
  backlogCount: number;
  recentDailyThroughput: number | null;
  daysToClear: number | null;
  capacityPerWeek: number | null;
}

export interface MemoPairRow {
  pair: MemoPair;
  kind: MemoPairKind;
  attempts: number;
  correct: number;
  incorrect: number;
  accuracy: number | null;
  lifetimeAccuracy: number | null;
  incorrectCount: number;
  correctCount: number;
  status: ReviewStatus;
  due: boolean;
  nextReviewAt?: number;
  lastReviewed?: number;
}

export interface MemoMostMissedRow {
  pair: MemoPair;
  correctCount: number;
  incorrectCount: number;
  accuracy: number | null;
}

export interface MemoCoverage {
  edge: { trained: number; total: number; rate: number | null };
  corner: { trained: number; total: number; rate: number | null };
  reviewedPairs: number;
}

interface MemoProgressEntry {
  pair: MemoPair;
  progress: MemoTrainingProgress;
}

const STATUS_LABELS: Record<ReviewStatus, string> = {
  new: "New",
  learning: "Learning",
  reviewing: "Reviewing",
  mastered: "Mastered",
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_MEMO_SITTING_GAP_MS = 15 * 60 * 1000;
export const MEMO_LEECH_HALF_LIFE_DAYS = 14;

const MEMO_STATUS_WEIGHT: Record<ReviewStatus, number> = {
  new: 0,
  learning: 1,
  reviewing: 0.5,
  mastered: 0,
};

const FAST_ACCURATE_THRESHOLD = 0.8;

function isCorrectMemoReview(event: MemoReviewEvent): boolean {
  return event.source !== "reveal" && event.correct;
}

function progressEntries(
  pairs: readonly MemoPair[],
  mode?: MemoTrainingMode,
): MemoProgressEntry[] {
  const modes = mode ? [mode] : MEMO_TRAINING_MODES;
  const entries: MemoProgressEntry[] = [];
  for (const pair of pairs) {
    for (const candidate of modes) {
      if (!memoPairSupportsMode(pair, candidate)) continue;
      entries.push({
        pair,
        progress: resolveMemoProgress(pair, candidate),
      });
    }
  }
  return entries;
}

function modeEvents(
  events: readonly MemoReviewEvent[],
  mode?: MemoTrainingMode,
): readonly MemoReviewEvent[] {
  return mode
    ? events.filter((event) => memoReviewMode(event) === mode)
    : events;
}

function pairAttempts(
  events: readonly MemoReviewEvent[],
): { correct: number; incorrect: number; total: number; accuracy: number | null } {
  const correct = events.filter((event) => isCorrectMemoReview(event)).length;
  const total = events.length;
  return {
    correct,
    incorrect: total - correct,
    total,
    accuracy: total > 0 ? correct / total : null,
  };
}

export function summarizeMemoSnapshot(
  pairs: readonly MemoPair[],
  now = Date.now(),
  mode?: MemoTrainingMode,
): MemoSnapshot {
  const entries = progressEntries(pairs, mode);
  const statusCounts = entries.reduce(
    (counts, entry) => {
      counts[entry.progress.status] += 1;
      return counts;
    },
    { new: 0, learning: 0, reviewing: 0, mastered: 0 },
  );
  const reviewed = entries.filter(
    (entry) =>
      entry.progress.correctCount + entry.progress.incorrectCount > 0,
  ).length;
  const dueNow = entries.filter(
    (entry) =>
      entry.progress.nextReviewAt !== undefined &&
      Number.isFinite(entry.progress.nextReviewAt) &&
      entry.progress.nextReviewAt <= now,
  ).length;
  const dueSoon = entries.filter(
    (entry) =>
      entry.progress.nextReviewAt !== undefined &&
      Number.isFinite(entry.progress.nextReviewAt) &&
      entry.progress.nextReviewAt <= now + WEEK_MS,
  ).length;
  const lifetimeCorrect = entries.reduce(
    (sum, entry) => sum + entry.progress.correctCount,
    0,
  );
  const lifetimeIncorrect = entries.reduce(
    (sum, entry) => sum + entry.progress.incorrectCount,
    0,
  );
  const lifetimeAttempts = lifetimeCorrect + lifetimeIncorrect;

  return {
    total: entries.length,
    reviewed,
    newCount: statusCounts.new,
    dueNow,
    dueSoon,
    masteredRate:
      entries.length > 0 ? statusCounts.mastered / entries.length : null,
    lifetimeCorrect,
    lifetimeIncorrect,
    lifetimeAccuracy:
      lifetimeAttempts > 0 ? lifetimeCorrect / lifetimeAttempts : null,
  };
}

export function buildMemoStatusBreakdown(
  pairs: readonly MemoPair[],
  mode?: MemoTrainingMode,
): MemoStatusCount[] {
  const counts = progressEntries(pairs, mode).reduce<
    Record<ReviewStatus, number>
  >(
    (result, entry) => {
      result[entry.progress.status] += 1;
      return result;
    },
    { new: 0, learning: 0, reviewing: 0, mastered: 0 },
  );
  return (Object.keys(STATUS_LABELS) as ReviewStatus[]).map((status) => ({
    status,
    label: STATUS_LABELS[status],
    count: counts[status],
  }));
}

function summarizeReviewPeriod(
  events: readonly MemoReviewEvent[],
): MemoReviewPeriodSummary {
  const correct = events.filter((event) => isCorrectMemoReview(event)).length;
  return {
    total: events.length,
    correct,
    incorrect: events.length - correct,
    accuracy: events.length > 0 ? correct / events.length : null,
    uniquePairs: new Set(events.map((event) => event.pairId)).size,
    reveals: events.filter((event) => event.source === "reveal").length,
  };
}

export function summarizeMemoReviews(
  events: readonly MemoReviewEvent[],
  range: StatsRange,
  now = Date.now(),
  mode?: MemoTrainingMode,
): MemoReviewSummary {
  const filtered = modeEvents(events, mode);
  const current = summarizeReviewPeriod(filterByRange(filtered, range, now));
  const window = previousTimeWindow(range, now);
  const previous = window
    ? summarizeReviewPeriod(filterByWindow(filtered, window))
    : null;
  return { current, previous };
}

export function buildMemoActivity(
  events: readonly MemoReviewEvent[],
  range: StatsRange,
  now = Date.now(),
  mode?: MemoTrainingMode,
): MemoActivity {
  const filtered = filterByRange(modeEvents(events, mode), range, now);
  const { unit, buckets } = buildTimeBuckets(
    range,
    filtered.map((event) => event.timestamp),
    now,
  );
  const points = new Map(
    buckets.map((bucket) => [
      bucket.key,
      {
        key: bucket.key,
        label: bucket.label,
        correct: 0,
        incorrect: 0,
        total: 0,
        accuracy: null as number | null,
      },
    ]),
  );

  for (const event of filtered) {
    const key = getTimeBucketKey(event.timestamp, unit);
    const point = points.get(key);
    if (!point) continue;
    point.total += 1;
    if (isCorrectMemoReview(event)) {
      point.correct += 1;
    } else {
      point.incorrect += 1;
    }
  }

  return {
    unit,
    points: Array.from(points.values()).map((point) => ({
      ...point,
      accuracy: point.total > 0 ? point.correct / point.total : null,
    })),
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

export function buildMemoDueForecast(
  pairs: readonly MemoPair[],
  mode: MemoTrainingMode,
  now = Date.now(),
  days = 14,
  events?: readonly MemoReviewEvent[],
  includePreReset = false,
): MemoDueForecast {
  const scheduled = progressEntries(pairs, mode).filter(
    (entry) =>
      entry.progress.nextReviewAt !== undefined &&
      Number.isFinite(entry.progress.nextReviewAt),
  );
  const overdueEntries = scheduled.filter(
    (entry) => (entry.progress.nextReviewAt ?? 0) <= now,
  );
  const overdue = overdueEntries.length;
  const dayBuckets: MemoDueDay[] = [];
  const today = startOfLocalDay(now);

  for (let index = 0; index < days; index += 1) {
    const start = Math.max(now, addLocalDays(today, index));
    const end = addLocalDays(today, index + 1) - 1;
    const key = localDayKey(start);
    const label = new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
    }).format(new Date(start));
    dayBuckets.push({
      key,
      label,
      start,
      end,
      count: scheduled.filter(
        (entry) =>
          (entry.progress.nextReviewAt ?? 0) > now &&
          (entry.progress.nextReviewAt ?? 0) >= start &&
          (entry.progress.nextReviewAt ?? 0) <= end,
      ).length,
    });
  }

  const overdueAgeBuckets: MemoOverdueAgeBucket[] = [
    { key: "lt1d", label: "<1 day", count: 0 },
    { key: "1-3d", label: "1–3 days", count: 0 },
    { key: "3-7d", label: "3–7 days", count: 0 },
    { key: "7d+", label: "7+ days", count: 0 },
  ];
  for (const entry of overdueEntries) {
    const age = now - (entry.progress.nextReviewAt ?? now);
    if (age < DAY_MS) overdueAgeBuckets[0].count += 1;
    else if (age < 3 * DAY_MS) overdueAgeBuckets[1].count += 1;
    else if (age < 7 * DAY_MS) overdueAgeBuckets[2].count += 1;
    else overdueAgeBuckets[3].count += 1;
  }

  const nextWeekDue = dayBuckets
    .slice(0, 7)
    .reduce((sum, day) => sum + day.count, 0);
  const backlogCount = overdue + nextWeekDue;
  const recentEvents = filterMemoEventsByResetEpoch(
    events ?? [],
    pairs,
    mode,
    includePreReset,
  ).filter(
    (event) => event.timestamp >= now - 14 * DAY_MS && event.timestamp <= now,
  );
  const recentDailyThroughput =
    events === undefined ? null : recentEvents.length / 14;
  const capacityPerWeek =
    recentDailyThroughput === null ? null : recentDailyThroughput * 7;

  return {
    overdue,
    days: dayBuckets,
    overdueAgeBuckets,
    backlogVsCapacity: {
      backlogCount,
      recentDailyThroughput,
      daysToClear:
        recentDailyThroughput !== null && recentDailyThroughput > 0
          ? backlogCount / recentDailyThroughput
          : null,
      capacityPerWeek,
    },
  };
}

function classifyPair(
  pairId: string,
  cornerBuffer: SpeffzLetter,
  edgeBuffer: SpeffzLetter,
): MemoPairKind {
  const edge = isPairPossible(pairId, "edge", edgeBuffer);
  const corner = isPairPossible(pairId, "corner", cornerBuffer);
  if (edge && corner) return "both";
  if (edge) return "edge";
  if (corner) return "corner";
  return "other";
}

export function buildMemoPairRows(
  pairs: readonly MemoPair[],
  events: readonly MemoReviewEvent[],
  range: StatsRange,
  cornerBuffer: SpeffzLetter,
  edgeBuffer: SpeffzLetter,
  now = Date.now(),
  mode: MemoTrainingMode = "pair-to-word",
): MemoPairRow[] {
  const eventsByPair = new Map<string, MemoReviewEvent[]>();
  for (const event of filterByRange(modeEvents(events, mode), range, now)) {
    const group = eventsByPair.get(event.pairId) ?? [];
    group.push(event);
    eventsByPair.set(event.pairId, group);
  }

  return progressEntries(pairs, mode)
    .map(({ pair, progress }) => {
      const pairEvents = eventsByPair.get(pair.id) ?? [];
      const attempts = pairAttempts(pairEvents);
      const lifetimeAttempts =
        progress.correctCount + progress.incorrectCount;
      return {
        pair,
        kind: classifyPair(pair.id, cornerBuffer, edgeBuffer),
        attempts: attempts.total,
        correct: attempts.correct,
        incorrect: attempts.incorrect,
        accuracy: attempts.accuracy,
        lifetimeAccuracy:
          lifetimeAttempts > 0
            ? progress.correctCount / lifetimeAttempts
            : null,
        incorrectCount: progress.incorrectCount,
        correctCount: progress.correctCount,
        status: progress.status,
        due:
          progress.nextReviewAt !== undefined &&
          Number.isFinite(progress.nextReviewAt) &&
          progress.nextReviewAt <= now,
        nextReviewAt: progress.nextReviewAt,
        lastReviewed: progress.lastReviewed,
      } satisfies MemoPairRow;
    })
    .sort(
      (left, right) =>
        (right.lastReviewed ?? 0) - (left.lastReviewed ?? 0) ||
        left.pair.id.localeCompare(right.pair.id),
    );
}

export function buildMemoMostMissed(
  pairs: readonly MemoPair[],
  limit = 10,
  mode?: MemoTrainingMode,
): MemoMostMissedRow[] {
  const totals = new Map<
    string,
    { pair: MemoPair; correctCount: number; incorrectCount: number }
  >();

  for (const { pair, progress } of progressEntries(pairs, mode)) {
    const current = totals.get(pair.id) ?? {
      pair,
      correctCount: 0,
      incorrectCount: 0,
    };
    current.correctCount += progress.correctCount;
    current.incorrectCount += progress.incorrectCount;
    totals.set(pair.id, current);
  }

  return Array.from(totals.values())
    .filter((row) => row.incorrectCount > 0)
    .map((row) => {
      const attempts = row.correctCount + row.incorrectCount;
      return {
        pair: row.pair,
        correctCount: row.correctCount,
        incorrectCount: row.incorrectCount,
        accuracy: attempts > 0 ? row.correctCount / attempts : null,
      };
    })
    .sort(
      (left, right) =>
        right.incorrectCount - left.incorrectCount ||
        (left.accuracy ?? 1) - (right.accuracy ?? 1) ||
        left.pair.id.localeCompare(right.pair.id),
    )
    .slice(0, limit);
}

function possiblePairCount(letters: number): number {
  return letters * (letters - 1);
}

export function buildMemoCoverage(
  pairs: readonly MemoPair[],
  cornerBuffer: SpeffzLetter,
  edgeBuffer: SpeffzLetter,
  mode?: MemoTrainingMode,
): MemoCoverage {
  const reviewed = progressEntries(pairs, mode).filter(
    (entry) =>
      entry.progress.correctCount + entry.progress.incorrectCount > 0,
  );
  const edgeLetters = getPossiblePairLetters("edge", edgeBuffer).length;
  const cornerLetters = getPossiblePairLetters("corner", cornerBuffer).length;
  const edgeTrained = new Set(
    reviewed
      .filter((entry) => isPairPossible(entry.pair.id, "edge", edgeBuffer))
      .map((entry) => entry.pair.id),
  );
  const cornerTrained = new Set(
    reviewed
      .filter((entry) => isPairPossible(entry.pair.id, "corner", cornerBuffer))
      .map((entry) => entry.pair.id),
  );
  const reviewedPairs = new Set(reviewed.map((entry) => entry.pair.id));
  const edgeTotal = possiblePairCount(edgeLetters);
  const cornerTotal = possiblePairCount(cornerLetters);

  return {
    edge: {
      trained: edgeTrained.size,
      total: edgeTotal,
      rate: edgeTotal > 0 ? edgeTrained.size / edgeTotal : null,
    },
    corner: {
      trained: cornerTrained.size,
      total: cornerTotal,
      rate: cornerTotal > 0 ? cornerTrained.size / cornerTotal : null,
    },
    reviewedPairs: reviewedPairs.size,
  };
}

export function memoReviewSourceLabel(source: MemoReviewSource): string {
  return source === "reveal" ? "Revealed" : "Typed";
}

function isFiniteNumber(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function accuracy(correct: number, total: number): number | null {
  return total > 0 ? correct / total : null;
}

function elapsedValues(events: readonly MemoReviewEvent[]): number[] {
  return events.map((event) => event.elapsedMs).filter(isFiniteNumber);
}

function groupEventsByPair(
  events: readonly MemoReviewEvent[],
): Map<string, MemoReviewEvent[]> {
  const grouped = new Map<string, MemoReviewEvent[]>();
  for (const event of events) {
    const list = grouped.get(event.pairId) ?? [];
    list.push(event);
    grouped.set(event.pairId, list);
  }
  for (const list of grouped.values()) {
    list.sort(
      (left, right) =>
        left.timestamp - right.timestamp || (left.id ?? 0) - (right.id ?? 0),
    );
  }
  return grouped;
}

function progressByPair(
  pairs: readonly MemoPair[],
  mode: MemoTrainingMode,
): Map<string, MemoTrainingProgress> {
  return new Map(
    progressEntries(pairs, mode).map((entry) => [
      entry.pair.id,
      entry.progress,
    ]),
  );
}

function computeMemoLeechScore(
  events: readonly MemoReviewEvent[],
  progress: MemoTrainingProgress | undefined,
  now: number,
): number {
  let score = 0;
  for (const event of events) {
    if (isCorrectMemoReview(event)) continue;
    const ageDays = Math.max(0, (now - event.timestamp) / DAY_MS);
    const decay = 0.5 ** (ageDays / MEMO_LEECH_HALF_LIFE_DAYS);
    score += event.source === "reveal" ? decay * 1.5 : decay;
  }
  if (
    progress?.nextReviewAt !== undefined &&
    Number.isFinite(progress.nextReviewAt) &&
    progress.nextReviewAt <= now
  ) {
    const overdueDays = Math.min(30, (now - progress.nextReviewAt) / DAY_MS);
    score += overdueDays / 7;
  }
  if (progress) score += MEMO_STATUS_WEIGHT[progress.status];
  return Math.round(score * 1000) / 1000;
}

export function filterMemoEventsByResetEpoch(
  events: readonly MemoReviewEvent[],
  pairs: readonly MemoPair[],
  mode: MemoTrainingMode,
  includePreReset = false,
): MemoReviewEvent[] {
  const resetByPair = new Map(
    pairs.map((pair) => [pair.id, pair.resetAt?.[mode] ?? 0]),
  );
  return events.filter((event) => {
    if (memoReviewMode(event) !== mode) return false;
    if (includePreReset) return true;
    return event.timestamp >= (resetByPair.get(event.pairId) ?? 0);
  });
}

export interface MemoTrueVsAssistedRetention {
  typedAttempts: number;
  typedCorrect: number;
  totalAttempts: number;
  allCorrect: number;
  typedOnlyAccuracy: number | null;
  allReviewAccuracy: number | null;
  revealCount: number;
  revealRate: number | null;
}

export function summarizeTrueVsAssistedRetention(
  events: readonly MemoReviewEvent[],
  mode?: MemoTrainingMode,
): MemoTrueVsAssistedRetention {
  const filtered = modeEvents(events, mode);
  const typed = filtered.filter((event) => event.source === "typed");
  const typedCorrect = typed.filter((event) => isCorrectMemoReview(event)).length;
  const allCorrect = filtered.filter((event) => isCorrectMemoReview(event)).length;
  const revealCount = filtered.length - typed.length;

  return {
    typedAttempts: typed.length,
    typedCorrect,
    totalAttempts: filtered.length,
    allCorrect,
    typedOnlyAccuracy: accuracy(typedCorrect, typed.length),
    allReviewAccuracy: accuracy(allCorrect, filtered.length),
    revealCount,
    revealRate: accuracy(revealCount, filtered.length),
  };
}

export interface MemoRetentionTrendPoint {
  key: string;
  label: string;
  typedAttempts: number;
  typedCorrect: number;
  typedAccuracy: number | null;
  allAttempts: number;
  allCorrect: number;
  allAccuracy: number | null;
  revealCount: number;
  revealRate: number | null;
}

export interface MemoRetentionTrend {
  unit: TimeBucketUnit;
  points: MemoRetentionTrendPoint[];
  summary: MemoTrueVsAssistedRetention;
}

export function buildMemoRetentionTrend(
  events: readonly MemoReviewEvent[],
  range: StatsRange | TimeWindow,
  now = Date.now(),
  mode?: MemoTrainingMode,
): MemoRetentionTrend {
  const filtered = filterByRange(modeEvents(events, mode), range, now);
  const { unit, buckets } = buildTimeBuckets(
    range,
    filtered.map((event) => event.timestamp),
    now,
  );
  const points = new Map<string, MemoRetentionTrendPoint>(
    buckets.map((bucket) => [
      bucket.key,
      {
        key: bucket.key,
        label: bucket.label,
        typedAttempts: 0,
        typedCorrect: 0,
        typedAccuracy: null,
        allAttempts: 0,
        allCorrect: 0,
        allAccuracy: null,
        revealCount: 0,
        revealRate: null,
      },
    ]),
  );

  for (const event of filtered) {
    const key = getTimeBucketKey(event.timestamp, unit);
    const point = points.get(key);
    if (!point) continue;
    point.allAttempts += 1;
    if (isCorrectMemoReview(event)) point.allCorrect += 1;
    if (event.source === "typed") {
      point.typedAttempts += 1;
      if (isCorrectMemoReview(event)) point.typedCorrect += 1;
    } else {
      point.revealCount += 1;
    }
  }

  return {
    unit,
    points: Array.from(points.values()).map((point) => ({
      ...point,
      typedAccuracy: accuracy(point.typedCorrect, point.typedAttempts),
      allAccuracy: accuracy(point.allCorrect, point.allAttempts),
      revealRate: accuracy(point.revealCount, point.allAttempts),
    })),
    summary: summarizeTrueVsAssistedRetention(filtered),
  };
}

export interface MemoPairMatrixCell {
  first: SpeffzLetter;
  second: SpeffzLetter;
  pairId: string;
  sameLetter: boolean;
  exists: boolean;
  attempts: number;
  typedAccuracy: number | null;
  allAccuracy: number | null;
  dueNow: boolean;
  medianElapsedMs: number | null;
  leechScore: number;
}

export interface MemoLetterMarginal {
  letter: SpeffzLetter;
  attempts: number;
  correct: number;
  accuracy: number | null;
  typedAccuracy: number | null;
  dueNow: number;
}

export interface MemoPairMatrix {
  cells: MemoPairMatrixCell[][];
  firstLetterMarginals: MemoLetterMarginal[];
  secondLetterMarginals: MemoLetterMarginal[];
}

export function buildMemoPairMatrix(
  pairs: readonly MemoPair[],
  events: readonly MemoReviewEvent[],
  mode: MemoTrainingMode,
  now = Date.now(),
  includePreReset = false,
): MemoPairMatrix {
  const pairIds = new Set(pairs.map((pair) => pair.id));
  const progressMap = progressByPair(pairs, mode);
  const byPair = groupEventsByPair(
    filterMemoEventsByResetEpoch(events, pairs, mode, includePreReset),
  );

  const cells: MemoPairMatrixCell[][] = SPEFFZ_LETTERS.map((first) =>
    SPEFFZ_LETTERS.map((second) => {
      const pairId = `${first}${second}`;
      const pairEvents = byPair.get(pairId) ?? [];
      const typed = pairEvents.filter((event) => event.source === "typed");
      const typedCorrect = typed.filter((event) => isCorrectMemoReview(event)).length;
      const allCorrect = pairEvents.filter((event) => isCorrectMemoReview(event)).length;
      const progress = progressMap.get(pairId);

      return {
        first,
        second,
        pairId,
        sameLetter: first === second,
        exists: pairIds.has(pairId),
        attempts: pairEvents.length,
        typedAccuracy: accuracy(typedCorrect, typed.length),
        allAccuracy: accuracy(allCorrect, pairEvents.length),
        dueNow:
          progress?.nextReviewAt !== undefined &&
          Number.isFinite(progress.nextReviewAt) &&
          progress.nextReviewAt <= now,
        medianElapsedMs: median(elapsedValues(typed)),
        leechScore: computeMemoLeechScore(pairEvents, progress, now),
      } satisfies MemoPairMatrixCell;
    }),
  );

  const buildMarginals = (
    position: "first" | "second",
  ): MemoLetterMarginal[] =>
    SPEFFZ_LETTERS.map((letter) => {
      const letterPairIds = SPEFFZ_LETTERS.map((other) =>
        position === "first" ? `${letter}${other}` : `${other}${letter}`,
      );
      const letterEvents = letterPairIds.flatMap(
        (pairId) => byPair.get(pairId) ?? [],
      );
      const typed = letterEvents.filter((event) => event.source === "typed");
      const correct = letterEvents.filter((event) => isCorrectMemoReview(event)).length;
      const typedCorrect = typed.filter((event) => isCorrectMemoReview(event)).length;
      const dueNow = letterPairIds.filter((pairId) => {
        const progress = progressMap.get(pairId);
        return (
          progress?.nextReviewAt !== undefined &&
          Number.isFinite(progress.nextReviewAt) &&
          progress.nextReviewAt <= now
        );
      }).length;

      return {
        letter,
        attempts: letterEvents.length,
        correct,
        accuracy: accuracy(correct, letterEvents.length),
        typedAccuracy: accuracy(typedCorrect, typed.length),
        dueNow,
      };
    });

  return {
    cells,
    firstLetterMarginals: buildMarginals("first"),
    secondLetterMarginals: buildMarginals("second"),
  };
}

export interface MemoDirectionStats {
  attempts: number;
  typedAttempts: number;
  typedAccuracy: number | null;
  allAccuracy: number | null;
  medianElapsedMs: number | null;
}

export interface MemoDirectionAsymmetryRow {
  pairId: string;
  pair: MemoPair | null;
  pairToWord: MemoDirectionStats;
  wordToPair: MemoDirectionStats;
  accuracyGapPoints: number | null;
  latencyGapMs: number | null;
}

function summarizeDirection(
  events: readonly MemoReviewEvent[],
): MemoDirectionStats {
  const typed = events.filter((event) => event.source === "typed");
  const correct = events.filter((event) => isCorrectMemoReview(event)).length;
  const typedCorrect = typed.filter((event) => isCorrectMemoReview(event)).length;

  return {
    attempts: events.length,
    typedAttempts: typed.length,
    typedAccuracy: accuracy(typedCorrect, typed.length),
    allAccuracy: accuracy(correct, events.length),
    medianElapsedMs: median(elapsedValues(typed)),
  };
}

export function buildMemoDirectionAsymmetry(
  pairs: readonly MemoPair[],
  events: readonly MemoReviewEvent[],
  minAttempts = MIN_PAIR_ATTEMPTS_DEFAULT,
  includePreReset = false,
): MemoDirectionAsymmetryRow[] {
  const pairMap = new Map(pairs.map((pair) => [pair.id, pair]));
  const pairToWord = groupEventsByPair(
    filterMemoEventsByResetEpoch(
      events,
      pairs,
      "pair-to-word",
      includePreReset,
    ),
  );
  const wordToPair = groupEventsByPair(
    filterMemoEventsByResetEpoch(
      events,
      pairs,
      "word-to-pair",
      includePreReset,
    ),
  );
  const pairIds = new Set([...pairToWord.keys(), ...wordToPair.keys()]);
  const rows: MemoDirectionAsymmetryRow[] = [];

  for (const pairId of pairIds) {
    const forward = summarizeDirection(pairToWord.get(pairId) ?? []);
    const reverse = summarizeDirection(wordToPair.get(pairId) ?? []);
    if (
      forward.typedAttempts < minAttempts ||
      reverse.typedAttempts < minAttempts
    ) {
      continue;
    }

    rows.push({
      pairId,
      pair: pairMap.get(pairId) ?? null,
      pairToWord: forward,
      wordToPair: reverse,
      accuracyGapPoints:
        forward.typedAccuracy !== null && reverse.typedAccuracy !== null
          ? (forward.typedAccuracy - reverse.typedAccuracy) * 100
          : null,
      latencyGapMs:
        forward.medianElapsedMs !== null && reverse.medianElapsedMs !== null
          ? forward.medianElapsedMs - reverse.medianElapsedMs
          : null,
    });
  }

  return rows.sort(
    (left, right) =>
      Math.abs(right.accuracyGapPoints ?? 0) -
        Math.abs(left.accuracyGapPoints ?? 0) ||
      Math.abs(right.latencyGapMs ?? 0) - Math.abs(left.latencyGapMs ?? 0) ||
      left.pairId.localeCompare(right.pairId),
  );
}

export interface MemoWeakPairRow {
  pair: MemoPair;
  attempts: number;
  typedAttempts: number;
  typedAccuracy: number | null;
  allAccuracy: number | null;
  medianElapsedMs: number | null;
  dueNow: boolean;
  overdueDays: number;
  status: ReviewStatus;
  leechScore: number;
}

export interface WeakMemoPairOptions {
  minAttempts?: number;
  limit?: number;
  includePreReset?: boolean;
}

export function rankWeakMemoPairs(
  pairs: readonly MemoPair[],
  events: readonly MemoReviewEvent[],
  mode: MemoTrainingMode,
  now = Date.now(),
  options: WeakMemoPairOptions = {},
): MemoWeakPairRow[] {
  const minAttempts = options.minAttempts ?? MIN_PAIR_ATTEMPTS_DEFAULT;
  const byPair = groupEventsByPair(
    filterMemoEventsByResetEpoch(
      events,
      pairs,
      mode,
      options.includePreReset ?? false,
    ),
  );
  const rows: MemoWeakPairRow[] = [];

  for (const { pair, progress } of progressEntries(pairs, mode)) {
    const pairEvents = byPair.get(pair.id) ?? [];
    if (pairEvents.length < minAttempts) continue;
    const typed = pairEvents.filter((event) => event.source === "typed");
    const correct = pairEvents.filter((event) => isCorrectMemoReview(event)).length;
    const typedCorrect = typed.filter((event) => isCorrectMemoReview(event)).length;
    const dueNow =
      progress.nextReviewAt !== undefined &&
      Number.isFinite(progress.nextReviewAt) &&
      progress.nextReviewAt <= now;

    rows.push({
      pair,
      attempts: pairEvents.length,
      typedAttempts: typed.length,
      typedAccuracy: accuracy(typedCorrect, typed.length),
      allAccuracy: accuracy(correct, pairEvents.length),
      medianElapsedMs: median(elapsedValues(typed)),
      dueNow,
      overdueDays: dueNow ? (now - (progress.nextReviewAt as number)) / DAY_MS : 0,
      status: progress.status,
      leechScore: computeMemoLeechScore(pairEvents, progress, now),
    });
  }

  rows.sort(
    (left, right) =>
      right.leechScore - left.leechScore ||
      right.attempts - left.attempts ||
      left.pair.id.localeCompare(right.pair.id),
  );

  return options.limit === undefined ? rows : rows.slice(0, options.limit);
}

export interface MemoImprovedPairRow {
  pair: MemoPair;
  recentAttempts: number;
  priorAttempts: number;
  recentAccuracy: number | null;
  priorAccuracy: number | null;
  accuracyGainPoints: number | null;
  recentMedianElapsedMs: number | null;
  priorMedianElapsedMs: number | null;
  latencyGainMs: number | null;
  improvementScore: number;
}

export interface MostImprovedMemoOptions {
  minAttempts?: number;
  windowDays?: number;
  limit?: number;
  includePreReset?: boolean;
}

export function findMostImprovedPairs(
  pairs: readonly MemoPair[],
  events: readonly MemoReviewEvent[],
  mode: MemoTrainingMode,
  now = Date.now(),
  options: MostImprovedMemoOptions = {},
): MemoImprovedPairRow[] {
  const minAttempts = options.minAttempts ?? MIN_PAIR_ATTEMPTS_DEFAULT;
  const windowDays = options.windowDays ?? 14;
  const limit = options.limit ?? 10;
  const byPair = groupEventsByPair(
    filterMemoEventsByResetEpoch(
      events,
      pairs,
      mode,
      options.includePreReset ?? false,
    ),
  );
  const recentStart = now - windowDays * DAY_MS;
  const priorStart = recentStart - windowDays * DAY_MS;
  const rows: MemoImprovedPairRow[] = [];

  for (const { pair } of progressEntries(pairs, mode)) {
    const pairEvents = byPair.get(pair.id) ?? [];
    const recent = pairEvents.filter(
      (event) => event.timestamp >= recentStart && event.timestamp <= now,
    );
    const prior = pairEvents.filter(
      (event) => event.timestamp >= priorStart && event.timestamp < recentStart,
    );
    if (recent.length < minAttempts || prior.length < minAttempts) continue;

    const recentCorrect = recent.filter((event) => isCorrectMemoReview(event)).length;
    const priorCorrect = prior.filter((event) => isCorrectMemoReview(event)).length;
    const recentAccuracy = accuracy(recentCorrect, recent.length);
    const priorAccuracy = accuracy(priorCorrect, prior.length);
    const accuracyGainPoints =
      recentAccuracy !== null && priorAccuracy !== null
        ? (recentAccuracy - priorAccuracy) * 100
        : null;
    const recentMedian = median(
      elapsedValues(recent.filter((event) => event.source === "typed")),
    );
    const priorMedian = median(
      elapsedValues(prior.filter((event) => event.source === "typed")),
    );
    const latencyGainMs =
      recentMedian !== null && priorMedian !== null
        ? priorMedian - recentMedian
        : null;
    const latencyGainPercent =
      latencyGainMs !== null && priorMedian !== null && priorMedian > 0
        ? (latencyGainMs / priorMedian) * 100
        : 0;
    const improvementScore =
      Math.round(((accuracyGainPoints ?? 0) + latencyGainPercent) * 100) / 100;
    if (improvementScore <= 0) continue;

    rows.push({
      pair,
      recentAttempts: recent.length,
      priorAttempts: prior.length,
      recentAccuracy,
      priorAccuracy,
      accuracyGainPoints,
      recentMedianElapsedMs: recentMedian,
      priorMedianElapsedMs: priorMedian,
      latencyGainMs,
      improvementScore,
    });
  }

  return rows
    .sort(
      (left, right) =>
        right.improvementScore - left.improvementScore ||
        left.pair.id.localeCompare(right.pair.id),
    )
    .slice(0, limit);
}

export type MemoRetentionBucketKey =
  | "new"
  | "lt1d"
  | "1-6d"
  | "7-20d"
  | "21d+";

export interface MemoRetentionIntervalBucket {
  key: MemoRetentionBucketKey;
  label: string;
  attempts: number;
  correct: number;
  accuracy: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  meanIntervalDays: number | null;
  sufficient: boolean;
  required: number;
}

export interface MemoRetentionByInterval {
  capturedCount: number;
  totalCount: number;
  buckets: MemoRetentionIntervalBucket[];
}

const RETENTION_BUCKETS: ReadonlyArray<{
  key: MemoRetentionBucketKey;
  label: string;
  matches: (days: number) => boolean;
}> = [
  { key: "new", label: "New (0d)", matches: (days) => days <= 0 },
  { key: "lt1d", label: "<1 day", matches: (days) => days > 0 && days < 1 },
  {
    key: "1-6d",
    label: "1–6 days",
    matches: (days) => days >= 1 && days < 7,
  },
  {
    key: "7-20d",
    label: "7–20 days",
    matches: (days) => days >= 7 && days < 21,
  },
  { key: "21d+", label: "21+ days (mature)", matches: (days) => days >= 21 },
];

function wilsonConfidenceInterval(
  correct: number,
  total: number,
): { low: number; high: number } | null {
  if (total <= 0) return null;
  const proportion = correct / total;
  const z = 1.959963984540054;
  const zSquared = z * z;
  const denominator = 1 + zSquared / total;
  const center =
    (proportion + zSquared / (2 * total)) / denominator;
  const margin =
    (z *
      Math.sqrt(
        (proportion * (1 - proportion)) / total +
          zSquared / (4 * total * total),
      )) /
    denominator;
  return {
    low: proportion <= 0 ? 0 : Math.max(0, center - margin),
    high: proportion >= 1 ? 1 : Math.min(1, center + margin),
  };
}

export function buildRetentionByInterval(
  events: readonly MemoReviewEvent[],
  mode: MemoTrainingMode,
): MemoRetentionByInterval {
  const filtered = modeEvents(events, mode);
  const captured = filtered.filter((event) =>
    isFiniteNumber(event.intervalBefore),
  );
  const buckets = RETENTION_BUCKETS.map((definition) => {
    const bucketEvents = captured.filter((event) =>
      definition.matches(event.intervalBefore as number),
    );
    const correct = bucketEvents.filter((event) => isCorrectMemoReview(event)).length;
    const sufficient = bucketEvents.length >= MIN_RETENTION_BUCKET_N;
    const confidence = sufficient
      ? wilsonConfidenceInterval(correct, bucketEvents.length)
      : null;

    return {
      key: definition.key,
      label: definition.label,
      attempts: bucketEvents.length,
      correct,
      accuracy: sufficient ? accuracy(correct, bucketEvents.length) : null,
      ciLow: sufficient ? (confidence?.low ?? null) : null,
      ciHigh: sufficient ? (confidence?.high ?? null) : null,
      meanIntervalDays: average(
        bucketEvents.map((event) => event.intervalBefore as number),
      ),
      sufficient,
      required: MIN_RETENTION_BUCKET_N,
    } satisfies MemoRetentionIntervalBucket;
  });

  return {
    capturedCount: captured.length,
    totalCount: filtered.length,
    buckets,
  };
}

export interface MemoRetentionCurvePoint {
  key: MemoRetentionBucketKey;
  label: string;
  meanIntervalDays: number;
  attempts: number;
  correct: number;
  accuracy: number;
  ciLow: number;
  ciHigh: number;
}

export interface MemoRetentionCurveSummary {
  points: MemoRetentionCurvePoint[];
  sufficientBucketCount: number;
  halfLifeDays: number | null;
  onTimeAccuracy: number | null;
  lateAccuracy: number | null;
  onTimeReviewCount: number;
  lateReviewCount: number;
  lateReviewPenalty: number | null;
}

function estimateMemoryHalfLifeDays(
  points: readonly MemoRetentionCurvePoint[],
): number | null {
  const fitPoints = points.filter(
    (point) =>
      point.accuracy > 0 &&
      point.accuracy <= 1 &&
      Number.isFinite(point.meanIntervalDays) &&
      point.meanIntervalDays >= 0,
  );
  if (fitPoints.length < 2) return null;
  const xs = fitPoints.map((point) => point.meanIntervalDays);
  const ys = fitPoints.map((point) => Math.log(point.accuracy));
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  if (xMax - xMin <= 1e-9) return null;
  const xMean = xs.reduce((sum, value) => sum + value, 0) / xs.length;
  const yMean = ys.reduce((sum, value) => sum + value, 0) / ys.length;
  let numerator = 0;
  let denominator = 0;
  for (let index = 0; index < xs.length; index += 1) {
    const dx = xs[index] - xMean;
    numerator += dx * (ys[index] - yMean);
    denominator += dx * dx;
  }
  if (denominator <= 0) return null;
  const slope = numerator / denominator;
  if (!Number.isFinite(slope) || slope >= -1e-12) return null;
  const halfLife = -Math.LN2 / slope;
  return Number.isFinite(halfLife) && halfLife > 0 ? halfLife : null;
}

export function buildMemoRetentionCurve(
  events: readonly MemoReviewEvent[],
  mode: MemoTrainingMode,
): MemoRetentionCurveSummary {
  const retention = buildRetentionByInterval(events, mode);
  const points: MemoRetentionCurvePoint[] = [];
  for (const bucket of retention.buckets) {
    if (
      !bucket.sufficient ||
      bucket.accuracy === null ||
      bucket.ciLow === null ||
      bucket.ciHigh === null ||
      bucket.meanIntervalDays === null
    ) {
      continue;
    }
    points.push({
      key: bucket.key,
      label: bucket.label,
      meanIntervalDays: bucket.meanIntervalDays,
      attempts: bucket.attempts,
      correct: bucket.correct,
      accuracy: bucket.accuracy,
      ciLow: bucket.ciLow,
      ciHigh: bucket.ciHigh,
    });
  }

  const scheduled = modeEvents(events, mode).filter(
    (event) =>
      isFiniteNumber(event.intervalBefore) &&
      isFiniteNumber(event.scheduledIntervalDays),
  );
  const late = scheduled.filter(
    (event) =>
      (event.intervalBefore as number) - (event.scheduledIntervalDays as number) >
      1e-9,
  );
  const onTime = scheduled.filter(
    (event) =>
      (event.intervalBefore as number) - (event.scheduledIntervalDays as number) <=
      1e-9,
  );
  const lateCorrect = late.filter((event) => isCorrectMemoReview(event)).length;
  const onTimeCorrect = onTime.filter((event) => isCorrectMemoReview(event)).length;
  const lateAccuracy =
    late.length > 0 ? accuracy(lateCorrect, late.length) : null;
  const onTimeAccuracy =
    onTime.length > 0 ? accuracy(onTimeCorrect, onTime.length) : null;
  const lateReviewPenalty =
    points.length > 0 &&
    scheduled.length >= MIN_RETENTION_BUCKET_N &&
    lateAccuracy !== null &&
    onTimeAccuracy !== null
      ? onTimeAccuracy - lateAccuracy
      : null;

  return {
    points,
    sufficientBucketCount: points.length,
    halfLifeDays: estimateMemoryHalfLifeDays(points),
    onTimeAccuracy,
    lateAccuracy,
    onTimeReviewCount: onTime.length,
    lateReviewCount: late.length,
    lateReviewPenalty,
  };
}

export interface MemoConfusionRow {
  mode: MemoTrainingMode;
  expected: string;
  answer: string;
  count: number;
  share: number;
  latestTimestamp: number;
}

export interface MemoConfusionSummary {
  typedCount: number;
  typedIncorrectCount: number;
  capturedAnswerCount: number;
  missingAnswerCount: number;
  totalConfusions: number;
  rows: MemoConfusionRow[];
}

function resolveMemoConfusionExpected(
  event: MemoReviewEvent,
  pairById: ReadonlyMap<string, MemoPair>,
): string {
  const eventMode = memoReviewMode(event);
  if (eventMode === "word-to-pair") {
    return event.pairId.trim().toUpperCase();
  }
  const snapshot = event.wordSnapshot?.trim();
  if (snapshot) return snapshot;
  return pairById.get(event.pairId)?.word?.trim() ?? "";
}

export function summarizeMemoConfusion(
  events: readonly MemoReviewEvent[],
  pairs: readonly MemoPair[],
  mode?: MemoTrainingMode,
  limit = 8,
): MemoConfusionSummary {
  const filtered = modeEvents(events, mode);
  const typed = filtered.filter((event) => event.source === "typed");
  const typedIncorrect = typed.filter((event) => !isCorrectMemoReview(event));
  const pairById = new Map(pairs.map((pair) => [pair.id, pair]));
  const grouped = new Map<
    string,
    {
      mode: MemoTrainingMode;
      expected: string;
      answer: string;
      count: number;
      latestTimestamp: number;
    }
  >();
  let capturedAnswerCount = 0;
  let totalConfusions = 0;

  for (const event of typedIncorrect) {
    const answer = event.answer?.trim();
    if (!answer) continue;
    capturedAnswerCount += 1;
    const expected = resolveMemoConfusionExpected(event, pairById);
    if (!expected) continue;
    const eventMode = memoReviewMode(event);
    const key = `${eventMode}|${expected.toLocaleLowerCase()}|${answer.toLocaleLowerCase()}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
      existing.latestTimestamp = Math.max(existing.latestTimestamp, event.timestamp);
    } else {
      grouped.set(key, {
        mode: eventMode,
        expected,
        answer,
        count: 1,
        latestTimestamp: event.timestamp,
      });
    }
    totalConfusions += 1;
  }

  const maxRows = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 8;
  const rows = Array.from(grouped.values())
    .map((row) => ({
      ...row,
      share: totalConfusions > 0 ? row.count / totalConfusions : 0,
    }))
    .sort(
      (left, right) =>
        right.count - left.count ||
        right.latestTimestamp - left.latestTimestamp ||
        left.expected.localeCompare(right.expected) ||
        left.answer.localeCompare(right.answer),
    )
    .slice(0, maxRows);

  return {
    typedCount: typed.length,
    typedIncorrectCount: typedIncorrect.length,
    capturedAnswerCount,
    missingAnswerCount: typedIncorrect.length - capturedAnswerCount,
    totalConfusions,
    rows,
  };
}

export type MemoLatencyQuadrant =
  | "fast-accurate"
  | "slow-accurate"
  | "fast-inaccurate"
  | "slow-inaccurate";

export interface MemoPairQuadrantRow {
  pairId: string;
  attempts: number;
  accuracy: number | null;
  medianElapsedMs: number | null;
  quadrant: MemoLatencyQuadrant;
}

export interface MemoLatencyEfficiency {
  capturedCount: number;
  totalCount: number;
  medianElapsedMs: number | null;
  p90ElapsedMs: number | null;
  correctPerMinute: number | null;
  quadrants: Record<MemoLatencyQuadrant, number>;
  pairQuadrants: MemoPairQuadrantRow[];
}

export function summarizeMemoLatencyAndEfficiency(
  events: readonly MemoReviewEvent[],
  mode: MemoTrainingMode,
): MemoLatencyEfficiency {
  const filtered = modeEvents(events, mode);
  const captured = filtered.filter((event) =>
    isFiniteNumber(event.elapsedMs),
  );
  const times = elapsedValues(captured);
  const medianElapsedMs = median(times);
  const totalElapsedMs = times.reduce((sum, value) => sum + value, 0);
  const correct = captured.filter((event) => isCorrectMemoReview(event)).length;
  const quadrants: Record<MemoLatencyQuadrant, number> = {
    "fast-accurate": 0,
    "slow-accurate": 0,
    "fast-inaccurate": 0,
    "slow-inaccurate": 0,
  };
  const pairQuadrants: MemoPairQuadrantRow[] = [];

  for (const [pairId, pairEvents] of groupEventsByPair(captured)) {
    const pairTimes = elapsedValues(pairEvents);
    const pairMedian = median(pairTimes);
    const pairCorrect = pairEvents.filter((event) => isCorrectMemoReview(event)).length;
    const pairAccuracy = accuracy(pairCorrect, pairEvents.length);
    const fast =
      pairMedian !== null &&
      medianElapsedMs !== null &&
      pairMedian <= medianElapsedMs;
    const accurate =
      pairAccuracy !== null && pairAccuracy >= FAST_ACCURATE_THRESHOLD;
    const quadrant: MemoLatencyQuadrant = fast
      ? accurate
        ? "fast-accurate"
        : "fast-inaccurate"
      : accurate
        ? "slow-accurate"
        : "slow-inaccurate";

    quadrants[quadrant] += 1;
    pairQuadrants.push({
      pairId,
      attempts: pairEvents.length,
      accuracy: pairAccuracy,
      medianElapsedMs: pairMedian,
      quadrant,
    });
  }

  pairQuadrants.sort((left, right) => left.pairId.localeCompare(right.pairId));

  return {
    capturedCount: captured.length,
    totalCount: filtered.length,
    medianElapsedMs,
    p90ElapsedMs:
      times.length >= MIN_PERCENTILES_N ? percentile(times, 90) : null,
    correctPerMinute:
      totalElapsedMs > 0 ? correct / (totalElapsedMs / 60_000) : null,
    quadrants,
    pairQuadrants,
  };
}

export interface MemoLapseAdherence {
  totalCount: number;
  intervalCapturedCount: number;
  lapseOpportunities: number;
  lapses: number;
  lapseRate: number | null;
  scheduledCapturedCount: number;
  lateReviewCount: number;
  onTimeReviewCount: number;
  lateReviewRate: number | null;
  meanLateDays: number | null;
  recoveryOpportunities: number;
  recoveries: number;
  recoveryRate: number | null;
}

export function analyzeMemoLapsesAndAdherence(
  events: readonly MemoReviewEvent[],
  mode: MemoTrainingMode,
): MemoLapseAdherence {
  const filtered = modeEvents(events, mode);
  const withInterval = filtered.filter((event) =>
    isFiniteNumber(event.intervalBefore),
  );
  const lapseCandidates = withInterval.filter(
    (event) => (event.intervalBefore as number) >= 1,
  );
  const lapses = lapseCandidates.filter(
    (event) => !isCorrectMemoReview(event),
  ).length;
  const scheduled = filtered.filter(
    (event) =>
      isFiniteNumber(event.intervalBefore) &&
      isFiniteNumber(event.scheduledIntervalDays),
  );
  const late = scheduled.filter(
    (event) =>
      (event.intervalBefore as number) - (event.scheduledIntervalDays as number) >
      1e-9,
  );
  const lateDays = late.map(
    (event) =>
      (event.intervalBefore as number) - (event.scheduledIntervalDays as number),
  );

  let recoveryOpportunities = 0;
  let recoveries = 0;
  for (const pairEvents of groupEventsByPair(filtered).values()) {
    for (let index = 0; index < pairEvents.length - 1; index += 1) {
      if (isCorrectMemoReview(pairEvents[index])) continue;
      recoveryOpportunities += 1;
      if (isCorrectMemoReview(pairEvents[index + 1])) recoveries += 1;
    }
  }

  return {
    totalCount: filtered.length,
    intervalCapturedCount: withInterval.length,
    lapseOpportunities: lapseCandidates.length,
    lapses,
    lapseRate: accuracy(lapses, lapseCandidates.length),
    scheduledCapturedCount: scheduled.length,
    lateReviewCount: late.length,
    onTimeReviewCount: scheduled.length - late.length,
    lateReviewRate: accuracy(late.length, scheduled.length),
    meanLateDays: average(lateDays),
    recoveryOpportunities,
    recoveries,
    recoveryRate: accuracy(recoveries, recoveryOpportunities),
  };
}

export interface MemoFatigueBucket {
  key: string;
  label: string;
  attempts: number;
  correct: number;
  accuracy: number | null;
  medianElapsedMs: number | null;
  capturedCount: number;
  sufficient: boolean;
  required: number;
}

export interface MemoSittingFatigue {
  totalCount: number;
  capturedCount: number;
  byOrderIndex: MemoFatigueBucket[];
  bySittingIndex: MemoFatigueBucket[];
  byTimeOfDay: MemoFatigueBucket[];
}

function buildFatigueBucket(
  key: string,
  label: string,
  events: readonly MemoReviewEvent[],
  required: number,
): MemoFatigueBucket {
  const captured = events.filter((event) => isFiniteNumber(event.elapsedMs));
  const correct = events.filter((event) => isCorrectMemoReview(event)).length;

  return {
    key,
    label,
    attempts: events.length,
    correct,
    accuracy: accuracy(correct, events.length),
    medianElapsedMs: median(elapsedValues(captured)),
    capturedCount: captured.length,
    sufficient: events.length >= required,
    required,
  };
}

export function analyzeMemoSittingFatigue(
  events: readonly MemoReviewEvent[],
  mode: MemoTrainingMode,
): MemoSittingFatigue {
  const filtered = [...modeEvents(events, mode)].sort(
    (left, right) =>
      left.timestamp - right.timestamp || (left.id ?? 0) - (right.id ?? 0),
  );
  const orderGroups = new Map<number, MemoReviewEvent[]>();
  const sittingGroups = new Map<number, MemoReviewEvent[]>();
  const hourGroups = new Map<number, MemoReviewEvent[]>();
  let sittingIndex = 0;
  let previousTimestamp: number | null = null;

  for (const event of filtered) {
    if (
      previousTimestamp !== null &&
      event.timestamp - previousTimestamp > DEFAULT_MEMO_SITTING_GAP_MS
    ) {
      sittingIndex = 0;
    }
    previousTimestamp = event.timestamp;

    if (isFiniteNumber(event.orderIndex)) {
      const orderGroup = orderGroups.get(event.orderIndex) ?? [];
      orderGroup.push(event);
      orderGroups.set(event.orderIndex, orderGroup);
    }
    const sittingGroup = sittingGroups.get(sittingIndex) ?? [];
    sittingGroup.push(event);
    sittingGroups.set(sittingIndex, sittingGroup);
    sittingIndex += 1;

    const hour = new Date(event.timestamp).getHours();
    const hourGroup = hourGroups.get(hour) ?? [];
    hourGroup.push(event);
    hourGroups.set(hour, hourGroup);
  }

  const byOrderIndex = Array.from(orderGroups.entries())
    .sort(([left], [right]) => left - right)
    .map(([order, orderEvents]) =>
      buildFatigueBucket(
        String(order),
        `Card ${order + 1}`,
        orderEvents,
        MIN_PAIR_ATTEMPTS_DEFAULT,
      ),
    );
  const bySittingIndex = Array.from(sittingGroups.entries())
    .sort(([left], [right]) => left - right)
    .map(([index, sittingEvents]) =>
      buildFatigueBucket(
        String(index),
        `Card ${index + 1} in sitting`,
        sittingEvents,
        MIN_PAIR_ATTEMPTS_DEFAULT,
      ),
    );
  const byTimeOfDay = Array.from({ length: 24 }, (_, hour) =>
    buildFatigueBucket(
      String(hour),
      `${String(hour).padStart(2, "0")}:00`,
      hourGroups.get(hour) ?? [],
      MIN_TIME_OF_DAY_N,
    ),
  );

  return {
    totalCount: filtered.length,
    capturedCount: filtered.filter((event) => isFiniteNumber(event.elapsedMs))
      .length,
    byOrderIndex,
    bySittingIndex,
    byTimeOfDay,
  };
}

export interface MemoReviewLogRow {
  id?: number;
  timestamp: number;
  pairId: string;
  pairWord: string | null;
  wordSnapshot: string | null;
  answer: string | null;
  mode: MemoTrainingMode;
  correct: boolean;
  source: MemoReviewSource;
  elapsedMs: number | null;
  intervalBefore: number | null;
  scheduledIntervalDays: number | null;
  orderIndex: number | null;
  sessionId: string | null;
  sessionName: string | null;
  subsetId: string | null;
  pairExists: boolean;
}

export function buildMemoReviewRows(
  events: readonly MemoReviewEvent[],
  pairMap: ReadonlyMap<string, MemoPair>,
  sessionMap: ReadonlyMap<string, Session>,
): MemoReviewLogRow[] {
  return [...events]
    .sort(
      (left, right) =>
        right.timestamp - left.timestamp || (right.id ?? 0) - (left.id ?? 0),
    )
    .map((event) => {
      const pair = pairMap.get(event.pairId);
      const session = event.sessionId
        ? sessionMap.get(event.sessionId)
        : undefined;

      return {
        id: event.id,
        timestamp: event.timestamp,
        pairId: event.pairId,
        pairWord: pair?.word ?? null,
        wordSnapshot: event.wordSnapshot ?? null,
        answer: event.answer ?? null,
        mode: memoReviewMode(event),
        correct: isCorrectMemoReview(event),
        source: event.source,
        elapsedMs: event.elapsedMs ?? null,
        intervalBefore: event.intervalBefore ?? null,
        scheduledIntervalDays: event.scheduledIntervalDays ?? null,
        orderIndex: event.orderIndex ?? null,
        sessionId: event.sessionId ?? null,
        sessionName: session?.name ?? null,
        subsetId: event.subsetId ?? null,
        pairExists: pair !== undefined,
      } satisfies MemoReviewLogRow;
    });
}
