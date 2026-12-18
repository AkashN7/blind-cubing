import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  db,
  type Algorithm,
  type CubieAttempt,
  type Goal,
  type MemoPair,
  type MemoReviewEvent,
  type ScrambleAttempt,
  type Session,
  type Solve,
  type TrainingSubset,
} from "@/db/database";
import { fetchStatsDataForWindows } from "./queries";

function solve(trainerType: Solve["trainerType"], timestamp: number): Solve {
  return {
    sessionId: "session-1",
    trainerType,
    timestamp,
    totalTimeMs: 10_000,
    penalty: "none",
  };
}

function review(id: number, timestamp: number): MemoReviewEvent {
  return {
    id,
    pairId: "AB",
    mode: "pair-to-word",
    timestamp,
    correct: true,
    source: "typed",
  };
}

function scramble(id: number, timestamp: number): ScrambleAttempt {
  return {
    id,
    timestamp,
    scramble: "R U",
    method: "3style",
    buffers: { corner: "C", edge: "C", parityEdgeSwap: "B" },
    edgesInput: "",
    cornersInput: "",
    flipsInput: "",
    twistsInput: "",
    result: {
      edges: true,
      corners: true,
      flips: true,
      twists: true,
      parity: true,
    },
    valid: true,
    errorTypes: [],
    solutionShown: false,
  };
}

function cubie(id: number, timestamp: number): CubieAttempt {
  return {
    id,
    timestamp,
    mode: "edge",
    pieceType: "edge",
    markedSticker: "A",
    correctAnswer: "AB",
    userAnswer: "AB",
    correct: true,
  };
}

const memoPair: MemoPair = {
  id: "AB",
  word: "Cat",
  progress: {
    "pair-to-word": {
      status: "new",
      interval: 0,
      easeFactor: 2.5,
      repetitions: 0,
      correctCount: 0,
      incorrectCount: 0,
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
};

const algorithm: Algorithm = {
  id: "alg-1",
  method: "3style",
  pieceType: "edge",
  buffer: "C",
  target: "AB",
  algorithm: "U R U'",
  status: "learning",
};

const session: Session = {
  id: "session-1",
  name: "Session",
  trainerType: "timer",
  createdAt: 1,
  lastUsedAt: 1,
};

const subset: TrainingSubset = {
  id: "subset-1",
  name: "Subset",
  type: "algorithm",
  items: ["alg-1"],
  createdAt: 1,
};

const goal: Goal = {
  id: "goal-1",
  title: "Goal",
  metric: "single",
  targetValue: 60_000,
  createdAt: 1,
};

describe("fetchStatsDataForWindows", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await Promise.all([
      db.sessions.add(session),
      db.subsets.add(subset),
      db.memoPairs.add(memoPair),
      db.algorithms.add(algorithm),
      db.goals.add(goal),
      db.solves.bulkAdd([
        solve("timer", 100),
        solve("timer", 800),
        solve("timer", 1_500),
        solve("timer", 2_500),
        solve("algorithm", 100),
        solve("algorithm", 800),
        solve("algorithm", 1_500),
        solve("algorithm", 2_500),
      ]),
      db.memoReviews.bulkAdd([
        review(1, 100),
        review(2, 800),
        review(3, 1_500),
        review(4, 2_500),
      ]),
      db.scrambleAttempts.bulkAdd([
        scramble(1, 100),
        scramble(2, 800),
        scramble(3, 1_500),
        scramble(4, 2_500),
      ]),
      db.cubieAttempts.bulkAdd([
        cubie(1, 100),
        cubie(2, 800),
        cubie(3, 1_500),
        cubie(4, 2_500),
      ]),
    ]);
  });

  it("loads only the minimal enclosing window plus reference tables", async () => {
    const data = await fetchStatsDataForWindows(
      { start: 1_000, end: 2_000 },
      { start: 500, end: 900 },
    );

    expect(
      data.timerSolves.map((row) => row.timestamp).sort((a, b) => a - b),
    ).toEqual([800, 1_500]);
    expect(
      data.algorithmAttempts.map((row) => row.timestamp).sort((a, b) => a - b),
    ).toEqual([800, 1_500]);
    expect(
      data.memoReviews.map((row) => row.timestamp).sort((a, b) => a - b),
    ).toEqual([800, 1_500]);
    expect(
      data.scrambleAttempts.map((row) => row.timestamp).sort((a, b) => a - b),
    ).toEqual([800, 1_500]);
    expect(
      data.cubieAttempts.map((row) => row.timestamp).sort((a, b) => a - b),
    ).toEqual([800, 1_500]);
    expect(data.sessions).toEqual([session]);
    expect(data.subsets).toEqual([subset]);
    expect(data.memoPairs).toEqual([memoPair]);
    expect(data.algorithms).toEqual([algorithm]);
    expect(data.goals).toEqual([goal]);
  });

  it("loads all rows when the primary window is all time", async () => {
    const data = await fetchStatsDataForWindows(null, {
      start: 500,
      end: 900,
    });

    expect(data.timerSolves).toHaveLength(4);
    expect(data.algorithmAttempts).toHaveLength(4);
    expect(data.memoReviews).toHaveLength(4);
    expect(data.scrambleAttempts).toHaveLength(4);
    expect(data.cubieAttempts).toHaveLength(4);
  });
});
