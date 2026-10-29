import type {
  Algorithm,
  MemoPair,
  MemoReviewEvent,
  Session,
  Solve,
} from "@/db/database";

export interface StatsData {
  timerSolves: Solve[];
  algorithmAttempts: Solve[];
  sessions: Session[];
  memoPairs: MemoPair[];
  algorithms: Algorithm[];
  memoReviews: MemoReviewEvent[];
}
