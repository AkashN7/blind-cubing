import { db, type Goal, type GoalMetric } from "@/db/database";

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
