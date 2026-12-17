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
  solveId: number;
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
  const quality = 4;
  const intervalBefore = algorithm.interval ?? 0;
  const easeBefore = algorithm.easeFactor ?? 2.5;
  const repetitionsBefore = algorithm.repetitions ?? 0;

  const review = calculateSm2Review(
    intervalBefore,
    easeBefore,
    repetitionsBefore,
    quality,
    now,
  );

  const solveId = await db.transaction("rw", db.algorithms, db.solves, db.sessions, async () => {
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
    const id = (await db.solves.add({
      sessionId,
      trainerType: "algorithm",
      algorithmId,
      timestamp: now,
      totalTimeMs,
      penalty: "none",
      outcome: "success",
      quality,
      intervalBefore,
      easeBefore,
      repetitionsBefore,
      algorithmSnapshot: algorithm.algorithm,
    })) as number;
    await db.sessions.update(sessionId, { lastUsedAt: now });
    return id;
  });

  return { quality, isNewBest, review, solveId };
}

export async function applyHintReview(
  algorithmId: string,
  sessionId?: string,
): Promise<void> {
  const algorithm = await db.algorithms.get(algorithmId);
  if (!algorithm) return;

  const resolvedSessionId =
    sessionId ?? (await getOrCreateAlgorithmSession());
  const now = Date.now();
  const intervalBefore = algorithm.interval ?? 0;
  const easeBefore = algorithm.easeFactor ?? 2.5;
  const repetitionsBefore = algorithm.repetitions ?? 0;
  const review = calculateSm2Review(
    intervalBefore,
    easeBefore,
    repetitionsBefore,
    2,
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
    });
    await db.solves.add({
      sessionId: resolvedSessionId,
      trainerType: "algorithm",
      algorithmId,
      timestamp: now,
      totalTimeMs: 0,
      penalty: "none",
      hintUsed: true,
      outcome: "revealed",
      quality: 2,
      intervalBefore,
      easeBefore,
      repetitionsBefore,
      algorithmSnapshot: algorithm.algorithm,
    });
    await db.sessions.update(resolvedSessionId, { lastUsedAt: now });
  });
}

export async function recordHintedAttempt(
  algorithmId: string,
  sessionId: string,
  totalTimeMs: number,
): Promise<number | null> {
  const algorithm = await db.algorithms.get(algorithmId);
  if (!algorithm) return null;

  const now = Date.now();
  const intervalBefore = algorithm.interval ?? 0;
  const easeBefore = algorithm.easeFactor ?? 2.5;
  const repetitionsBefore = algorithm.repetitions ?? 0;

  return db.transaction("rw", db.solves, db.sessions, async () => {
    const solveId = (await db.solves.add({
      sessionId,
      trainerType: "algorithm",
      algorithmId,
      timestamp: now,
      totalTimeMs,
      penalty: "none",
      hintUsed: true,
      outcome: "revealed",
      quality: 2,
      intervalBefore,
      easeBefore,
      repetitionsBefore,
      algorithmSnapshot: algorithm.algorithm,
    })) as number;
    await db.sessions.update(sessionId, { lastUsedAt: now });
    return solveId;
  });
}

export async function markAlgorithmAttemptFailed(
  solveId: number,
): Promise<void> {
  const solve = await db.solves.get(solveId);
  if (!solve) return;
  const algorithmId = solve.algorithmId;
  if (!algorithmId) return;
  const algorithm = await db.algorithms.get(algorithmId);
  if (!algorithm) return;

  const review = calculateSm2Review(
    solve.intervalBefore ?? algorithm.interval ?? 0,
    solve.easeBefore ?? algorithm.easeFactor ?? 2.5,
    solve.repetitionsBefore ?? algorithm.repetitions ?? 0,
    2,
    solve.timestamp,
  );

  await db.transaction("rw", db.solves, db.algorithms, async () => {
    await db.solves.update(solveId, { outcome: "fail", quality: 2 });

    const remaining = await db.solves
      .where("algorithmId")
      .equals(algorithmId)
      .toArray();
    const successful = remaining.filter(
      (entry) =>
        entry.id !== solveId &&
        entry.penalty !== "DNF" &&
        !entry.hintUsed &&
        entry.outcome !== "fail" &&
        entry.outcome !== "revealed",
    );
    const successfulTimes = successful
      .filter(
        (entry) =>
          Number.isFinite(entry.totalTimeMs) && entry.totalTimeMs > 0,
      )
      .map((entry) => entry.totalTimeMs)
      .sort((left, right) => left - right);
    const lastSuccessful = successful
      .slice()
      .sort((left, right) => right.timestamp - left.timestamp)[0];

    await db.algorithms
      .where("id")
      .equals(algorithmId)
      .modify((entry) => {
        entry.status = review.nextStatus;
        entry.easeFactor = review.easeFactor;
        entry.interval = review.nextInterval;
        entry.repetitions = review.repetitions;
        entry.nextReviewAt = review.nextReviewAt;
        entry.lastReviewed = solve.timestamp;
        if (successfulTimes.length > 0) {
          entry.bestTimeMs = successfulTimes[0];
        } else {
          delete entry.bestTimeMs;
        }
        if (lastSuccessful) {
          entry.lastTimeMs = lastSuccessful.totalTimeMs;
        } else {
          delete entry.lastTimeMs;
        }
      });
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
        entry.outcome !== "fail" &&
        entry.outcome !== "revealed" &&
        Number.isFinite(entry.totalTimeMs) &&
        entry.totalTimeMs > 0,
    )
    .map((entry) => entry.totalTimeMs)
    .sort((left, right) => left - right);
  const lastSuccessful = remaining
    .filter(
      (entry) =>
        entry.penalty !== "DNF" &&
        !entry.hintUsed &&
        entry.outcome !== "fail" &&
        entry.outcome !== "revealed",
    )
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
