import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import {
  BlindCubingDB,
  normalizeLegacyTimerSolve,
  type Solve,
} from "./database";

function buildSolve(overrides: Partial<Solve> = {}): Solve {
  return {
    sessionId: "session-1",
    trainerType: "timer",
    timestamp: 1,
    totalTimeMs: 5000,
    penalty: "+2",
    ...overrides,
  };
}

const LEGACY_MEMO_PAIR_STORES = {
  memoPairs: "id, lastReviewed, nextReviewAt",
  algorithms:
    "id, method, pieceType, buffer, target, status, lastReviewed, nextReviewAt",
  solves: "++id, sessionId, trainerType, timestamp, correct, algorithmId",
  sessions: "id, trainerType, lastUsedAt",
  subsets: "id, type, createdAt",
  meta: "key",
};

describe("legacy timer solve normalization", () => {
  it("subtracts an embedded +2 penalty from the raw time", () => {
    const solve = normalizeLegacyTimerSolve(buildSolve());

    expect(solve.totalTimeMs).toBe(3000);
    expect(solve.penalty).toBe("+2");
  });

  it("leaves non-timer, no-penalty, and non-finite solves unchanged", () => {
    const algorithmSolve = buildSolve({ trainerType: "algorithm" });
    const cleanTimerSolve = buildSolve({ penalty: "none" });
    const dnfSolve = buildSolve({
      penalty: "DNF",
      totalTimeMs: Number.POSITIVE_INFINITY,
    });

    expect(normalizeLegacyTimerSolve(algorithmSolve).totalTimeMs).toBe(5000);
    expect(normalizeLegacyTimerSolve(cleanTimerSolve).totalTimeMs).toBe(5000);
    expect(normalizeLegacyTimerSolve(dnfSolve).totalTimeMs).toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  it("does not produce a negative raw time", () => {
    const solve = normalizeLegacyTimerSolve(
      buildSolve({ totalTimeMs: 1500 }),
    );

    expect(solve.totalTimeMs).toBe(0);
  });
});

describe("database migrations", () => {
  it("preserves v7 data and adds the memo review log through v9", async () => {
    const name = `blind-cubing-migration-${Date.now()}`;
    const legacy = new Dexie(name);
    legacy.version(7).stores(LEGACY_MEMO_PAIR_STORES);
    await legacy.open();
    await legacy.table("memoPairs").add({
      id: "AB",
      word: "Apple",
      status: "learning",
      correctCount: 2,
      incorrectCount: 1,
    });
    await legacy.table("solves").add({
      sessionId: "session-1",
      trainerType: "algorithm",
      algorithmId: "alg-1",
      timestamp: 10,
      totalTimeMs: 5000,
      penalty: "none",
    });
    legacy.close();

    const upgraded = new BlindCubingDB(name);
    try {
      await upgraded.open();
      expect(upgraded.tables.map((table) => table.name)).toContain(
        "memoReviews",
      );
      expect(await upgraded.memoPairs.get("AB")).toMatchObject({
        word: "Apple",
        progress: {
          "pair-to-word": {
            status: "learning",
            correctCount: 2,
            incorrectCount: 1,
          },
          "word-to-pair": {
            status: "new",
            correctCount: 0,
            incorrectCount: 0,
          },
        },
      });
      expect(
        (await upgraded.solves.where("algorithmId").equals("alg-1").toArray())
          .length,
      ).toBe(1);
      expect(await upgraded.memoReviews.count()).toBe(0);

      await upgraded.memoReviews.add({
        pairId: "AB",
        mode: "pair-to-word",
        timestamp: 20,
        correct: true,
        source: "typed",
      });
      expect(await upgraded.memoReviews.count()).toBe(1);
    } finally {
      await upgraded.delete();
    }
  });

  it("migrates v8 flat memo progress into Pair → Word and tags old reviews", async () => {
    const name = `blind-cubing-memo-migration-${Date.now()}`;
    const legacy = new Dexie(name);
    legacy.version(8).stores({
      ...LEGACY_MEMO_PAIR_STORES,
      memoReviews: "++id, pairId, timestamp",
    });
    await legacy.open();
    await legacy.table("memoPairs").add({
      id: "AB",
      word: "Apple",
      status: "reviewing",
      lastReviewed: 100,
      nextReviewAt: 200,
      interval: 6,
      easeFactor: 2.6,
      repetitions: 3,
      correctCount: 4,
      incorrectCount: 1,
    });
    await legacy.table("memoReviews").add({
      pairId: "AB",
      timestamp: 100,
      correct: true,
      source: "typed",
    });
    legacy.close();

    const upgraded = new BlindCubingDB(name);
    try {
      await upgraded.open();
      const pair = await upgraded.memoPairs.get("AB");
      expect(pair).toMatchObject({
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
            status: "new",
            interval: 0,
            easeFactor: 2.5,
            repetitions: 0,
            correctCount: 0,
            incorrectCount: 0,
          },
        },
      });
      expect(pair).not.toHaveProperty("status");
      expect(await upgraded.memoReviews.toArray()).toMatchObject([
        { pairId: "AB", mode: "pair-to-word", correct: true },
      ]);
    } finally {
      await upgraded.delete();
    }
  });
});
