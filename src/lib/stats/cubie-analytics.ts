import type { CubieAttempt } from "@/db/database";
import {
  SPEFFZ_LETTERS,
  parseSpeffzLetter,
  type SpeffzLetter,
} from "@/lib/cube/speffz";
import { median, percentile } from "./format";
import { MIN_PERCENTILES_N } from "./sample-size";

export interface CubieLatencyStats {
  attempts: number;
  correct: number;
  accuracy: number | null;
  medianElapsedMs: number | null;
  p90ElapsedMs: number | null;
}

export interface CubieLetterStats extends CubieLatencyStats {
  letter: SpeffzLetter;
}

export interface CubieConfusionCell {
  userAnswer: SpeffzLetter;
  correctAnswer: SpeffzLetter;
  count: number;
  rate: number | null;
}

export interface CubieConfusionMatrix {
  letters: readonly SpeffzLetter[];
  /** Row = user answer, column = correct answer. */
  cells: CubieConfusionCell[][];
  total: number;
}

export interface CubieAttemptSummary {
  total: number;
  correctCount: number;
  accuracy: number | null;
  edge: CubieLatencyStats;
  corner: CubieLatencyStats;
  capturedLatencyCount: number;
  medianElapsedMs: number | null;
  p90ElapsedMs: number | null;
  letterStats: CubieLetterStats[];
  confusionMatrix: CubieConfusionMatrix;
}

export interface CubieWeakLetterRecommendation {
  letter: SpeffzLetter;
  attempts: number;
  accuracy: number;
  medianElapsedMs: number | null;
  weaknessScore: number;
}

function elapsedValues(attempts: readonly CubieAttempt[]): number[] {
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

function buildLatencyStats(
  attempts: readonly CubieAttempt[],
): CubieLatencyStats {
  const correct = attempts.filter((attempt) => attempt.correct).length;
  const elapsed = elapsedValues(attempts);
  return {
    attempts: attempts.length,
    correct,
    accuracy: ratio(correct, attempts.length),
    medianElapsedMs: median(elapsed),
    p90ElapsedMs:
      elapsed.length >= MIN_PERCENTILES_N ? percentile(elapsed, 90) : null,
  };
}

function buildLetterStats(
  attempts: readonly CubieAttempt[],
): CubieLetterStats[] {
  const groups = new Map<SpeffzLetter, CubieAttempt[]>();
  for (const attempt of attempts) {
    const letter = parseSpeffzLetter(attempt.correctAnswer);
    if (!letter) continue;
    const group = groups.get(letter) ?? [];
    group.push(attempt);
    groups.set(letter, group);
  }

  return SPEFFZ_LETTERS.map((letter) => ({
    letter,
    ...buildLatencyStats(groups.get(letter) ?? []),
  }));
}

function buildConfusionMatrix(
  attempts: readonly CubieAttempt[],
): CubieConfusionMatrix {
  const indexByLetter = new Map<SpeffzLetter, number>(
    SPEFFZ_LETTERS.map((letter, index) => [letter, index]),
  );
  const counts = SPEFFZ_LETTERS.map(() =>
    SPEFFZ_LETTERS.map(() => 0),
  );
  const columnTotals = SPEFFZ_LETTERS.map(() => 0);
  let total = 0;

  for (const attempt of attempts) {
    const userAnswer = parseSpeffzLetter(attempt.userAnswer);
    const correctAnswer = parseSpeffzLetter(attempt.correctAnswer);
    if (!userAnswer || !correctAnswer) continue;
    const row = indexByLetter.get(userAnswer) as number;
    const column = indexByLetter.get(correctAnswer) as number;
    counts[row][column] += 1;
    columnTotals[column] += 1;
    total += 1;
  }

  return {
    letters: SPEFFZ_LETTERS,
    cells: SPEFFZ_LETTERS.map((userAnswer, row) =>
      SPEFFZ_LETTERS.map((correctAnswer, column) => ({
        userAnswer,
        correctAnswer,
        count: counts[row][column],
        rate: ratio(counts[row][column], columnTotals[column]),
      })),
    ),
    total,
  };
}

export function summarizeCubieAttempts(
  attempts: readonly CubieAttempt[],
): CubieAttemptSummary {
  const correctCount = attempts.filter((attempt) => attempt.correct).length;
  const elapsed = elapsedValues(attempts);

  return {
    total: attempts.length,
    correctCount,
    accuracy: ratio(correctCount, attempts.length),
    edge: buildLatencyStats(
      attempts.filter((attempt) => attempt.pieceType === "edge"),
    ),
    corner: buildLatencyStats(
      attempts.filter((attempt) => attempt.pieceType === "corner"),
    ),
    capturedLatencyCount: elapsed.length,
    medianElapsedMs: median(elapsed),
    p90ElapsedMs:
      elapsed.length >= MIN_PERCENTILES_N ? percentile(elapsed, 90) : null,
    letterStats: buildLetterStats(attempts),
    confusionMatrix: buildConfusionMatrix(attempts),
  };
}

export function recommendWeakCubieLetters(
  letterStats: readonly CubieLetterStats[],
  minAttempts = 3,
): CubieWeakLetterRecommendation[] {
  const threshold = Number.isFinite(minAttempts)
    ? Math.max(0, Math.floor(minAttempts))
    : 3;

  return letterStats
    .filter(
      (stats) =>
        stats.attempts >= threshold &&
        stats.accuracy !== null &&
        Number.isFinite(stats.accuracy),
    )
    .map((stats) => {
      const accuracy = stats.accuracy as number;
      return {
        letter: stats.letter,
        attempts: stats.attempts,
        accuracy,
        medianElapsedMs: stats.medianElapsedMs,
        weaknessScore:
          (1 - accuracy) * 100 +
          Math.max(0, stats.medianElapsedMs ?? 0) / 1_000,
      } satisfies CubieWeakLetterRecommendation;
    })
    .sort(
      (left, right) =>
        right.weaknessScore - left.weaknessScore ||
        right.attempts - left.attempts ||
        left.letter.localeCompare(right.letter),
    );
}
