import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MemoPair } from "@/db/database";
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

const pair: MemoPair = {
  id: "AB",
  word: "Apple",
  status: "new",
  correctCount: 0,
  incorrectCount: 0,
  interval: 0,
  easeFactor: 2.5,
  repetitions: 0,
};

describe("recordMemoReview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pairGetMock.mockResolvedValue({ ...pair });
  });

  it("updates the pair schedule and appends a typed review event", async () => {
    const now = Date.UTC(2026, 0, 1);
    const outcome = await recordMemoReview("AB", true, "typed", now);

    expect(outcome.correctCount).toBe(1);
    expect(outcome.incorrectCount).toBe(0);
    expect(pairUpdateMock).toHaveBeenCalledWith(
      "AB",
      expect.objectContaining({
        correctCount: 1,
        incorrectCount: 0,
        status: "learning",
        interval: expect.any(Number),
        repetitions: 1,
        lastReviewed: now,
      }),
    );
    expect(reviewAddMock).toHaveBeenCalledWith({
      pairId: "AB",
      timestamp: now,
      correct: true,
      source: "typed",
    });
  });

  it("resets the schedule when an answer is revealed", async () => {
    pairGetMock.mockResolvedValue({
      ...pair,
      status: "reviewing",
      correctCount: 4,
      incorrectCount: 2,
      interval: 12,
      repetitions: 4,
    });
    const now = Date.UTC(2026, 0, 2);
    const outcome = await recordMemoReview("AB", false, "reveal", now);

    expect(outcome.correctCount).toBe(4);
    expect(outcome.incorrectCount).toBe(3);
    expect(pairUpdateMock).toHaveBeenCalledWith(
      "AB",
      expect.objectContaining({
        correctCount: 4,
        incorrectCount: 3,
        status: "new",
        interval: 0,
        repetitions: 0,
        nextReviewAt: now,
        lastReviewed: now,
      }),
    );
    expect(reviewAddMock).toHaveBeenCalledWith(
      expect.objectContaining({ correct: false, source: "reveal" }),
    );
  });

  it("rejects when the pair no longer exists", async () => {
    pairGetMock.mockResolvedValue(undefined);

    await expect(recordMemoReview("AB", true, "typed")).rejects.toThrow(
      "Memo pair not found.",
    );
    expect(pairUpdateMock).not.toHaveBeenCalled();
    expect(reviewAddMock).not.toHaveBeenCalled();
  });
});
