import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, type Goal } from "@/db/database";
import {
  createGoal,
  deleteGoal,
  evaluateGoalProgress,
  updateGoal,
} from "./goals";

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
