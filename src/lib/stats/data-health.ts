import type {
  Algorithm,
  MemoPair,
  MemoReviewEvent,
  Session,
  Solve,
} from "@/db/database";
import { getAlgorithmVerificationState } from "@/lib/algorithms/algorithm-verification-state";
import {
  MEMO_TRAINING_MODES,
  memoPairSupportsMode,
  memoReviewMode,
  resolveMemoProgress,
} from "@/lib/memo/memo-progress";
import { classifyTimerMode } from "./timer-analytics";

export type DataHealthSeverity = "info" | "warning";
export type DataHealthModule = "timer" | "memo" | "algorithms";

export interface DataHealthIssue {
  severity: DataHealthSeverity;
  module: DataHealthModule;
  title: string;
  detail: string;
  count: number;
}

export interface DataHealthData {
  timerSolves: readonly Solve[];
  algorithmAttempts: readonly Solve[];
  sessions: readonly Session[];
  memoPairs: readonly MemoPair[];
  algorithms: readonly Algorithm[];
  memoReviews: readonly MemoReviewEvent[];
}

function hasValidSplit(solve: Solve): boolean {
  return (
    solve.penalty !== "DNF" &&
    Number.isFinite(solve.memoTimeMs) &&
    Number.isFinite(solve.execTimeMs) &&
    (solve.memoTimeMs ?? 0) > 0 &&
    (solve.execTimeMs ?? 0) > 0
  );
}

function normalizedWord(word: string): string {
  return word.trim().toLowerCase();
}

function pairModeKey(pairId: string, mode: MemoReviewEvent["mode"]): string {
  return `${pairId}\u0000${mode}`;
}

function analyzeTimerHealth(
  data: DataHealthData,
  issues: DataHealthIssue[],
): void {
  const timerSolves = data.timerSolves;
  const singleCount = timerSolves.filter(
    (solve) => classifyTimerMode(solve) === "single",
  ).length;
  const multiCount = timerSolves.filter(
    (solve) => classifyTimerMode(solve) === "multi",
  ).length;
  const missingSplits = timerSolves.filter(
    (solve) => classifyTimerMode(solve) === "multi" && !hasValidSplit(solve),
  ).length;

  if (timerSolves.length > 0) {
    issues.push({
      severity: "info",
      module: "timer",
      title: "Timer phase mix",
      detail: `${singleCount} single-phase and ${multiCount} multi-phase timer solve(s) stored.`,
      count: timerSolves.length,
    });
  }

  if (missingSplits > 0) {
    issues.push({
      severity: "warning",
      module: "timer",
      title: "Missing timer splits",
      detail: `${missingSplits} multi-phase timer solve(s) are missing valid memo and execution splits.`,
      count: missingSplits,
    });
  }

  const sessionIds = new Set(data.sessions.map((session) => session.id));
  const orphanSolves = [...data.timerSolves, ...data.algorithmAttempts].filter(
    (solve) => !sessionIds.has(solve.sessionId),
  );
  if (orphanSolves.length > 0) {
    issues.push({
      severity: "warning",
      module: "timer",
      title: "Missing session references",
      detail: `${orphanSolves.length} solve(s) reference a session that no longer exists.`,
      count: orphanSolves.length,
    });
  }
}

function analyzeMemoHealth(
  data: DataHealthData,
  now: number,
  issues: DataHealthIssue[],
): void {
  const pairIds = new Set(data.memoPairs.map((pair) => pair.id));

  const resetPairCount = data.memoPairs.filter((pair) =>
    MEMO_TRAINING_MODES.some((mode) => {
      const resetAt = pair.resetAt?.[mode];
      return typeof resetAt === "number" && Number.isFinite(resetAt);
    }),
  ).length;
  if (resetPairCount > 0) {
    issues.push({
      severity: "info",
      module: "memo",
      title: "Memo reset history",
      detail: `${resetPairCount} memo pair(s) have reset timestamps; pre-reset reviews are excluded by default.`,
      count: resetPairCount,
    });
  }

  const wordGroups = new Map<string, MemoPair[]>();
  for (const pair of data.memoPairs) {
    const word = normalizedWord(pair.word);
    if (!word) continue;
    const group = wordGroups.get(word) ?? [];
    group.push(pair);
    wordGroups.set(word, group);
  }
  const duplicateGroups = Array.from(wordGroups.values()).filter(
    (group) => group.length > 1,
  );
  if (duplicateGroups.length > 0) {
    const duplicatePairCount = duplicateGroups.reduce(
      (sum, group) => sum + group.length,
      0,
    );
    const sampleWords = duplicateGroups
      .slice(0, 3)
      .map((group) => `"${group[0].word.trim()}"`)
      .join(", ");
    issues.push({
      severity: "warning",
      module: "memo",
      title: "Duplicate memo words",
      detail: `${duplicatePairCount} memo pairs share ${duplicateGroups.length} duplicate word(s): ${sampleWords}.`,
      count: duplicatePairCount,
    });
  }

  const orphanReviews = data.memoReviews.filter(
    (review) => !pairIds.has(review.pairId),
  );
  if (orphanReviews.length > 0) {
    issues.push({
      severity: "warning",
      module: "memo",
      title: "Orphan memo reviews",
      detail: `${orphanReviews.length} memo review(s) reference a memo pair that no longer exists.`,
      count: orphanReviews.length,
    });
  }

  const pairById = new Map(data.memoPairs.map((pair) => [pair.id, pair]));
  const postResetReviewCounts = new Map<string, number>();
  for (const review of data.memoReviews) {
    if (review.timestamp > now) continue;
    const pair = pairById.get(review.pairId);
    if (!pair) continue;
    const mode = memoReviewMode(review);
    const resetAt = pair.resetAt?.[mode];
    if (
      typeof resetAt === "number" &&
      Number.isFinite(resetAt) &&
      review.timestamp < resetAt
    ) {
      continue;
    }
    const key = pairModeKey(review.pairId, mode);
    postResetReviewCounts.set(key, (postResetReviewCounts.get(key) ?? 0) + 1);
  }

  let resetDivergenceCount = 0;
  const divergingPairs: string[] = [];
  for (const pair of data.memoPairs) {
    for (const mode of MEMO_TRAINING_MODES) {
      if (!memoPairSupportsMode(pair, mode)) continue;
      const progress = resolveMemoProgress(pair, mode);
      const progressTotal = progress.correctCount + progress.incorrectCount;
      const postResetEvents =
        postResetReviewCounts.get(pairModeKey(pair.id, mode)) ?? 0;
      if (progressTotal !== postResetEvents) {
        resetDivergenceCount += 1;
        if (divergingPairs.length < 3) {
          divergingPairs.push(`${pair.id} (${mode})`);
        }
      }
    }
  }

  if (resetDivergenceCount > 0) {
    issues.push({
      severity: "warning",
      module: "memo",
      title: "Memo progress mismatch",
      detail: `${resetDivergenceCount} memo pair direction(s) have progress totals that differ from post-reset review history (${divergingPairs.join(", ")}).`,
      count: resetDivergenceCount,
    });
  }
}

function analyzeAlgorithmHealth(
  data: DataHealthData,
  issues: DataHealthIssue[],
): void {
  const algorithmIds = new Set(
    data.algorithms.map((algorithm) => algorithm.id),
  );
  const orphanAttempts = data.algorithmAttempts.filter(
    (attempt) =>
      attempt.algorithmId !== undefined &&
      !algorithmIds.has(attempt.algorithmId),
  );
  if (orphanAttempts.length > 0) {
    issues.push({
      severity: "warning",
      module: "algorithms",
      title: "Orphan algorithm attempts",
      detail: `${orphanAttempts.length} algorithm attempt(s) reference an algorithm that no longer exists.`,
      count: orphanAttempts.length,
    });
  }

  let invalidCount = 0;
  let unverifiedCount = 0;
  for (const algorithm of data.algorithms) {
    const state = getAlgorithmVerificationState(algorithm);
    if (state === "invalid") invalidCount += 1;
    if (state === "unverified") unverifiedCount += 1;
  }
  if (invalidCount > 0) {
    issues.push({
      severity: "warning",
      module: "algorithms",
      title: "Invalid 3-Style algorithms",
      detail: `${invalidCount} 3-Style algorithm(s) failed verification.`,
      count: invalidCount,
    });
  }
  if (unverifiedCount > 0) {
    issues.push({
      severity: "info",
      module: "algorithms",
      title: "Unverified 3-Style algorithms",
      detail: `${unverifiedCount} 3-Style algorithm(s) are unverified.`,
      count: unverifiedCount,
    });
  }

  const legacyAttempts = data.algorithmAttempts.filter(
    (attempt) => attempt.outcome === undefined,
  );
  if (legacyAttempts.length > 0) {
    issues.push({
      severity: "info",
      module: "algorithms",
      title: "Algorithm outcomes not captured",
      detail: `${legacyAttempts.length} algorithm attempt(s) have no recorded outcome; pass/fail retention is partial.`,
      count: legacyAttempts.length,
    });
  }
}

export function analyzeDataHealth(
  data: DataHealthData,
  now = Date.now(),
): DataHealthIssue[] {
  const issues: DataHealthIssue[] = [];
  analyzeTimerHealth(data, issues);
  analyzeMemoHealth(data, now, issues);
  analyzeAlgorithmHealth(data, issues);
  return issues.sort((left, right) => {
    if (left.severity === right.severity) return 0;
    return left.severity === "warning" ? -1 : 1;
  });
}
