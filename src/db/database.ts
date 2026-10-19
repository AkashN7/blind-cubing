import Dexie, { type EntityTable } from "dexie";
import type { ReviewStatus } from "@/lib/algorithms/spaced-repetition";

export type BldMethod = "op" | "m2" | "3style";
export type PieceType = "corner" | "edge";
export type TrainerType = "memo" | "algorithm" | "scramble" | "timer";
export type AlgorithmStatus = "new" | "learning" | "reviewing" | "mastered";
export type Penalty = "none" | "+2" | "DNF";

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
  scramble?: string;
  penalty: Penalty;
  hintUsed?: boolean;
  userMemo?: string;
  correct?: boolean;
  notes?: string;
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

export class BlindCubingDB extends Dexie {
  memoPairs!: EntityTable<MemoPair, "id">;
  algorithms!: EntityTable<Algorithm, "id">;
  solves!: EntityTable<Solve, "id">;
  sessions!: EntityTable<Session, "id">;
  subsets!: EntityTable<TrainingSubset, "id">;
  meta!: EntityTable<MetaEntry, "key">;

  constructor() {
    super("blind-cubing");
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
  }
}

export const db = new BlindCubingDB();
