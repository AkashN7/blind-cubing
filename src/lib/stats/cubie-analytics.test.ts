import { describe, expect, it } from "vitest";
import type { CubieAttempt } from "@/db/database";
import { SPEFFZ_LETTERS } from "@/lib/cube/speffz";
import {
  recommendWeakCubieLetters,
  summarizeCubieAttempts,
} from "./cubie-analytics";

const now = new Date(2026, 9, 26, 12, 0).getTime();

function attempt(
  overrides: Partial<CubieAttempt> = {},
): CubieAttempt {
  return {
    timestamp: now,
    mode: "both",
    pieceType: "edge",
    markedSticker: "A",
    correctAnswer: "A",
    userAnswer: "A",
    correct: true,
    elapsedMs: 1000,
    ...overrides,
  };
}

describe("summarizeCubieAttempts", () => {
  it("returns empty 24-letter stats and matrix defaults", () => {
    const summary = summarizeCubieAttempts([]);

    expect(summary.total).toBe(0);
    expect(summary.correctCount).toBe(0);
    expect(summary.accuracy).toBeNull();
    expect(summary.edge).toEqual({
      attempts: 0,
      correct: 0,
      accuracy: null,
      medianElapsedMs: null,
      p90ElapsedMs: null,
    });
    expect(summary.corner).toEqual(summary.edge);
    expect(summary.capturedLatencyCount).toBe(0);
    expect(summary.medianElapsedMs).toBeNull();
    expect(summary.p90ElapsedMs).toBeNull();
    expect(summary.letterStats).toHaveLength(24);
    expect(summary.letterStats.map((stats) => stats.letter)).toEqual([
      ...SPEFFZ_LETTERS,
    ]);
    expect(
      summary.letterStats.every(
        (stats) =>
          stats.attempts === 0 &&
          stats.accuracy === null &&
          stats.medianElapsedMs === null,
      ),
    ).toBe(true);
    expect(summary.confusionMatrix.letters).toEqual([...SPEFFZ_LETTERS]);
    expect(summary.confusionMatrix.cells).toHaveLength(24);
    expect(
      summary.confusionMatrix.cells.every((row) => row.length === 24),
    ).toBe(true);
    expect(summary.confusionMatrix.total).toBe(0);
    expect(summary.confusionMatrix.cells[0][0]).toEqual({
      userAnswer: "A",
      correctAnswer: "A",
      count: 0,
      rate: null,
    });
  });

  it("summarizes accuracy, edge/corner latency, per-letter stats, and confusion counts", () => {
    const attempts = [
      attempt({
        pieceType: "edge",
        correctAnswer: "A",
        userAnswer: "A",
        correct: true,
        elapsedMs: 1000,
      }),
      attempt({
        pieceType: "edge",
        correctAnswer: "A",
        userAnswer: "A",
        correct: true,
        elapsedMs: 3000,
      }),
      attempt({
        pieceType: "edge",
        correctAnswer: "A",
        userAnswer: "B",
        correct: false,
        elapsedMs: 5000,
      }),
      attempt({
        pieceType: "edge",
        correctAnswer: "B",
        userAnswer: "A",
        correct: false,
        elapsedMs: undefined,
      }),
      attempt({
        pieceType: "corner",
        correctAnswer: "C",
        userAnswer: "C",
        correct: true,
        elapsedMs: 2000,
      }),
      attempt({
        pieceType: "corner",
        correctAnswer: "C",
        userAnswer: "D",
        correct: false,
        elapsedMs: 4000,
      }),
    ];

    const summary = summarizeCubieAttempts(attempts);

    expect(summary.total).toBe(6);
    expect(summary.correctCount).toBe(3);
    expect(summary.accuracy).toBe(0.5);
    expect(summary.edge).toEqual({
      attempts: 4,
      correct: 2,
      accuracy: 0.5,
      medianElapsedMs: 3000,
      p90ElapsedMs: null,
    });
    expect(summary.corner).toEqual({
      attempts: 2,
      correct: 1,
      accuracy: 0.5,
      medianElapsedMs: 3000,
      p90ElapsedMs: null,
    });
    expect(summary.capturedLatencyCount).toBe(5);
    expect(summary.medianElapsedMs).toBe(3000);
    expect(summary.p90ElapsedMs).toBeNull();

    const byLetter = new Map(
      summary.letterStats.map((stats) => [stats.letter, stats]),
    );
    expect(byLetter.get("A")).toEqual({
      letter: "A",
      attempts: 3,
      correct: 2,
      accuracy: 2 / 3,
      medianElapsedMs: 3000,
      p90ElapsedMs: null,
    });
    expect(byLetter.get("B")).toEqual({
      letter: "B",
      attempts: 1,
      correct: 0,
      accuracy: 0,
      medianElapsedMs: null,
      p90ElapsedMs: null,
    });
    expect(byLetter.get("C")).toEqual({
      letter: "C",
      attempts: 2,
      correct: 1,
      accuracy: 0.5,
      medianElapsedMs: 3000,
      p90ElapsedMs: null,
    });
    expect(byLetter.get("D")).toMatchObject({
      attempts: 0,
      accuracy: null,
      medianElapsedMs: null,
    });

    const matrix = summary.confusionMatrix;
    expect(matrix.total).toBe(6);
    expect(matrix.cells[0][0]).toEqual({
      userAnswer: "A",
      correctAnswer: "A",
      count: 2,
      rate: 2 / 3,
    });
    expect(matrix.cells[1][0]).toEqual({
      userAnswer: "B",
      correctAnswer: "A",
      count: 1,
      rate: 1 / 3,
    });
    expect(matrix.cells[0][1]).toEqual({
      userAnswer: "A",
      correctAnswer: "B",
      count: 1,
      rate: 1,
    });
    expect(matrix.cells[2][2]).toEqual({
      userAnswer: "C",
      correctAnswer: "C",
      count: 1,
      rate: 0.5,
    });
    expect(matrix.cells[3][2]).toEqual({
      userAnswer: "D",
      correctAnswer: "C",
      count: 1,
      rate: 0.5,
    });
    expect(matrix.cells[0][2]).toEqual({
      userAnswer: "A",
      correctAnswer: "C",
      count: 0,
      rate: 0,
    });
    expect(matrix.cells[23][23]).toEqual({
      userAnswer: "X",
      correctAnswer: "X",
      count: 0,
      rate: null,
    });
  });

  it("normalizes valid letter casing and ignores unparseable letters in matrix cells", () => {
    const attempts = [
      attempt({
        correctAnswer: " a ",
        userAnswer: "b",
        correct: false,
        elapsedMs: 2000,
      }),
      attempt({
        correctAnswer: "Z",
        userAnswer: "A",
        correct: false,
      }),
    ];

    const summary = summarizeCubieAttempts(attempts);

    expect(summary.total).toBe(2);
    expect(summary.confusionMatrix.total).toBe(1);
    expect(summary.confusionMatrix.cells[1][0]).toMatchObject({
      userAnswer: "B",
      correctAnswer: "A",
      count: 1,
      rate: 1,
    });
    expect(summary.letterStats[0]).toMatchObject({
      letter: "A",
      attempts: 1,
      medianElapsedMs: 2000,
    });
  });

  it("reports p90 latency once at least 20 attempts are captured", () => {
    const attempts = Array.from({ length: 20 }, (_, index) =>
      attempt({
        pieceType: "edge",
        correctAnswer: "A",
        userAnswer: "A",
        correct: true,
        elapsedMs: (index + 1) * 1000,
      }),
    );

    const summary = summarizeCubieAttempts(attempts);

    expect(summary.capturedLatencyCount).toBe(20);
    expect(summary.medianElapsedMs).toBe(10_500);
    expect(summary.p90ElapsedMs).toBeCloseTo(18_100, 6);
    expect(summary.edge.p90ElapsedMs).toBeCloseTo(18_100, 6);
    expect(summary.corner.p90ElapsedMs).toBeNull();
  });

  it("recommends weak letters after applying the minimum attempt threshold", () => {
    const attempts: CubieAttempt[] = [];
    const add = (
      count: number,
      overrides: Partial<CubieAttempt>,
    ): void => {
      for (let index = 0; index < count; index += 1) {
        attempts.push(attempt(overrides));
      }
    };

    // A: 1/4 correct, 1s latency -> (1 - 0.25) * 100 + 1 = 76.
    add(1, { correctAnswer: "A", userAnswer: "A", correct: true, elapsedMs: 1000 });
    add(3, { correctAnswer: "A", userAnswer: "B", correct: false, elapsedMs: 1000 });
    // B: 0/3 correct, 10s latency -> 100 + 10 = 110.
    add(3, { correctAnswer: "B", userAnswer: "C", correct: false, elapsedMs: 10_000 });
    // C: 3/3 correct, 0ms latency -> 0.
    add(3, { correctAnswer: "C", userAnswer: "C", correct: true, elapsedMs: 0 });
    // D: 0/2 correct, no latency -> excluded by default minAttempts = 3.
    add(2, { correctAnswer: "D", userAnswer: "A", correct: false, elapsedMs: undefined });
    // E: 1/3 correct, no latency -> (1 - 1/3) * 100 ≈ 66.67.
    add(1, { correctAnswer: "E", userAnswer: "E", correct: true, elapsedMs: undefined });
    add(2, { correctAnswer: "E", userAnswer: "A", correct: false, elapsedMs: undefined });

    const summary = summarizeCubieAttempts(attempts);

    const defaultRecommendations = recommendWeakCubieLetters(
      summary.letterStats,
    );
    expect(defaultRecommendations.map((row) => row.letter)).toEqual([
      "B",
      "A",
      "E",
      "C",
    ]);
    expect(defaultRecommendations[0]).toMatchObject({
      letter: "B",
      attempts: 3,
      accuracy: 0,
      medianElapsedMs: 10_000,
      weaknessScore: 110,
    });
    expect(defaultRecommendations[1]).toMatchObject({
      letter: "A",
      attempts: 4,
      accuracy: 0.25,
      medianElapsedMs: 1000,
      weaknessScore: 76,
    });
    expect(defaultRecommendations[2].weaknessScore).toBeCloseTo(
      2 / 3 * 100,
      6,
    );
    expect(defaultRecommendations[3]).toMatchObject({
      letter: "C",
      attempts: 3,
      accuracy: 1,
      weaknessScore: 0,
    });

    const relaxedRecommendations = recommendWeakCubieLetters(
      summary.letterStats,
      2,
    );
    expect(relaxedRecommendations.map((row) => row.letter)).toEqual([
      "B",
      "D",
      "A",
      "E",
      "C",
    ]);
    expect(relaxedRecommendations[1]).toMatchObject({
      letter: "D",
      attempts: 2,
      accuracy: 0,
      medianElapsedMs: null,
      weaknessScore: 100,
    });

    expect(recommendWeakCubieLetters([])).toEqual([]);
  });
});
