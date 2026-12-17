import { describe, expect, it } from "vitest";
import {
  createEmptyMemoProgress,
  isMemoTrainingMode,
  memoPairSupportsMode,
  normalizeMemoPairRecord,
  normalizeMemoReviewEvent,
  resetMemoProgressForMode,
  resolveMemoProgress,
  withMemoResetAt,
} from "./memo-progress";

describe("memo progress", () => {
  it("migrates a legacy flat pair record into Pair → Word progress", () => {
    const pair = normalizeMemoPairRecord({
      id: "AB",
      word: "Apple",
      notes: "fruit",
      status: "reviewing",
      lastReviewed: 100,
      nextReviewAt: 200,
      interval: 6,
      easeFactor: 2.6,
      repetitions: 3,
      correctCount: 4,
      incorrectCount: 1,
    });

    expect(pair).toMatchObject({
      id: "AB",
      word: "Apple",
      notes: "fruit",
      progress: {
        "pair-to-word": {
          status: "reviewing",
          lastReviewed: 100,
          nextReviewAt: 200,
          interval: 6,
          easeFactor: 2.6,
          repetitions: 3,
          correctCount: 4,
          incorrectCount: 1,
        },
        "word-to-pair": createEmptyMemoProgress(),
      },
    });
    expect(pair).not.toHaveProperty("status");
  });

  it("preserves stored progress for both directions when importing", () => {
    const pairToWord = {
      status: "learning" as const,
      interval: 2,
      easeFactor: 2.5,
      repetitions: 2,
      correctCount: 5,
      incorrectCount: 2,
    };
    const wordToPair = {
      status: "mastered" as const,
      interval: 20,
      easeFactor: 2.7,
      repetitions: 6,
      correctCount: 9,
      incorrectCount: 0,
    };

    const pair = normalizeMemoPairRecord({
      id: "AB",
      word: "Apple",
      progress: {
        "pair-to-word": pairToWord,
        "word-to-pair": wordToPair,
      },
    });

    expect(resolveMemoProgress(pair, "pair-to-word")).toMatchObject(pairToWord);
    expect(resolveMemoProgress(pair, "word-to-pair")).toMatchObject(wordToPair);
  });

  it("defaults imported review events without a valid mode to Pair → Word", () => {
    expect(isMemoTrainingMode("word-to-pair")).toBe(true);
    expect(isMemoTrainingMode("other")).toBe(false);
    expect(
      normalizeMemoReviewEvent({
        id: 1,
        pairId: "AB",
        timestamp: 10,
        correct: true,
        source: "typed",
      }).mode,
    ).toBe("pair-to-word");
    expect(
      normalizeMemoReviewEvent({
        id: 2,
        pairId: "AB",
        mode: "word-to-pair",
        timestamp: 20,
        correct: false,
        source: "reveal",
      }).mode,
    ).toBe("word-to-pair");
  });

  it("resets a direction's schedule and stats without touching the other direction", () => {
    const pair = normalizeMemoPairRecord({
      id: "AB",
      word: "Apple",
      progress: {
        "pair-to-word": {
          status: "reviewing",
          lastReviewed: 100,
          nextReviewAt: 200,
          interval: 6,
          easeFactor: 2.6,
          repetitions: 3,
          correctCount: 4,
          incorrectCount: 1,
        },
        "word-to-pair": {
          status: "learning",
          lastReviewed: 50,
          nextReviewAt: 60,
          interval: 2,
          easeFactor: 2.5,
          repetitions: 2,
          correctCount: 3,
          incorrectCount: 2,
        },
      },
    });

    const progress = resetMemoProgressForMode(pair, "pair-to-word", {
      resetStats: true,
    });

    expect(progress["pair-to-word"]).toEqual({
      status: "new",
      interval: 0,
      easeFactor: 2.5,
      repetitions: 0,
      correctCount: 0,
      incorrectCount: 0,
    });
    expect(progress["word-to-pair"]).toMatchObject({
      status: "learning",
      interval: 2,
      correctCount: 3,
      incorrectCount: 2,
    });
  });

  it("preserves counts when a schedule-only reset is requested", () => {
    const pair = normalizeMemoPairRecord({
      id: "AB",
      word: "Apple",
      progress: {
        "pair-to-word": {
          status: "reviewing",
          interval: 6,
          easeFactor: 2.6,
          repetitions: 3,
          correctCount: 4,
          incorrectCount: 1,
        },
      },
    });

    const progress = resetMemoProgressForMode(pair, "pair-to-word");

    expect(progress["pair-to-word"]).toMatchObject({
      status: "new",
      interval: 0,
      correctCount: 4,
      incorrectCount: 1,
    });
  });

  it("allows Word → Pair training only when a memo word exists", () => {
    expect(memoPairSupportsMode({ word: "Apple" }, "pair-to-word")).toBe(true);
    expect(memoPairSupportsMode({ word: "" }, "pair-to-word")).toBe(true);
    expect(memoPairSupportsMode({ word: "Apple" }, "word-to-pair")).toBe(true);
    expect(memoPairSupportsMode({ word: "   " }, "word-to-pair")).toBe(false);
  });

  it("preserves valid resetAt epochs and drops invalid ones when normalizing a pair", () => {
    const pair = normalizeMemoPairRecord({
      id: "AB",
      word: "Apple",
      resetAt: {
        "pair-to-word": 123,
        "word-to-pair": "bad",
      },
    });

    expect(pair.resetAt).toEqual({ "pair-to-word": 123 });
    expect(
      normalizeMemoPairRecord({ id: "AB", word: "Apple", resetAt: "bad" })
        .resetAt,
    ).toBeUndefined();
  });

  it("merges resetAt timestamps for selected modes without mutating the pair", () => {
    const pair = normalizeMemoPairRecord({
      id: "AB",
      word: "Apple",
      resetAt: { "pair-to-word": 100, "word-to-pair": 50 },
    });

    expect(withMemoResetAt(pair, ["pair-to-word"], 200)).toEqual({
      "pair-to-word": 200,
      "word-to-pair": 50,
    });
    expect(withMemoResetAt(pair, ["pair-to-word", "word-to-pair"], 300)).toEqual({
      "pair-to-word": 300,
      "word-to-pair": 300,
    });
    expect(pair.resetAt).toEqual({
      "pair-to-word": 100,
      "word-to-pair": 50,
    });
  });

  it("preserves valid capture fields on review events and drops invalid ones", () => {
    const event = normalizeMemoReviewEvent({
      id: 7,
      pairId: "AB",
      mode: "word-to-pair",
      timestamp: 100,
      correct: true,
      source: "typed",
      elapsedMs: 1250,
      intervalBefore: 6,
      scheduledIntervalDays: 6,
      easeBefore: 2.6,
      repetitionsBefore: 3,
      statusBefore: "reviewing",
      sessionId: "session-1",
      subsetId: "subset-1",
      orderIndex: 2,
      answer: "AB",
      wordSnapshot: "Apple",
    });

    expect(event).toMatchObject({
      mode: "word-to-pair",
      elapsedMs: 1250,
      intervalBefore: 6,
      scheduledIntervalDays: 6,
      easeBefore: 2.6,
      repetitionsBefore: 3,
      statusBefore: "reviewing",
      sessionId: "session-1",
      subsetId: "subset-1",
      orderIndex: 2,
      answer: "AB",
      wordSnapshot: "Apple",
    });

    const sanitized = normalizeMemoReviewEvent({
      pairId: "AB",
      mode: "pair-to-word",
      timestamp: 100,
      correct: false,
      source: "reveal",
      elapsedMs: -1,
      intervalBefore: "nope",
      scheduledIntervalDays: Number.NaN,
      easeBefore: Number.POSITIVE_INFINITY,
      repetitionsBefore: -2,
      statusBefore: "bogus",
      sessionId: 42,
      subsetId: "subset-1",
      orderIndex: -1,
      answer: 123,
      wordSnapshot: "Apple",
    });

    expect(sanitized.elapsedMs).toBeUndefined();
    expect(sanitized.intervalBefore).toBeUndefined();
    expect(sanitized.scheduledIntervalDays).toBeUndefined();
    expect(sanitized.easeBefore).toBeUndefined();
    expect(sanitized.repetitionsBefore).toBeUndefined();
    expect(sanitized.statusBefore).toBeUndefined();
    expect(sanitized.sessionId).toBeUndefined();
    expect(sanitized.subsetId).toBe("subset-1");
    expect(sanitized.orderIndex).toBeUndefined();
    expect(sanitized.answer).toBeUndefined();
    expect(sanitized.wordSnapshot).toBe("Apple");
  });
});
