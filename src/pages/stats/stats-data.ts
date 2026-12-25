import type {
  Algorithm,
  CubieAttempt,
  Goal,
  MemoPair,
  MemoReviewEvent,
  ScrambleAttempt,
  Session,
  Solve,
  TrainingSubset,
} from "@/db/database";
import type { DataHealthIssue } from "@/lib/stats/data-health";
import type { TimeWindow } from "@/lib/stats/time-range";

export interface StatsCompareData {
  label: string;
  window: TimeWindow | null;
  sessionId?: string;
  timerSolves: Solve[];
  algorithmAttempts: Solve[];
  memoReviews: MemoReviewEvent[];
  scrambleAttempts: ScrambleAttempt[];
  cubieAttempts: CubieAttempt[];
}

export interface StatsData {
  timerSolves: Solve[];
  algorithmAttempts: Solve[];
  sessions: Session[];
  memoPairs: MemoPair[];
  algorithms: Algorithm[];
  memoReviews: MemoReviewEvent[];
  scrambleAttempts: ScrambleAttempt[];
  cubieAttempts: CubieAttempt[];
  goals: Goal[];
  subsets: TrainingSubset[];
  primaryWindow: TimeWindow | null;
  compareWindow: TimeWindow | null;
  compareData?: StatsCompareData | null;
  dataHealth: DataHealthIssue[];
}
