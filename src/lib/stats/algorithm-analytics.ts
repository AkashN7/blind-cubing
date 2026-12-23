import type {
  Algorithm,
  AlgorithmAttemptOutcomeType,
  AlgorithmStatus,
  BldMethod,
  Penalty,
  PieceType,
  Session,
  Solve,
} from "@/db/database";
import { tokenizeAlgorithmNotation } from "@/lib/algorithms/algorithm-notation";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import {
  getAlgorithmVerificationState,
  type AlgorithmVerificationState,
} from "@/lib/algorithms/algorithm-verification-state";
import {
  parseSpeffzLetter,
  type SpeffzLetter,
} from "@/lib/cube/speffz";
import { applyPenaltyToTime } from "@/lib/timer/solve-stats";
import {
  getPossiblePairLetters,
  isPairPossible,
} from "@/lib/training/possible-pairs";
import {
  average,
  coefficientOfVariation,
  median,
  percentile,
} from "./format";
import {
  MIN_ALG_ATTEMPTS_DEFAULT,
  MIN_PERCENTILES_N,
  MIN_RETENTION_BUCKET_N,
} from "./sample-size";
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
  unsupported: "Unsupported",
};

export function getAlgorithmVerificationLabel(
  state: AlgorithmVerificationState,
): string {
  return VERIFICATION_LABELS[state];
}

export function getAlgorithmAttemptOutcomeLabel(
  attempt: Pick<Solve, "hintUsed" | "outcome">,
): string {
  if (attempt.outcome === "success") return "Success";
  if (attempt.outcome === "fail") return "Fail";
  if (attempt.outcome === "revealed") return "Revealed";
  return attempt.hintUsed ? "Revealed" : "Unassisted (legacy)";
}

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

const ALGORITHM_DAY_MS = 24 * 60 * 60 * 1000;
const ALGORITHM_TREND_WINDOW = 10;
const WEAK_SPOT_SCORE_THRESHOLD = 25;
const UNASSISTED_P90_CAP_MS = 30_000;
const UNASSISTED_CV_CAP = 0.5;

function isUnassistedAttempt(attempt: Solve): boolean {
  return (
    !attempt.hintUsed &&
    attempt.outcome !== "fail" &&
    attempt.outcome !== "revealed"
  );
}

function isHintedAttempt(attempt: Solve): boolean {
  return Boolean(attempt.hintUsed) || attempt.outcome === "revealed";
}

function countOutcomes(
  attempts: readonly Solve[],
): Record<AlgorithmAttemptOutcomeType, number> {
  const counts: Record<AlgorithmAttemptOutcomeType, number> = {
    success: 0,
    fail: 0,
    revealed: 0,
  };
  for (const attempt of attempts) {
    if (attempt.outcome !== undefined) counts[attempt.outcome] += 1;
  }
  return counts;
}

function guardedP90(values: readonly number[]): number | null {
  if (values.length < MIN_PERCENTILES_N) return null;
  return percentile(values, 90);
}

function linearSlope(values: readonly number[]): number | null {
  const count = values.length;
  if (count < 2) return null;
  const xMean = (count - 1) / 2;
  const yMean = values.reduce((sum, value) => sum + value, 0) / count;
  let numerator = 0;
  let denominator = 0;
  for (let index = 0; index < count; index += 1) {
    const dx = index - xMean;
    numerator += dx * (values[index] - yMean);
    denominator += dx * dx;
  }
  if (denominator === 0) return null;
  return numerator / denominator;
}

function countAttemptsSincePb(
  chronologicalTimes: readonly number[],
): number {
  if (chronologicalTimes.length === 0) return 0;
  let best = Infinity;
  let lastPbIndex = 0;
  for (let index = 0; index < chronologicalTimes.length; index += 1) {
    const time = chronologicalTimes[index];
    if (time < best) {
      best = time;
      lastPbIndex = index;
    }
  }
  return chronologicalTimes.length - 1 - lastPbIndex;
}

function overdueDaysFor(algorithm: Algorithm, now: number): number {
  const nextReviewAt = algorithm.nextReviewAt;
  if (
    nextReviewAt === undefined ||
    !Number.isFinite(nextReviewAt) ||
    nextReviewAt >= now
  ) {
    return 0;
  }
  return (now - nextReviewAt) / ALGORITHM_DAY_MS;
}

export function expectedTargetsForGroup(
  method: BldMethod,
  pieceType: PieceType,
  buffer: SpeffzLetter,
): string[] {
  const letters = getPossiblePairLetters(pieceType, buffer);
  if (method !== "3style") return [...letters];

  const targets: string[] = [];
  for (const first of letters) {
    for (const second of letters) {
      const target = `${first}${second}`;
      if (!isPairPossible(target, pieceType, buffer)) continue;
      targets.push(target);
    }
  }
  return targets;
}

export interface AlgorithmCoverageSettings {
  primaryMethod: BldMethod;
  cornerBuffer: SpeffzLetter;
  edgeBuffer: SpeffzLetter;
}

export interface AlgorithmCoverageGroup {
  key: string;
  method: BldMethod;
  pieceType: PieceType;
  buffer: string;
  expectedTargets: string[];
  expectedCount: number;
  presentCount: number;
  coveredCount: number;
  coverageRate: number | null;
  learnedCount: number;
  masteredCount: number;
  verifiedValidCount: number;
  verifiedInvalidCount: number;
  verifiedUnverifiedCount: number;
  verifiedUnsupportedCount: number;
  uncoveredTargets: string[];
  algorithms: Algorithm[];
}

interface MutableCoverageGroup {
  method: BldMethod;
  pieceType: PieceType;
  buffer: string;
  algorithms: Algorithm[];
}

function coverageGroupKey(
  method: BldMethod,
  pieceType: PieceType,
  buffer: string,
): string {
  return `${method}:${pieceType}:${buffer}`;
}

export function buildAlgorithmCoverageMatrix(
  algorithms: readonly Algorithm[],
  settingsContext: AlgorithmCoverageSettings,
): AlgorithmCoverageGroup[] {
  const groups = new Map<string, MutableCoverageGroup>();

  const ensureGroup = (
    method: BldMethod,
    pieceType: PieceType,
    buffer: string,
  ): MutableCoverageGroup => {
    const key = coverageGroupKey(method, pieceType, buffer);
    const existing = groups.get(key);
    if (existing) return existing;
    const created: MutableCoverageGroup = {
      method,
      pieceType,
      buffer,
      algorithms: [],
    };
    groups.set(key, created);
    return created;
  };

  ensureGroup(settingsContext.primaryMethod, "edge", settingsContext.edgeBuffer);
  ensureGroup(
    settingsContext.primaryMethod,
    "corner",
    settingsContext.cornerBuffer,
  );

  for (const algorithm of algorithms) {
    const group = ensureGroup(
      algorithm.method,
      algorithm.pieceType,
      algorithm.buffer,
    );
    group.algorithms.push(algorithm);
  }

  return Array.from(groups.entries())
    .map(([key, group]) => {
      const buffer = parseSpeffzLetter(group.buffer);
      const expectedTargets = buffer
        ? expectedTargetsForGroup(group.method, group.pieceType, buffer)
        : [];
      const presentTargets = new Set<string>();
      let learnedCount = 0;
      let masteredCount = 0;
      let verifiedValidCount = 0;
      let verifiedInvalidCount = 0;
      let verifiedUnverifiedCount = 0;
      let verifiedUnsupportedCount = 0;

      for (const algorithm of group.algorithms) {
        const target = algorithm.target.trim().toUpperCase();
        if (target) presentTargets.add(target);
        if (algorithm.status !== "new") learnedCount += 1;
        if (algorithm.status === "mastered") masteredCount += 1;

        const verification = getAlgorithmVerificationState(algorithm);
        if (verification === "valid") verifiedValidCount += 1;
        else if (verification === "invalid") verifiedInvalidCount += 1;
        else if (verification === "unverified") verifiedUnverifiedCount += 1;
        else verifiedUnsupportedCount += 1;
      }

      const uncoveredTargets = expectedTargets.filter(
        (target) => !presentTargets.has(target),
      );
      const coveredCount = expectedTargets.length - uncoveredTargets.length;

      return {
        key,
        method: group.method,
        pieceType: group.pieceType,
        buffer: group.buffer,
        expectedTargets,
        expectedCount: expectedTargets.length,
        presentCount: group.algorithms.length,
        coveredCount,
        coverageRate:
          expectedTargets.length > 0
            ? coveredCount / expectedTargets.length
            : null,
        learnedCount,
        masteredCount,
        verifiedValidCount,
        verifiedInvalidCount,
        verifiedUnverifiedCount,
        verifiedUnsupportedCount,
        uncoveredTargets,
        algorithms: group.algorithms,
      } satisfies AlgorithmCoverageGroup;
    })
    .sort(
      (left, right) =>
        left.method.localeCompare(right.method) ||
        left.pieceType.localeCompare(right.pieceType) ||
        left.buffer.localeCompare(right.buffer),
    );
}

export interface AlgorithmAttemptSummaryV2Options {
  verifiedOnly?: boolean;
  algorithms?: readonly Algorithm[];
}

export interface AlgorithmAttemptSummaryV2 {
  total: number;
  unassistedCount: number;
  hintedCount: number;
  hintRate: number | null;
  capturedOutcomeCount: number;
  passCount: number;
  failCount: number;
  revealedCount: number;
  trueRetention: number | null;
  medianMs: number | null;
  p90Ms: number | null;
  bestMs: number | null;
  cv: number | null;
  unassistedMedianMs: number | null;
  hintedMedianMs: number | null;
  unassistedP90Ms: number | null;
  unassistedCv: number | null;
  unassistedBestMs: number | null;
}

function filterAttemptsForVerifiedOnly(
  attempts: readonly Solve[],
  algorithms: readonly Algorithm[] | undefined,
): Solve[] {
  const algorithmById = new Map(
    (algorithms ?? []).map((algorithm) => [algorithm.id, algorithm]),
  );
  return attempts.filter((attempt) => {
    if (!attempt.algorithmId) return false;
    const algorithm = algorithmById.get(attempt.algorithmId);
    if (!algorithm) return false;
    const state = getAlgorithmVerificationState(algorithm);
    return state === "valid" || state === "unsupported";
  });
}

export function summarizeAlgorithmAttemptsV2(
  attempts: readonly Solve[],
  options: AlgorithmAttemptSummaryV2Options = {},
): AlgorithmAttemptSummaryV2 {
  const relevant = attempts.filter(isAlgorithmAttempt);
  const filtered = options.verifiedOnly
    ? filterAttemptsForVerifiedOnly(relevant, options.algorithms)
    : relevant;
  const unassisted = filtered.filter(isUnassistedAttempt);
  const hinted = filtered.filter(isHintedAttempt);
  const valid = validTimes(filtered);
  const unassistedValid = validTimes(unassisted);
  const hintedValid = validTimes(hinted);
  const outcomes = countOutcomes(filtered);
  const outcomeTotal =
    outcomes.success + outcomes.fail + outcomes.revealed;

  return {
    total: filtered.length,
    unassistedCount: unassisted.length,
    hintedCount: hinted.length,
    hintRate: filtered.length > 0 ? hinted.length / filtered.length : null,
    capturedOutcomeCount: outcomeTotal,
    passCount: outcomes.success,
    failCount: outcomes.fail,
    revealedCount: outcomes.revealed,
    trueRetention: outcomeTotal > 0 ? outcomes.success / outcomeTotal : null,
    medianMs: median(valid),
    p90Ms: guardedP90(valid),
    bestMs: valid.length > 0 ? Math.min(...valid) : null,
    cv: coefficientOfVariation(valid),
    unassistedMedianMs: median(unassistedValid),
    hintedMedianMs: median(hintedValid),
    unassistedP90Ms: guardedP90(unassistedValid),
    unassistedCv: coefficientOfVariation(unassistedValid),
    unassistedBestMs:
      unassistedValid.length > 0 ? Math.min(...unassistedValid) : null,
  };
}

export interface AlgorithmPerformanceRowV2 {
  algorithm: Algorithm;
  verification: AlgorithmVerificationState;
  attempts: number;
  unassistedAttempts: number;
  hintedAttempts: number;
  hintRate: number | null;
  averageMs: number | null;
  unassistedAverageMs: number | null;
  medianMs: number | null;
  unassistedMedianMs: number | null;
  hintedMedianMs: number | null;
  p90Ms: number | null;
  cv: number | null;
  bestMs: number | null;
  lastMs: number | null;
  lastAt: number | null;
  moveCount: number;
  timePerMoveMs: number | null;
  attemptsSincePb: number;
  trendSlopeMsPerAttempt: number | null;
  stalled: boolean;
  overdueDays: number;
  dueNow: boolean;
  weakSpotScore: number | null;
  capturedOutcomeCount: number;
  capturedPassRate: number | null;
  stopped: boolean;
}

export function buildAlgorithmPerformanceRowsV2(
  algorithms: readonly Algorithm[],
  attempts: readonly Solve[],
  now = Date.now(),
): AlgorithmPerformanceRowV2[] {
  const byAlgorithm = new Map<string, Solve[]>();
  for (const attempt of attempts.filter(isAlgorithmAttempt)) {
    if (!attempt.algorithmId) continue;
    const group = byAlgorithm.get(attempt.algorithmId) ?? [];
    group.push(attempt);
    byAlgorithm.set(attempt.algorithmId, group);
  }

  return algorithms
    .map((algorithm) => {
      const algorithmAttempts = byAlgorithm.get(algorithm.id) ?? [];
      const chronological = [...algorithmAttempts].sort(
        (left, right) => left.timestamp - right.timestamp,
      );
      const unassisted = algorithmAttempts.filter(isUnassistedAttempt);
      const hinted = algorithmAttempts.filter(isHintedAttempt);
      const valid = validTimes(algorithmAttempts);
      const unassistedValid = validTimes(chronological.filter(isUnassistedAttempt));
      const unassistedChronologicalTimes = chronological
        .filter(isUnassistedAttempt)
        .map((attempt) =>
          applyPenaltyToTime(attempt.totalTimeMs, attempt.penalty),
        )
        .filter((value) => Number.isFinite(value) && value > 0);
      const unassistedMedianMs = median(unassistedValid);
      const medianMs = median(valid);
      const p90Ms = guardedP90(unassistedValid);
      const cv = coefficientOfVariation(unassistedValid);
      const hintedMedianMs = median(validTimes(hinted));
      const verification = getAlgorithmVerificationState(algorithm);
      const moveCount = tokenizeAlgorithmNotation(algorithm.algorithm).length;
      const attemptsSincePb = countAttemptsSincePb(
        unassistedChronologicalTimes,
      );
      const trendSlopeMsPerAttempt = linearSlope(
        unassistedChronologicalTimes.slice(-ALGORITHM_TREND_WINDOW),
      );
      const attempts = algorithmAttempts.length;
      const unassistedAttempts = unassisted.length;
      const hintedAttempts = hinted.length;
      const hintRate = attempts > 0 ? hintedAttempts / attempts : null;
      const stalled =
        attempts >= 8 &&
        attemptsSincePb >= 5 &&
        trendSlopeMsPerAttempt !== null &&
        trendSlopeMsPerAttempt >= 0;
      const overdueDays = overdueDaysFor(algorithm, now);
      const dueNow =
        algorithm.nextReviewAt !== undefined &&
        Number.isFinite(algorithm.nextReviewAt) &&
        algorithm.nextReviewAt <= now;
      const latencyBase = p90Ms ?? unassistedMedianMs ?? medianMs;
      const weakSpotScore =
        attempts >= MIN_ALG_ATTEMPTS_DEFAULT
          ? Math.round(
              ((hintRate ?? 0) * 35 +
                Math.min(
                  1,
                  Math.max(0, latencyBase ?? 0) / UNASSISTED_P90_CAP_MS,
                ) *
                  25 +
                Math.min(
                  1,
                  Math.max(0, cv ?? 0) / UNASSISTED_CV_CAP,
                ) *
                  15 +
                Math.min(1, overdueDays / 14) * 15 +
                (verification === "invalid"
                  ? 10
                  : verification === "unverified"
                    ? 5
                    : 0)) *
                100,
            ) / 100
          : null;
      const outcomes = countOutcomes(algorithmAttempts);
      const capturedOutcomeCount =
        outcomes.success + outcomes.fail + outcomes.revealed;
      const lastAttempt = chronological[chronological.length - 1] ?? null;
      const lastUnassistedValidAttempt = chronological
        .filter(isUnassistedAttempt)
        .filter((attempt) => {
          const time = applyPenaltyToTime(
            attempt.totalTimeMs,
            attempt.penalty,
          );
          return Number.isFinite(time) && time > 0;
        })
        .at(-1);
      const lastMs = lastUnassistedValidAttempt
        ? applyPenaltyToTime(
            lastUnassistedValidAttempt.totalTimeMs,
            lastUnassistedValidAttempt.penalty,
          )
        : null;

      return {
        algorithm,
        verification,
        attempts,
        unassistedAttempts,
        hintedAttempts,
        hintRate,
        averageMs: average(valid),
        unassistedAverageMs: average(unassistedValid),
        medianMs,
        unassistedMedianMs,
        hintedMedianMs,
        p90Ms,
        cv,
        bestMs:
          unassistedValid.length > 0 ? Math.min(...unassistedValid) : null,
        lastMs,
        lastAt: lastAttempt?.timestamp ?? null,
        moveCount,
        timePerMoveMs:
          unassistedMedianMs !== null && moveCount > 0
            ? unassistedMedianMs / moveCount
            : null,
        attemptsSincePb,
        trendSlopeMsPerAttempt,
        stalled,
        overdueDays,
        dueNow,
        weakSpotScore,
        capturedOutcomeCount,
        capturedPassRate:
          capturedOutcomeCount > 0
            ? outcomes.success / capturedOutcomeCount
            : null,
        stopped: unassistedAttempts === 0 && hintedAttempts > 0,
      } satisfies AlgorithmPerformanceRowV2;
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

export type AlgorithmDrillReason =
  | "due"
  | "stalled"
  | "weak"
  | "unverified-valid";

export interface AlgorithmDrillRecommendation {
  id: string;
  algorithm: Algorithm;
  reason: AlgorithmDrillReason;
  priority: number;
  title: string;
  detail: string;
  route: string;
  overdueDays: number;
  weakSpotScore: number | null;
  attemptsSincePb: number;
}

interface DrillCandidate {
  reason: AlgorithmDrillReason;
  priority: number;
  title: string;
  detail: string;
}

function pickDrillCandidate(
  row: AlgorithmPerformanceRowV2,
  now: number,
): DrillCandidate | null {
  const overdueDays = overdueDaysFor(row.algorithm, now);
  const dueNow =
    row.algorithm.nextReviewAt !== undefined &&
    Number.isFinite(row.algorithm.nextReviewAt) &&
    row.algorithm.nextReviewAt <= now;
  const target = row.algorithm.target;

  const candidates: DrillCandidate[] = [];

  if (dueNow) {
    candidates.push({
      reason: "due",
      priority: 100 + Math.min(30, overdueDays),
      title: `Due algorithm ${target}`,
      detail: `${row.algorithm.method} ${row.algorithm.pieceType} ${target} is ${
        overdueDays >= 1 ? `${overdueDays.toFixed(1)} day(s) overdue` : "due now"
      }.`,
    });
  }

  if (row.stalled) {
    candidates.push({
      reason: "stalled",
      priority: 80 + Math.min(20, row.attemptsSincePb),
      title: `Stalled algorithm ${target}`,
      detail: `${row.attempts} attempt(s) with ${row.attemptsSincePb} since the last PB and no improving trend.`,
    });
  }

  if (
    row.weakSpotScore !== null &&
    row.weakSpotScore >= WEAK_SPOT_SCORE_THRESHOLD
  ) {
    candidates.push({
      reason: "weak",
      priority: 60 + Math.min(25, row.weakSpotScore / 4),
      title: `Weak algorithm ${target}`,
      detail: `Weak spot score ${row.weakSpotScore.toFixed(1)} from hint rate, latency, variability, and review timing.`,
    });
  }

  if (row.verification === "unverified" && row.attempts > 0) {
    candidates.push({
      reason: "unverified-valid",
      priority: 40,
      title: `Verify and train ${target}`,
      detail: `${row.algorithm.method} ${row.algorithm.pieceType} ${target} is unverified and has ${row.attempts} recorded attempt(s).`,
    });
  }

  if (candidates.length === 0) return null;
  return candidates.reduce((best, candidate) =>
    candidate.priority > best.priority ? candidate : best,
  );
}

export function buildAlgorithmDrillRecommendations(
  performanceRows: readonly AlgorithmPerformanceRowV2[],
  now = Date.now(),
  limit = 10,
): AlgorithmDrillRecommendation[] {
  const safeLimit = Number.isFinite(limit)
    ? Math.max(0, Math.floor(limit))
    : 10;
  if (safeLimit === 0) return [];

  return performanceRows
    .map((row) => {
      const candidate = pickDrillCandidate(row, now);
      if (!candidate) return null;
      return {
        id: `algorithm-drill-${row.algorithm.id}`,
        algorithm: row.algorithm,
        reason: candidate.reason,
        priority: candidate.priority,
        title: candidate.title,
        detail: candidate.detail,
        route: `/algorithms/train?alg=${encodeURIComponent(row.algorithm.id)}`,
        overdueDays: overdueDaysFor(row.algorithm, now),
        weakSpotScore: row.weakSpotScore,
        attemptsSincePb: row.attemptsSincePb,
      } satisfies AlgorithmDrillRecommendation;
    })
    .filter(
      (recommendation): recommendation is AlgorithmDrillRecommendation =>
        recommendation !== null,
    )
    .sort(
      (left, right) =>
        right.priority - left.priority ||
        left.id.localeCompare(right.id),
    )
    .slice(0, safeLimit);
}

export interface AlgorithmDistributionBin {
  index: number;
  lowerMs: number;
  upperMs: number;
  count: number;
}

export function buildAlgorithmDistribution(
  attempts: readonly Solve[],
  binCount = 10,
): AlgorithmDistributionBin[] {
  const values = validTimes(attempts.filter(isAlgorithmAttempt)).sort(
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

export interface AlgorithmMethodBufferComparisonRow {
  key: string;
  method: BldMethod | "unlinked";
  methodLabel: string;
  pieceType: PieceType | null;
  buffer: string | null;
  attempts: number;
  unassistedAttempts: number;
  hintedAttempts: number;
  hintRate: number | null;
  medianMs: number | null;
  p90Ms: number | null;
  cv: number | null;
  bestMs: number | null;
}

interface MethodBufferGroup {
  key: string;
  method: BldMethod | "unlinked";
  pieceType: PieceType | null;
  buffer: string | null;
  attempts: Solve[];
}

export function compareAlgorithmMethodsAndBuffers(
  algorithms: readonly Algorithm[],
  attempts: readonly Solve[],
): AlgorithmMethodBufferComparisonRow[] {
  const algorithmById = new Map(
    algorithms.map((algorithm) => [algorithm.id, algorithm]),
  );
  const groups = new Map<string, MethodBufferGroup>();

  for (const attempt of attempts.filter(isAlgorithmAttempt)) {
    const algorithm = attempt.algorithmId
      ? algorithmById.get(attempt.algorithmId)
      : undefined;
    const method: BldMethod | "unlinked" = algorithm?.method ?? "unlinked";
    const pieceType = algorithm?.pieceType ?? null;
    const buffer = algorithm?.buffer ?? null;
    const key =
      method === "unlinked"
        ? "unlinked"
        : coverageGroupKey(method, pieceType as PieceType, buffer ?? "");
    const group = groups.get(key) ?? {
      key,
      method,
      pieceType,
      buffer,
      attempts: [],
    };
    group.attempts.push(attempt);
    groups.set(key, group);
  }

  return Array.from(groups.values())
    .map((group) => {
      const summary = summarizeAlgorithmAttemptsV2(group.attempts);
      return {
        key: group.key,
        method: group.method,
        methodLabel:
          group.method === "unlinked"
            ? "Deleted algorithms"
            : METHOD_LABELS[group.method],
        pieceType: group.pieceType,
        buffer: group.buffer,
        attempts: summary.total,
        unassistedAttempts: summary.unassistedCount,
        hintedAttempts: summary.hintedCount,
        hintRate: summary.hintRate,
        medianMs: summary.medianMs,
        p90Ms: summary.p90Ms,
        cv: summary.cv,
        bestMs: summary.bestMs,
      } satisfies AlgorithmMethodBufferComparisonRow;
    })
    .sort(
      (left, right) =>
        right.attempts - left.attempts || left.key.localeCompare(right.key),
    );
}

export type AlgorithmRetentionBucketKey =
  | "new"
  | "lt1d"
  | "1-6d"
  | "7-20d"
  | "21d+";

export interface AlgorithmRetentionBucket {
  key: AlgorithmRetentionBucketKey;
  label: string;
  attempts: number;
  passCount: number;
  failCount: number;
  revealedCount: number;
  passRate: number | null;
  sufficient: boolean;
  required: number;
}

export interface AlgorithmRetentionByInterval {
  capturedCount: number;
  totalCount: number;
  buckets: AlgorithmRetentionBucket[];
}

const ALGORITHM_RETENTION_BUCKETS: ReadonlyArray<{
  key: AlgorithmRetentionBucketKey;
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

export function buildAlgorithmRetentionByInterval(
  attempts: readonly Solve[],
): AlgorithmRetentionByInterval {
  const relevant = attempts.filter(isAlgorithmAttempt);
  const captured = relevant.filter(
    (attempt) =>
      attempt.outcome !== undefined &&
      attempt.intervalBefore !== undefined &&
      Number.isFinite(attempt.intervalBefore),
  );

  const buckets = ALGORITHM_RETENTION_BUCKETS.map((definition) => {
    const bucketAttempts = captured.filter((attempt) =>
      definition.matches(attempt.intervalBefore as number),
    );
    const outcomes = countOutcomes(bucketAttempts);
    const outcomeTotal =
      outcomes.success + outcomes.fail + outcomes.revealed;
    const sufficient = outcomeTotal >= MIN_RETENTION_BUCKET_N;

    return {
      key: definition.key,
      label: definition.label,
      attempts: outcomeTotal,
      passCount: outcomes.success,
      failCount: outcomes.fail,
      revealedCount: outcomes.revealed,
      passRate:
        sufficient && outcomeTotal > 0
          ? outcomes.success / outcomeTotal
          : null,
      sufficient,
      required: MIN_RETENTION_BUCKET_N,
    } satisfies AlgorithmRetentionBucket;
  });

  return {
    capturedCount: captured.length,
    totalCount: relevant.length,
    buckets,
  };
}

export interface AlgorithmLapseAdherence {
  totalCount: number;
  outcomeCapturedCount: number;
  intervalCapturedCount: number;
  lapseOpportunities: number;
  lapses: number;
  lapseRate: number | null;
  recoveryOpportunities: number;
  recoveries: number;
  recoveryRate: number | null;
}

function isAlgorithmLapseOutcome(
  outcome: AlgorithmAttemptOutcomeType | undefined,
): boolean {
  return outcome === "fail" || outcome === "revealed";
}

export function analyzeAlgorithmLapsesAndAdherence(
  attempts: readonly Solve[],
): AlgorithmLapseAdherence {
  const relevant = attempts.filter(isAlgorithmAttempt);
  const outcomeCaptured = relevant.filter(
    (attempt) => attempt.outcome !== undefined,
  );
  const intervalCaptured = outcomeCaptured.filter(
    (attempt) =>
      attempt.intervalBefore !== undefined &&
      Number.isFinite(attempt.intervalBefore),
  );
  const lapseCandidates = intervalCaptured.filter(
    (attempt) => (attempt.intervalBefore as number) >= 1,
  );
  const lapses = lapseCandidates.filter((attempt) =>
    isAlgorithmLapseOutcome(attempt.outcome),
  ).length;

  const byAlgorithm = new Map<string, Solve[]>();
  for (const attempt of outcomeCaptured) {
    if (!attempt.algorithmId) continue;
    const group = byAlgorithm.get(attempt.algorithmId) ?? [];
    group.push(attempt);
    byAlgorithm.set(attempt.algorithmId, group);
  }

  let recoveryOpportunities = 0;
  let recoveries = 0;
  for (const group of byAlgorithm.values()) {
    const chronological = [...group].sort(
      (left, right) =>
        left.timestamp - right.timestamp || (left.id ?? 0) - (right.id ?? 0),
    );
    for (let index = 0; index < chronological.length - 1; index += 1) {
      if (!isAlgorithmLapseOutcome(chronological[index].outcome)) continue;
      recoveryOpportunities += 1;
      if (chronological[index + 1].outcome === "success") recoveries += 1;
    }
  }

  return {
    totalCount: relevant.length,
    outcomeCapturedCount: outcomeCaptured.length,
    intervalCapturedCount: intervalCaptured.length,
    lapseOpportunities: lapseCandidates.length,
    lapses,
    lapseRate:
      lapseCandidates.length > 0 ? lapses / lapseCandidates.length : null,
    recoveryOpportunities,
    recoveries,
    recoveryRate:
      recoveryOpportunities > 0
        ? recoveries / recoveryOpportunities
        : null,
  };
}

export type AlgorithmLogSource = "snapshot" | "current" | "deleted";

export interface AlgorithmLogRow {
  id?: number;
  solve: Solve;
  timestamp: number;
  algorithmId: string | null;
  algorithm: Algorithm | null;
  target: string;
  algorithmText: string;
  algorithmSource: AlgorithmLogSource;
  algorithmSnapshot: string | null;
  verification: AlgorithmVerificationState | null;
  verificationLabel: string;
  outcome: AlgorithmAttemptOutcomeType | null;
  outcomeLabel: string;
  hintUsed: boolean;
  dnf: boolean;
  penalty: Penalty;
  durationMs: number | null;
  intervalBefore: number | null;
  sessionId: string | null;
  sessionName: string;
}

export function buildAlgorithmLogRows(
  attempts: readonly Solve[],
  algorithms: readonly Algorithm[],
  sessions: readonly Session[] = [],
): AlgorithmLogRow[] {
  const algorithmById = new Map(
    algorithms.map((algorithm) => [algorithm.id, algorithm]),
  );
  const sessionById = new Map(
    sessions.map((session) => [session.id, session]),
  );

  return attempts
    .filter(isAlgorithmAttempt)
    .sort(
      (left, right) =>
        right.timestamp - left.timestamp || (right.id ?? 0) - (left.id ?? 0),
    )
    .map((attempt) => {
      const algorithm = attempt.algorithmId
        ? algorithmById.get(attempt.algorithmId) ?? null
        : null;
      const snapshot = attempt.algorithmSnapshot?.trim() || null;
      const algorithmText = snapshot ?? algorithm?.algorithm ?? "Deleted";
      const algorithmSource: AlgorithmLogSource = snapshot
        ? "snapshot"
        : algorithm
          ? "current"
          : "deleted";
      const verification = algorithm
        ? getAlgorithmVerificationState(algorithm)
        : null;
      const hinted =
        Boolean(attempt.hintUsed) || attempt.outcome === "revealed";
      const hasTimedDuration =
        Number.isFinite(attempt.totalTimeMs) && attempt.totalTimeMs > 0;
      const durationMs =
        hinted && !hasTimedDuration
          ? null
          : applyPenaltyToTime(attempt.totalTimeMs, attempt.penalty);

      return {
        id: attempt.id,
        solve: attempt,
        timestamp: attempt.timestamp,
        algorithmId: attempt.algorithmId ?? null,
        algorithm,
        target: algorithm?.target ?? attempt.algorithmId ?? "Deleted",
        algorithmText,
        algorithmSource,
        algorithmSnapshot: snapshot,
        verification,
        verificationLabel: verification
          ? getAlgorithmVerificationLabel(verification)
          : "Deleted",
        outcome: attempt.outcome ?? null,
        outcomeLabel: getAlgorithmAttemptOutcomeLabel(attempt),
        hintUsed: Boolean(attempt.hintUsed),
        dnf: attempt.penalty === "DNF",
        penalty: attempt.penalty,
        durationMs,
        intervalBefore:
          attempt.intervalBefore !== undefined &&
          Number.isFinite(attempt.intervalBefore)
            ? attempt.intervalBefore
            : null,
        sessionId: attempt.sessionId ?? null,
        sessionName:
          sessionById.get(attempt.sessionId)?.name ?? attempt.sessionId,
      } satisfies AlgorithmLogRow;
    });
}
