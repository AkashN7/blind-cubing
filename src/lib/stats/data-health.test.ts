import { describe, expect, it } from "vitest";
import type {
  Algorithm,
  MemoPair,
  MemoReviewEvent,
  MemoTrainingProgress,
  Session,
  Solve,
} from "@/db/database";
import { analyzeDataHealth, type DataHealthData } from "./data-health";

const now = new Date(2026, 9, 26, 12, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

function progress(
  overrides: Partial<MemoTrainingProgress> = {},
): MemoTrainingProgress {
  return {
    status: "new",
    interval: 0,
    easeFactor: 2.5,
    repetitions: 0,
    correctCount: 0,
    incorrectCount: 0,
    ...overrides,
  };
}

function memoPair(
  id: string,
  word: string,
  overrides: Partial<MemoPair> = {},
): MemoPair {
  return {
    id,
    word,
    progress: {
      "pair-to-word": progress(),
      "word-to-pair": progress(),
    },
    ...overrides,
  };
}

function solve(overrides: Partial<Solve> = {}): Solve {
  return {
    sessionId: "session-1",
    trainerType: "timer",
    timestamp: now - 1_000,
    totalTimeMs: 10_000,
    penalty: "none",
    ...overrides,
  };
}

function review(
  id: number,
  pairId: string,
  timestamp: number,
  overrides: Partial<MemoReviewEvent> = {},
): MemoReviewEvent {
  return {
    id,
    pairId,
    mode: "pair-to-word",
    timestamp,
    correct: true,
    source: "typed",
    ...overrides,
  };
}

function algorithm(
  id: string,
  overrides: Partial<Algorithm> = {},
): Algorithm {
  return {
    id,
    method: "3style",
    pieceType: "edge",
    buffer: "C",
    target: "AB",
    algorithm: "U R U'",
    status: "learning",
    ...overrides,
  };
}

function session(id = "session-1"): Session {
  return {
    id,
    name: "Session",
    trainerType: "timer",
    createdAt: 0,
    lastUsedAt: 0,
  };
}

function healthData(
  overrides: Partial<DataHealthData> = {},
): DataHealthData {
  return {
    timerSolves: [],
    algorithmAttempts: [],
    sessions: [],
    memoPairs: [],
    algorithms: [],
    memoReviews: [],
    ...overrides,
  };
}

describe("analyzeDataHealth", () => {
  it("returns no issues for empty data", () => {
    expect(analyzeDataHealth(healthData(), now)).toEqual([]);
  });

  it("reports timer mode mix, missing splits, and orphan sessions", () => {
    const issues = analyzeDataHealth(
      healthData({
        sessions: [session()],
        timerSolves: [
          solve({ timerMode: "single" }),
          solve({ timerMode: "multi", memoTimeMs: 4_000, execTimeMs: 6_000 }),
          solve({
            timerMode: "multi",
            sessionId: "deleted-session",
          }),
        ],
      }),
      now,
    );

    const mix = issues.find((issue) => issue.title === "Timer phase mix");
    expect(mix?.severity).toBe("info");
    expect(mix?.count).toBe(3);
    expect(mix?.detail).toContain("1 single-phase");
    expect(mix?.detail).toContain("2 multi-phase");

    const splits = issues.find((issue) => issue.title === "Missing timer splits");
    expect(splits).toMatchObject({
      severity: "warning",
      module: "timer",
      count: 1,
    });

    const orphanSessions = issues.find(
      (issue) => issue.title === "Missing session references",
    );
    expect(orphanSessions).toMatchObject({
      severity: "warning",
      module: "timer",
      count: 1,
    });
  });

  it("reports duplicate memo words, orphan reviews, resets, and divergence", () => {
    const resetAt = now - 2 * DAY_MS;
    const issues = analyzeDataHealth(
      healthData({
        memoPairs: [
          memoPair("AB", "Cat"),
          memoPair("CD", " cat "),
          memoPair("EF", "   "),
          memoPair("GH", ""),
          memoPair("IJ", "Dog", {
            resetAt: { "pair-to-word": resetAt },
            progress: {
              "pair-to-word": progress({ correctCount: 2 }),
              "word-to-pair": progress(),
            },
          }),
          memoPair("KL", "Bird", {
            progress: {
              "pair-to-word": progress({ correctCount: 3 }),
              "word-to-pair": progress(),
            },
          }),
        ],
        memoReviews: [
          review(1, "IJ", resetAt - DAY_MS),
          review(2, "IJ", resetAt + 1_000),
          review(3, "IJ", resetAt + 2_000, { correct: false }),
          review(4, "ORPHAN", now - 1_000),
        ],
      }),
      now,
    );

    const duplicateWords = issues.find(
      (issue) => issue.title === "Duplicate memo words",
    );
    expect(duplicateWords).toMatchObject({
      severity: "warning",
      module: "memo",
      count: 2,
    });
    expect(duplicateWords?.detail).toContain("Cat");

    const orphanReviews = issues.find(
      (issue) => issue.title === "Orphan memo reviews",
    );
    expect(orphanReviews).toMatchObject({
      severity: "warning",
      module: "memo",
      count: 1,
    });

    const resetHistory = issues.find(
      (issue) => issue.title === "Memo reset history",
    );
    expect(resetHistory).toMatchObject({
      severity: "info",
      module: "memo",
      count: 1,
    });

    const mismatch = issues.find(
      (issue) => issue.title === "Memo progress mismatch",
    );
    expect(mismatch).toMatchObject({
      severity: "warning",
      module: "memo",
      count: 1,
    });
    expect(mismatch?.detail).toContain("KL");
    expect(mismatch?.detail).not.toContain("IJ");
  });

  it("reports orphan algorithm attempts, verification issues, and legacy outcomes", () => {
    const issues = analyzeDataHealth(
      healthData({
        algorithms: [
          algorithm("valid", {
            verificationStatus: "valid",
            verifiedAlgorithm: "U R U'",
          }),
          algorithm("unverified"),
          algorithm("invalid", {
            algorithm: "R U",
            verificationStatus: "invalid",
            verifiedAlgorithm: "R U",
          }),
          algorithm("op", {
            method: "op",
            verificationStatus: "unverified",
          }),
        ],
        algorithmAttempts: [
          solve({
            trainerType: "algorithm",
            algorithmId: "deleted-algorithm",
          }),
          solve({
            trainerType: "algorithm",
            algorithmId: "valid",
            outcome: undefined,
          }),
          solve({
            trainerType: "algorithm",
            algorithmId: "valid",
            outcome: "success",
            timestamp: now - 2_000,
          }),
        ],
      }),
      now,
    );

    const orphanAttempts = issues.find(
      (issue) => issue.title === "Orphan algorithm attempts",
    );
    expect(orphanAttempts).toMatchObject({
      severity: "warning",
      module: "algorithms",
      count: 1,
    });

    const invalid = issues.find(
      (issue) => issue.title === "Invalid 3-Style algorithms",
    );
    expect(invalid).toMatchObject({
      severity: "warning",
      module: "algorithms",
      count: 1,
    });

    const unverified = issues.find(
      (issue) => issue.title === "Unverified 3-Style algorithms",
    );
    expect(unverified).toMatchObject({
      severity: "info",
      module: "algorithms",
      count: 1,
    });

    const legacy = issues.find(
      (issue) => issue.title === "Algorithm outcomes not captured",
    );
    expect(legacy).toMatchObject({
      severity: "info",
      module: "algorithms",
      count: 2,
    });
  });

  it("sorts warning issues before informational issues", () => {
    const issues = analyzeDataHealth(
      healthData({
        sessions: [session()],
        timerSolves: [solve({ timerMode: "multi" })],
      }),
      now,
    );
    const severities = issues.map((issue) => issue.severity);
    const firstInfo = severities.indexOf("info");
    if (firstInfo !== -1) {
      expect(severities.slice(firstInfo)).not.toContain("warning");
    }
  });
});
