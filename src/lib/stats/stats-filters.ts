import type { ActiveFilter } from "@/lib/filters/filter-definitions";
import {
  includesAnyTerm,
  splitFilterTerms,
} from "@/lib/filters/term-matching";
import type {
  AlgorithmAttemptRow,
  AlgorithmPerformanceRow,
} from "./algorithm-analytics";
import type { MemoPairRow } from "./memo-analytics";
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
