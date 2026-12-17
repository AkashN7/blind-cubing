import { db, type MemoReviewSource, type MemoTrainingMode } from "@/db/database";
import {
  calculateMemoReview,
  type ReviewSummary,
} from "@/lib/algorithms/spaced-repetition";
import {
  resolveMemoProgress,
  withMemoProgress,
} from "@/lib/memo/memo-progress";

export interface MemoReviewOutcome {
  review: ReviewSummary;
  correctCount: number;
  incorrectCount: number;
}

export async function recordMemoReview(
  pairId: string,
  mode: MemoTrainingMode,
  correct: boolean,
  source: MemoReviewSource,
  now = Date.now(),
  meta?: {
    elapsedMs?: number;
    subsetId?: string | null;
    sessionId?: string;
    orderIndex?: number;
    answer?: string;
  },
): Promise<MemoReviewOutcome> {
  return db.transaction("rw", db.memoPairs, db.memoReviews, async () => {
    const pair = await db.memoPairs.get(pairId);
    if (!pair) {
      throw new Error("Memo pair not found.");
    }

    const progress = resolveMemoProgress(pair, mode);
    const scheduledIntervalDays =
      progress.lastReviewed !== undefined && progress.nextReviewAt !== undefined
        ? (progress.nextReviewAt - progress.lastReviewed) / 86_400_000
        : undefined;
    const elapsedMs =
      meta?.elapsedMs !== undefined &&
      Number.isFinite(meta.elapsedMs) &&
      meta.elapsedMs >= 0
        ? meta.elapsedMs
        : undefined;
    const answer =
      source === "typed" && typeof meta?.answer === "string"
        ? meta.answer
        : undefined;
    const review = calculateMemoReview(
      progress.interval,
      progress.easeFactor,
      progress.repetitions,
      correct ? 5 : 2,
      now,
    );
    const correctCount = progress.correctCount + (correct ? 1 : 0);
    const incorrectCount = progress.incorrectCount + (correct ? 0 : 1);
    const nextProgress = {
      ...progress,
      status: review.nextStatus,
      interval: review.nextInterval,
      easeFactor: review.easeFactor,
      repetitions: review.repetitions,
      nextReviewAt: review.nextReviewAt,
      lastReviewed: now,
      correctCount,
      incorrectCount,
    };

    await db.memoPairs.update(pairId, {
      progress: withMemoProgress(pair, mode, nextProgress),
    });
    await db.memoReviews.add({
      pairId,
      mode,
      timestamp: now,
      correct,
      source,
      elapsedMs,
      intervalBefore: progress.interval,
      scheduledIntervalDays,
      easeBefore: progress.easeFactor,
      repetitionsBefore: progress.repetitions,
      statusBefore: progress.status,
      sessionId: meta?.sessionId,
      subsetId: meta?.subsetId ?? undefined,
      orderIndex: meta?.orderIndex,
      answer,
      wordSnapshot: pair.word,
    });

    return { review, correctCount, incorrectCount };
  });
}
