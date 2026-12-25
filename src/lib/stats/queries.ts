import { useLiveQuery } from "dexie-react-hooks";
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
  type TrainerType,
} from "@/db/database";
import { buildDefaultAlgorithmSubsets } from "@/lib/training/default-subsets";
import { useSettingsStore } from "@/stores/settings-store";
import {
  parseStatsSearchParams,
  serializeStatsSearchParams,
  type StatsFilterState,
} from "./global-filters";
import {
  applyGlobalAlgorithmFilters,
  applyGlobalCubieFilters,
  applyGlobalMemoReviewFilters,
  applyGlobalScrambleFilters,
  applyGlobalSolveFilters,
} from "./stats-filters";
import {
  resolveCompareWindow,
  resolveTimeWindow,
  type TimeWindow,
} from "./time-range";

export interface StatsQueryData {
  timerSolves: Solve[];
  algorithmAttempts: Solve[];
  sessions: Session[];
  memoPairs: MemoPair[];
  algorithms: Algorithm[];
  memoReviews: MemoReviewEvent[];
  scrambleAttempts: ScrambleAttempt[];
  cubieAttempts: CubieAttempt[];
  subsets: TrainingSubset[];
  goals: Goal[];
  compareSessionTimerSolves?: Solve[];
  compareSessionAlgorithmAttempts?: Solve[];
  compareSessionMemoReviews?: MemoReviewEvent[];
}

function enclosingWindow(
  primaryWindow: TimeWindow | null,
  compareWindow: TimeWindow | null,
): TimeWindow | null {
  if (primaryWindow === null) return null;
  if (compareWindow === null) return primaryWindow;
  return {
    start: Math.min(primaryWindow.start, compareWindow.start),
    end: Math.max(primaryWindow.end, compareWindow.end),
  };
}

function fetchSolvesForType(
  trainerType: TrainerType,
  window: TimeWindow | null,
): Promise<Solve[]> {
  if (window === null) {
    return db.solves.where("trainerType").equals(trainerType).toArray();
  }
  return db.solves
    .where("[trainerType+timestamp]")
    .between(
      [trainerType, window.start],
      [trainerType, window.end],
      true,
      true,
    )
    .toArray();
}

function fetchMemoReviews(window: TimeWindow | null): Promise<MemoReviewEvent[]> {
  if (window === null) return db.memoReviews.toArray();
  return db.memoReviews
    .where("timestamp")
    .between(window.start, window.end, true, true)
    .toArray();
}

function fetchScrambleAttempts(
  window: TimeWindow | null,
): Promise<ScrambleAttempt[]> {
  if (window === null) return db.scrambleAttempts.toArray();
  return db.scrambleAttempts
    .where("timestamp")
    .between(window.start, window.end, true, true)
    .toArray();
}

function fetchCubieAttempts(
  window: TimeWindow | null,
): Promise<CubieAttempt[]> {
  if (window === null) return db.cubieAttempts.toArray();
  return db.cubieAttempts
    .where("timestamp")
    .between(window.start, window.end, true, true)
    .toArray();
}

export async function fetchStatsDataForWindows(
  primaryWindow: TimeWindow | null,
  compareWindow: TimeWindow | null,
): Promise<StatsQueryData> {
  const window = enclosingWindow(primaryWindow, compareWindow);
  const [
    timerSolves,
    algorithmAttempts,
    sessions,
    subsets,
    memoPairs,
    algorithms,
    goals,
    memoReviews,
    scrambleAttempts,
    cubieAttempts,
  ] = await Promise.all([
    fetchSolvesForType("timer", window),
    fetchSolvesForType("algorithm", window),
    db.sessions.toArray(),
    db.subsets.toArray(),
    db.memoPairs.toArray(),
    db.algorithms.toArray(),
    db.goals.orderBy("createdAt").toArray(),
    fetchMemoReviews(window),
    fetchScrambleAttempts(window),
    fetchCubieAttempts(window),
  ]);

  return {
    timerSolves,
    algorithmAttempts,
    sessions,
    memoPairs,
    algorithms,
    memoReviews,
    scrambleAttempts,
    cubieAttempts,
    subsets,
    goals,
  };
}

function resolveSubsetItems(
  filters: StatsFilterState,
  subsets: readonly TrainingSubset[],
  algorithms: readonly Algorithm[],
  settings: Parameters<typeof buildDefaultAlgorithmSubsets>[0],
): string[] | undefined {
  if (!filters.subsetId) return undefined;
  const custom = subsets.find((subset) => subset.id === filters.subsetId);
  if (custom) return [...custom.items];
  const builtIn = buildDefaultAlgorithmSubsets(settings, algorithms);
  return builtIn.find((subset) => subset.id === filters.subsetId)?.items;
}

export function useStatsData(
  filters: StatsFilterState,
): StatsQueryData | undefined {
  const filtersKey = serializeStatsSearchParams(filters).toString();
  const primaryMethod = useSettingsStore((state) => state.primaryMethod);
  const cornerBuffer = useSettingsStore((state) => state.cornerBuffer);
  const edgeBuffer = useSettingsStore((state) => state.edgeBuffer);

  return useLiveQuery(async () => {
    const parsedFilters = parseStatsSearchParams(
      new URLSearchParams(filtersKey),
    );
    const now = Date.now();
    const primaryWindow = resolveTimeWindow(parsedFilters.range, now, {
      start: parsedFilters.customStart,
      end: parsedFilters.customEnd,
    });
    const compareWindow =
      parsedFilters.compareEnabled && !parsedFilters.compareSessionId
        ? resolveCompareWindow(
            primaryWindow,
            parsedFilters.compareMode,
            {
              start: parsedFilters.compareStart,
              end: parsedFilters.compareEnd,
            },
            now,
          )
        : null;
    const raw = await fetchStatsDataForWindows(primaryWindow, compareWindow);
    const settings = { primaryMethod, cornerBuffer, edgeBuffer };
    const subsetItems = resolveSubsetItems(
      parsedFilters,
      raw.subsets,
      raw.algorithms,
      settings,
    );
    const algorithms = applyGlobalAlgorithmFilters(raw.algorithms, parsedFilters, {
      subsetItems,
    });
    const timerSolves = applyGlobalSolveFilters(raw.timerSolves, parsedFilters, {
      algorithms,
      subsetItems,
    });
    const algorithmAttempts = applyGlobalSolveFilters(
      raw.algorithmAttempts,
      parsedFilters,
      { algorithms, subsetItems },
    );
    const memoReviews = applyGlobalMemoReviewFilters(
      raw.memoReviews,
      parsedFilters,
      { pairs: raw.memoPairs },
    );
    const scrambleAttempts = applyGlobalScrambleFilters(
      raw.scrambleAttempts,
      parsedFilters,
    );
    const cubieAttempts = applyGlobalCubieFilters(
      raw.cubieAttempts,
      parsedFilters,
    );

    const compareSessionId =
      parsedFilters.compareEnabled && parsedFilters.compareSessionId
        ? parsedFilters.compareSessionId
        : undefined;
    const compareSessionTimerSolves = compareSessionId
      ? applyGlobalSolveFilters(
          raw.timerSolves,
          { ...parsedFilters, sessionId: compareSessionId },
          { algorithms, subsetItems },
        )
      : undefined;
    const compareSessionAlgorithmAttempts = compareSessionId
      ? applyGlobalSolveFilters(
          raw.algorithmAttempts,
          { ...parsedFilters, sessionId: compareSessionId },
          { algorithms, subsetItems },
        )
      : undefined;
    const compareSessionMemoReviews = compareSessionId
      ? applyGlobalMemoReviewFilters(
          raw.memoReviews,
          { ...parsedFilters, sessionId: compareSessionId },
          { pairs: raw.memoPairs },
        )
      : undefined;

    return {
      ...raw,
      algorithms,
      timerSolves,
      algorithmAttempts,
      memoReviews,
      scrambleAttempts,
      cubieAttempts,
      ...(compareSessionId
        ? {
            compareSessionTimerSolves,
            compareSessionAlgorithmAttempts,
            compareSessionMemoReviews,
          }
        : {}),
    };
  }, [cornerBuffer, edgeBuffer, filtersKey, primaryMethod]);
}
