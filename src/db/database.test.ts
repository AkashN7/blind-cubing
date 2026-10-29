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
  it("preserves v7 data and adds the memo review log in v8", async () => {
    const name = `blind-cubing-migration-${Date.now()}`;
    const legacy = new Dexie(name);
    legacy.version(7).stores({
      memoPairs: "id, lastReviewed, nextReviewAt",
      algorithms:
        "id, method, pieceType, buffer, target, status, lastReviewed, nextReviewAt",
      solves: "++id, sessionId, trainerType, timestamp, correct, algorithmId",
      sessions: "id, trainerType, lastUsedAt",
      subsets: "id, type, createdAt",
      meta: "key",
    });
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
        correctCount: 2,
      });
      expect(
        (await upgraded.solves.where("algorithmId").equals("alg-1").toArray())
          .length,
      ).toBe(1);
      expect(await upgraded.memoReviews.count()).toBe(0);

      await upgraded.memoReviews.add({
        pairId: "AB",
        timestamp: 20,
        correct: true,
        source: "typed",
      });
      expect(await upgraded.memoReviews.count()).toBe(1);
    } finally {
      await upgraded.delete();
    }
  });
});
