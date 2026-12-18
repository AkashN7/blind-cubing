import type {
  BldMethod,
  ScrambleAttempt,
  ScrambleErrorType,
  Solve,
} from "@/db/database";
import { median, percentile } from "./format";
import { MIN_PERCENTILES_N } from "./sample-size";

export const SCRAMBLE_ERROR_TYPES: readonly ScrambleErrorType[] = [
  "wrong_target",
  "missed_flip",
  "extra_flip",
  "twist_direction",
  "missed_twist",
  "extra_twist",
  "parity",
  "invalid_cycle",
  "invalid_input",
];

export const SCRAMBLE_SECTION_KEYS = [
  "edges",
  "corners",
  "flips",
  "twists",
  "parity",
] as const;

export type ScrambleSectionKey = (typeof SCRAMBLE_SECTION_KEYS)[number];

export interface ScrambleSectionAccuracy {
  correct: number;
  total: number;
  accuracy: number | null;
}

export interface ScrambleMethodBufferBreakdownRow {
  key: string;
  method: BldMethod;
  cornerBuffer: string;
  edgeBuffer: string;
  parityEdgeSwap: string;
  attempts: number;
  validCount: number;
  validAccuracy: number | null;
  solutionShownRate: number | null;
  medianElapsedMs: number | null;
  p90ElapsedMs: number | null;
}

export interface ScrambleTimerCorrelationSummary {
  sampleDays: number;
  scrambleValidRate: number | null;
  timerDnfRate: number | null;
  correlation: number | null;
}

export interface ScrambleAttemptSummary {
  total: number;
  validCount: number;
  validAccuracy: number | null;
  solutionShownCount: number;
  solutionShownRate: number | null;
  capturedElapsedCount: number;
  medianElapsedMs: number | null;
  p90ElapsedMs: number | null;
  sectionAccuracy: Record<ScrambleSectionKey, ScrambleSectionAccuracy>;
  errorTaxonomyCounts: Record<ScrambleErrorType, number>;
  errorTaxonomyRates: Record<ScrambleErrorType, number | null>;
  methodAndBufferBreakdown: ScrambleMethodBufferBreakdownRow[];
  timerDnfCorrelation: ScrambleTimerCorrelationSummary;
}

function elapsedValues(attempts: readonly ScrambleAttempt[]): number[] {
  return attempts
    .map((attempt) => attempt.elapsedMs)
    .filter(
      (value): value is number =>
        value !== undefined && Number.isFinite(value) && value >= 0,
    );
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

function emptyErrorCounts(): Record<ScrambleErrorType, number> {
  return Object.fromEntries(
    SCRAMBLE_ERROR_TYPES.map((type) => [type, 0]),
  ) as Record<ScrambleErrorType, number>;
}

function buildSectionAccuracy(
  attempts: readonly ScrambleAttempt[],
): Record<ScrambleSectionKey, ScrambleSectionAccuracy> {
  const total = attempts.length;
  const result = {} as Record<ScrambleSectionKey, ScrambleSectionAccuracy>;
  for (const section of SCRAMBLE_SECTION_KEYS) {
    const correct = attempts.filter((attempt) => attempt.result[section]).length;
    result[section] = {
      correct,
      total,
      accuracy: ratio(correct, total),
    };
  }
  return result;
}

function dayKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function pearsonCorrelation(
  left: readonly number[],
  right: readonly number[],
): number | null {
  if (left.length !== right.length || left.length < 3) return null;
  const leftMean = left.reduce((sum, value) => sum + value, 0) / left.length;
  const rightMean = right.reduce((sum, value) => sum + value, 0) / right.length;
  let covariance = 0;
  let leftVariance = 0;
  let rightVariance = 0;
  for (let index = 0; index < left.length; index += 1) {
    const leftDelta = left[index] - leftMean;
    const rightDelta = right[index] - rightMean;
    covariance += leftDelta * rightDelta;
    leftVariance += leftDelta * leftDelta;
    rightVariance += rightDelta * rightDelta;
  }
  if (leftVariance === 0 || rightVariance === 0) return null;
  return covariance / Math.sqrt(leftVariance * rightVariance);
}

function summarizeTimerDnfCorrelation(
  attempts: readonly ScrambleAttempt[],
  timerSolves: readonly Solve[],
): ScrambleTimerCorrelationSummary {
  const scrambleByDay = new Map<string, { valid: number; total: number }>();
  for (const attempt of attempts) {
    const key = dayKey(attempt.timestamp);
    const day = scrambleByDay.get(key) ?? { valid: 0, total: 0 };
    day.total += 1;
    if (attempt.valid) day.valid += 1;
    scrambleByDay.set(key, day);
  }

  const timerByDay = new Map<string, { dnf: number; total: number }>();
  for (const solve of timerSolves) {
    const key = dayKey(solve.timestamp);
    const day = timerByDay.get(key) ?? { dnf: 0, total: 0 };
    day.total += 1;
    if (solve.penalty === "DNF") day.dnf += 1;
    timerByDay.set(key, day);
  }

  const scrambleRates: number[] = [];
  const timerRates: number[] = [];
  for (const [key, scrambleDay] of scrambleByDay) {
    const timerDay = timerByDay.get(key);
    if (!timerDay) continue;
    scrambleRates.push(scrambleDay.valid / scrambleDay.total);
    timerRates.push(timerDay.dnf / timerDay.total);
  }

  const validCount = attempts.filter((attempt) => attempt.valid).length;
  const timerDnfCount = timerSolves.filter(
    (solve) => solve.penalty === "DNF",
  ).length;

  return {
    sampleDays: scrambleRates.length,
    scrambleValidRate: ratio(validCount, attempts.length),
    timerDnfRate: ratio(timerDnfCount, timerSolves.length),
    correlation: pearsonCorrelation(scrambleRates, timerRates),
  };
}

function buildMethodAndBufferBreakdown(
  attempts: readonly ScrambleAttempt[],
): ScrambleMethodBufferBreakdownRow[] {
  const groups = new Map<string, ScrambleAttempt[]>();
  for (const attempt of attempts) {
    const key = `${attempt.method}|${attempt.buffers.corner}|${attempt.buffers.edge}|${attempt.buffers.parityEdgeSwap}`;
    const group = groups.get(key) ?? [];
    group.push(attempt);
    groups.set(key, group);
  }

  return Array.from(groups.entries())
    .map(([key, group]) => {
      const validCount = group.filter((attempt) => attempt.valid).length;
      const solutionShownCount = group.filter(
        (attempt) => attempt.solutionShown,
      ).length;
      const elapsed = elapsedValues(group);
      const first = group[0];
      return {
        key,
        method: first.method,
        cornerBuffer: first.buffers.corner,
        edgeBuffer: first.buffers.edge,
        parityEdgeSwap: first.buffers.parityEdgeSwap,
        attempts: group.length,
        validCount,
        validAccuracy: ratio(validCount, group.length),
        solutionShownRate: ratio(solutionShownCount, group.length),
        medianElapsedMs: median(elapsed),
        p90ElapsedMs:
          elapsed.length >= MIN_PERCENTILES_N
            ? percentile(elapsed, 90)
            : null,
      } satisfies ScrambleMethodBufferBreakdownRow;
    })
    .sort(
      (left, right) =>
        right.attempts - left.attempts || left.key.localeCompare(right.key),
    );
}

export function summarizeScrambleAttempts(
  attempts: readonly ScrambleAttempt[],
  timerSolves: readonly Solve[] = [],
): ScrambleAttemptSummary {
  const total = attempts.length;
  const validCount = attempts.filter((attempt) => attempt.valid).length;
  const solutionShownCount = attempts.filter(
    (attempt) => attempt.solutionShown,
  ).length;
  const elapsed = elapsedValues(attempts);
  const errorTaxonomyCounts = emptyErrorCounts();
  for (const attempt of attempts) {
    for (const type of attempt.errorTypes) {
      errorTaxonomyCounts[type] += 1;
    }
  }
  const errorTaxonomyRates = Object.fromEntries(
    SCRAMBLE_ERROR_TYPES.map((type) => [
      type,
      ratio(errorTaxonomyCounts[type], total),
    ]),
  ) as Record<ScrambleErrorType, number | null>;

  return {
    total,
    validCount,
    validAccuracy: ratio(validCount, total),
    solutionShownCount,
    solutionShownRate: ratio(solutionShownCount, total),
    capturedElapsedCount: elapsed.length,
    medianElapsedMs: median(elapsed),
    p90ElapsedMs:
      elapsed.length >= MIN_PERCENTILES_N ? percentile(elapsed, 90) : null,
    sectionAccuracy: buildSectionAccuracy(attempts),
    errorTaxonomyCounts,
    errorTaxonomyRates,
    methodAndBufferBreakdown: buildMethodAndBufferBreakdown(attempts),
    timerDnfCorrelation: summarizeTimerDnfCorrelation(attempts, timerSolves),
  };
}
