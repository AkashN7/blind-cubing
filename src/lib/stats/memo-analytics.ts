import type {
  MemoPair,
  MemoReviewEvent,
  MemoReviewSource,
} from "@/db/database";
import type { ReviewStatus } from "@/lib/algorithms/spaced-repetition";
import type { SpeffzLetter } from "@/lib/cube/speffz";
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

const STATUS_LABELS: Record<ReviewStatus, string> = {
  new: "New",
  learning: "Learning",
  reviewing: "Reviewing",
  mastered: "Mastered",
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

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
): MemoSnapshot {
  const statusCounts = pairs.reduce(
    (counts, pair) => {
      counts[pair.status] += 1;
      return counts;
    },
    { new: 0, learning: 0, reviewing: 0, mastered: 0 },
  );
  const reviewed = pairs.filter(
    (pair) => (pair.correctCount ?? 0) + (pair.incorrectCount ?? 0) > 0,
  ).length;
  const dueNow = pairs.filter(
    (pair) =>
      pair.nextReviewAt !== undefined &&
      Number.isFinite(pair.nextReviewAt) &&
      pair.nextReviewAt <= now,
  ).length;
  const dueSoon = pairs.filter(
    (pair) =>
      pair.nextReviewAt !== undefined &&
      Number.isFinite(pair.nextReviewAt) &&
      pair.nextReviewAt <= now + WEEK_MS,
  ).length;
  const lifetimeCorrect = pairs.reduce(
    (sum, pair) => sum + (pair.correctCount ?? 0),
    0,
  );
  const lifetimeIncorrect = pairs.reduce(
    (sum, pair) => sum + (pair.incorrectCount ?? 0),
    0,
  );
  const lifetimeAttempts = lifetimeCorrect + lifetimeIncorrect;

  return {
    total: pairs.length,
    reviewed,
    newCount: statusCounts.new,
    dueNow,
    dueSoon,
    masteredRate: pairs.length > 0 ? statusCounts.mastered / pairs.length : null,
    lifetimeCorrect,
    lifetimeIncorrect,
    lifetimeAccuracy:
      lifetimeAttempts > 0 ? lifetimeCorrect / lifetimeAttempts : null,
  };
}

export function buildMemoStatusBreakdown(
  pairs: readonly MemoPair[],
): MemoStatusCount[] {
  const counts = pairs.reduce<Record<ReviewStatus, number>>(
    (result, pair) => {
      result[pair.status] += 1;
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
): MemoReviewSummary {
  const current = summarizeReviewPeriod(filterByRange(events, range, now));
  const window = previousTimeWindow(range, now);
  const previous = window
    ? summarizeReviewPeriod(filterByWindow(events, window))
    : null;
  return { current, previous };
}

export function buildMemoActivity(
  events: readonly MemoReviewEvent[],
  range: StatsRange,
  now = Date.now(),
): MemoActivity {
  const filtered = filterByRange(events, range, now);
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
): MemoDueForecast {
  const scheduled = pairs.filter(
    (pair) =>
      pair.nextReviewAt !== undefined && Number.isFinite(pair.nextReviewAt),
  );
  const overdue = scheduled.filter(
    (pair) => (pair.nextReviewAt ?? 0) <= now,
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
        (pair) =>
          (pair.nextReviewAt ?? 0) >= start && (pair.nextReviewAt ?? 0) <= end,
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
): MemoPairRow[] {
  const eventsByPair = new Map<string, MemoReviewEvent[]>();
  for (const event of filterByRange(events, range, now)) {
    const group = eventsByPair.get(event.pairId) ?? [];
    group.push(event);
    eventsByPair.set(event.pairId, group);
  }

  return pairs
    .map((pair) => {
      const pairEvents = eventsByPair.get(pair.id) ?? [];
      const attempts = pairAttempts(pairEvents);
      const lifetimeAttempts = pair.correctCount + pair.incorrectCount;
      return {
        pair,
        kind: classifyPair(pair.id, cornerBuffer, edgeBuffer),
        attempts: attempts.total,
        correct: attempts.correct,
        incorrect: attempts.incorrect,
        accuracy: attempts.accuracy,
        lifetimeAccuracy:
          lifetimeAttempts > 0
            ? pair.correctCount / lifetimeAttempts
            : null,
        incorrectCount: pair.incorrectCount,
        correctCount: pair.correctCount,
        status: pair.status,
        due:
          pair.nextReviewAt !== undefined &&
          Number.isFinite(pair.nextReviewAt) &&
          pair.nextReviewAt <= now,
        nextReviewAt: pair.nextReviewAt,
        lastReviewed: pair.lastReviewed,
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
): MemoMostMissedRow[] {
  return pairs
    .filter((pair) => pair.incorrectCount > 0)
    .map((pair) => {
      const attempts = pair.correctCount + pair.incorrectCount;
      return {
        pair,
        correctCount: pair.correctCount,
        incorrectCount: pair.incorrectCount,
        accuracy: attempts > 0 ? pair.correctCount / attempts : null,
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
): MemoCoverage {
  const reviewed = pairs.filter(
    (pair) => pair.correctCount + pair.incorrectCount > 0,
  );
  const edgeLetters = getPossiblePairLetters("edge", edgeBuffer).length;
  const cornerLetters = getPossiblePairLetters("corner", cornerBuffer).length;
  const edgeTrained = new Set(
    reviewed
      .filter((pair) => isPairPossible(pair.id, "edge", edgeBuffer))
      .map((pair) => pair.id),
  );
  const cornerTrained = new Set(
    reviewed
      .filter((pair) => isPairPossible(pair.id, "corner", cornerBuffer))
      .map((pair) => pair.id),
  );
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
    reviewedPairs: reviewed.length,
  };
}

export function memoReviewSourceLabel(source: MemoReviewSource): string {
  return source === "reveal" ? "Revealed" : "Typed";
}
