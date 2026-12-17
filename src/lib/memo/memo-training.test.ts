import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MemoPair, MemoTrainingProgress } from "@/db/database";
import { recordMemoReview } from "./memo-training";

const { pairGetMock, pairUpdateMock, reviewAddMock } = vi.hoisted(() => ({
  pairGetMock: vi.fn(),
  pairUpdateMock: vi.fn(),
  reviewAddMock: vi.fn(),
}));

vi.mock("@/db/database", () => ({
  db: {
    memoPairs: {
      get: pairGetMock,
      update: pairUpdateMock,
    },
    memoReviews: {
      add: reviewAddMock,
    },
    transaction: (_mode: string, ...args: unknown[]) => {
      const callback = args[args.length - 1] as () => Promise<void>;
      return callback();
    },
  },
}));

function progress(
  overrides: Partial<MemoTrainingProgress> = {},
): MemoTrainingProgress {
  return {
    status: "new",
    interval: 0,
    easeFactor: 2.5,
    repetitions: 0,
    correctCount: 0,
    incorrectCount: 0,
    ...overrides,
  };
}

function memoPair(overrides: Partial<MemoPair> = {}): MemoPair {
  return {
    id: "AB",
    word: "Apple",
    progress: {
      "pair-to-word": progress(),
      "word-to-pair": progress(),
    },
    ...overrides,
  };
}

describe("recordMemoReview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pairGetMock.mockResolvedValue(memoPair());
  });

  it("updates the selected direction and appends a typed review event", async () => {
    const now = Date.UTC(2026, 0, 1);
    const outcome = await recordMemoReview(
      "AB",
      "pair-to-word",
      true,
      "typed",
      now,
    );

    expect(outcome.correctCount).toBe(1);
    expect(outcome.incorrectCount).toBe(0);
    expect(pairUpdateMock).toHaveBeenCalledWith("AB", {
      progress: expect.objectContaining({
        "pair-to-word": expect.objectContaining({
          correctCount: 1,
          incorrectCount: 0,
          status: "learning",
          interval: expect.any(Number),
          repetitions: 1,
          lastReviewed: now,
        }),
        "word-to-pair": progress(),
      }),
    });
    expect(reviewAddMock).toHaveBeenCalledWith({
      pairId: "AB",
      mode: "pair-to-word",
      timestamp: now,
      correct: true,
      source: "typed",
      elapsedMs: undefined,
      intervalBefore: 0,
      scheduledIntervalDays: undefined,
      easeBefore: 2.5,
      repetitionsBefore: 0,
      statusBefore: "new",
      sessionId: undefined,
      subsetId: undefined,
      orderIndex: undefined,
      answer: undefined,
      wordSnapshot: "Apple",
    });
  });

  it("snapshots pre-review SRS state and capture metadata on the event", async () => {
    const lastReviewed = Date.UTC(2026, 0, 1);
    const nextReviewAt = lastReviewed + 6 * 86_400_000;
    pairGetMock.mockResolvedValue(
      memoPair({
        progress: {
          "pair-to-word": progress({
            status: "reviewing",
            lastReviewed,
            nextReviewAt,
            interval: 6,
            easeFactor: 2.6,
            repetitions: 3,
            correctCount: 4,
            incorrectCount: 1,
          }),
          "word-to-pair": progress(),
        },
      }),
    );
    const now = Date.UTC(2026, 0, 2);

    await recordMemoReview("AB", "pair-to-word", true, "typed", now, {
      elapsedMs: 1234,
      subsetId: "subset-1",
      sessionId: "session-1",
      orderIndex: 4,
      answer: "Apple",
    });

    expect(reviewAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        pairId: "AB",
        mode: "pair-to-word",
        timestamp: now,
        correct: true,
        source: "typed",
        elapsedMs: 1234,
        intervalBefore: 6,
        scheduledIntervalDays: 6,
        easeBefore: 2.6,
        repetitionsBefore: 3,
        statusBefore: "reviewing",
        sessionId: "session-1",
        subsetId: "subset-1",
        orderIndex: 4,
        answer: "Apple",
        wordSnapshot: "Apple",
      }),
    );
  });

  it("sanitizes invalid elapsed time and omits answers on reveal events", async () => {
    const now = Date.UTC(2026, 0, 2);

    await recordMemoReview("AB", "pair-to-word", false, "reveal", now, {
      elapsedMs: -5,
      subsetId: null,
      sessionId: "session-1",
      orderIndex: 1,
      answer: "Apple",
    });

    expect(reviewAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "reveal",
        elapsedMs: undefined,
        subsetId: undefined,
        sessionId: "session-1",
        orderIndex: 1,
        answer: undefined,
        wordSnapshot: "Apple",
      }),
    );
  });

  it("resets only the selected schedule when an answer is revealed", async () => {
    pairGetMock.mockResolvedValue(
      memoPair({
        progress: {
          "pair-to-word": progress({
            status: "reviewing",
            correctCount: 4,
            incorrectCount: 2,
            interval: 12,
            repetitions: 4,
          }),
          "word-to-pair": progress({
            status: "mastered",
            correctCount: 8,
            incorrectCount: 1,
            interval: 20,
            repetitions: 6,
          }),
        },
      }),
    );
    const now = Date.UTC(2026, 0, 2);
    const outcome = await recordMemoReview(
      "AB",
      "pair-to-word",
      false,
      "reveal",
      now,
    );

    expect(outcome.correctCount).toBe(4);
    expect(outcome.incorrectCount).toBe(3);
    expect(pairUpdateMock).toHaveBeenCalledWith("AB", {
      progress: expect.objectContaining({
        "pair-to-word": expect.objectContaining({
          correctCount: 4,
          incorrectCount: 3,
          status: "new",
          interval: 0,
          repetitions: 0,
          nextReviewAt: now,
          lastReviewed: now,
        }),
        "word-to-pair": expect.objectContaining({
          status: "mastered",
          correctCount: 8,
          incorrectCount: 1,
          interval: 20,
          repetitions: 6,
        }),
      }),
    });
    expect(reviewAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "pair-to-word",
        correct: false,
        source: "reveal",
      }),
    );
  });

  it("leaves Pair → Word progress untouched when reviewing Word → Pair", async () => {
    pairGetMock.mockResolvedValue(
      memoPair({
        progress: {
          "pair-to-word": progress({
            status: "reviewing",
            correctCount: 4,
            incorrectCount: 2,
            interval: 12,
            repetitions: 4,
          }),
          "word-to-pair": progress(),
        },
      }),
    );
    const now = Date.UTC(2026, 0, 3);

    await recordMemoReview("AB", "word-to-pair", true, "typed", now);

    expect(pairUpdateMock).toHaveBeenCalledWith("AB", {
      progress: expect.objectContaining({
        "pair-to-word": expect.objectContaining({
          status: "reviewing",
          correctCount: 4,
          incorrectCount: 2,
          interval: 12,
          repetitions: 4,
        }),
        "word-to-pair": expect.objectContaining({
          status: "learning",
          correctCount: 1,
          incorrectCount: 0,
          repetitions: 1,
        }),
      }),
    });
    expect(reviewAddMock).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "word-to-pair" }),
    );
  });

  it("rejects when the pair no longer exists", async () => {
    pairGetMock.mockResolvedValue(undefined);

    await expect(
      recordMemoReview("AB", "pair-to-word", true, "typed"),
    ).rejects.toThrow("Memo pair not found.");
    expect(pairUpdateMock).not.toHaveBeenCalled();
    expect(reviewAddMock).not.toHaveBeenCalled();
  });
});
