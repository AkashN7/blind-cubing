import type { ActiveFilter } from "@/lib/filters/filter-definitions";
import {
  includesAnyTerm,
  splitFilterTerms,
} from "@/lib/filters/term-matching";
import type {
  Algorithm,
  CubieAttempt,
  MemoPair,
  MemoReviewEvent,
  ScrambleAttempt,
  Solve,
} from "@/db/database";
import { getAlgorithmVerificationState } from "@/lib/algorithms/algorithm-verification-state";
import { memoReviewMode } from "@/lib/memo/memo-progress";
import type {
  AlgorithmAttemptRow,
  AlgorithmLogRow,
  AlgorithmPerformanceRow,
  AlgorithmPerformanceRowV2,
} from "./algorithm-analytics";
import type { StatsFilterState } from "./global-filters";
import type { MemoPairRow } from "./memo-analytics";
import { getTimeBucketKey } from "./time-range";
import type { TimerSessionSummary, TimerSolveRow } from "./timer-analytics";

function filterValue(filters: readonly ActiveFilter[], key: string): string {
  return filters.find((filter) => filter.key === key)?.value.trim().toLowerCase() ?? "";
}

function filterTerms(filters: readonly ActiveFilter[], key: string): string[] {
  return splitFilterTerms(filters.find((filter) => filter.key === key)?.value);
}

export function filterMemoPairRows(
  rows: readonly MemoPairRow[],
  filters: readonly ActiveFilter[],
): MemoPairRow[] {
  const pairTerms = filterTerms(filters, "stats_pair");
  const wordTerms = filterTerms(filters, "stats_word");
  const kind = filterValue(filters, "stats_kind");
  const status = filterValue(filters, "stats_status");
  const due = filterValue(filters, "stats_due");

  return rows.filter((row) => {
    if (!includesAnyTerm(row.pair.id, pairTerms)) return false;
    if (!includesAnyTerm(row.pair.word, wordTerms)) return false;
    if (kind && row.kind !== kind) return false;
    if (status && row.status !== status) return false;
    if (due === "due" && !row.due) return false;
    if (due === "scheduled" && row.nextReviewAt === undefined) return false;
    if (due === "unscheduled" && row.nextReviewAt !== undefined) return false;
    return true;
  });
}

export function filterAlgorithmPerformanceRows(
  rows: readonly AlgorithmPerformanceRow[],
  filters: readonly ActiveFilter[],
): AlgorithmPerformanceRow[] {
  const targetTerms = filterTerms(filters, "stats_target");
  const algorithmTerms = filterTerms(filters, "stats_algorithm");
  const method = filterValue(filters, "stats_method");
  const pieceType = filterValue(filters, "stats_pieceType");
  const verification = filterValue(filters, "stats_verification");
  const hint = filterValue(filters, "stats_hint");

  return rows.filter((row) => {
    if (!includesAnyTerm(row.algorithm.target, targetTerms)) return false;
    if (!includesAnyTerm(row.algorithm.algorithm, algorithmTerms)) return false;
    if (method && row.algorithm.method !== method) return false;
    if (pieceType && row.algorithm.pieceType !== pieceType) return false;
    if (verification && row.verification !== verification) return false;
    if (hint === "clean" && (row.attempts === 0 || row.hintedAttempts > 0)) {
      return false;
    }
    if (hint === "hint" && row.hintedAttempts === 0) return false;
    return true;
  });
}

export function filterAlgorithmPerformanceRowsV2(
  rows: readonly AlgorithmPerformanceRowV2[],
  filters: readonly ActiveFilter[],
): AlgorithmPerformanceRowV2[] {
  const targetTerms = filterTerms(filters, "stats_target");
  const algorithmTerms = filterTerms(filters, "stats_algorithm");
  const method = filterValue(filters, "stats_method");
  const pieceType = filterValue(filters, "stats_pieceType");
  const verification = filterValue(filters, "stats_verification");
  const hint = filterValue(filters, "stats_hint");

  return rows.filter((row) => {
    if (!includesAnyTerm(row.algorithm.target, targetTerms)) return false;
    if (!includesAnyTerm(row.algorithm.algorithm, algorithmTerms)) return false;
    if (method && row.algorithm.method !== method) return false;
    if (pieceType && row.algorithm.pieceType !== pieceType) return false;
    if (verification && row.verification !== verification) return false;
    if (
      hint === "clean" &&
      (row.attempts === 0 ||
        row.unassistedAttempts === 0 ||
        row.hintedAttempts > 0)
    ) {
      return false;
    }
    if (hint === "hint" && row.hintedAttempts === 0) return false;
    return true;
  });
}

export function filterAlgorithmLogRows(
  rows: readonly AlgorithmLogRow[],
  filters: readonly ActiveFilter[],
): AlgorithmLogRow[] {
  const targetTerms = filterTerms(filters, "stats_target");
  const algorithmTerms = filterTerms(filters, "stats_algorithm");
  const method = filterValue(filters, "stats_method");
  const pieceType = filterValue(filters, "stats_pieceType");
  const verification = filterValue(filters, "stats_verification");
  const hint = filterValue(filters, "stats_hint");
  const sessionTerms = filterTerms(filters, "stats_session");

  return rows.filter((row) => {
    if (!includesAnyTerm(row.target, targetTerms)) return false;
    if (!includesAnyTerm(row.algorithmText, algorithmTerms)) return false;
    if (method && row.algorithm?.method !== method) return false;
    if (pieceType && row.algorithm?.pieceType !== pieceType) return false;
    if (verification && row.verification !== verification) return false;
    if (!includesAnyTerm(row.sessionName, sessionTerms)) return false;
    const hinted = row.hintUsed || row.outcome === "revealed";
    if (hint === "clean" && hinted) return false;
    if (hint === "hint" && !hinted) return false;
    return true;
  });
}

export function filterAlgorithmAttemptRows(
  rows: readonly AlgorithmAttemptRow[],
  filters: readonly ActiveFilter[],
): AlgorithmAttemptRow[] {
  const targetTerms = filterTerms(filters, "stats_target");
  const algorithmTerms = filterTerms(filters, "stats_algorithm");
  const method = filterValue(filters, "stats_method");
  const pieceType = filterValue(filters, "stats_pieceType");
  const hint = filterValue(filters, "stats_hint");

  return rows.filter((row) => {
    if (!includesAnyTerm(row.algorithmTarget, targetTerms)) return false;
    if (!includesAnyTerm(row.algorithm?.algorithm, algorithmTerms)) return false;
    if (method && row.method !== method) return false;
    if (pieceType && row.pieceType !== pieceType) return false;
    if (hint === "clean" && row.hintUsed) return false;
    if (hint === "hint" && !row.hintUsed) return false;
    return true;
  });
}

export function filterTimerSessionRows(
  rows: readonly TimerSessionSummary[],
  filters: readonly ActiveFilter[],
): TimerSessionSummary[] {
  const sessionTerms = filterTerms(filters, "stats_session");
  return rows.filter((row) => includesAnyTerm(row.name, sessionTerms));
}

export function filterTimerSolveRows(
  rows: readonly TimerSolveRow[],
  filters: readonly ActiveFilter[],
): TimerSolveRow[] {
  const sessionTerms = filterTerms(filters, "stats_session");
  return rows.filter((row) => includesAnyTerm(row.sessionName, sessionTerms));
}

export interface GlobalSolveFilterContext {
  algorithms?: readonly Algorithm[];
  subsetItems?: readonly string[];
}

export interface GlobalMemoFilterContext {
  pairs?: readonly MemoPair[];
}

export interface GlobalAlgorithmFilterContext {
  subsetItems?: readonly string[];
}

function matchesTimestampFilters(
  timestamp: number,
  filters: StatsFilterState,
): boolean {
  if (filters.dayKey && getTimeBucketKey(timestamp, "day") !== filters.dayKey) {
    return false;
  }

  const date = new Date(timestamp);
  if (filters.weekday !== undefined && date.getDay() !== filters.weekday) {
    return false;
  }
  if (filters.hour !== undefined && date.getHours() !== filters.hour) {
    return false;
  }

  return true;
}

function isVerifiedOrUnsupported(algorithm: Algorithm): boolean {
  const state = getAlgorithmVerificationState(algorithm);
  return state === "unsupported" || state === "valid";
}

function algorithmMap(
  algorithms?: readonly Algorithm[],
): Map<string, Algorithm> | null {
  if (!algorithms) return null;
  return new Map(algorithms.map((algorithm) => [algorithm.id, algorithm]));
}

function matchesSolveOutcome(
  solve: Solve,
  outcome: StatsFilterState["outcome"],
): boolean {
  switch (outcome) {
    case undefined:
    case "all":
      return true;
    case "valid":
      return solve.penalty !== "DNF";
    case "dnf":
      return solve.penalty === "DNF";
    case "plus2":
      return solve.penalty === "+2";
    case "correct":
      return solve.outcome === "success" || solve.correct === true;
    case "incorrect":
      return solve.outcome === "fail" || solve.correct === false;
    case "revealed":
      return solve.outcome === "revealed";
    case "unassisted":
      return solve.hintUsed !== true;
    case "hinted":
      return solve.hintUsed === true;
    case "fail":
      return solve.outcome === "fail";
    default:
      return false;
  }
}

function matchesMemoOutcome(
  event: MemoReviewEvent,
  outcome: StatsFilterState["outcome"],
): boolean {
  switch (outcome) {
    case undefined:
    case "all":
      return true;
    case "correct":
      return event.correct;
    case "incorrect":
      return !event.correct;
    case "revealed":
      return event.source === "reveal";
    default:
      return false;
  }
}

function matchesScrambleOutcome(
  attempt: ScrambleAttempt,
  outcome: StatsFilterState["outcome"],
): boolean {
  switch (outcome) {
    case undefined:
    case "all":
      return true;
    case "valid":
      return attempt.valid;
    case "fail":
      return !attempt.valid;
    default:
      return false;
  }
}

function matchesCubieOutcome(
  attempt: CubieAttempt,
  outcome: StatsFilterState["outcome"],
): boolean {
  switch (outcome) {
    case undefined:
    case "all":
      return true;
    case "correct":
      return attempt.correct;
    case "incorrect":
      return !attempt.correct;
    default:
      return false;
  }
}

export function applyGlobalSolveFilters(
  solves: readonly Solve[],
  filters: StatsFilterState,
  context: GlobalSolveFilterContext = {},
): Solve[] {
  const algorithms = algorithmMap(context.algorithms);
  const subsetItems = context.subsetItems
    ? new Set(context.subsetItems)
    : null;
  const hasAlgorithmFilter = Boolean(
    filters.method || filters.pieceType || filters.verifiedOnly,
  );
  const hasSubsetFilter = Boolean(filters.subsetId);

  return solves.filter((solve) => {
    if (filters.sessionId && solve.sessionId !== filters.sessionId) {
      return false;
    }
    if (!matchesTimestampFilters(solve.timestamp, filters)) return false;
    if (!matchesSolveOutcome(solve, filters.outcome)) return false;

    const isAlgorithmSolve =
      solve.trainerType === "algorithm" || solve.algorithmId !== undefined;
    if (isAlgorithmSolve && (hasAlgorithmFilter || hasSubsetFilter)) {
      if (solve.algorithmId === undefined) return false;

      if (hasAlgorithmFilter) {
        const algorithm = algorithms?.get(solve.algorithmId);
        if (!algorithm) return false;
        if (filters.method && algorithm.method !== filters.method) return false;
        if (filters.pieceType && algorithm.pieceType !== filters.pieceType) {
          return false;
        }
        if (filters.verifiedOnly && !isVerifiedOrUnsupported(algorithm)) {
          return false;
        }
      }

      if (
        hasSubsetFilter &&
        (!subsetItems || !subsetItems.has(solve.algorithmId))
      ) {
        return false;
      }
    }

    return true;
  });
}

export function applyGlobalMemoReviewFilters(
  events: readonly MemoReviewEvent[],
  filters: StatsFilterState,
  context: GlobalMemoFilterContext = {},
): MemoReviewEvent[] {
  const pairs = context.pairs
    ? new Map(context.pairs.map((pair) => [pair.id, pair]))
    : null;

  return events.filter((event) => {
    if (filters.sessionId && event.sessionId !== filters.sessionId) {
      return false;
    }
    if (filters.memoMode && event.mode !== filters.memoMode) return false;
    if (filters.pairId && event.pairId !== filters.pairId) return false;
    if (filters.subsetId && event.subsetId !== filters.subsetId) return false;
    if (!matchesTimestampFilters(event.timestamp, filters)) return false;
    if (!matchesMemoOutcome(event, filters.outcome)) return false;

    if (!filters.includePreReset && pairs) {
      const resetAt = pairs.get(event.pairId)?.resetAt?.[memoReviewMode(event)];
      if (resetAt !== undefined && event.timestamp < resetAt) return false;
    }

    return true;
  });
}

export function applyGlobalAlgorithmFilters(
  algorithms: readonly Algorithm[],
  filters: StatsFilterState,
  context: GlobalAlgorithmFilterContext = {},
): Algorithm[] {
  const subsetItems = context.subsetItems
    ? new Set(context.subsetItems)
    : null;

  return algorithms.filter((algorithm) => {
    if (filters.method && algorithm.method !== filters.method) return false;
    if (filters.pieceType && algorithm.pieceType !== filters.pieceType) {
      return false;
    }
    if (filters.verifiedOnly && !isVerifiedOrUnsupported(algorithm)) {
      return false;
    }
    if (
      filters.subsetId &&
      (!subsetItems || !subsetItems.has(algorithm.id))
    ) {
      return false;
    }
    return true;
  });
}

export function applyGlobalScrambleFilters(
  attempts: readonly ScrambleAttempt[],
  filters: StatsFilterState,
): ScrambleAttempt[] {
  return attempts.filter((attempt) => {
    if (filters.method && attempt.method !== filters.method) return false;
    if (!matchesTimestampFilters(attempt.timestamp, filters)) return false;
    if (!matchesScrambleOutcome(attempt, filters.outcome)) return false;
    return true;
  });
}

export function applyGlobalCubieFilters(
  attempts: readonly CubieAttempt[],
  filters: StatsFilterState,
): CubieAttempt[] {
  return attempts.filter((attempt) => {
    if (filters.pieceType && attempt.pieceType !== filters.pieceType) {
      return false;
    }
    if (!matchesTimestampFilters(attempt.timestamp, filters)) return false;
    if (!matchesCubieOutcome(attempt, filters.outcome)) return false;
    return true;
  });
}
