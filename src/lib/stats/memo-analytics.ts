import type {
  MemoPair,
  MemoReviewEvent,
  MemoReviewSource,
  MemoTrainingMode,
  MemoTrainingProgress,
} from "@/db/database";
import type { ReviewStatus } from "@/lib/algorithms/spaced-repetition";
import type { SpeffzLetter } from "@/lib/cube/speffz";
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
import {
  buildTimeBuckets,
  filterByRange,
  filterByWindow,
  getTimeBucketKey,
  previousTimeWindow,
  type StatsRange,
  type TimeBucketUnit,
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
  const correct = events.filter((event) => event.correct).length;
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
  const correct = events.filter((event) => event.correct).length;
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
    if (event.correct) {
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
  now = Date.now(),
  days = 14,
  mode?: MemoTrainingMode,
): MemoDueForecast {
  const scheduled = progressEntries(pairs, mode).filter(
    (entry) =>
      entry.progress.nextReviewAt !== undefined &&
      Number.isFinite(entry.progress.nextReviewAt),
  );
  const overdue = scheduled.filter(
    (entry) => (entry.progress.nextReviewAt ?? 0) <= now,
  ).length;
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
          (entry.progress.nextReviewAt ?? 0) >= start &&
          (entry.progress.nextReviewAt ?? 0) <= end,
      ).length,
    });
  }

  return { overdue, days: dayBuckets };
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
