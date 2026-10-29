import type { MemoReviewEvent, Solve } from "@/db/database";
import {
  buildTimeBuckets,
  filterByRange,
  getTimeBucketKey,
  type StatsRange,
  type TimeBucketUnit,
} from "./time-range";

export interface TrainingActivityPoint {
  key: string;
  label: string;
  timer: number;
  algorithm: number;
  memo: number;
  total: number;
}

export interface TrainingActivity {
  unit: TimeBucketUnit;
  points: TrainingActivityPoint[];
}

export function buildTrainingActivity(
  timerSolves: readonly Solve[],
  algorithmSolves: readonly Solve[],
  memoReviews: readonly MemoReviewEvent[],
  range: StatsRange,
  now = Date.now(),
): TrainingActivity {
  const timers = filterByRange(
    timerSolves.filter((solve) => solve.trainerType === "timer"),
    range,
    now,
  );
  const algorithms = filterByRange(
    algorithmSolves.filter((solve) => solve.trainerType === "algorithm"),
    range,
    now,
  );
  const memos = filterByRange(memoReviews, range, now);
  const timestamps = [
    ...timers.map((solve) => solve.timestamp),
    ...algorithms.map((solve) => solve.timestamp),
    ...memos.map((review) => review.timestamp),
  ];
  const { unit, buckets } = buildTimeBuckets(range, timestamps, now);
  const pointByKey = new Map(
    buckets.map((bucket) => [
      bucket.key,
      {
        key: bucket.key,
        label: bucket.label,
        timer: 0,
        algorithm: 0,
        memo: 0,
        total: 0,
      },
    ]),
  );

  const add = (timestamp: number, kind: "timer" | "algorithm" | "memo") => {
    const key = getTimeBucketKey(timestamp, unit);
    const point = pointByKey.get(key);
    if (!point) return;
    point[kind] += 1;
    point.total += 1;
  };

  for (const solve of timers) add(solve.timestamp, "timer");
  for (const solve of algorithms) add(solve.timestamp, "algorithm");
  for (const review of memos) add(review.timestamp, "memo");

  return { unit, points: Array.from(pointByKey.values()) };
}
