import { useLiveQuery } from "dexie-react-hooks";
import { db, type TrainingSubset } from "@/db/database";

export function useMemoPairs() {
  return useLiveQuery(() => db.memoPairs.toArray(), []);
}

export function useAlgorithms() {
  return useLiveQuery(() => db.algorithms.toArray(), []);
}

export function useSessions(trainerType?: string) {
  return useLiveQuery(() => {
    if (!trainerType) return db.sessions.orderBy("lastUsedAt").reverse().toArray();
    return db.sessions
      .where("trainerType")
      .equals(trainerType)
      .reverse()
      .sortBy("lastUsedAt");
  }, [trainerType]);
}

export function useSubsets(type: TrainingSubset["type"]) {
  return useLiveQuery(
    () => db.subsets.where("type").equals(type).reverse().sortBy("createdAt"),
    [type],
  );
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
