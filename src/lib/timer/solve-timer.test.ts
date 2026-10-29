import { describe, expect, it } from "vitest";
import {
  initialSolveTimerState,
  solveTimerReducer,
  type SolveTimerState,
} from "./solve-timer";

function press(
  state: SolveTimerState,
  now: number,
  mode: "single" | "multi" = "multi",
) {
  return solveTimerReducer(state, { type: "press", now, mode });
}

function release(state: SolveTimerState, now: number, holdDurationMs = 300) {
  return solveTimerReducer(state, {
    type: "release",
    now,
    holdDurationMs,
  });
}

describe("solve timer reducer", () => {
  it("cancels a hold that is released too early", () => {
    const holding = press(initialSolveTimerState, 1000);
    expect(holding.phase).toBe("holding");

    const idle = release(holding, 1200);
    expect(idle.phase).toBe("idle");
    expect(idle.result).toBeNull();
  });

  it("starts memo on release after the hold threshold", () => {
    const holding = press(initialSolveTimerState, 1000);
    const memo = release(holding, 1350);

    expect(memo.phase).toBe("memo");
    expect(memo.memoStartedAt).toBe(1350);
    expect(memo.memoTimeMs).toBeNull();
  });

  it("moves from ready to memo when holdComplete fires", () => {
    const holding = press(initialSolveTimerState, 1000);
    const ready = solveTimerReducer(holding, { type: "holdComplete" });
    expect(ready.phase).toBe("ready");

    const memo = release(ready, 2000);
    expect(memo.phase).toBe("memo");
    expect(memo.memoStartedAt).toBe(2000);
  });

  it("splits memo and execution then records both phases", () => {
    let state = press(initialSolveTimerState, 1000);
    state = release(state, 1300);
    state = press(state, 5300);

    expect(state.phase).toBe("exec");
    expect(state.memoTimeMs).toBe(4000);

    state = press(state, 9100);

    expect(state.phase).toBe("stopped");
    expect(state.result).toEqual({
      totalTimeMs: 7800,
      memoTimeMs: 4000,
      execTimeMs: 3800,
      mode: "multi",
    });
  });

  it("records a single-phase solve without split times", () => {
    let state = press(initialSolveTimerState, 1000, "single");
    state = release(state, 1400);

    expect(state.phase).toBe("exec");
    expect(state.memoTimeMs).toBeNull();

    state = press(state, 6400, "single");

    expect(state.phase).toBe("stopped");
    expect(state.result).toEqual({
      totalTimeMs: 5000,
      memoTimeMs: null,
      execTimeMs: null,
      mode: "single",
    });
  });

  it("ignores early release and resets to the current mode", () => {
    const holding = press(initialSolveTimerState, 1000, "single");
    const idle = release(holding, 1100);

    expect(idle.phase).toBe("idle");
    expect(idle.mode).toBe("single");
  });

  it("starts a new attempt from stopped and resets cleanly", () => {
    let state = press(initialSolveTimerState, 1000);
    state = release(state, 1300);
    state = press(state, 2300);
    state = press(state, 3300);
    expect(state.phase).toBe("stopped");

    const next = press(state, 4000);
    expect(next.phase).toBe("holding");
    expect(next.result).toBeNull();

    const reset = solveTimerReducer(next, { type: "reset" });
    expect(reset.phase).toBe("idle");
    expect(reset.mode).toBe("multi");
  });
});
