export type ReviewStatus = "new" | "learning" | "reviewing" | "mastered";

export interface ReviewSummary {
  nextStatus: ReviewStatus;
  nextInterval: number;
  easeFactor: number;
  nextReviewAt: number;
  repetitions: number;
}

export function resetReviewState() {
  return {
    status: "new" as const,
    lastReviewed: undefined,
    nextReviewAt: undefined,
    interval: 0,
    easeFactor: 2.5,
    repetitions: 0,
  };
}

const MAX_REVIEW_INTERVAL_DAYS = 30;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function calculateSm2Review(
  interval: number,
  easeFactor: number,
  repetitions: number,
  quality: number,
  now = Date.now(),
): ReviewSummary {
  const clampedEase = clamp(easeFactor, 1.3, 3.0);
  const qualityScore = clamp(quality, 0, 5);

  if (qualityScore < 3) {
    return {
      nextStatus: "new",
      nextInterval: 0,
      easeFactor: clamp(clampedEase - 0.2, 1.3, 3.0),
      nextReviewAt: now,
      repetitions: 0,
    };
  }

  const nextEase = clamp(clampedEase + (0.1 * (qualityScore - 3)), 1.3, 3.0);
  const nextRepetitions = repetitions + 1;
  const nextInterval = nextRepetitions === 1
    ? 1
    : nextRepetitions === 2
      ? 6
      : Math.min(MAX_REVIEW_INTERVAL_DAYS, Math.max(1, Math.round(interval * nextEase)));

  return {
    nextStatus: nextInterval >= MAX_REVIEW_INTERVAL_DAYS
      ? "mastered"
      : nextRepetitions >= 3
        ? "reviewing"
        : "learning",
    nextInterval,
    easeFactor: nextEase,
    nextReviewAt: now + nextInterval * 24 * 60 * 60 * 1000,
    repetitions: nextRepetitions,
  };
}

export function calculateMemoReview(
  interval: number,
  easeFactor: number,
  repetitions: number,
  quality: number,
  now = Date.now(),
): ReviewSummary {
  const clampedEase = clamp(easeFactor, 1.3, 3.0);
  const qualityScore = clamp(quality, 0, 5);

  if (qualityScore < 3) {
    return {
      nextStatus: "new",
      nextInterval: 0,
      easeFactor: clamp(clampedEase - 0.2, 1.3, 3.0),
      nextReviewAt: now,
      repetitions: 0,
    };
  }

  const nextEase = clamp(clampedEase + 0.1 * (qualityScore - 3), 1.3, 3.0);
  const nextRepetitions = repetitions + 1;
  const nextInterval =
    nextRepetitions === 1
      ? 1 / (24 * 60)
      : nextRepetitions === 2
        ? 10 / (24 * 60)
        : nextRepetitions === 3
          ? 1
          : nextRepetitions === 4
            ? 6
            : Math.min(MAX_REVIEW_INTERVAL_DAYS, Math.max(1, Math.round(interval * nextEase)));

  let nextStatus: ReviewStatus;
  if (interval >= MAX_REVIEW_INTERVAL_DAYS && qualityScore >= 3) {
    nextStatus = "mastered";
  } else if (nextRepetitions < 3) {
    nextStatus = "learning";
  } else {
    nextStatus = "reviewing";
  }

  return {
    nextStatus,
    nextInterval,
    easeFactor: nextEase,
    nextReviewAt: now + nextInterval * 24 * 60 * 60 * 1000,
    repetitions: nextRepetitions,
  };
}

export function formatReviewDue(nextReviewAt: number, now = Date.now()): string {
  const remainingMs = nextReviewAt - now;
  if (remainingMs <= 0) return "due now";
  if (remainingMs < 60_000) return "due in less than a minute";
  if (remainingMs < 60 * 60_000) {
    const minutes = Math.ceil(remainingMs / 60_000);
    return `due in ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  }
  if (remainingMs < 24 * 60 * 60_000) {
    const hours = Math.ceil(remainingMs / (60 * 60_000));
    return `due in ${hours} ${hours === 1 ? "hour" : "hours"}`;
  }
  return `due ${new Date(nextReviewAt).toLocaleDateString()}`;
}
