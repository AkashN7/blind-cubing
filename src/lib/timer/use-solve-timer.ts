import { useCallback, useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/timer/solve-stats";
import {
  initialSolveTimerState,
  solveTimerReducer,
  type SolveTimerMode,
  type SolveTimerPhase,
  type SolveTimerResult,
  type SolveTimerState,
} from "@/lib/timer/solve-timer";

interface UseSolveTimerOptions {
  mode: SolveTimerMode;
  holdDurationMs: number;
  onComplete: (result: SolveTimerResult) => void;
  disabled?: boolean;
}

function isBlockedShortcutTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName) ||
      target.closest(
        '[role="dialog"], [role="listbox"], [role="menu"], [data-radix-popper-content-wrapper]',
      ) !== null)
  );
}

export function useSolveTimer({
  mode,
  holdDurationMs,
  onComplete,
  disabled = false,
}: UseSolveTimerOptions) {
  const [state, setState] = useState<SolveTimerState>(initialSolveTimerState);
  const stateRef = useRef(state);
  const onCompleteRef = useRef(onComplete);
  const timerRef = useRef<HTMLSpanElement | null>(null);
  const memoRef = useRef<HTMLSpanElement | null>(null);
  const execRef = useRef<HTMLSpanElement | null>(null);
  const holdProgressRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const apply = useCallback(
    (
      action:
        | { type: "press"; now: number; mode: SolveTimerMode }
        | { type: "release"; now: number; holdDurationMs: number }
        | { type: "holdComplete" }
        | { type: "reset" },
    ) => {
      const previous = stateRef.current;
      const next = solveTimerReducer(previous, action);
      if (next === previous) return;

      stateRef.current = next;
      setState(next);

      if (
        next.phase === "stopped" &&
        previous.phase !== "stopped" &&
        next.result !== null
      ) {
        onCompleteRef.current(next.result);
      }
    },
    [],
  );

  const press = useCallback(() => {
    if (disabled) return;
    apply({ type: "press", now: performance.now(), mode });
  }, [apply, disabled, mode]);

  const release = useCallback(() => {
    apply({ type: "release", now: performance.now(), holdDurationMs });
  }, [apply, holdDurationMs]);

  const cancel = useCallback(() => {
    apply({ type: "reset" });
  }, [apply]);

  useEffect(() => {
    if (state.phase !== "holding" || state.holdStartedAt === null) return;

    const elapsed = performance.now() - state.holdStartedAt;
    const timeoutId = window.setTimeout(
      () => apply({ type: "holdComplete" }),
      Math.max(0, holdDurationMs - elapsed),
    );
    return () => window.clearTimeout(timeoutId);
  }, [apply, holdDurationMs, state.holdStartedAt, state.phase]);

  const updateDisplay = useCallback((now: number) => {
    const current = stateRef.current;
    let totalTimeMs = 0;
    let memoTimeMs: number | null = null;
    let execTimeMs: number | null = null;
    let holdProgress = 0;

    if (current.phase === "holding" && current.holdStartedAt !== null) {
      holdProgress = Math.min(
        1,
        Math.max(0, (now - current.holdStartedAt) / holdDurationMs),
      );
    } else if (current.phase === "ready") {
      holdProgress = 1;
    } else if (current.phase === "memo" && current.memoStartedAt !== null) {
      totalTimeMs = now - current.memoStartedAt;
      memoTimeMs = totalTimeMs;
    } else if (current.phase === "exec" && current.execStartedAt !== null) {
      const execElapsed = now - current.execStartedAt;
      totalTimeMs = (current.memoTimeMs ?? 0) + execElapsed;
      memoTimeMs = current.memoTimeMs;
      execTimeMs = execElapsed;
    } else if (current.phase === "stopped" && current.result !== null) {
      totalTimeMs = current.result.totalTimeMs;
      memoTimeMs = current.result.memoTimeMs;
      execTimeMs = current.result.execTimeMs;
    }

    if (timerRef.current) {
      timerRef.current.textContent = formatDuration(totalTimeMs);
    }
    if (memoRef.current) {
      memoRef.current.textContent =
        memoTimeMs === null ? "--" : formatDuration(memoTimeMs);
    }
    if (execRef.current) {
      execRef.current.textContent =
        execTimeMs === null ? "--" : formatDuration(execTimeMs);
    }
    if (holdProgressRef.current) {
      holdProgressRef.current.style.transform = `scaleX(${holdProgress})`;
    }
  }, [holdDurationMs]);

  useEffect(() => {
    updateDisplay(performance.now());
    if (!["holding", "memo", "exec"].includes(state.phase)) return;

    let rafId = 0;
    const tick = () => {
      updateDisplay(performance.now());
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [state, updateDisplay]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || isBlockedShortcutTarget(event.target)) return;

      if (event.key === "Escape") {
        if (stateRef.current.phase === "idle") return;
        event.preventDefault();
        cancel();
        return;
      }

      if (event.code !== "Space") return;
      event.preventDefault();
      press();
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (
        event.code !== "Space" ||
        event.repeat ||
        isBlockedShortcutTarget(event.target)
      ) {
        return;
      }
      event.preventDefault();
      release();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [cancel, press, release]);

  return {
    state,
    phase: state.phase as SolveTimerPhase,
    press,
    release,
    cancel,
    timerRef,
    memoRef,
    execRef,
    holdProgressRef,
  };
}
