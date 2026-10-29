import Dexie, { type EntityTable } from "dexie";
import type { ReviewStatus } from "@/lib/algorithms/spaced-repetition";

export type BldMethod = "op" | "m2" | "3style";
export type PieceType = "corner" | "edge";
export type TrainerType = "memo" | "algorithm" | "scramble" | "timer";
export type AlgorithmStatus = "new" | "learning" | "reviewing" | "mastered";
export type AlgorithmVerificationStatus = "unverified" | "valid" | "invalid";
export type Penalty = "none" | "+2" | "DNF";
export type TimerMode = "single" | "multi";
export type MemoReviewSource = "typed" | "reveal";

export interface MemoPair {
  id: string;
  word: string;
  status: ReviewStatus;
  image?: string;
  notes?: string;
  lastReviewed?: number;
  nextReviewAt?: number;
  interval?: number;
  easeFactor?: number;
  repetitions?: number;
  correctCount: number;
  incorrectCount: number;
}

export interface Algorithm {
  id: string;
  method: BldMethod;
  pieceType: PieceType;
  buffer: string;
  target: string;
  algorithm: string;
  setupMoves?: string;
  notes?: string;
  status: AlgorithmStatus;
  lastReviewed?: number;
  nextReviewAt?: number;
  interval?: number;
  easeFactor?: number;
  repetitions?: number;
  bestTimeMs?: number;
  lastTimeMs?: number;
  verificationStatus?: AlgorithmVerificationStatus;
  verificationMessage?: string;
  verifiedAlgorithm?: string;
}

export interface Solve {
  id?: number;
  sessionId: string;
  trainerType: TrainerType;
  algorithmId?: string;
  timestamp: number;
  totalTimeMs: number;
  memoTimeMs?: number;
  execTimeMs?: number;
  timerMode?: TimerMode;
  scramble?: string;
  penalty: Penalty;
  hintUsed?: boolean;
  userMemo?: string;
  correct?: boolean;
  notes?: string;
}

export interface MemoReviewEvent {
  id?: number;
  pairId: string;
  timestamp: number;
  correct: boolean;
  source: MemoReviewSource;
}

export interface Session {
  id: string;
  name: string;
  trainerType: TrainerType;
  method?: BldMethod;
  createdAt: number;
  lastUsedAt: number;
}

export interface TrainingSubset {
  id: string;
  name: string;
  type: "memo" | "algorithm";
  items: string[];
  createdAt: number;
}

export interface MetaEntry {
  key: string;
  value: string | number | boolean;
}

export function normalizeLegacyTimerSolve(solve: Solve): Solve {
  if (solve.trainerType !== "timer" || solve.penalty !== "+2") {
    return solve;
  }
  if (!Number.isFinite(solve.totalTimeMs)) {
    return solve;
  }

  solve.totalTimeMs = Math.max(0, solve.totalTimeMs - 2000);
  return solve;
}

export class BlindCubingDB extends Dexie {
  memoPairs!: EntityTable<MemoPair, "id">;
  algorithms!: EntityTable<Algorithm, "id">;
  solves!: EntityTable<Solve, "id">;
  sessions!: EntityTable<Session, "id">;
  subsets!: EntityTable<TrainingSubset, "id">;
  memoReviews!: EntityTable<MemoReviewEvent, "id">;
  meta!: EntityTable<MetaEntry, "key">;

  constructor(name = "blind-cubing") {
    super(name);
    this.version(3).stores({
      memoPairs: "id, lastReviewed, nextReviewAt",
      algorithms: "id, method, pieceType, buffer, target, status, lastReviewed, nextReviewAt",
      solves: "++id, sessionId, trainerType, timestamp, correct",
      sessions: "id, trainerType, lastUsedAt",
      subsets: "id, type, createdAt",
      meta: "key",
    });
    this.version(4)
      .stores({
        memoPairs: "id, lastReviewed, nextReviewAt",
        algorithms: "id, method, pieceType, buffer, target, status, lastReviewed, nextReviewAt",
        solves: "++id, sessionId, trainerType, timestamp, correct",
        sessions: "id, trainerType, lastUsedAt",
        subsets: "id, type, createdAt",
        meta: "key",
      })
      .upgrade((transaction) =>
        transaction
          .table("memoPairs")
          .toCollection()
          .modify((pair: MemoPair) => {
            pair.status =
              pair.interval && pair.interval > 0
                ? (pair.repetitions ?? 0) >= 3
                  ? "reviewing"
                  : "learning"
                : "new";
          }),
      );
    this.version(5).stores({
      memoPairs: "id, lastReviewed, nextReviewAt",
      algorithms: "id, method, pieceType, buffer, target, status, lastReviewed, nextReviewAt",
      solves: "++id, sessionId, trainerType, timestamp, correct",
      sessions: "id, trainerType, lastUsedAt",
      subsets: "id, type, createdAt",
      meta: "key",
    });
    this.version(6).stores({
      memoPairs: "id, lastReviewed, nextReviewAt",
      algorithms: "id, method, pieceType, buffer, target, status, lastReviewed, nextReviewAt",
      solves: "++id, sessionId, trainerType, timestamp, correct, algorithmId",
      sessions: "id, trainerType, lastUsedAt",
      subsets: "id, type, createdAt",
      meta: "key",
    });
    this.version(7)
      .stores({
        memoPairs: "id, lastReviewed, nextReviewAt",
        algorithms: "id, method, pieceType, buffer, target, status, lastReviewed, nextReviewAt",
        solves: "++id, sessionId, trainerType, timestamp, correct, algorithmId",
        sessions: "id, trainerType, lastUsedAt",
        subsets: "id, type, createdAt",
        meta: "key",
      })
      .upgrade((transaction) =>
        transaction
          .table("solves")
          .toCollection()
          .modify((solve: Solve) => normalizeLegacyTimerSolve(solve)),
      );
    this.version(8).stores({
      memoPairs: "id, lastReviewed, nextReviewAt",
      algorithms: "id, method, pieceType, buffer, target, status, lastReviewed, nextReviewAt",
      solves: "++id, sessionId, trainerType, timestamp, correct, algorithmId",
      sessions: "id, trainerType, lastUsedAt",
      subsets: "id, type, createdAt",
      memoReviews: "++id, pairId, timestamp",
      meta: "key",
    });
  }
}

export const db = new BlindCubingDB();
