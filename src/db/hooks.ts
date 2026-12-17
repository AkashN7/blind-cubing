import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import {
  db,
  type Algorithm,
  type MemoPair,
  type TrainingSubset,
} from "@/db/database";
import {
  buildDefaultAlgorithmSubsets,
  buildDefaultMemoSubsets,
  type ResolvedTrainingSubset,
} from "@/lib/training/default-subsets";
import { useSettingsStore } from "@/stores/settings-store";

export function useMemoPairs() {
  return useLiveQuery(() => db.memoPairs.toArray(), []);
}

export function useAlgorithms() {
  return useLiveQuery(() => db.algorithms.toArray(), []);
}

export function useMemoReviews() {
  return useLiveQuery(() => db.memoReviews.orderBy("timestamp").toArray(), []);
}

export function useScrambleAttempts() {
  return useLiveQuery(() => db.scrambleAttempts.orderBy("timestamp").toArray(), []);
}

export function useCubieAttempts() {
  return useLiveQuery(() => db.cubieAttempts.orderBy("timestamp").toArray(), []);
}

export function useGoals() {
  return useLiveQuery(() => db.goals.orderBy("createdAt").toArray(), []);
}

export function useSessions(trainerType?: string) {
  return useLiveQuery(() => {
    const query = trainerType
      ? db.sessions.where("trainerType").equals(trainerType)
      : db.sessions.toCollection();
    return query
      .toArray()
      .then((sessions) =>
        sessions.sort(
          (left, right) =>
            left.createdAt - right.createdAt || left.id.localeCompare(right.id),
        ),
      );
  }, [trainerType]);
}

export function useSubsets(type: TrainingSubset["type"]) {
  return useLiveQuery(
    () => db.subsets.where("type").equals(type).reverse().sortBy("createdAt"),
    [type],
  );
}

export interface ResolvedSubsetsResult {
  subsets: ResolvedTrainingSubset[];
  defaultSubsets: ResolvedTrainingSubset[];
  customSubsets: ResolvedTrainingSubset[];
  loaded: boolean;
}

function useResolvedSubsets(
  type: TrainingSubset["type"],
  defaults: ResolvedTrainingSubset[],
): ResolvedSubsetsResult {
  const customQuery = useSubsets(type);
  const customSubsets = useMemo(
    () => (customQuery ?? []).map((subset) => ({ ...subset, builtIn: false })),
    [customQuery],
  );
  const subsets = useMemo(
    () => [...defaults, ...customSubsets],
    [customSubsets, defaults],
  );

  return {
    subsets,
    defaultSubsets: defaults,
    customSubsets,
    loaded: customQuery !== undefined,
  };
}

export function useResolvedMemoSubsets(
  pairs: readonly MemoPair[],
): ResolvedSubsetsResult {
  const primaryMethod = useSettingsStore((state) => state.primaryMethod);
  const cornerBuffer = useSettingsStore((state) => state.cornerBuffer);
  const edgeBuffer = useSettingsStore((state) => state.edgeBuffer);
  const defaultSubsets = useMemo(
    () =>
      buildDefaultMemoSubsets(
        { primaryMethod, cornerBuffer, edgeBuffer },
        pairs,
      ),
    [cornerBuffer, edgeBuffer, pairs, primaryMethod],
  );

  return useResolvedSubsets("memo", defaultSubsets);
}

export function useResolvedAlgorithmSubsets(
  algorithms: readonly Algorithm[],
): ResolvedSubsetsResult {
  const primaryMethod = useSettingsStore((state) => state.primaryMethod);
  const cornerBuffer = useSettingsStore((state) => state.cornerBuffer);
  const edgeBuffer = useSettingsStore((state) => state.edgeBuffer);
  const defaultSubsets = useMemo(
    () =>
      buildDefaultAlgorithmSubsets(
        { primaryMethod, cornerBuffer, edgeBuffer },
        algorithms,
      ),
    [algorithms, cornerBuffer, edgeBuffer, primaryMethod],
  );

  return useResolvedSubsets("algorithm", defaultSubsets);
}

export function useSeededPairCount() {
  return useLiveQuery(() => db.memoPairs.count(), []);
}

export function useSessionSolves(sessionId: string | null) {
  return useLiveQuery(
    () =>
      sessionId
        ? db.solves
            .where("sessionId")
            .equals(sessionId)
            .toArray()
            .then((solves) => solves.sort((left, right) => right.timestamp - left.timestamp))
        : [],
    [sessionId],
  );
}

export function useAlgorithmSolves(algorithmId: string | null) {
  return useLiveQuery(
    () =>
      algorithmId
        ? db.solves
            .where("algorithmId")
            .equals(algorithmId)
            .toArray()
            .then((solves) => solves.sort((left, right) => right.timestamp - left.timestamp))
        : [],
    [algorithmId],
  );
}
