import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, type Goal } from "@/db/database";
import {
  createGoal,
  deleteGoal,
  evaluateGoalProgress,
  projectGoalCompletion,
  updateGoal,
  type GoalTimeSeriesPoint,
} from "./goals";

const DAY_MS = 24 * 60 * 60 * 1000;
const SERIES_START = new Date(2026, 0, 1, 12, 0).getTime();

function timeSeries(
  values: readonly (number | null | undefined)[],
  start = SERIES_START,
  stepMs = DAY_MS,
): GoalTimeSeriesPoint[] {
  return values.map((value, index) => ({
    timestamp: start + index * stepMs,
    value,
  }));
}

function goal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: "goal-1",
    title: "Goal",
    metric: "single",
    targetValue: 60000,
    createdAt: 1,
    ...overrides,
  };
}

describe("goal CRUD", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it("creates, updates, archives, unarchives, and deletes goals", async () => {
    const created = await createGoal({
      title: "Sub 30 ao5",
      metric: "ao5",
      targetValue: 30000,
      targetDate: 1_800_000_000_000,
    });

    expect(created.id).toEqual(expect.any(String));
    expect(created.id.length).toBeGreaterThan(0);
    expect(created.createdAt).toEqual(expect.any(Number));
    expect(created).toMatchObject({
      title: "Sub 30 ao5",
      metric: "ao5",
      targetValue: 30000,
      targetDate: 1_800_000_000_000,
    });
    expect(await db.goals.get(created.id)).toEqual(created);

    const updated = await updateGoal(created.id, {
      title: "Sub 25 ao5",
      targetValue: 25000,
      targetDate: null,
    });

    expect(updated).toMatchObject({
      id: created.id,
      title: "Sub 25 ao5",
      metric: "ao5",
      targetValue: 25000,
    });
    expect(updated).not.toHaveProperty("targetDate");
    expect(await db.goals.get(created.id)).toEqual(updated);

    const archived = await updateGoal(created.id, { archivedAt: 123 });
    expect(archived?.archivedAt).toBe(123);

    const unarchived = await updateGoal(created.id, { archivedAt: null });
    expect(unarchived).not.toHaveProperty("archivedAt");

    expect(await updateGoal("missing", { title: "Nope" })).toBeNull();

    await deleteGoal(created.id);
    expect(await db.goals.get(created.id)).toBeUndefined();
    await expect(deleteGoal("missing")).resolves.toBeUndefined();
  });
});

describe("evaluateGoalProgress", () => {
  it("evaluates lower-is-better metrics", () => {
    for (const metric of ["single", "ao5", "ao12", "dnfRate"] as const) {
      const active = evaluateGoalProgress(
        goal({ metric, targetValue: 100 }),
        { [metric]: 125 },
      );
      expect(active).toEqual({
        currentValue: 125,
        progressRatio: 0.8,
        met: false,
        remainingDelta: 25,
      });

      const achieved = evaluateGoalProgress(
        goal({ metric, targetValue: 100 }),
        { [metric]: 80 },
      );
      expect(achieved).toEqual({
        currentValue: 80,
        progressRatio: 1,
        met: true,
        remainingDelta: -20,
      });
    }

    expect(
      evaluateGoalProgress(goal({ metric: "single", targetValue: 60000 }), {
        single: 60000,
      }),
    ).toEqual({
      currentValue: 60000,
      progressRatio: 1,
      met: true,
      remainingDelta: 0,
    });
  });

  it("evaluates higher-is-better metrics", () => {
    for (const metric of [
      "memoRetention",
      "memoCoverage",
      "algCoverage",
      "weeklyMinutes",
    ] as const) {
      const active = evaluateGoalProgress(
        goal({ metric, targetValue: 100 }),
        { [metric]: 50 },
      );
      expect(active).toEqual({
        currentValue: 50,
        progressRatio: 0.5,
        met: false,
        remainingDelta: 50,
      });

      const achieved = evaluateGoalProgress(
        goal({ metric, targetValue: 100 }),
        { [metric]: 150 },
      );
      expect(achieved).toEqual({
        currentValue: 150,
        progressRatio: 1,
        met: true,
        remainingDelta: -50,
      });
    }
  });

  it("clamps extreme progress ratios and handles zero targets", () => {
    expect(
      evaluateGoalProgress(goal({ metric: "single", targetValue: 100 }), {
        single: 400,
      }).progressRatio,
    ).toBe(0.25);

    expect(
      evaluateGoalProgress(goal({ metric: "weeklyMinutes", targetValue: 0 }), {
        weeklyMinutes: 0,
      }),
    ).toEqual({
      currentValue: 0,
      progressRatio: 1,
      met: true,
      remainingDelta: 0,
    });

    expect(
      evaluateGoalProgress(goal({ metric: "single", targetValue: 0 }), {
        single: 0,
      }),
    ).toEqual({
      currentValue: 0,
      progressRatio: 1,
      met: true,
      remainingDelta: 0,
    });
  });

  it("returns safe defaults when the metric is missing or invalid", () => {
    const empty = evaluateGoalProgress(
      goal({ metric: "ao5", targetValue: 30000 }),
      {},
    );
    expect(empty).toEqual({
      currentValue: null,
      progressRatio: 0,
      met: false,
      remainingDelta: null,
    });

    expect(
      evaluateGoalProgress(goal({ metric: "ao5", targetValue: 30000 }), {
        ao5: null,
      }),
    ).toEqual(empty);

    expect(
      evaluateGoalProgress(goal({ metric: "ao5", targetValue: 30000 }), {
        ao5: Number.NaN,
      }),
    ).toEqual(empty);

    expect(
      evaluateGoalProgress(goal({ metric: "ao5", targetValue: 30000 }), {
        ao5: Number.POSITIVE_INFINITY,
      }),
    ).toEqual(empty);
  });
});

describe("projectGoalCompletion", () => {
  it("guards projections until at least 15 valid points exist", () => {
    const singleGoal = goal({ metric: "single", targetValue: 60_000 });
    const tooFew = projectGoalCompletion(
      singleGoal,
      timeSeries(Array.from({ length: 14 }, (_, index) => 70_000 - index * 1000)),
    );
    expect(tooFew.status).toBe("insufficient_data");
    expect(tooFew.note).toContain("15");
    expect(tooFew).not.toHaveProperty("optimisticMsOrDays");
    expect(tooFew).not.toHaveProperty("medianMsOrDays");
    expect(tooFew).not.toHaveProperty("conservativeMsOrDays");

    const withInvalidPoints = projectGoalCompletion(
      singleGoal,
      timeSeries([
        ...Array.from({ length: 13 }, (_, index) => 70_000 - index * 1000),
        null,
        Number.NaN,
      ]),
    );
    expect(withInvalidPoints.status).toBe("insufficient_data");

    const alreadyAtTarget = projectGoalCompletion(
      singleGoal,
      timeSeries(Array.from({ length: 10 }, () => 50_000)),
    );
    expect(alreadyAtTarget.status).toBe("insufficient_data");
  });

  it("reports achieved goals without a projection range", () => {
    const result = projectGoalCompletion(
      goal({ metric: "single", targetValue: 60_000 }),
      timeSeries(Array.from({ length: 15 }, (_, index) => 70_000 - index * 1000)),
    );

    expect(result.status).toBe("achieved");
    expect(result.note).toContain("Target reached");
    expect(result).not.toHaveProperty("optimisticMsOrDays");
    expect(result).not.toHaveProperty("medianMsOrDays");
    expect(result).not.toHaveProperty("conservativeMsOrDays");
  });

  it("projects a range for lower-is-better goals on track", () => {
    const result = projectGoalCompletion(
      goal({ metric: "single", targetValue: 60_000 }),
      timeSeries(Array.from({ length: 15 }, (_, index) => 80_000 - index * 1000)),
    );

    expect(result.status).toBe("on_track");
    expect(result.optimisticMsOrDays).toBe(4.5);
    expect(result.medianMsOrDays).toBe(6);
    expect(result.conservativeMsOrDays).toBe(9);
    expect(result.optimisticMsOrDays!).toBeLessThan(result.medianMsOrDays!);
    expect(result.medianMsOrDays!).toBeLessThan(
      result.conservativeMsOrDays!,
    );
    expect(result.note).toContain("Optimistic");
    expect(result.note).toContain("current rolling-median pace");
  });

  it("projects a range for higher-is-better goals on track", () => {
    const result = projectGoalCompletion(
      goal({ metric: "memoRetention", targetValue: 100 }),
      timeSeries(Array.from({ length: 15 }, (_, index) => 10 + index * 5)),
    );

    expect(result.status).toBe("on_track");
    expect(result.optimisticMsOrDays).toBe(3);
    expect(result.medianMsOrDays).toBe(4);
    expect(result.conservativeMsOrDays).toBe(6);
  });

  it("reports stalled goals when recent medians are flat or time has no spread", () => {
    const flat = projectGoalCompletion(
      goal({ metric: "single", targetValue: 60_000 }),
      timeSeries(Array.from({ length: 15 }, () => 70_000)),
    );
    expect(flat.status).toBe("stalled");
    expect(flat.note).toContain("flat");
    expect(flat).not.toHaveProperty("medianMsOrDays");

    const sameTimestamp = projectGoalCompletion(
      goal({ metric: "single", targetValue: 60_000 }),
      timeSeries(
        Array.from({ length: 15 }, (_, index) => 90_000 - index * 1000),
        SERIES_START,
        0,
      ),
    );
    expect(sameTimestamp.status).toBe("stalled");
    expect(sameTimestamp).not.toHaveProperty("medianMsOrDays");
  });

  it("reports regressing goals moving away from the target", () => {
    const lowerIsBetter = projectGoalCompletion(
      goal({ metric: "single", targetValue: 60_000 }),
      timeSeries(Array.from({ length: 15 }, (_, index) => 70_000 + index * 1000)),
    );
    expect(lowerIsBetter.status).toBe("regressing");
    expect(lowerIsBetter.note).toContain("moving away");
    expect(lowerIsBetter).not.toHaveProperty("medianMsOrDays");

    const higherIsBetter = projectGoalCompletion(
      goal({ metric: "memoRetention", targetValue: 100 }),
      timeSeries(Array.from({ length: 15 }, (_, index) => 90 - index * 5)),
    );
    expect(higherIsBetter.status).toBe("regressing");
  });
});
