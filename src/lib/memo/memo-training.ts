import { db, type MemoReviewSource } from "@/db/database";
import {
  calculateMemoReview,
  type ReviewSummary,
} from "@/lib/algorithms/spaced-repetition";

export interface MemoReviewOutcome {
  review: ReviewSummary;
  correctCount: number;
  incorrectCount: number;
}

export async function recordMemoReview(
  pairId: string,
  correct: boolean,
  source: MemoReviewSource,
  now = Date.now(),
): Promise<MemoReviewOutcome> {
  return db.transaction("rw", db.memoPairs, db.memoReviews, async () => {
    const pair = await db.memoPairs.get(pairId);
    if (!pair) {
      throw new Error("Memo pair not found.");
    }

    const review = calculateMemoReview(
      pair.interval ?? 0,
      pair.easeFactor ?? 2.5,
      pair.repetitions ?? 0,
      correct ? 5 : 2,
      now,
    );
    const correctCount = (pair.correctCount ?? 0) + (correct ? 1 : 0);
    const incorrectCount = (pair.incorrectCount ?? 0) + (correct ? 0 : 1);

    await db.memoPairs.update(pairId, {
      correctCount,
      incorrectCount,
      status: review.nextStatus,
      interval: review.nextInterval,
      easeFactor: review.easeFactor,
      repetitions: review.repetitions,
      nextReviewAt: review.nextReviewAt,
      lastReviewed: now,
    });
    await db.memoReviews.add({
      pairId,
      timestamp: now,
      correct,
      source,
    });

    return { review, correctCount, incorrectCount };
  });
}
