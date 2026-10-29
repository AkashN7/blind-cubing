import type { ActiveFilter } from "@/lib/filters/filter-definitions";
import type {
  AlgorithmAttemptRow,
  AlgorithmPerformanceRow,
} from "./algorithm-analytics";
import type { MemoPairRow } from "./memo-analytics";
import type { TimerSessionSummary, TimerSolveRow } from "./timer-analytics";

function filterValue(filters: readonly ActiveFilter[], key: string): string {
  return filters.find((filter) => filter.key === key)?.value.trim().toLowerCase() ?? "";
}

function includesText(value: string | null | undefined, query: string): boolean {
  return !query || (value ?? "").toLowerCase().includes(query);
}

export function filterMemoPairRows(
  rows: readonly MemoPairRow[],
  filters: readonly ActiveFilter[],
): MemoPairRow[] {
  const pair = filterValue(filters, "stats_pair").toUpperCase();
  const word = filterValue(filters, "stats_word");
  const kind = filterValue(filters, "stats_kind");
  const status = filterValue(filters, "stats_status");
  const due = filterValue(filters, "stats_due");

  return rows.filter((row) => {
    if (pair && !row.pair.id.toUpperCase().includes(pair)) return false;
    if (!includesText(row.pair.word, word)) return false;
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
  const target = filterValue(filters, "stats_target");
  const algorithm = filterValue(filters, "stats_algorithm");
  const method = filterValue(filters, "stats_method");
  const pieceType = filterValue(filters, "stats_pieceType");
  const verification = filterValue(filters, "stats_verification");
  const hint = filterValue(filters, "stats_hint");

  return rows.filter((row) => {
    if (!includesText(row.algorithm.target, target)) return false;
    if (!includesText(row.algorithm.algorithm, algorithm)) return false;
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
  const target = filterValue(filters, "stats_target");
  const algorithm = filterValue(filters, "stats_algorithm");
  const method = filterValue(filters, "stats_method");
  const pieceType = filterValue(filters, "stats_pieceType");
  const hint = filterValue(filters, "stats_hint");

  return rows.filter((row) => {
    if (!includesText(row.algorithmTarget, target)) return false;
    if (!includesText(row.algorithm?.algorithm, algorithm)) return false;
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
  const session = filterValue(filters, "stats_session");
  return rows.filter((row) => includesText(row.name, session));
}

export function filterTimerSolveRows(
  rows: readonly TimerSolveRow[],
  filters: readonly ActiveFilter[],
): TimerSolveRow[] {
  const session = filterValue(filters, "stats_session");
  return rows.filter((row) => includesText(row.sessionName, session));
}
