import { db, type Goal, type GoalMetric } from "@/db/database";
import { median } from "./format";
import { MIN_PROJECTION_N } from "./sample-size";

export const GOAL_METRICS: readonly GoalMetric[] = [
  "single",
  "ao5",
  "ao12",
  "dnfRate",
  "memoRetention",
  "memoCoverage",
  "algCoverage",
  "weeklyMinutes",
];

const LOWER_IS_BETTER_GOAL_METRICS: ReadonlySet<GoalMetric> = new Set([
  "single",
  "ao5",
  "ao12",
  "dnfRate",
]);

export function isLowerIsBetterGoalMetric(metric: GoalMetric): boolean {
  return LOWER_IS_BETTER_GOAL_METRICS.has(metric);
}

export interface CreateGoalInput {
  title: string;
  metric: GoalMetric;
  targetValue: number;
  targetDate?: number;
}

export interface UpdateGoalPatch {
  title?: string;
  metric?: GoalMetric;
  targetValue?: number;
  targetDate?: number | null;
  archivedAt?: number | null;
}

export type GoalMetricValues = Partial<
  Record<GoalMetric, number | null | undefined>
>;

export interface GoalProgress {
  currentValue: number | null;
  progressRatio: number;
  met: boolean;
  remainingDelta: number | null;
}

export async function createGoal(input: CreateGoalInput): Promise<Goal> {
  const goal: Goal = {
    id: crypto.randomUUID(),
    title: input.title,
    metric: input.metric,
    targetValue: input.targetValue,
    ...(input.targetDate !== undefined
      ? { targetDate: input.targetDate }
      : {}),
    createdAt: Date.now(),
  };
  await db.goals.add(goal);
  return goal;
}

export async function updateGoal(
  id: string,
  patch: UpdateGoalPatch,
): Promise<Goal | null> {
  const existing = await db.goals.get(id);
  if (!existing) return null;

  const updated: Goal = { ...existing };
  if (patch.title !== undefined) updated.title = patch.title;
  if (patch.metric !== undefined) updated.metric = patch.metric;
  if (patch.targetValue !== undefined) {
    updated.targetValue = patch.targetValue;
  }
  if (patch.targetDate === null) {
    delete updated.targetDate;
  } else if (patch.targetDate !== undefined) {
    updated.targetDate = patch.targetDate;
  }
  if (patch.archivedAt === null) {
    delete updated.archivedAt;
  } else if (patch.archivedAt !== undefined) {
    updated.archivedAt = patch.archivedAt;
  }

  await db.goals.put(updated);
  return updated;
}

export async function deleteGoal(id: string): Promise<void> {
  await db.goals.delete(id);
}

export function evaluateGoalProgress(
  goal: Goal,
  currentMetrics: GoalMetricValues,
): GoalProgress {
  const rawValue = currentMetrics[goal.metric];
  const currentValue =
    typeof rawValue === "number" && Number.isFinite(rawValue)
      ? rawValue
      : null;

  if (currentValue === null) {
    return {
      currentValue: null,
      progressRatio: 0,
      met: false,
      remainingDelta: null,
    };
  }

  const lowerIsBetter = isLowerIsBetterGoalMetric(goal.metric);
  const remainingDelta = lowerIsBetter
    ? currentValue - goal.targetValue
    : goal.targetValue - currentValue;
  const met = remainingDelta <= 0;

  let progressRatio: number;
  if (met) {
    progressRatio = 1;
  } else if (lowerIsBetter) {
    progressRatio =
      goal.targetValue > 0 && currentValue > 0
        ? goal.targetValue / currentValue
        : 0;
  } else {
    progressRatio =
      goal.targetValue > 0 ? currentValue / goal.targetValue : 0;
  }

  return {
    currentValue,
    progressRatio: Math.max(0, Math.min(1, progressRatio)),
    met,
    remainingDelta,
  };
}

export interface GoalTimeSeriesPoint {
  timestamp: number;
  value: number | null | undefined;
}

export type GoalProjectionStatus =
  | "insufficient_data"
  | "achieved"
  | "on_track"
  | "stalled"
  | "regressing";

export interface GoalProjection {
  status: GoalProjectionStatus;
  optimisticMsOrDays?: number;
  medianMsOrDays?: number;
  conservativeMsOrDays?: number;
  note: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

interface ValidGoalPoint {
  timestamp: number;
  value: number;
}

function rollingMedianPoints(
  points: readonly ValidGoalPoint[],
): ValidGoalPoint[] {
  const windowSize = Math.max(3, Math.min(5, Math.floor(points.length / 4)));
  const series: ValidGoalPoint[] = [];
  for (let index = 0; index + windowSize <= points.length; index += 1) {
    const window = points.slice(index, index + windowSize);
    const value = median(window.map((point) => point.value));
    if (value === null) continue;
    series.push({
      timestamp: window[Math.floor(window.length / 2)].timestamp,
      value,
    });
  }
  return series;
}

function slopePerDay(points: readonly ValidGoalPoint[]): number | null {
  if (points.length < 2) return null;
  const firstTimestamp = points[0].timestamp;
  const xs = points.map(
    (point) => (point.timestamp - firstTimestamp) / DAY_MS,
  );
  const ys = points.map((point) => point.value);
  const count = points.length;
  const xMean = xs.reduce((sum, value) => sum + value, 0) / count;
  const yMean = ys.reduce((sum, value) => sum + value, 0) / count;
  let numerator = 0;
  let denominator = 0;
  for (let index = 0; index < count; index += 1) {
    const dx = xs[index] - xMean;
    numerator += dx * (ys[index] - yMean);
    denominator += dx * dx;
  }
  if (denominator === 0) return null;
  return numerator / denominator;
}

export function projectGoalCompletion(
  goal: Goal,
  timeSeriesPoints: readonly GoalTimeSeriesPoint[],
): GoalProjection {
  const validPoints = timeSeriesPoints
    .filter(
      (point): point is ValidGoalPoint =>
        Number.isFinite(point.timestamp) &&
        typeof point.value === "number" &&
        Number.isFinite(point.value),
    )
    .sort((left, right) => left.timestamp - right.timestamp);

  if (validPoints.length < MIN_PROJECTION_N) {
    return {
      status: "insufficient_data",
      note: `Need at least ${MIN_PROJECTION_N} valid points to project a goal pace (${validPoints.length} available).`,
    };
  }

  const currentValue = validPoints[validPoints.length - 1].value;
  const currentProgress = evaluateGoalProgress(goal, {
    [goal.metric]: currentValue,
  });
  if (currentProgress.met) {
    return {
      status: "achieved",
      note: `Target reached at ${currentValue} compared with ${goal.targetValue}.`,
    };
  }

  const rolling = rollingMedianPoints(validPoints);
  const slope = slopePerDay(rolling);
  const lowerIsBetter = isLowerIsBetterGoalMetric(goal.metric);
  if (slope === null || !Number.isFinite(slope)) {
    return {
      status: "stalled",
      note: `Not enough time spread across ${validPoints.length} valid points to estimate a pace.`,
    };
  }

  const improvementPerDay = lowerIsBetter ? -slope : slope;
  const scale = Math.max(1, Math.abs(currentValue), Math.abs(goal.targetValue));
  const epsilon = scale * 1e-9;
  if (Math.abs(improvementPerDay) <= epsilon) {
    return {
      status: "stalled",
      note: `Recent rolling medians are flat over ${validPoints.length} valid points; no completion range can be projected.`,
    };
  }
  if (improvementPerDay < 0) {
    return {
      status: "regressing",
      note: `Recent rolling medians are moving away from the target over ${validPoints.length} valid points.`,
    };
  }

  const remainingDelta = currentProgress.remainingDelta;
  if (remainingDelta === null || remainingDelta <= 0) {
    return {
      status: "achieved",
      note: `Target reached at ${currentValue} compared with ${goal.targetValue}.`,
    };
  }

  const medianDays = remainingDelta / improvementPerDay;
  if (!Number.isFinite(medianDays) || medianDays <= 0) {
    return {
      status: "stalled",
      note: `Recent rolling medians do not produce a usable completion pace over ${validPoints.length} valid points.`,
    };
  }

  return {
    status: "on_track",
    optimisticMsOrDays: medianDays * 0.75,
    medianMsOrDays: medianDays,
    conservativeMsOrDays: medianDays * 1.5,
    note: `Optimistic–conservative range in days at the current rolling-median pace based on ${validPoints.length} valid points.`,
  };
}
