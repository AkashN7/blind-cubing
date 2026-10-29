export type SolveTimerMode = "single" | "multi";

export type SolveTimerPhase =
  | "idle"
  | "holding"
  | "ready"
  | "memo"
  | "exec"
  | "stopped";

export interface SolveTimerResult {
  totalTimeMs: number;
  memoTimeMs: number | null;
  execTimeMs: number | null;
  mode: SolveTimerMode;
}

export interface SolveTimerState {
  phase: SolveTimerPhase;
  mode: SolveTimerMode;
  holdStartedAt: number | null;
  memoStartedAt: number | null;
  execStartedAt: number | null;
  memoTimeMs: number | null;
  execTimeMs: number | null;
  result: SolveTimerResult | null;
}

export type SolveTimerAction =
  | { type: "press"; now: number; mode: SolveTimerMode }
  | { type: "release"; now: number; holdDurationMs: number }
  | { type: "holdComplete" }
  | { type: "reset" };

export const initialSolveTimerState: SolveTimerState = {
  phase: "idle",
  mode: "multi",
  holdStartedAt: null,
  memoStartedAt: null,
  execStartedAt: null,
  memoTimeMs: null,
  execTimeMs: null,
  result: null,
};

function startTiming(state: SolveTimerState, now: number): SolveTimerState {
  if (state.mode === "multi") {
    return {
      ...state,
      phase: "memo",
      holdStartedAt: null,
      memoStartedAt: now,
      execStartedAt: null,
      memoTimeMs: null,
      execTimeMs: null,
      result: null,
    };
  }

  return {
    ...state,
    phase: "exec",
    holdStartedAt: null,
    memoStartedAt: null,
    execStartedAt: now,
    memoTimeMs: null,
    execTimeMs: null,
    result: null,
  };
}

export function solveTimerReducer(
  state: SolveTimerState,
  action: SolveTimerAction,
): SolveTimerState {
  switch (action.type) {
    case "reset":
      return { ...initialSolveTimerState, mode: state.mode };

    case "holdComplete":
      if (state.phase !== "holding") return state;
      return { ...state, phase: "ready", holdStartedAt: null };

    case "press": {
      if (state.phase === "idle" || state.phase === "stopped") {
        return {
          ...initialSolveTimerState,
          mode: action.mode,
          phase: "holding",
          holdStartedAt: action.now,
        };
      }

      if (state.phase === "memo" && state.memoStartedAt !== null) {
        return {
          ...state,
          phase: "exec",
          memoTimeMs: action.now - state.memoStartedAt,
          execStartedAt: action.now,
        };
      }

      if (state.phase === "exec" && state.execStartedAt !== null) {
        const execTimeMs = action.now - state.execStartedAt;
        const memoTimeMs = state.memoTimeMs;
        const reportedExecTimeMs = state.mode === "multi" ? execTimeMs : null;
        const totalTimeMs = (memoTimeMs ?? 0) + execTimeMs;

        return {
          ...state,
          phase: "stopped",
          holdStartedAt: null,
          memoStartedAt: null,
          execStartedAt: null,
          execTimeMs: reportedExecTimeMs,
          result: {
            totalTimeMs,
            memoTimeMs: state.mode === "multi" ? memoTimeMs : null,
            execTimeMs: reportedExecTimeMs,
            mode: state.mode,
          },
        };
      }

      return state;
    }

    case "release": {
      if (state.phase === "holding" && state.holdStartedAt !== null) {
        const elapsed = action.now - state.holdStartedAt;
        if (elapsed < action.holdDurationMs) {
          return { ...initialSolveTimerState, mode: state.mode };
        }
        return startTiming(state, action.now);
      }

      if (state.phase === "ready") {
        return startTiming(state, action.now);
      }

      return state;
    }

    default:
      return state;
  }
}
