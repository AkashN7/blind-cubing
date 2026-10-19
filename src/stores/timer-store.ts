import { create } from "zustand";

export type TimerPhase =
  | "idle"
  | "holding"
  | "ready"
  | "memo"
  | "exec"
  | "stopped";

interface TimerStoreState {
  phase: TimerPhase;
  elapsedMs: number;
  memoMs: number | null;
  execMs: number | null;
  setPhase: (phase: TimerPhase) => void;
  reset: () => void;
}

export const useTimerStore = create<TimerStoreState>((set) => ({
  phase: "idle",
  elapsedMs: 0,
  memoMs: null,
  execMs: null,
  setPhase: (phase) => set({ phase }),
  reset: () =>
    set({ phase: "idle", elapsedMs: 0, memoMs: null, execMs: null }),
}));
