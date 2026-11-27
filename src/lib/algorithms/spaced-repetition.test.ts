import { describe, expect, it } from "vitest";
import {
  calculateMemoReview,
  calculateSm2Review,
  formatReviewDue,
  resetReviewState,
} from "./spaced-repetition";

describe("calculateSm2Review", () => {
  it("schedules a successful review with a longer interval", () => {
    const result = calculateSm2Review(0, 2.5, 0, 5, Date.now());

    expect(result.nextInterval).toBe(1);
    expect(result.easeFactor).toBeGreaterThan(2.5);
    expect(result.repetitions).toBe(1);
    expect(result.nextStatus).toBe("learning");
  });

  it("graduates to reviewing after three successful repetitions", () => {
    const now = Date.UTC(2026, 0, 1);
    const first = calculateSm2Review(0, 2.5, 0, 4, now);
    const second = calculateSm2Review(first.nextInterval, first.easeFactor, first.repetitions, 4, now);
    const third = calculateSm2Review(second.nextInterval, second.easeFactor, second.repetitions, 4, now);

    expect(first.nextStatus).toBe("learning");
    expect(second.nextStatus).toBe("learning");
    expect(third.nextStatus).toBe("reviewing");
  });

  it("caps long-term SM-2 review intervals at 30 days and marks the algorithm mastered", () => {
    const now = Date.UTC(2026, 0, 1);
    const result = calculateSm2Review(365, 3, 10, 5, now);

    expect(result.nextInterval).toBe(30);
    expect(result.nextReviewAt).toBe(now + 30 * 24 * 60 * 60_000);
    expect(result.nextStatus).toBe("mastered");
  });

  describe("memo review schedule", () => {
    it("uses minute-scale learning steps before graduating to day-scale reviews", () => {
      const now = Date.UTC(2026, 0, 1);
      const first = calculateMemoReview(0, 2.5, 0, 5, now);
      const second = calculateMemoReview(first.nextInterval, first.easeFactor, first.repetitions, 5, now);
      const third = calculateMemoReview(second.nextInterval, second.easeFactor, second.repetitions, 5, now);

      expect(first.nextReviewAt).toBe(now + 60_000);
      expect(first.nextInterval).toBeCloseTo(1 / 1440);
      expect(second.nextReviewAt).toBe(now + 10 * 60_000);
      expect(second.nextInterval).toBeCloseTo(10 / 1440);
      expect(third.nextReviewAt).toBe(now + 24 * 60 * 60_000);
      expect(third.nextInterval).toBe(1);
      expect(third.nextStatus).toBe("reviewing");
    });

    it("caps long-term memo review intervals at 30 days", () => {
      const now = Date.UTC(2026, 0, 1);
      const result = calculateMemoReview(20, 3, 10, 5, now);

      expect(result.nextInterval).toBe(30);
      expect(result.nextReviewAt).toBe(now + 30 * 24 * 60 * 60_000);
    });

    it("reaches mastered when at max interval and user answers correctly", () => {
      const now = Date.UTC(2026, 0, 1);
      const result = calculateMemoReview(30, 2.5, 10, 4, now);

      expect(result.nextInterval).toBe(30);
      expect(result.nextReviewAt).toBe(now + 30 * 24 * 60 * 60_000);
      expect(result.nextStatus).toBe("mastered");
    });

    it("stays reviewing when at max interval but quality is poor", () => {
      const now = Date.UTC(2026, 0, 1);
      const result = calculateMemoReview(30, 2.5, 10, 2, now);

      expect(result.nextInterval).toBe(0);
      expect(result.nextStatus).toBe("new");
    });

    it("formats short-term due times clearly", () => {
      const now = Date.UTC(2026, 0, 1);

      expect(formatReviewDue(now + 60_000, now)).toBe("due in 1 minute");
      expect(formatReviewDue(now + 10 * 60_000, now)).toBe("due in 10 minutes");
      expect(formatReviewDue(now - 1, now)).toBe("due now");
    });
  });

  it("resets the review sequence for a poor score", () => {
    const result = calculateSm2Review(6, 2.5, 3, 2, Date.now());

    expect(result.nextInterval).toBe(0);
    expect(result.repetitions).toBe(0);
    expect(result.easeFactor).toBeLessThan(2.5);
  });

  it("resets all scheduling metadata when a memo cue changes", () => {
    expect(resetReviewState()).toEqual({
      status: "new",
      lastReviewed: undefined,
      nextReviewAt: undefined,
      interval: 0,
      easeFactor: 2.5,
      repetitions: 0,
    });
  });
});
