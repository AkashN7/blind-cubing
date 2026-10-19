import { Brain, ChevronLeft, ChevronRight, Eye, History } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { AlgorithmSolveDetailsDialog } from "@/components/AlgorithmSolveDetailsDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AlgorithmStatus, Solve } from "@/db/database";
import { useAlgorithms, useSessionSolves, useSubsets } from "@/db/hooks";
import { tokenizeAlgorithmNotation } from "@/lib/algorithms/algorithm-notation";
import { applyHintReview, createAlgorithmSession, recordAlgorithmAttempt, recordHintedAttempt } from "@/lib/algorithms/algorithm-training";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import { formatReviewDue } from "@/lib/algorithms/spaced-repetition";
import { formatDuration } from "@/lib/timer/solve-stats";
import { useSettingsStore } from "@/stores/settings-store";
import { useTrainerStore } from "@/stores/trainer-store";

const STATUS_LABELS: Record<AlgorithmStatus, string> = {
  new: "New",
  learning: "Learning",
  reviewing: "Reviewing",
  mastered: "Mastered",
};

type TrainerPhase = "idle" | "holding" | "running";

interface LastResult {
  target: string;
  timeMs: number;
  isNewBest: boolean;
  hintUsed: boolean;
}

export function AlgorithmTrainer() {
  const algorithms = useAlgorithms();
  const subsetQuery = useSubsets("algorithm");
  const subsets = useMemo(() => subsetQuery ?? [], [subsetQuery]);
  const flashcardOrder = useSettingsStore((state) => state.flashcardOrder);
  const timerHoldDurationMs = useSettingsStore((state) => state.timerHoldDurationMs);
  const activeSubsetId = useTrainerStore((state) => state.activeAlgorithmSubsetId);
  const setActiveSubsetId = useTrainerStore((state) => state.setActiveAlgorithmSubsetId);

  const [phase, setPhase] = useState<TrainerPhase>("idle");
  const [displayMs, setDisplayMs] = useState(0);
  const [holdArmed, setHoldArmed] = useState(false);
  const [revealedCount, setRevealedCount] = useState(0);
  const [lastResult, setLastResult] = useState<LastResult | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [selectedSolve, setSelectedSolve] = useState<Solve | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const sessionPromiseRef = useRef<Promise<string> | null>(null);
  const holdTimeoutRef = useRef<number | null>(null);
  const holdStartedAtRef = useRef<number | null>(null);
  const runStartedAtRef = useRef<number | null>(null);
  const recordedCardRef = useRef<string | null>(null);

  const activeSubset = subsets.find((subset) => subset.id === activeSubsetId);

  const filteredAlgorithms = useMemo(() => {
    const subsetIds = activeSubset ? new Set(activeSubset.items) : null;
    return (algorithms ?? []).filter((algorithm) => !subsetIds || subsetIds.has(algorithm.id));
  }, [activeSubset, algorithms]);

  const orderKey = filteredAlgorithms
    .map((algorithm) =>
      flashcardOrder === "srs"
        ? `${algorithm.id}:${algorithm.status}:${algorithm.nextReviewAt ?? 0}:${algorithm.interval ?? 0}`
        : algorithm.id,
    )
    .join("|");
  const orderRef = useRef<{ key: string; ids: string[] } | null>(null);
  const currentOrderKey = `${flashcardOrder}:${orderKey}`;
  if (orderRef.current?.key !== currentOrderKey) {
    const nextIds = filteredAlgorithms.map((algorithm) => algorithm.id);

    if (flashcardOrder === "random") {
      for (let index = nextIds.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [nextIds[index], nextIds[swapIndex]] = [nextIds[swapIndex], nextIds[index]];
      }
    } else if (flashcardOrder === "srs") {
      const nextReviewById = new Map(
        filteredAlgorithms.map((algorithm) => [algorithm.id, algorithm.nextReviewAt ?? 0]),
      );
      nextIds.sort((left, right) => (nextReviewById.get(left) ?? 0) - (nextReviewById.get(right) ?? 0));
    }

    orderRef.current = { key: currentOrderKey, ids: nextIds };
  }
  const orderedIds = orderRef.current.ids;

  const [activeId, setActiveId] = useState<string | null>(null);
  const currentId = activeId && orderedIds.includes(activeId) ? activeId : orderedIds[0] ?? null;
  const activeAlgorithm = filteredAlgorithms.find((algorithm) => algorithm.id === currentId) ?? null;

  const moves = useMemo(
    () => (activeAlgorithm ? tokenizeAlgorithmNotation(activeAlgorithm.algorithm) : []),
    [activeAlgorithm],
  );

  const phaseRef = useRef<TrainerPhase>(phase);
  const currentIdRef = useRef<string | null>(currentId);
  phaseRef.current = phase;
  currentIdRef.current = currentId;

  useEffect(() => {
    if (currentId && activeId !== currentId) {
      setActiveId(currentId);
    }
  }, [activeId, currentId]);

  useEffect(() => {
    setRevealedCount(0);
    setLastResult(null);
    recordedCardRef.current = null;
  }, [activeAlgorithm?.id]);

  useEffect(() => {
    if (activeSubsetId && subsetQuery && !activeSubset) {
      setActiveSubsetId(null);
    }
  }, [activeSubset, activeSubsetId, setActiveSubsetId, subsetQuery]);

  const ensureSessionId = useCallback(async () => {
    if (!sessionPromiseRef.current) {
      sessionPromiseRef.current = createAlgorithmSession();
    }
    const id = await sessionPromiseRef.current;
    setSessionId(id);
    return id;
  }, []);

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

  useEffect(
    () => () => {
      if (holdTimeoutRef.current !== null) {
        window.clearTimeout(holdTimeoutRef.current);
      }
    },
    [],
  );

  const sessionSolves = useSessionSolves(sessionId);
  const sessionAttempts = useMemo(() => sessionSolves ?? [], [sessionSolves]);

  const sessionBestMs = useMemo(() => {
    const times = sessionAttempts
      .filter(
        (solve) =>
          solve.penalty !== "DNF" &&
          !solve.hintUsed &&
          Number.isFinite(solve.totalTimeMs) &&
          solve.totalTimeMs > 0,
      )
      .map((solve) => solve.totalTimeMs);
    return times.length > 0 ? Math.min(...times) : null;
  }, [sessionAttempts]);

  const cancelHold = useCallback(() => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    setHoldArmed(false);
  }, []);

  const beginHold = useCallback(() => {
    cancelHold();
    setLastResult(null);
    setPhase("holding");
    holdTimeoutRef.current = window.setTimeout(() => {
      holdTimeoutRef.current = null;
      setHoldArmed(true);
    }, timerHoldDurationMs);
  }, [cancelHold, timerHoldDurationMs]);

  const startRunning = useCallback(() => {
    runStartedAtRef.current = performance.now();
    setDisplayMs(0);
    setPhase("running");
  }, []);

  const stepCard = useCallback((offset: number) => {
    const ids = orderRef.current?.ids ?? [];
    if (ids.length === 0) {
      setActiveId(null);
      return;
    }
    const index = currentIdRef.current ? ids.indexOf(currentIdRef.current) : -1;
    setActiveId(ids[(index + offset + ids.length) % ids.length]);
  }, []);

  const finishRun = useCallback(
    (elapsedMs: number) => {
      if (!activeAlgorithm) return;
      const wasRevealed = recordedCardRef.current === activeAlgorithm.id;
      const ids = orderRef.current?.ids ?? [];
      const index = ids.indexOf(activeAlgorithm.id);
      const nextId = ids.length > 0 ? ids[(index + 1) % ids.length] : null;
      const algorithmId = activeAlgorithm.id;
      const target = activeAlgorithm.target;

      setActiveId(nextId);

      void (async () => {
        try {
          const session = await ensureSessionId();
          if (wasRevealed) {
            await recordHintedAttempt(algorithmId, session, elapsedMs);
            setLastResult({
              target,
              timeMs: elapsedMs,
              isNewBest: false,
              hintUsed: true,
            });
            return;
          }
          const outcome = await recordAlgorithmAttempt(algorithmId, session, elapsedMs);
          setLastResult({
            target,
            timeMs: elapsedMs,
            isNewBest: outcome?.isNewBest ?? false,
            hintUsed: false,
          });
        } catch {
          toast.error("Could not record this attempt.");
        }
      })();
    },
    [activeAlgorithm, ensureSessionId],
  );

  const recordHint = useCallback(async (): Promise<boolean> => {
    if (!activeAlgorithm) return false;
    try {
      await applyHintReview(activeAlgorithm.id);
      return true;
    } catch {
      toast.error("Could not record the hint.");
      return false;
    }
  }, [activeAlgorithm]);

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

  useEffect(() => {
    const isBlockedTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement
      && (
        target.isContentEditable
        || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName)
        || target.closest('[role="dialog"]') !== null
      );

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey) return;

      if (event.altKey) {
        if (isBlockedTarget(event.target)) return;
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          stepCard(-1);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          stepCard(1);
        }
        return;
      }

      if (event.repeat) return;
      if (isBlockedTarget(event.target)) return;
      if (event.key === "Shift") return;

      if (event.code === "Space") {
        event.preventDefault();
        if (!activeAlgorithm) return;

        if (phaseRef.current === "running") {
          const elapsed = performance.now() - (runStartedAtRef.current ?? performance.now());
          runStartedAtRef.current = null;
          setPhase("idle");
          setDisplayMs(0);
          finishRun(elapsed);
          return;
        }

        if (phaseRef.current === "holding") return;

        holdStartedAtRef.current = performance.now();
        beginHold();
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        cancelHold();
        runStartedAtRef.current = null;
        setPhase("idle");
        setDisplayMs(0);
        setLastResult(null);
        return;
      }

      if (event.key === "Tab" && !event.shiftKey) {
        event.preventDefault();
        revealFull();
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        revealNextMove();
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        hideLastMove();
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space" || isBlockedTarget(event.target)) return;
      event.preventDefault();
      if (phaseRef.current !== "holding") return;

      const holdElapsed = performance.now() - (holdStartedAtRef.current ?? performance.now());
      holdStartedAtRef.current = null;
      cancelHold();

      if (holdElapsed >= timerHoldDurationMs) {
        startRunning();
      } else {
        setPhase("idle");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [
    activeAlgorithm,
    beginHold,
    cancelHold,
    finishRun,
    hideLastMove,
    revealFull,
    revealNextMove,
    startRunning,
    stepCard,
    timerHoldDurationMs,
  ]);

  const selectedAlgorithm = useMemo(
    () =>
      selectedSolve?.algorithmId
        ? (algorithms ?? []).find((algorithm) => algorithm.id === selectedSolve.algorithmId) ?? null
        : null,
    [algorithms, selectedSolve],
  );

  if (!activeAlgorithm) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Algorithm trainer</h1>
        <p className="text-muted-foreground">
          No algorithms are available{activeSubset ? " in the selected subset" : ""}.
        </p>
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
          <Button asChild variant="outline">
            <Link to="/algorithms">Back to algorithm manager</Link>
          </Button>
        </div>
      </div>
    );
  }

  const revealedCurrentCard = revealedCount > 0;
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

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Algorithm trainer</h1>
          <p className="text-sm text-muted-foreground">
            Time your execution of{" "}
            {activeSubset ? `the ${activeSubset.name} subset` : "all algorithms"}.
          </p>
          <Button asChild variant="link" className="mt-1 h-auto p-0">
            <Link to="/algorithms">Back to algorithm manager</Link>
          </Button>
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

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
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
                onClick={(event) => {
                  event.currentTarget.blur();
                  stepCard(1);
                }}
              >
                <ChevronRight />
              </Button>
            </div>

            <div className="rounded-xl border bg-muted/30 p-6 text-center">
              {phase === "running" ? (
                <div className="font-mono text-5xl tabular-nums tracking-tight md:text-6xl">
                  {formatDuration(displayMs)}
                </div>
              ) : phase === "holding" ? (
                <div className="text-2xl font-semibold">
                  {holdArmed ? "Release to start" : "Keep holding…"}
                </div>
              ) : lastResult ? (
                <div className="space-y-1">
                  <div className="font-mono text-5xl tabular-nums tracking-tight md:text-6xl">
                    {formatDuration(lastResult.timeMs)}
                  </div>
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
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">
                    {lastResult.target}
                  </div>
                </div>
              ) : (
                <div className="font-mono text-5xl tabular-nums tracking-tight text-muted-foreground md:text-6xl">
                  0.00s
                </div>
              )}
              <p className="mt-3 text-xs text-muted-foreground">{phaseHint}</p>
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
                <kbd className="ml-1 rounded border px-1.5 py-0.5 text-[10px]">Tab</kbd>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="size-4" />
              This session
            </CardTitle>
            <CardDescription>
              {sessionAttempts.length} {sessionAttempts.length === 1 ? "attempt" : "attempts"}
              {sessionBestMs !== null ? ` · best ${formatDuration(sessionBestMs)}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sessionAttempts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No attempts yet. Hold Space to time your first algorithm.
              </p>
            ) : (
              <div className="max-h-80 space-y-2 overflow-auto lg:max-h-[32rem]">
                {sessionAttempts.map((solve) => (
                  <button
                    key={solve.id ?? `${solve.timestamp}-${solve.totalTimeMs}`}
                    type="button"
                    onClick={() => {
                      setSelectedSolve(solve);
                      setDetailsOpen(true);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2 text-left text-sm transition-colors hover:bg-muted/40"
                  >
                    <span className="flex items-center gap-2 font-mono tabular-nums">
                      {formatDuration(solve.totalTimeMs)}
                      {solve.hintUsed && (
                        <span className="rounded-full border border-amber-600/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-amber-700 dark:text-amber-300">
                          Hint
                        </span>
                      )}
                    </span>
                    <span className="truncate text-muted-foreground">
                      {(algorithms ?? []).find((algorithm) => algorithm.id === solve.algorithmId)
                        ?.target ?? "—"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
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
