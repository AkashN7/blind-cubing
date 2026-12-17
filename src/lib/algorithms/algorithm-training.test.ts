import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyHintReview,
  createAlgorithmSession,
  deleteAlgorithmSolve,
  deleteAllAlgorithmSolves,
  getOrCreateAlgorithmSession,
  markAlgorithmAttemptFailed,
  recordAlgorithmAttempt,
  recordHintedAttempt,
} from "./algorithm-training";

const {
  algorithmsGet,
  algorithmsUpdate,
  algorithmModify,
  solvesAdd,
  solvesGet,
  solvesUpdate,
  solvesDelete,
  solvesWhereDelete,
  solvesWhereToArray,
  sessionsAdd,
  sessionsCount,
  sessionsGet,
  sessionsUpdate,
  sessionsWhereToArray,
} = vi.hoisted(() => ({
  algorithmsGet: vi.fn(),
  algorithmsUpdate: vi.fn(),
  algorithmModify: vi.fn(),
  solvesAdd: vi.fn(),
  solvesGet: vi.fn(),
  solvesUpdate: vi.fn(),
  solvesDelete: vi.fn(),
  solvesWhereDelete: vi.fn(),
  solvesWhereToArray: vi.fn(),
  sessionsAdd: vi.fn(),
  sessionsCount: vi.fn(),
  sessionsGet: vi.fn(),
  sessionsUpdate: vi.fn(),
  sessionsWhereToArray: vi.fn(),
}));

vi.mock("@/db/database", () => ({
  db: {
    algorithms: {
      get: algorithmsGet,
      update: algorithmsUpdate,
      where: () => ({ equals: () => ({ modify: algorithmModify }) }),
    },
    solves: {
      add: solvesAdd,
      get: solvesGet,
      update: solvesUpdate,
      delete: solvesDelete,
      where: () => ({
        equals: () => ({
          delete: solvesWhereDelete,
          toArray: solvesWhereToArray,
        }),
      }),
    },
    sessions: {
      add: sessionsAdd,
      get: sessionsGet,
      update: sessionsUpdate,
      where: () => ({
        equals: () => ({
          count: sessionsCount,
          toArray: sessionsWhereToArray,
        }),
      }),
    },
    transaction: (_mode: string, ...args: unknown[]) => {
      const callback = args[args.length - 1] as () => Promise<void>;
      return callback();
    },
  },
}));

const baseAlgorithm = {
  id: "3style:corner:A:AB",
  method: "3style" as const,
  pieceType: "corner" as const,
  buffer: "A",
  target: "AB",
  algorithm: "R U R' U'",
  status: "new" as const,
  easeFactor: 2.5,
  interval: 0,
  repetitions: 0,
};

describe("algorithm-training", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 0, 1));
    algorithmsGet.mockResolvedValue({ ...baseAlgorithm });
    solvesWhereToArray.mockResolvedValue([]);
    sessionsCount.mockResolvedValue(0);
    sessionsGet.mockResolvedValue(undefined);
    sessionsAdd.mockResolvedValue(undefined);
    sessionsUpdate.mockResolvedValue(undefined);
    sessionsWhereToArray.mockResolvedValue([]);
    solvesAdd.mockResolvedValue(1);
    solvesUpdate.mockResolvedValue(1);
  });

  it("records a first completed run as a new best with quality 4", async () => {
    const outcome = await recordAlgorithmAttempt(baseAlgorithm.id, "session-1", 4321);

    expect(outcome).toMatchObject({ quality: 4, isNewBest: true, solveId: 1 });
    expect(algorithmsUpdate).toHaveBeenCalledWith(
      baseAlgorithm.id,
      expect.objectContaining({
        status: "learning",
        bestTimeMs: 4321,
        lastTimeMs: 4321,
        interval: 1,
        repetitions: 1,
      }),
    );
    expect(solvesAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "session-1",
        trainerType: "algorithm",
        algorithmId: baseAlgorithm.id,
        totalTimeMs: 4321,
        penalty: "none",
        outcome: "success",
        quality: 4,
        intervalBefore: 0,
        easeBefore: 2.5,
        repetitionsBefore: 0,
        algorithmSnapshot: baseAlgorithm.algorithm,
      }),
    );
  });

  it("keeps quality 4 when a completed run beats the personal best", async () => {
    algorithmsGet.mockResolvedValue({ ...baseAlgorithm, bestTimeMs: 5000 });

    const outcome = await recordAlgorithmAttempt(baseAlgorithm.id, "session-1", 4200);

    expect(outcome).toMatchObject({ quality: 4, isNewBest: true, solveId: 1 });
    expect(algorithmsUpdate).toHaveBeenCalledWith(
      baseAlgorithm.id,
      expect.objectContaining({ bestTimeMs: 4200, lastTimeMs: 4200 }),
    );
    expect(solvesAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: "success",
        quality: 4,
      }),
    );
  });

  it("keeps an existing best and uses quality 4 for a slower run", async () => {
    algorithmsGet.mockResolvedValue({ ...baseAlgorithm, bestTimeMs: 4000, lastTimeMs: 4000 });

    const outcome = await recordAlgorithmAttempt(baseAlgorithm.id, "session-1", 5200);

    expect(outcome).toMatchObject({ quality: 4, isNewBest: false });
    expect(algorithmsUpdate).toHaveBeenCalledWith(
      baseAlgorithm.id,
      expect.objectContaining({ bestTimeMs: 4000, lastTimeMs: 5200 }),
    );
  });

  it("records a hint review, updates the schedule, and logs a revealed solve", async () => {
    algorithmsGet.mockResolvedValue({
      ...baseAlgorithm,
      bestTimeMs: 4000,
      interval: 6,
      repetitions: 3,
    });
    sessionsAdd.mockImplementation(async (session: { id: string }) => session.id);

    await applyHintReview(baseAlgorithm.id);

    const now = Date.UTC(2026, 0, 1);
    const createdSession = sessionsAdd.mock.calls[0]?.[0] as { id: string };
    expect(algorithmsUpdate).toHaveBeenCalledWith(
      baseAlgorithm.id,
      expect.objectContaining({
        status: "new",
        interval: 0,
        easeFactor: 2.3,
        repetitions: 0,
        nextReviewAt: now,
      }),
    );
    expect(algorithmsUpdate.mock.calls[0][1]).not.toHaveProperty("bestTimeMs");
    expect(solvesAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: createdSession.id,
        trainerType: "algorithm",
        algorithmId: baseAlgorithm.id,
        timestamp: now,
        totalTimeMs: 0,
        penalty: "none",
        hintUsed: true,
        outcome: "revealed",
        quality: 2,
        intervalBefore: 6,
        easeBefore: 2.5,
        repetitionsBefore: 3,
        algorithmSnapshot: baseAlgorithm.algorithm,
      }),
    );
    expect(sessionsUpdate).toHaveBeenCalledWith(createdSession.id, { lastUsedAt: now });
  });

  it("uses an explicit session id for a hint review", async () => {
    algorithmsGet.mockResolvedValue({
      ...baseAlgorithm,
      interval: 6,
      easeFactor: 2.6,
      repetitions: 3,
    });

    await applyHintReview(baseAlgorithm.id, "session-1");

    expect(sessionsWhereToArray).not.toHaveBeenCalled();
    expect(solvesAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "session-1",
        outcome: "revealed",
        quality: 2,
        intervalBefore: 6,
        easeBefore: 2.6,
        repetitionsBefore: 3,
        algorithmSnapshot: baseAlgorithm.algorithm,
      }),
    );
    expect(sessionsUpdate).toHaveBeenCalledWith("session-1", {
      lastUsedAt: Date.UTC(2026, 0, 1),
    });
  });

  it("records a hinted attempt with snapshots without touching the schedule", async () => {
    algorithmsGet.mockResolvedValue({
      ...baseAlgorithm,
      interval: 6,
      easeFactor: 2.6,
      repetitions: 3,
    });

    const solveId = await recordHintedAttempt(baseAlgorithm.id, "session-1", 2750);

    expect(solveId).toBe(1);
    expect(algorithmsUpdate).not.toHaveBeenCalled();
    expect(solvesAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "session-1",
        trainerType: "algorithm",
        algorithmId: baseAlgorithm.id,
        totalTimeMs: 2750,
        penalty: "none",
        hintUsed: true,
        outcome: "revealed",
        quality: 2,
        intervalBefore: 6,
        easeBefore: 2.6,
        repetitionsBefore: 3,
        algorithmSnapshot: baseAlgorithm.algorithm,
      }),
    );
    expect(sessionsUpdate).toHaveBeenCalledWith("session-1", { lastUsedAt: Date.UTC(2026, 0, 1) });
  });

  it("skips a hinted attempt when the algorithm no longer exists", async () => {
    algorithmsGet.mockResolvedValue(undefined);

    await expect(
      recordHintedAttempt(baseAlgorithm.id, "session-1", 2750),
    ).resolves.toBeNull();
    expect(solvesAdd).not.toHaveBeenCalled();
    expect(sessionsUpdate).not.toHaveBeenCalled();
  });

  it("marks an attempt failed, re-applies SM-2, and recomputes stored times", async () => {
    const now = Date.UTC(2026, 0, 2);
    solvesGet.mockResolvedValue({
      id: 9,
      algorithmId: baseAlgorithm.id,
      timestamp: now,
      totalTimeMs: 1234,
      penalty: "none",
      outcome: "success",
      quality: 4,
      intervalBefore: 6,
      easeBefore: 2.6,
      repetitionsBefore: 3,
    });
    algorithmsGet.mockResolvedValue({
      ...baseAlgorithm,
      interval: 12,
      easeFactor: 2.7,
      repetitions: 4,
      bestTimeMs: 1234,
      lastTimeMs: 1234,
    });
    solvesWhereToArray.mockResolvedValue([
      { id: 9, timestamp: now, totalTimeMs: 1234, penalty: "none", outcome: "success" },
      { id: 8, timestamp: now - 500, totalTimeMs: 2000, penalty: "none", outcome: "success" },
      { id: 7, timestamp: now - 1000, totalTimeMs: 1500, penalty: "none", outcome: "success" },
      { id: 6, timestamp: now - 200, totalTimeMs: 100, penalty: "none", hintUsed: true },
      { id: 5, timestamp: now - 300, totalTimeMs: 200, penalty: "none", outcome: "revealed" },
      { id: 4, timestamp: now - 400, totalTimeMs: 300, penalty: "DNF" },
    ]);

    const updated: Record<string, unknown> = {
      ...baseAlgorithm,
      interval: 12,
      easeFactor: 2.7,
      repetitions: 4,
      bestTimeMs: 1234,
      lastTimeMs: 1234,
    };
    algorithmModify.mockImplementation(
      (callback: (algorithm: Record<string, unknown>) => void) => callback(updated),
    );

    await markAlgorithmAttemptFailed(9);

    expect(solvesUpdate).toHaveBeenCalledWith(9, { outcome: "fail", quality: 2 });
    expect(algorithmModify).toHaveBeenCalledTimes(1);
    expect(updated).toMatchObject({
      status: "new",
      easeFactor: 2.4,
      interval: 0,
      repetitions: 0,
      nextReviewAt: now,
      lastReviewed: now,
      bestTimeMs: 1500,
      lastTimeMs: 2000,
    });
  });

  it("falls back to current algorithm SRS and clears times when no successful solves remain", async () => {
    const now = Date.UTC(2026, 0, 2);
    solvesGet.mockResolvedValue({
      id: 9,
      algorithmId: baseAlgorithm.id,
      timestamp: now,
      totalTimeMs: 1234,
      penalty: "none",
      outcome: "success",
    });
    algorithmsGet.mockResolvedValue({
      ...baseAlgorithm,
      interval: 12,
      easeFactor: 2.6,
      repetitions: 4,
      bestTimeMs: 1234,
      lastTimeMs: 1234,
    });
    solvesWhereToArray.mockResolvedValue([
      { id: 6, timestamp: now - 200, totalTimeMs: 100, penalty: "none", hintUsed: true },
      { id: 5, timestamp: now - 300, totalTimeMs: 200, penalty: "none", outcome: "revealed" },
      { id: 4, timestamp: now - 400, totalTimeMs: 300, penalty: "DNF" },
    ]);

    const updated: Record<string, unknown> = {
      bestTimeMs: 1234,
      lastTimeMs: 1234,
    };
    algorithmModify.mockImplementation(
      (callback: (algorithm: Record<string, unknown>) => void) => callback(updated),
    );

    await markAlgorithmAttemptFailed(9);

    expect(updated).toMatchObject({
      status: "new",
      easeFactor: 2.4,
      interval: 0,
      repetitions: 0,
      nextReviewAt: now,
      lastReviewed: now,
    });
    expect(updated).not.toHaveProperty("bestTimeMs");
    expect(updated).not.toHaveProperty("lastTimeMs");
  });

  it("creates a numbered algorithm session", async () => {
    sessionsCount.mockResolvedValue(2);

    const sessionId = await createAlgorithmSession();

    expect(sessionId).toBeTruthy();
    expect(sessionsAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        id: sessionId,
        name: "Algorithm session 3",
        trainerType: "algorithm",
      }),
    );
  });

  it("reuses the active algorithm session", async () => {
    sessionsGet.mockResolvedValue({
      id: "session-active",
      trainerType: "algorithm",
    });

    await expect(getOrCreateAlgorithmSession("session-active")).resolves.toBe(
      "session-active",
    );
    expect(sessionsAdd).not.toHaveBeenCalled();
    expect(sessionsWhereToArray).not.toHaveBeenCalled();
  });

  it("reuses the most recently used algorithm session with attempts", async () => {
    sessionsWhereToArray.mockResolvedValue([
      { id: "empty-new", trainerType: "algorithm", createdAt: 3, lastUsedAt: 3 },
      { id: "recent", trainerType: "algorithm", createdAt: 2, lastUsedAt: 2 },
      { id: "old", trainerType: "algorithm", createdAt: 1, lastUsedAt: 1 },
    ]);
    solvesWhereToArray.mockResolvedValue([
      { sessionId: "recent" },
      { sessionId: "old" },
    ]);

    await expect(getOrCreateAlgorithmSession()).resolves.toBe("recent");
    expect(sessionsAdd).not.toHaveBeenCalled();
  });

  it("creates a session when no algorithm session exists", async () => {
    sessionsWhereToArray.mockResolvedValue([]);

    const sessionId = await getOrCreateAlgorithmSession();

    expect(sessionId).toBeTruthy();
    expect(sessionsAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        id: sessionId,
        trainerType: "algorithm",
      }),
    );
  });

  it("recomputes best and last times from unhinted solves when an attempt is deleted", async () => {
    solvesGet.mockResolvedValue({
      id: 9,
      algorithmId: baseAlgorithm.id,
      totalTimeMs: 1000,
      penalty: "none",
    });
    solvesWhereToArray.mockResolvedValue([
      { timestamp: 1, totalTimeMs: 5000, penalty: "none" },
      { timestamp: 2, totalTimeMs: 700, penalty: "none", hintUsed: true },
      { timestamp: 3, totalTimeMs: 1500, penalty: "none" },
      { timestamp: 4, totalTimeMs: 900, penalty: "DNF" },
      { timestamp: 5, totalTimeMs: 400, penalty: "none", outcome: "fail" },
      { timestamp: 6, totalTimeMs: 300, penalty: "none", outcome: "revealed" },
    ]);

    const updated: Record<string, unknown> = { bestTimeMs: 1000, lastTimeMs: 1000 };
    algorithmModify.mockImplementation((callback: (algorithm: Record<string, unknown>) => void) =>
      callback(updated),
    );

    await deleteAlgorithmSolve(9);

    expect(solvesDelete).toHaveBeenCalledWith(9);
    expect(updated.bestTimeMs).toBe(1500);
    expect(updated.lastTimeMs).toBe(1500);
  });

  it("clears stored times when only hinted or failed attempts remain", async () => {
    solvesGet.mockResolvedValue({
      id: 9,
      algorithmId: baseAlgorithm.id,
      totalTimeMs: 1000,
      penalty: "none",
    });
    solvesWhereToArray.mockResolvedValue([
      { timestamp: 1, totalTimeMs: 600, penalty: "none", outcome: "fail" },
      { timestamp: 2, totalTimeMs: 700, penalty: "none", hintUsed: true },
      { timestamp: 3, totalTimeMs: 650, penalty: "none", outcome: "revealed" },
      { timestamp: 4, totalTimeMs: 900, penalty: "DNF" },
    ]);

    const updated: Record<string, unknown> = { bestTimeMs: 1000, lastTimeMs: 1000 };
    algorithmModify.mockImplementation((callback: (algorithm: Record<string, unknown>) => void) =>
      callback(updated),
    );

    await deleteAlgorithmSolve(9);

    expect(updated).not.toHaveProperty("bestTimeMs");
    expect(updated).not.toHaveProperty("lastTimeMs");
  });

  it("clears stored statistics and resets learning when all attempts are deleted", async () => {
    const updated: Record<string, unknown> = {
      ...baseAlgorithm,
      status: "reviewing",
      lastReviewed: 100,
      nextReviewAt: 200,
      interval: 30,
      easeFactor: 2.7,
      repetitions: 8,
      bestTimeMs: 1000,
      lastTimeMs: 1200,
    };
    algorithmModify.mockImplementation(
      (callback: (algorithm: Record<string, unknown>) => void) =>
        callback(updated),
    );

    await deleteAllAlgorithmSolves(baseAlgorithm.id);

    expect(solvesWhereDelete).toHaveBeenCalledTimes(1);
    expect(algorithmModify).toHaveBeenCalledTimes(1);
    expect(updated).toMatchObject({
      status: "new",
      interval: 0,
      easeFactor: 2.5,
      repetitions: 0,
    });
    expect(updated).not.toHaveProperty("lastReviewed");
    expect(updated).not.toHaveProperty("nextReviewAt");
    expect(updated).not.toHaveProperty("bestTimeMs");
    expect(updated).not.toHaveProperty("lastTimeMs");
  });
});
