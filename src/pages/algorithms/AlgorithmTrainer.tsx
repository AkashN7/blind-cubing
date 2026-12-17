import {
  ArrowLeft,
  Brain,
  ChevronLeft,
  ChevronRight,
  Eye,
  LoaderCircle,
  Undo2,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { AlgorithmSolveDetailsDialog } from "@/components/AlgorithmSolveDetailsDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AlgorithmStatus, Solve } from "@/db/database";
import {
  useAlgorithms,
  useResolvedAlgorithmSubsets,
  useSessionSolves,
} from "@/db/hooks";
import { tokenizeAlgorithmNotation } from "@/lib/algorithms/algorithm-notation";
import {
  applyHintReview,
  deleteAlgorithmSolve,
  getOrCreateAlgorithmSession,
  markAlgorithmAttemptFailed,
  recordAlgorithmAttempt,
  recordHintedAttempt,
} from "@/lib/algorithms/algorithm-training";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import { formatReviewDue } from "@/lib/algorithms/spaced-repetition";
import { applyPenaltyToTime, formatDuration } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";
import { useSessionStore } from "@/stores/session-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useTrainerStore } from "@/stores/trainer-store";
import { useFlashcardOrder } from "@/lib/training/useFlashcardOrder";

const STATUS_LABELS: Record<AlgorithmStatus, string> = {
  new: "New",
  learning: "Learning",
  reviewing: "Reviewing",
  mastered: "Mastered",
};

type TrainerPhase = "idle" | "holding" | "running";
type AlgorithmTimerState = "ready" | "hold" | "release" | "execute";

const TIMER_STATE_LABEL: Record<AlgorithmTimerState, string> = {
  ready: "Ready",
  hold: "Hold",
  release: "Release",
  execute: "Execute",
};

const TIMER_STATE_DOT_CLASS: Record<AlgorithmTimerState, string> = {
  ready: "bg-muted-foreground/50",
  hold: "animate-pulse bg-destructive",
  release: "bg-emerald-500",
  execute: "bg-primary",
};

const TIMER_STATE_SURFACE_CLASS: Record<AlgorithmTimerState, string> = {
  ready: "bg-muted/30",
  hold: "border-destructive/50 bg-destructive/5",
  release: "border-emerald-500/50 bg-emerald-500/5",
  execute: "border-primary/40 bg-primary/5",
};

const SESSION_GRID =
  "grid grid-cols-[1.5rem_4.5rem_minmax(0,1fr)] items-center gap-1";

type AlgorithmOutcome = "success" | "fail" | "revealed";

interface LastResult {
  algorithmId: string;
  target: string;
  algorithm: string;
  timeMs: number;
  isNewBest: boolean;
  hintUsed: boolean;
  outcome: AlgorithmOutcome;
  solveId?: number;
}

export function AlgorithmTrainer() {
  const algorithms = useAlgorithms();
  const algorithmList = useMemo(() => algorithms ?? [], [algorithms]);
  const {
    subsets,
    loaded: subsetsLoaded,
  } = useResolvedAlgorithmSubsets(algorithmList);
  const flashcardOrder = useSettingsStore((state) => state.flashcardOrder);
  const timerHoldDurationMs = useSettingsStore((state) => state.timerHoldDurationMs);
  const activeSubsetId = useTrainerStore((state) => state.activeAlgorithmSubsetId);
  const setActiveSubsetId = useTrainerStore((state) => state.setActiveAlgorithmSubsetId);
  const activeAlgorithmSessionId = useSessionStore(
    (state) => state.activeAlgorithmSessionId,
  );
  const setActiveAlgorithmSessionId = useSessionStore(
    (state) => state.setActiveAlgorithmSessionId,
  );

  const [phase, setPhase] = useState<TrainerPhase>("idle");
  const [displayMs, setDisplayMs] = useState(0);
  const [holdArmed, setHoldArmed] = useState(false);
  const [revealedCount, setRevealedCount] = useState(0);
  const [lastResult, setLastResult] = useState<LastResult | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [selectedSolve, setSelectedSolve] = useState<Solve | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const sessionPromiseRef = useRef<Promise<string> | null>(null);
  const holdStartedAtRef = useRef<number | null>(null);
  const runStartedAtRef = useRef<number | null>(null);
  const recordedCardRef = useRef<string | null>(null);
  const spaceDownRef = useRef(false);

  const activeSubset = subsets.find((subset) => subset.id === activeSubsetId);

  // A selected custom subset may not be available until the subsets query
  // resolves. Wait for it before filtering or initializing a flashcard, so the
  // first card cannot come from outside the eventual subset.
  const activeSubsetReady =
    activeSubsetId === null ||
    activeSubset !== undefined ||
    subsetsLoaded;
  const isLoading = algorithms === undefined || !activeSubsetReady;

  useEffect(() => {
    if (
      activeSubsetId &&
      subsetsLoaded &&
      !subsets.some((subset) => subset.id === activeSubsetId)
    ) {
      setActiveSubsetId(null);
    }
  }, [activeSubsetId, setActiveSubsetId, subsets, subsetsLoaded]);

  const filteredAlgorithms = useMemo(() => {
    if (!activeSubsetReady) return [];
    const subsetIds = activeSubset ? new Set(activeSubset.items) : null;
    return algorithmList.filter(
      (algorithm) => !subsetIds || subsetIds.has(algorithm.id),
    );
  }, [activeSubset, activeSubsetReady, algorithmList]);

  const {
    currentItem: activeAlgorithm,
    canGoPrevious,
    canGoNext,
    goNext: advance,
    goPrevious,
  } = useFlashcardOrder({
    items: filteredAlgorithms,
    flashcardOrder,
    // Null represents the all-algorithms set, so every subset change is a distinct key.
    resetKey: activeSubsetId,
  });

  const activeAlgorithmRef = useRef(activeAlgorithm);
  activeAlgorithmRef.current = activeAlgorithm;

  const moves = useMemo(
    () => (activeAlgorithm ? tokenizeAlgorithmNotation(activeAlgorithm.algorithm) : []),
    [activeAlgorithm],
  );

  const phaseRef = useRef<TrainerPhase>(phase);
  phaseRef.current = phase;

  useEffect(() => {
    setRevealedCount(0);
    // Keep the last result visible after the trainer advances to the next
    // card. It is cleared when the next timed attempt begins.
    recordedCardRef.current = null;
  }, [activeAlgorithm?.id]);

  const ensureSessionId = useCallback(async () => {
    if (!sessionPromiseRef.current) {
      sessionPromiseRef.current = getOrCreateAlgorithmSession(
        activeAlgorithmSessionId,
      ).then((id) => {
        setActiveAlgorithmSessionId(id);
        return id;
      });
    }
    const id = await sessionPromiseRef.current;
    setSessionId(id);
    return id;
  }, [activeAlgorithmSessionId, setActiveAlgorithmSessionId]);

  useEffect(() => {
    void ensureSessionId().catch(() => {
      toast.error("Could not start a training session.");
    });
  }, [ensureSessionId]);

  useEffect(() => {
    if (phase !== "running") return;

    let rafId = 0;
    const tick = () => {
      setDisplayMs(performance.now() - (runStartedAtRef.current ?? performance.now()));
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [phase]);

  useEffect(() => {
    if (phase !== "holding") return;

    const startedAt = holdStartedAtRef.current;
    if (startedAt === null) return;

    let rafId = 0;
    let timeoutId = 0;
    let armed = false;

    // Derive arming from the elapsed hold time on every frame, with a timeout
    // fallback for browsers that throttle animation frames. This avoids a
    // missed or delayed one-shot timeout leaving the release prompt stuck.
    const armWhenReady = () => {
      if (
        armed ||
        phaseRef.current !== "holding" ||
        holdStartedAtRef.current !== startedAt
      ) {
        return true;
      }

      if (performance.now() - startedAt >= timerHoldDurationMs) {
        armed = true;
        setHoldArmed(true);
        return true;
      }

      return false;
    };

    if (!armWhenReady()) {
      const tick = () => {
        if (!armWhenReady()) {
          rafId = window.requestAnimationFrame(tick);
        }
      };

      rafId = window.requestAnimationFrame(tick);
      timeoutId = window.setTimeout(
        armWhenReady,
        Math.max(0, timerHoldDurationMs - (performance.now() - startedAt)),
      );
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
    };
  }, [phase, timerHoldDurationMs]);

  const sessionSolves = useSessionSolves(sessionId);
  const sessionAttempts = useMemo(() => sessionSolves ?? [], [sessionSolves]);

  const handleUndoLastSolve = async () => {
    const latest = sessionAttempts[0];
    if (!latest?.id) return;
    if (!window.confirm("Remove the last solve? This cannot be undone.")) return;

    try {
      await deleteAlgorithmSolve(latest.id);
      if (selectedSolve?.id === latest.id) {
        setSelectedSolve(null);
        setDetailsOpen(false);
      }
      toast.success("Removed the last solve.");
    } catch {
      toast.error("Could not remove the last solve.");
    }
  };

  const algorithmTargetById = useMemo(
    () =>
      new Map(
        algorithmList.map((algorithm) => [algorithm.id, algorithm.target]),
      ),
    [algorithmList],
  );

  const cancelHold = useCallback(() => {
    holdStartedAtRef.current = null;
    setHoldArmed(false);
    setPhase("idle");
    phaseRef.current = "idle";
  }, []);

  const beginHold = useCallback(() => {
    holdStartedAtRef.current = performance.now();
    setLastResult(null);
    setHoldArmed(false);
    setPhase("holding");
    phaseRef.current = "holding";
  }, []);

  const startRunning = useCallback(() => {
    runStartedAtRef.current = performance.now();
    setDisplayMs(0);
    setPhase("running");
    phaseRef.current = "running";
  }, []);

  const stepCard = useCallback((offset: number) => {
    if (offset > 0) {
      advance();
    } else if (offset < 0) {
      goPrevious();
    }
  }, [advance, goPrevious]);

  const finishRun = useCallback(
    (elapsedMs: number) => {
      const currentAlgorithm = activeAlgorithmRef.current;
      if (!currentAlgorithm) return;
      const wasRevealed = recordedCardRef.current === currentAlgorithm.id;
      const algorithmId = currentAlgorithm.id;
      const target = currentAlgorithm.target;
      const algorithm = currentAlgorithm.algorithm;

      // Show the finished time immediately, like the timer page, and keep it
      // visible until the next timed attempt starts.
      setLastResult({
        algorithmId,
        target,
        algorithm,
        timeMs: elapsedMs,
        isNewBest: false,
        hintUsed: wasRevealed,
        outcome: wasRevealed ? "revealed" : "success",
      });

      // Capture values before any state changes
      const sessionPromise = ensureSessionId();

      sessionPromise.then((session) => {
        if (wasRevealed) {
          recordHintedAttempt(algorithmId, session, elapsedMs).then((solveId) => {
            setLastResult({
              algorithmId,
              target,
              algorithm,
              timeMs: elapsedMs,
              isNewBest: false,
              hintUsed: true,
              outcome: "revealed",
              solveId: solveId ?? undefined,
            });
            advance();
          });
        } else {
          recordAlgorithmAttempt(algorithmId, session, elapsedMs).then((outcome) => {
            setLastResult({
              algorithmId,
              target,
              algorithm,
              timeMs: elapsedMs,
              isNewBest: outcome?.isNewBest ?? false,
              hintUsed: false,
              outcome: "success",
              solveId: outcome?.solveId,
            });
            advance();
          });
        }
      }).catch(() => {
        toast.error("Could not record this attempt.");
      });
    },
    [advance, ensureSessionId],
  );

  const recordHint = useCallback(async (): Promise<boolean> => {
    if (!activeAlgorithm) return false;
    try {
      const session = await ensureSessionId();
      await applyHintReview(activeAlgorithm.id, session);
      return true;
    } catch {
      toast.error("Could not record the hint.");
      return false;
    }
  }, [activeAlgorithm, ensureSessionId]);

  const markLastAttemptFailed = useCallback(async () => {
    if (
      !lastResult ||
      lastResult.outcome !== "success" ||
      lastResult.solveId === undefined
    ) {
      return;
    }
    const solveId = lastResult.solveId;
    try {
      await markAlgorithmAttemptFailed(solveId);
      setLastResult((current) =>
        current?.solveId === solveId
          ? { ...current, outcome: "fail", isNewBest: false }
          : current,
      );
      toast.success("Marked attempt as failed.");
    } catch {
      toast.error("Could not mark the attempt as failed.");
    }
  }, [lastResult]);

  const stopTimerIfRunning = useCallback(() => {
    if (phaseRef.current === "running" && runStartedAtRef.current !== null) {
      const elapsed = performance.now() - runStartedAtRef.current;
      runStartedAtRef.current = null;
      setPhase("idle");
      setDisplayMs(0);
      return elapsed;
    }
    if (phaseRef.current === "holding") {
      cancelHold();
      setPhase("idle");
    }
    return 0;
  }, [cancelHold]);

  const markRevealed = useCallback(() => {
    if (!activeAlgorithm || recordedCardRef.current === activeAlgorithm.id) return;
    recordedCardRef.current = activeAlgorithm.id;
    void recordHint().then((recorded) => {
      if (!recorded) recordedCardRef.current = null;
    });
  }, [activeAlgorithm, recordHint]);

  const revealFull = useCallback(() => {
    if (!activeAlgorithm || moves.length === 0) return;
    stopTimerIfRunning();
    markRevealed();
    setRevealedCount(moves.length);
  }, [activeAlgorithm, markRevealed, moves.length, stopTimerIfRunning]);

  const revealNextMove = useCallback(() => {
    if (!activeAlgorithm || moves.length === 0 || revealedCount >= moves.length) return;
    stopTimerIfRunning();
    markRevealed();
    setRevealedCount((count) => Math.min(count + 1, moves.length));
  }, [activeAlgorithm, markRevealed, moves.length, revealedCount, stopTimerIfRunning]);

  const hideLastMove = useCallback(() => {
    setRevealedCount((count) => Math.max(count - 1, 0));
  }, []);

  // Refs for all callbacks used in the keydown effect to avoid re-registration on algorithm change
  const advanceRef = useRef(advance);
  advanceRef.current = advance;

  const beginHoldRef = useRef(beginHold);
  beginHoldRef.current = beginHold;

  const cancelHoldRef = useRef(cancelHold);
  cancelHoldRef.current = cancelHold;

  const finishRunRef = useRef(finishRun);
  finishRunRef.current = finishRun;

  const goPreviousRef = useRef(goPrevious);
  goPreviousRef.current = goPrevious;

  const revealFullRef = useRef(revealFull);
  revealFullRef.current = revealFull;

  const revealNextMoveRef = useRef(revealNextMove);
  revealNextMoveRef.current = revealNextMove;

  const startRunningRef = useRef(startRunning);
  startRunningRef.current = startRunning;

  const stepCardRef = useRef(stepCard);
  stepCardRef.current = stepCard;

  const canGoPreviousRef = useRef(canGoPrevious);
  canGoPreviousRef.current = canGoPrevious;

  const canGoNextRef = useRef(canGoNext);
  canGoNextRef.current = canGoNext;

  const hideLastMoveRef = useRef(hideLastMove);
  hideLastMoveRef.current = hideLastMove;

  const markLastAttemptFailedRef = useRef(markLastAttemptFailed);
  markLastAttemptFailedRef.current = markLastAttemptFailed;

  useEffect(() => {
    // Space is reserved for the timer on this page, including when a trainer
    // button has focus (which would otherwise scroll or activate the button).
    // Typing controls and open dialogs/menus keep their normal behavior.
    const isFormOrOverlayTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement
      && (
        target.isContentEditable
        || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
        || target.closest(
          '[role="dialog"], [role="listbox"], [role="menu"], [data-radix-popper-content-wrapper]',
        ) !== null
      );

    const isBlockedShortcutTarget = (target: EventTarget | null) =>
      isFormOrOverlayTarget(target)
      || (target instanceof HTMLElement && target.tagName === "BUTTON");

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey) return;

      if (event.code === "Space" && !event.altKey) {
        if (isFormOrOverlayTarget(event.target)) return;
        event.preventDefault();

        const currentAlgorithm = activeAlgorithmRef.current;
        if (!currentAlgorithm) return;

        // If the initial keydown happened before this page was listening,
        // auto-repeat may be the first Space event we observe. Start the hold
        // from the first event we see, but never treat repeats from an
        // already-observed press as a new hold.
        if (event.repeat && spaceDownRef.current) return;
        spaceDownRef.current = true;

        if (phaseRef.current === "running") {
          if (event.repeat) return;
          const elapsed = performance.now() - (runStartedAtRef.current ?? performance.now());
          runStartedAtRef.current = null;
          setPhase("idle");
          phaseRef.current = "idle";
          setDisplayMs(elapsed);
          finishRunRef.current(elapsed);
          return;
        }

        if (phaseRef.current === "holding") return;

        beginHoldRef.current();
        return;
      }

      if (event.altKey) {
        if (isBlockedShortcutTarget(event.target)) return;
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          if (canGoPreviousRef.current) stepCardRef.current(-1);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          if (canGoNextRef.current) stepCardRef.current(1);
        }
        return;
      }

      if (event.repeat) return;
      if (isBlockedShortcutTarget(event.target)) return;
      if (event.key === "Shift") return;

      if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        markLastAttemptFailedRef.current();
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        cancelHoldRef.current();
        runStartedAtRef.current = null;
        setPhase("idle");
        phaseRef.current = "idle";
        setDisplayMs(0);
        setLastResult(null);
        return;
      }

      if (event.key === "Tab" && !event.shiftKey) {
        event.preventDefault();
        revealFullRef.current();
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        revealNextMoveRef.current();
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        hideLastMoveRef.current();
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      spaceDownRef.current = false;
      if (isFormOrOverlayTarget(event.target)) return;
      event.preventDefault();
      if (phaseRef.current !== "holding") return;

      const holdElapsed = performance.now() - (holdStartedAtRef.current ?? performance.now());
      cancelHoldRef.current();

      if (holdElapsed >= timerHoldDurationMs) {
        startRunningRef.current();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [timerHoldDurationMs]);

  const selectedAlgorithm = useMemo(
    () =>
      selectedSolve?.algorithmId
        ? (algorithms ?? []).find((algorithm) => algorithm.id === selectedSolve.algorithmId) ?? null
        : null,
    [algorithms, selectedSolve],
  );

  if (!activeAlgorithm) {
    if (isLoading) {
      return (
        <div className="mx-auto w-full max-w-xl space-y-4">
          <div className="space-y-2">
            <Button variant="ghost" size="sm" asChild className="-ml-2">
              <Link to="/algorithms">
                <ArrowLeft className="size-4" />
                Back to algorithm manager
              </Link>
            </Button>
            <h1 className="text-2xl font-semibold tracking-tight">Algorithm trainer</h1>
          </div>
          <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
            <LoaderCircle className="size-5 animate-spin" />
            Loading algorithms…
          </div>
        </div>
      );
    }

    return (
      <div className="mx-auto w-full max-w-xl space-y-4">
        <div className="space-y-2">
          <Button variant="ghost" size="sm" asChild className="-ml-2">
            <Link to="/algorithms">
              <ArrowLeft className="size-4" />
              Back to algorithm manager
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">Algorithm trainer</h1>
          <p className="text-muted-foreground">
            No algorithms are available{activeSubset ? " in the selected subset" : ""}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select
            value={activeSubsetId ?? "all"}
            onValueChange={(value) => setActiveSubsetId(value === "all" ? null : value)}
          >
            <SelectTrigger className="w-48" aria-label="Select algorithm training subset">
              <SelectValue placeholder="All algorithms" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All algorithms</SelectItem>
              {subsets.map((subset) => (
                <SelectItem key={subset.id} value={subset.id}>
                  {subset.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    );
  }

  const revealedCurrentCard = revealedCount > 0;
  const timerDisplay =
    phase === "running"
      ? formatDuration(displayMs)
      : lastResult
        ? formatDuration(lastResult.timeMs)
        : "0.00s";
  const phaseHint =
    phase === "running"
      ? "Press Space to stop · Esc discards the run"
      : phase === "holding"
        ? holdArmed
          ? "Release Space to start the timer."
          : "Keep holding Space…"
        : revealedCurrentCard
          ? "Hold Space to time the revealed algorithm."
          : "Hold Space, then release to start.";
  const timerState: AlgorithmTimerState =
    phase === "running"
      ? "execute"
      : phase === "holding"
        ? holdArmed
          ? "release"
          : "hold"
        : "ready";

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="space-y-2">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link to="/algorithms">
            <ArrowLeft className="size-4" />
            Back to algorithm manager
          </Link>
        </Button>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Algorithm trainer</h1>
            <p className="text-sm text-muted-foreground">
              Time your execution of{" "}
              {activeSubset ? `the ${activeSubset.name} subset` : "all algorithms"}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={activeSubsetId ?? "all"}
              onValueChange={(value) => setActiveSubsetId(value === "all" ? null : value)}
            >
              <SelectTrigger className="w-48" aria-label="Select algorithm training subset">
                <SelectValue placeholder="All algorithms" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All algorithms</SelectItem>
                {subsets.map((subset) => (
                  <SelectItem key={subset.id} value={subset.id}>
                    {subset.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="rounded-full border px-2 py-1 text-sm text-muted-foreground">
              {filteredAlgorithms.length} available
            </span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_16rem]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Brain className="size-4" />
              {activeAlgorithm.target}
            </CardTitle>
            <CardDescription>
              {METHOD_LABELS[activeAlgorithm.method]} · {activeAlgorithm.pieceType} · buffer{" "}
              {activeAlgorithm.buffer} · {STATUS_LABELS[activeAlgorithm.status]} ·{" "}
              {activeAlgorithm.nextReviewAt === undefined
                ? "new card"
                : formatReviewDue(activeAlgorithm.nextReviewAt)}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="relative">
<Button
               type="button"
               variant="outline"
               size="icon"
               aria-label="Previous pair"
               className="absolute left-0 top-1/2 z-10 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full"
               disabled={!canGoPrevious}
               onClick={(event) => {
                 event.currentTarget.blur();
                 stepCard(-1);
               }}
             >
               <ChevronLeft />
             </Button>
              <div className="rounded-xl border border-dashed bg-muted/40 p-6 text-center">
                <div className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
                  Target
                </div>
                <div className="mt-4 text-4xl font-semibold tracking-tight">
                  {activeAlgorithm.target}
                </div>
                <div className="mt-2 text-sm text-muted-foreground">
                  Execute the algorithm on your cube.
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Next pair"
                className="absolute right-0 top-1/2 z-10 h-8 w-8 translate-x-1/2 -translate-y-1/2 rounded-full"
                disabled={!canGoNext}
                onClick={(event) => {
                  event.currentTarget.blur();
                  stepCard(1);
                }}
              >
                <ChevronRight />
              </Button>
            </div>

            <div
              role="group"
              aria-label="Algorithm timer"
              className={cn(
                "flex h-52 flex-col items-center justify-center gap-1 rounded-xl border bg-card p-3 text-center transition-colors",
                TIMER_STATE_SURFACE_CLASS[timerState],
              )}
            >
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground"
              >
                <span
                  className={cn(
                    "size-2 rounded-full",
                    TIMER_STATE_DOT_CLASS[timerState],
                  )}
                />
                {TIMER_STATE_LABEL[timerState]}
              </div>
              <div
                className={cn(
                  "font-mono text-5xl leading-none tabular-nums tracking-tight md:text-6xl",
                  phase === "idle" && !lastResult && "text-muted-foreground",
                )}
              >
                {timerDisplay}
              </div>
              <div
                data-testid="timer-result-badges"
                className="flex min-h-6 flex-wrap items-center justify-center gap-1.5"
              >
                {lastResult && (
                  <>
                    {lastResult.isNewBest && (
                      <span className="inline-block rounded-full border border-emerald-600/40 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                        New PB!
                      </span>
                    )}
                    {lastResult.hintUsed && (
                      <span className="inline-block rounded-full border border-amber-600/40 bg-amber-500/10 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-amber-700 dark:text-amber-300">
                        Hint used
                      </span>
                    )}
                    {lastResult.outcome === "fail" && (
                      <span className="inline-block rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-destructive">
                        Failed
                      </span>
                    )}
                    {lastResult.outcome === "success" &&
                      lastResult.solveId !== undefined && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 px-2 text-xs"
                          aria-label="Mark failed"
                          onClick={(event) => {
                            event.currentTarget.blur();
                            void markLastAttemptFailed();
                          }}
                        >
                          <XCircle className="size-3.5" />
                          Mark failed
                        </Button>
                      )}
                  </>
                )}
              </div>
              <div
                data-testid="timer-result"
                className="flex min-h-4 max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5"
              >
                {lastResult && (
                  <>
                    <span className="text-xs uppercase tracking-wide text-muted-foreground">
                      {lastResult.target}
                    </span>
                    <span
                      className="min-w-0 break-words font-mono text-xs"
                      title={lastResult.algorithm}
                    >
                      {lastResult.algorithm}
                    </span>
                  </>
                )}
              </div>
              <p
                className="w-full truncate text-xs text-muted-foreground"
                title={phaseHint}
              >
                {phaseHint}
              </p>
            </div>
            {revealedCount > 0 && (
              <div className="rounded-lg border bg-background p-4">
                <div className="mb-2 flex items-center justify-between text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  <span>Algorithm</span>
                  <span>
                    {revealedCount}/{moves.length} moves revealed
                  </span>
                </div>
                <div className="font-mono text-base leading-relaxed">
                  {moves.slice(0, revealedCount).join(" ")}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={(event) => {
                  event.currentTarget.blur();
                  revealFull();
                }}
              >
                <Eye className="size-4" />
                Show algorithm
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="flex h-96 min-h-0 flex-col overflow-hidden xl:h-[32rem]">
          <CardHeader className="shrink-0 gap-0 border-b px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm">Solves</CardTitle>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={sessionAttempts.length === 0}
                onClick={() => void handleUndoLastSolve()}
              >
                <Undo2 className="size-4" />
                Undo last
              </Button>
            </div>
            <CardDescription className="mt-1 text-xs">
              {sessionAttempts.length}{" "}
              {sessionAttempts.length === 1 ? "solve" : "solves"} in session
            </CardDescription>
          </CardHeader>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <div
              className={cn(
                SESSION_GRID,
                "sticky top-0 z-10 border-b bg-card px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground",
              )}
            >
              <span>#</span>
              <span>Time</span>
              <span>Target</span>
            </div>

            {sessionAttempts.length === 0 ? (
              <p className="px-3 py-6 text-sm text-muted-foreground">
                No solves yet. Hold Space to time your first algorithm.
              </p>
            ) : (
              sessionAttempts.map((solve, index) => {
                const time = formatDuration(
                  applyPenaltyToTime(solve.totalTimeMs, solve.penalty),
                );
                const target =
                  algorithmTargetById.get(solve.algorithmId ?? "") ?? "-";
                const isDnf = solve.penalty === "DNF";

                return (
                  <button
                    key={solve.id ?? `${solve.timestamp}-${solve.totalTimeMs}`}
                    type="button"
                    onClick={() => {
                      setSelectedSolve(solve);
                      setDetailsOpen(true);
                    }}
                    className={cn(
                      SESSION_GRID,
                      "w-full border-b px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      index === 0 && "bg-muted/30",
                    )}
                    aria-label={`Solve ${sessionAttempts.length - index}: ${time}. Target ${target}. Open details.`}
                  >
                    <span className="text-muted-foreground">
                      {sessionAttempts.length - index}
                    </span>
                    <span
                      className={cn(
                        "flex min-w-0 items-center gap-1 font-mono font-medium tabular-nums",
                        isDnf && "text-destructive",
                      )}
                    >
                      <span className="truncate">{time}</span>
                      {solve.penalty === "+2" && (
                        <span className="rounded border border-amber-500/40 px-1 text-[9px] text-amber-600 dark:text-amber-400">
                          +2
                        </span>
                      )}
                    </span>
                    <span className="flex min-w-0 items-center gap-1">
                      <span className="truncate text-muted-foreground">
                        {target}
                      </span>
                      {solve.hintUsed && (
                        <span className="shrink-0 rounded border border-amber-500/40 px-1 text-[9px] text-amber-600 dark:text-amber-400">
                          Hint
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </Card>
      </div>

      <AlgorithmSolveDetailsDialog
        solve={selectedSolve}
        algorithm={selectedAlgorithm}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
      />
    </div>
  );
}
