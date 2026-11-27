import { db } from "@/db/database";
import {
  calculateSm2Review,
  resetReviewState,
  type ReviewSummary,
} from "@/lib/algorithms/spaced-repetition";

export interface AlgorithmAttemptOutcome {
  quality: number;
  isNewBest: boolean;
  review: ReviewSummary;
}

export async function createAlgorithmSession(): Promise<string> {
  const count = await db.sessions.where("trainerType").equals("algorithm").count();
  const id = crypto.randomUUID();
  const now = Date.now();
  await db.sessions.add({
    id,
    name: `Algorithm session ${count + 1}`,
    trainerType: "algorithm",
    createdAt: now,
    lastUsedAt: now,
  });
  return id;
}

export async function getOrCreateAlgorithmSession(
  preferredSessionId?: string | null,
): Promise<string> {
  if (preferredSessionId) {
    const preferred = await db.sessions.get(preferredSessionId);
    if (preferred?.trainerType === "algorithm") {
      return preferred.id;
    }
  }

  const sessions = await db.sessions
    .where("trainerType")
    .equals("algorithm")
    .toArray();
  if (sessions.length === 0) {
    return createAlgorithmSession();
  }

  const solves = await db.solves
    .where("trainerType")
    .equals("algorithm")
    .toArray();
  const sessionsWithAttempts = new Set(solves.map((solve) => solve.sessionId));
  const populatedSessions = sessions.filter((session) =>
    sessionsWithAttempts.has(session.id),
  );
  const candidates = populatedSessions.length > 0 ? populatedSessions : sessions;

  candidates.sort(
    (left, right) =>
      (right.lastUsedAt ?? right.createdAt) - (left.lastUsedAt ?? left.createdAt) ||
      right.createdAt - left.createdAt,
  );

  return candidates[0].id;
}

export async function recordAlgorithmAttempt(
  algorithmId: string,
  sessionId: string,
  totalTimeMs: number,
): Promise<AlgorithmAttemptOutcome | null> {
  const algorithm = await db.algorithms.get(algorithmId);
  if (!algorithm) return null;

  const now = Date.now();
  const isNewBest = algorithm.bestTimeMs === undefined || totalTimeMs < algorithm.bestTimeMs;
  const quality = isNewBest ? 5 : 4;

  const review = calculateSm2Review(
    algorithm.interval ?? 0,
    algorithm.easeFactor ?? 2.5,
    algorithm.repetitions ?? 0,
    quality,
    now,
  );

  await db.transaction("rw", db.algorithms, db.solves, db.sessions, async () => {
    await db.algorithms.update(algorithmId, {
      status: review.nextStatus,
      easeFactor: review.easeFactor,
      interval: review.nextInterval,
      repetitions: review.repetitions,
      nextReviewAt: review.nextReviewAt,
      lastReviewed: now,
      bestTimeMs: Math.min(algorithm.bestTimeMs ?? totalTimeMs, totalTimeMs),
      lastTimeMs: totalTimeMs,
    });
    await db.solves.add({
      sessionId,
      trainerType: "algorithm",
      algorithmId,
      timestamp: now,
      totalTimeMs,
      penalty: "none",
    });
    await db.sessions.update(sessionId, { lastUsedAt: now });
  });

  return { quality, isNewBest, review };
}

export async function applyHintReview(algorithmId: string): Promise<void> {
  const algorithm = await db.algorithms.get(algorithmId);
  if (!algorithm) return;

  const now = Date.now();
  const review = calculateSm2Review(
    algorithm.interval ?? 0,
    algorithm.easeFactor ?? 2.5,
    algorithm.repetitions ?? 0,
    2,
    now,
  );

  await db.algorithms.update(algorithmId, {
    status: review.nextStatus,
    easeFactor: review.easeFactor,
    interval: review.nextInterval,
    repetitions: review.repetitions,
    nextReviewAt: review.nextReviewAt,
    lastReviewed: now,
  });
}

export async function recordHintedAttempt(
  algorithmId: string,
  sessionId: string,
  totalTimeMs: number,
): Promise<void> {
  const now = Date.now();
  await db.transaction("rw", db.solves, db.sessions, async () => {
    await db.solves.add({
      sessionId,
      trainerType: "algorithm",
      algorithmId,
      timestamp: now,
      totalTimeMs,
      penalty: "none",
      hintUsed: true,
    });
    await db.sessions.update(sessionId, { lastUsedAt: now });
  });
}

export async function deleteAlgorithmSolve(solveId: number): Promise<void> {
  const solve = await db.solves.get(solveId);
  if (!solve) return;

  await db.solves.delete(solveId);
  if (!solve.algorithmId) return;

  const remaining = await db.solves.where("algorithmId").equals(solve.algorithmId).toArray();
  const successfulTimes = remaining
    .filter(
      (entry) =>
        entry.penalty !== "DNF" &&
        !entry.hintUsed &&
        Number.isFinite(entry.totalTimeMs) &&
        entry.totalTimeMs > 0,
    )
    .map((entry) => entry.totalTimeMs)
    .sort((left, right) => left - right);
  const lastSuccessful = remaining
    .filter((entry) => entry.penalty !== "DNF" && !entry.hintUsed)
    .sort((left, right) => right.timestamp - left.timestamp)[0];

  await db.algorithms.where("id").equals(solve.algorithmId).modify((algorithm) => {
    if (successfulTimes.length > 0) {
      algorithm.bestTimeMs = successfulTimes[0];
    } else {
      delete algorithm.bestTimeMs;
    }
    if (lastSuccessful) {
      algorithm.lastTimeMs = lastSuccessful.totalTimeMs;
    } else {
      delete algorithm.lastTimeMs;
    }
  });
}

export async function deleteAllAlgorithmSolves(
  algorithmId: string,
): Promise<void> {
  await db.transaction("rw", db.solves, db.algorithms, async () => {
    await db.solves.where("algorithmId").equals(algorithmId).delete();
    await db.algorithms
      .where("id")
      .equals(algorithmId)
      .modify((algorithm) => {
        Object.assign(algorithm, resetReviewState());
        delete algorithm.lastReviewed;
        delete algorithm.nextReviewAt;
        delete algorithm.bestTimeMs;
        delete algorithm.lastTimeMs;
      });
  });
}
