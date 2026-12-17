import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
import { resetAllUserData } from "@/db/seed-data";
import { useSettingsStore } from "@/stores/settings-store";
import { exportLocalBackup, importLocalBackup } from "./backup";

const memoPair: MemoPair = {
  id: "AB",
  word: "Apple",
  image: "apple.png",
  notes: "fruit",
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
      status: "learning",
      lastReviewed: 110,
      nextReviewAt: 160,
      interval: 0.02,
      easeFactor: 2.4,
      repetitions: 1,
      correctCount: 1,
      incorrectCount: 0,
    },
  },
  resetAt: { "pair-to-word": 90 },
};

const algorithm: Algorithm = {
  id: "3style:corner:C:AB",
  method: "3style",
  pieceType: "corner",
  buffer: "C",
  target: "AB",
  algorithm: "R U R' U'",
  setupMoves: "R",
  notes: "algorithm note",
  status: "reviewing",
  lastReviewed: 120,
  nextReviewAt: 500,
  interval: 3,
  easeFactor: 2.3,
  repetitions: 2,
  bestTimeMs: 1200,
  lastTimeMs: 1500,
  verificationStatus: "valid",
  verificationMessage: "Verified.",
  verifiedAlgorithm: "R U R' U'",
};

const session: Session = {
  id: "session-1",
  name: "Practice",
  trainerType: "timer",
  method: "3style",
  createdAt: 1,
  lastUsedAt: 200,
};

const subset: TrainingSubset = {
  id: "subset-1",
  name: "Edges",
  type: "algorithm",
  items: ["3style:corner:C:AB"],
  createdAt: 2,
};

const timerSolve: Solve = {
  sessionId: "session-1",
  trainerType: "timer",
  timestamp: 10,
  totalTimeMs: 5000,
  memoTimeMs: 1700,
  execTimeMs: 3300,
  timerMode: "multi",
  scramble: "R U R'",
  penalty: "+2",
  notes: "timer note",
};

const algorithmSolve: Solve = {
  sessionId: "session-1",
  trainerType: "algorithm",
  algorithmId: "3style:corner:C:AB",
  timestamp: 20,
  totalTimeMs: 2000,
  penalty: "none",
  hintUsed: true,
  userMemo: "cw twist C",
  correct: false,
  notes: "algorithm note",
  outcome: "fail",
  quality: 2,
  intervalBefore: 1,
  easeBefore: 2.3,
  repetitionsBefore: 2,
  algorithmSnapshot: "R U R' U'",
};

const dnfSolve: Solve = {
  sessionId: "session-1",
  trainerType: "timer",
  timestamp: 30,
  totalTimeMs: Number.POSITIVE_INFINITY,
  penalty: "DNF",
};

const review: MemoReviewEvent = {
  id: 1,
  pairId: "AB",
  mode: "word-to-pair",
  timestamp: 130,
  correct: true,
  source: "typed",
  elapsedMs: 950,
  intervalBefore: 0.02,
  scheduledIntervalDays: 0.5,
  easeBefore: 2.4,
  repetitionsBefore: 1,
  statusBefore: "learning",
  sessionId: "session-1",
  subsetId: "subset-1",
  orderIndex: 2,
  answer: "AB",
  wordSnapshot: "Apple",
};

const scrambleAttempt: ScrambleAttempt = {
  id: 1,
  timestamp: 140,
  scramble: "R U R'",
  method: "3style",
  buffers: { corner: "C", edge: "C", parityEdgeSwap: "B" },
  edgesInput: "AB CD",
  cornersInput: "EF GH",
  flipsInput: "A",
  twistsInput: "B cw",
  result: {
    edges: true,
    corners: false,
    flips: true,
    twists: false,
    parity: false,
  },
  valid: false,
  errorTypes: ["wrong_target", "missed_flip"],
  elapsedMs: 12500,
  solutionShown: true,
};

const cubieAttempt: CubieAttempt = {
  id: 1,
  timestamp: 150,
  mode: "both",
  pieceType: "edge",
  markedSticker: "A",
  correctAnswer: "B",
  userAnswer: "C",
  correct: false,
  elapsedMs: 1500,
};

const goal: Goal = {
  id: "goal-1",
  title: "Sub 60 single",
  metric: "single",
  targetValue: 60000,
  targetDate: 1_800_000_000_000,
  createdAt: 160,
  archivedAt: 170,
};

describe("local backup", () => {
  beforeEach(async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    );
    useSettingsStore.getState().resetSettings();
    await db.delete();
    await db.open();
  });

  it("round-trips all tables and captured fields through export and import", async () => {
    await db.memoPairs.add(memoPair);
    await db.algorithms.add(algorithm);
    await db.solves.bulkAdd([timerSolve, algorithmSolve, dnfSolve]);
    await db.sessions.add(session);
    await db.subsets.add(subset);
    await db.memoReviews.add(review);
    await db.scrambleAttempts.add(scrambleAttempt);
    await db.cubieAttempts.add(cubieAttempt);
    await db.goals.add(goal);

    const settings = useSettingsStore.getState();
    settings.setTheme("dark");
    settings.setPrimaryMethod("op");
    settings.setTimerHoldDurationMs(500);
    settings.setTimerMultiPhase(false);
    settings.setFlashcardOrder("srs");
    settings.setMemoTrainingMode("word-to-pair");

    const rawJson = await exportLocalBackup();
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    expect(parsed).toMatchObject({
      exportedAt: expect.any(String),
      settings: expect.any(Object),
      memoPairs: [expect.any(Object)],
      algorithms: [expect.any(Object)],
      solves: [expect.any(Object), expect.any(Object), expect.any(Object)],
      sessions: [expect.any(Object)],
      subsets: [expect.any(Object)],
      memoReviews: [expect.any(Object)],
      scrambleAttempts: [expect.any(Object)],
      cubieAttempts: [expect.any(Object)],
      goals: [expect.any(Object)],
    });

    useSettingsStore.getState().resetSettings();
    await resetAllUserData();
    expect(useSettingsStore.getState().theme).toBe("system");
    expect(await db.scrambleAttempts.count()).toBe(0);
    expect(await db.cubieAttempts.count()).toBe(0);
    expect(await db.goals.count()).toBe(0);
    expect(await db.memoReviews.count()).toBe(0);

    await importLocalBackup(rawJson);

    expect(await db.memoPairs.toArray()).toEqual([memoPair]);
    expect(await db.algorithms.toArray()).toEqual([algorithm]);
    expect(await db.sessions.toArray()).toEqual([session]);
    expect(await db.subsets.toArray()).toEqual([subset]);
    expect(await db.memoReviews.toArray()).toEqual([review]);
    expect(await db.scrambleAttempts.toArray()).toEqual([scrambleAttempt]);
    expect(await db.cubieAttempts.toArray()).toEqual([cubieAttempt]);
    expect(await db.goals.toArray()).toEqual([goal]);

    const solves = await db.solves.orderBy("timestamp").toArray();
    expect(solves).toHaveLength(3);
    expect(solves[0]).toMatchObject(timerSolve);
    expect(solves[0].totalTimeMs).toBe(5000);
    expect(solves[0].penalty).toBe("+2");
    expect(solves[1]).toMatchObject(algorithmSolve);
    expect(solves[1].outcome).toBe("fail");
    expect(solves[1].quality).toBe(2);
    expect(solves[2].penalty).toBe("DNF");
    expect(solves[2].totalTimeMs).toBe(Number.POSITIVE_INFINITY);

    const importedSettings = useSettingsStore.getState();
    expect(importedSettings.theme).toBe("dark");
    expect(importedSettings.primaryMethod).toBe("op");
    expect(importedSettings.timerHoldDurationMs).toBe(500);
    expect(importedSettings.timerMultiPhase).toBe(false);
    expect(importedSettings.flashcardOrder).toBe("srs");
    expect(importedSettings.memoTrainingMode).toBe("word-to-pair");
  });

  it("clears omitted new tables for legacy backups and normalizes legacy rows", async () => {
    await db.memoReviews.add(review);
    await db.scrambleAttempts.add(scrambleAttempt);
    await db.cubieAttempts.add(cubieAttempt);
    await db.goals.add(goal);

    const legacyBackup = {
      exportedAt: "2025-01-01T00:00:00.000Z",
      settings: { theme: "light" },
      memoPairs: [
        {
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
          resetAt: { "pair-to-word": 90 },
        },
      ],
      algorithms: [],
      solves: [
        {
          id: 5,
          sessionId: "session-1",
          trainerType: "timer",
          timestamp: 10,
          totalTimeMs: 4000,
          penalty: "+2",
        },
        { invalid: true },
        {
          sessionId: "session-1",
          trainerType: "timer",
          timestamp: 20,
          totalTimeMs: null,
          penalty: "DNF",
        },
      ],
      sessions: [],
      subsets: [],
    };

    await importLocalBackup(JSON.stringify(legacyBackup));

    expect(await db.memoReviews.count()).toBe(0);
    expect(await db.scrambleAttempts.count()).toBe(0);
    expect(await db.cubieAttempts.count()).toBe(0);
    expect(await db.goals.count()).toBe(0);

    const importedPair = await db.memoPairs.get("AB");
    expect(importedPair?.word).toBe("Apple");
    expect(importedPair?.resetAt).toEqual({ "pair-to-word": 90 });
    expect(importedPair?.progress["pair-to-word"]).toMatchObject({
      status: "reviewing",
      correctCount: 4,
      incorrectCount: 1,
    });

    const solves = await db.solves.orderBy("timestamp").toArray();
    expect(solves).toHaveLength(2);
    expect(solves[0]).toMatchObject({
      id: 5,
      totalTimeMs: 4000,
      penalty: "+2",
    });
    expect(solves[1].timestamp).toBe(20);
    expect(solves[1].penalty).toBe("DNF");
    expect(solves[1].totalTimeMs).toBe(Number.POSITIVE_INFINITY);

    expect(useSettingsStore.getState().theme).toBe("light");
  });

  it("normalizes omitted review modes and filters invalid new-table rows", async () => {
    await importLocalBackup(
      JSON.stringify({
        memoPairs: [{ id: "AB", word: "Apple" }],
        algorithms: [],
        solves: [],
        sessions: [],
        subsets: [],
        memoReviews: [
          {
            pairId: "AB",
            timestamp: 123,
            correct: true,
            source: "typed",
            elapsedMs: 800,
            answer: "AB",
          },
        ],
        scrambleAttempts: [
          {
            timestamp: 1,
            scramble: "R U R'",
            method: "3style",
            buffers: { corner: "C", edge: "C", parityEdgeSwap: "B" },
            result: { edges: true },
            valid: true,
            errorTypes: ["wrong_target", "not_a_type"],
            elapsedMs: 2000,
            solutionShown: false,
          },
          { timestamp: 1 },
        ],
        cubieAttempts: [
          {
            timestamp: 2,
            mode: "both",
            pieceType: "edge",
            markedSticker: "A",
            correctAnswer: "B",
            userAnswer: "B",
            correct: true,
            elapsedMs: 1000,
          },
          { timestamp: 2, mode: "invalid" },
        ],
        goals: [
          {
            id: "goal-1",
            title: "Sub 60",
            metric: "single",
            targetValue: 60000,
            createdAt: 10,
          },
          { id: "", title: "Invalid", metric: "unknown", targetValue: 1, createdAt: 1 },
        ],
      }),
    );

    expect(await db.memoReviews.toArray()).toEqual([
      expect.objectContaining({
        pairId: "AB",
        mode: "pair-to-word",
        elapsedMs: 800,
        answer: "AB",
      }),
    ]);
    expect(await db.scrambleAttempts.toArray()).toEqual([
      expect.objectContaining({
        errorTypes: ["wrong_target"],
        elapsedMs: 2000,
        valid: true,
        result: {
          edges: true,
          corners: false,
          flips: false,
          twists: false,
          parity: false,
        },
      }),
    ]);
    expect(await db.cubieAttempts.toArray()).toEqual([
      expect.objectContaining({
        elapsedMs: 1000,
        correct: true,
        markedSticker: "A",
      }),
    ]);
    expect(await db.goals.toArray()).toEqual([
      expect.objectContaining({ id: "goal-1", metric: "single" }),
    ]);
  });
});
