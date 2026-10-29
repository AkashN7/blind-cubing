import type {
  Algorithm,
  AlgorithmStatus,
  BldMethod,
  PieceType,
  Solve,
} from "@/db/database";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import {
  getAlgorithmVerificationState,
  type AlgorithmVerificationState,
} from "@/lib/algorithms/algorithm-verification-state";
import { applyPenaltyToTime } from "@/lib/timer/solve-stats";
import { average, median } from "./format";
import {
  buildTimeBuckets,
  filterByRange,
  getTimeBucketKey,
  type StatsRange,
  type TimeBucketUnit,
} from "./time-range";

export interface AlgorithmSnapshot {
  total: number;
  newCount: number;
  dueNow: number;
  dueSoon: number;
  masteredRate: number | null;
  valid: number;
  invalid: number;
  unverified: number;
  unsupported: number;
}

export interface AlgorithmStatusCount {
  status: AlgorithmStatus;
  label: string;
  count: number;
}

export interface AlgorithmVerificationCount {
  state: AlgorithmVerificationState;
  label: string;
  count: number;
}

export interface AlgorithmAttemptSummary {
  total: number;
  clean: number;
  hinted: number;
  hintRate: number | null;
  dnfCount: number;
  averageMs: number | null;
  cleanAverageMs: number | null;
  medianMs: number | null;
  bestMs: number | null;
  uniqueAlgorithms: number;
}

export interface AlgorithmActivityPoint {
  key: string;
  label: string;
  attempts: number;
  hinted: number;
  averageMs: number | null;
}

export interface AlgorithmActivity {
  unit: TimeBucketUnit;
  points: AlgorithmActivityPoint[];
}

export interface AlgorithmPerformanceRow {
  algorithm: Algorithm;
  attempts: number;
  cleanAttempts: number;
  hintedAttempts: number;
  hintRate: number | null;
  averageMs: number | null;
  cleanAverageMs: number | null;
  bestMs: number | null;
  lastMs: number | null;
  lastAt: number | null;
  stopped: boolean;
  verification: AlgorithmVerificationState;
}

export interface AlgorithmAttemptRow {
  id?: number;
  solve: Solve;
  algorithm: Algorithm | null;
  algorithmTarget: string;
  method: BldMethod | null;
  pieceType: PieceType | null;
  hintUsed: boolean;
  dnf: boolean;
  effectiveMs: number;
  timestamp: number;
}

export interface AlgorithmMethodCount {
  method: BldMethod | "unlinked";
  label: string;
  attempts: number;
  hintRate: number | null;
  averageMs: number | null;
}

const STATUS_LABELS: Record<AlgorithmStatus, string> = {
  new: "New",
  learning: "Learning",
  reviewing: "Reviewing",
  mastered: "Mastered",
};

const VERIFICATION_LABELS: Record<AlgorithmVerificationState, string> = {
  valid: "Verified",
  invalid: "Invalid",
  unverified: "Unverified",
  unsupported: "Not supported",
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function isAlgorithmAttempt(solve: Solve): boolean {
  return solve.trainerType === "algorithm";
}

function validTimes(attempts: readonly Solve[]): number[] {
  return attempts
    .map((attempt) => applyPenaltyToTime(attempt.totalTimeMs, attempt.penalty))
    .filter((value) => Number.isFinite(value) && value > 0);
}

function cleanTimes(attempts: readonly Solve[]): number[] {
  return validTimes(attempts.filter((attempt) => !attempt.hintUsed));
}

export function summarizeAlgorithmAttempts(
  attempts: readonly Solve[],
): AlgorithmAttemptSummary {
  const clean = attempts.filter((attempt) => !attempt.hintUsed);
  const hinted = attempts.length - clean.length;
  const valid = validTimes(attempts);
  const cleanValid = cleanTimes(attempts);

  return {
    total: attempts.length,
    clean: clean.length,
    hinted,
    hintRate: attempts.length > 0 ? hinted / attempts.length : null,
    dnfCount: attempts.filter((attempt) => attempt.penalty === "DNF").length,
    averageMs: average(valid),
    cleanAverageMs: average(cleanValid),
    medianMs: median(valid),
    bestMs: valid.length > 0 ? Math.min(...valid) : null,
    uniqueAlgorithms: new Set(
      attempts
        .map((attempt) => attempt.algorithmId)
        .filter((id): id is string => Boolean(id)),
    ).size,
  };
}

export function summarizeAlgorithms(
  algorithms: readonly Algorithm[],
  now = Date.now(),
): AlgorithmSnapshot {
  const statusCounts = algorithms.reduce<Record<AlgorithmStatus, number>>(
    (counts, algorithm) => {
      counts[algorithm.status] += 1;
      return counts;
    },
    { new: 0, learning: 0, reviewing: 0, mastered: 0 },
  );
  const dueNow = algorithms.filter(
    (algorithm) =>
      algorithm.nextReviewAt !== undefined &&
      Number.isFinite(algorithm.nextReviewAt) &&
      algorithm.nextReviewAt <= now,
  ).length;
  const dueSoon = algorithms.filter(
    (algorithm) =>
      algorithm.nextReviewAt !== undefined &&
      Number.isFinite(algorithm.nextReviewAt) &&
      algorithm.nextReviewAt <= now + WEEK_MS,
  ).length;
  const verificationCounts = algorithms.reduce<
    Record<AlgorithmVerificationState, number>
  >(
    (counts, algorithm) => {
      counts[getAlgorithmVerificationState(algorithm)] += 1;
      return counts;
    },
    { valid: 0, invalid: 0, unverified: 0, unsupported: 0 },
  );

  return {
    total: algorithms.length,
    newCount: statusCounts.new,
    dueNow,
    dueSoon,
    masteredRate:
      algorithms.length > 0 ? statusCounts.mastered / algorithms.length : null,
    valid: verificationCounts.valid,
    invalid: verificationCounts.invalid,
    unverified: verificationCounts.unverified,
    unsupported: verificationCounts.unsupported,
  };
}

export function buildAlgorithmStatusBreakdown(
  algorithms: readonly Algorithm[],
): AlgorithmStatusCount[] {
  const counts = algorithms.reduce<Record<AlgorithmStatus, number>>(
    (result, algorithm) => {
      result[algorithm.status] += 1;
      return result;
    },
    { new: 0, learning: 0, reviewing: 0, mastered: 0 },
  );

  return (Object.keys(STATUS_LABELS) as AlgorithmStatus[]).map((status) => ({
    status,
    label: STATUS_LABELS[status],
    count: counts[status],
  }));
}

export function buildAlgorithmVerificationBreakdown(
  algorithms: readonly Algorithm[],
): AlgorithmVerificationCount[] {
  const counts = algorithms.reduce<Record<AlgorithmVerificationState, number>>(
    (result, algorithm) => {
      result[getAlgorithmVerificationState(algorithm)] += 1;
      return result;
    },
    { valid: 0, invalid: 0, unverified: 0, unsupported: 0 },
  );

  return (
    Object.keys(VERIFICATION_LABELS) as AlgorithmVerificationState[]
  ).map((state) => ({
    state,
    label: VERIFICATION_LABELS[state],
    count: counts[state],
  }));
}

export function buildAlgorithmActivity(
  attempts: readonly Solve[],
  range: StatsRange,
  now = Date.now(),
): AlgorithmActivity {
  const filtered = filterByRange(
    attempts.filter(isAlgorithmAttempt),
    range,
    now,
  );
  const { unit, buckets } = buildTimeBuckets(
    range,
    filtered.map((attempt) => attempt.timestamp),
    now,
  );
  const timesByKey = new Map<string, number[]>();
  const points = new Map(
    buckets.map((bucket) => [
      bucket.key,
      {
        key: bucket.key,
        label: bucket.label,
        attempts: 0,
        hinted: 0,
        averageMs: null as number | null,
      },
    ]),
  );

  for (const attempt of filtered) {
    const key = getTimeBucketKey(attempt.timestamp, unit);
    const point = points.get(key);
    if (!point) continue;
    point.attempts += 1;
    if (attempt.hintUsed) point.hinted += 1;
    if (attempt.penalty !== "DNF") {
      const group = timesByKey.get(key) ?? [];
      group.push(applyPenaltyToTime(attempt.totalTimeMs, attempt.penalty));
      timesByKey.set(key, group);
    }
  }

  for (const point of points.values()) {
    point.averageMs = average(timesByKey.get(point.key) ?? []);
  }

  return { unit, points: Array.from(points.values()) };
}

export function buildAlgorithmPerformanceRows(
  algorithms: readonly Algorithm[],
  attempts: readonly Solve[],
  range: StatsRange,
  now = Date.now(),
): AlgorithmPerformanceRow[] {
  const byAlgorithm = new Map<string, Solve[]>();
  for (const attempt of filterByRange(
    attempts.filter(isAlgorithmAttempt),
    range,
    now,
  )) {
    if (!attempt.algorithmId) continue;
    const group = byAlgorithm.get(attempt.algorithmId) ?? [];
    group.push(attempt);
    byAlgorithm.set(attempt.algorithmId, group);
  }

  return algorithms
    .map((algorithm) => {
      const algorithmAttempts = byAlgorithm.get(algorithm.id) ?? [];
      const sortedAttempts = [...algorithmAttempts].sort(
        (left, right) => right.timestamp - left.timestamp,
      );
      const hinted = algorithmAttempts.filter(
        (attempt) => attempt.hintUsed,
      ).length;
      const clean = algorithmAttempts.length - hinted;
      const cleanValid = cleanTimes(algorithmAttempts);
      const lastClean = sortedAttempts.find(
        (attempt) => !attempt.hintUsed && attempt.penalty !== "DNF",
      );

      return {
        algorithm,
        attempts: algorithmAttempts.length,
        cleanAttempts: clean,
        hintedAttempts: hinted,
        hintRate:
          algorithmAttempts.length > 0
            ? hinted / algorithmAttempts.length
            : null,
        averageMs: average(validTimes(algorithmAttempts)),
        cleanAverageMs: average(cleanValid),
        bestMs: cleanValid.length > 0 ? Math.min(...cleanValid) : null,
        lastMs: lastClean?.totalTimeMs ?? null,
        lastAt: sortedAttempts[0]?.timestamp ?? null,
        stopped: clean === 0 && hinted > 0,
        verification: getAlgorithmVerificationState(algorithm),
      } satisfies AlgorithmPerformanceRow;
    })
    .sort(
      (left, right) =>
        right.attempts - left.attempts ||
        (left.algorithm.target ?? "").localeCompare(
          right.algorithm.target ?? "",
        ) ||
        left.algorithm.id.localeCompare(right.algorithm.id),
    );
}

export function buildAlgorithmAttemptRows(
  attempts: readonly Solve[],
  algorithms: readonly Algorithm[],
): AlgorithmAttemptRow[] {
  const algorithmById = new Map(
    algorithms.map((algorithm) => [algorithm.id, algorithm]),
  );

  return attempts
    .filter(isAlgorithmAttempt)
    .sort((left, right) => right.timestamp - left.timestamp)
    .map((attempt) => {
      const algorithm = attempt.algorithmId
        ? algorithmById.get(attempt.algorithmId) ?? null
        : null;
      return {
        id: attempt.id,
        solve: attempt,
        algorithm,
        algorithmTarget:
          algorithm?.target ?? attempt.algorithmId ?? "Deleted algorithm",
        method: algorithm?.method ?? null,
        pieceType: algorithm?.pieceType ?? null,
        hintUsed: Boolean(attempt.hintUsed),
        dnf: attempt.penalty === "DNF",
        effectiveMs: applyPenaltyToTime(
          attempt.totalTimeMs,
          attempt.penalty,
        ),
        timestamp: attempt.timestamp,
      } satisfies AlgorithmAttemptRow;
    });
}

export function buildAlgorithmMethodCounts(
  attempts: readonly Solve[],
  algorithms: readonly Algorithm[],
): AlgorithmMethodCount[] {
  const algorithmById = new Map(
    algorithms.map((algorithm) => [algorithm.id, algorithm]),
  );
  const groups = new Map<BldMethod | "unlinked", Solve[]>();

  for (const attempt of attempts.filter(isAlgorithmAttempt)) {
    const method = attempt.algorithmId
      ? algorithmById.get(attempt.algorithmId)?.method ?? "unlinked"
      : "unlinked";
    const group = groups.get(method) ?? [];
    group.push(attempt);
    groups.set(method, group);
  }

  return Array.from(groups.entries())
    .map(([method, group]) => {
      const hinted = group.filter((attempt) => attempt.hintUsed).length;
      return {
        method,
        label:
          method === "unlinked" ? "Deleted algorithms" : METHOD_LABELS[method],
        attempts: group.length,
        hintRate: group.length > 0 ? hinted / group.length : null,
        averageMs: average(validTimes(group)),
      } satisfies AlgorithmMethodCount;
    })
    .sort((left, right) => right.attempts - left.attempts);
}
