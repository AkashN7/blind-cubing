import {
  Copy,
  History,
  RefreshCcw,
  Settings2,
  TimerReset,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ScrambleCubeNetPanel } from "@/components/cube/ScrambleCubeNetPanel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { db, type Session, type Solve } from "@/db/database";
import { useSessionSolves, useSessions } from "@/db/hooks";
import { generateScramble } from "@/lib/cube/wca-scramble";
import { summarizeTimerStats } from "@/lib/timer/solve-stats";
import type { SolveTimerPhase, SolveTimerResult } from "@/lib/timer/solve-timer";
import { useSolveTimer } from "@/lib/timer/use-solve-timer";
import { useSessionStore } from "@/stores/session-store";
import { useSettingsStore } from "@/stores/settings-store";
import { cn } from "@/lib/utils";
import { TimerHistory } from "./TimerHistory";
import { TimerSessionManagerDialog } from "./TimerSessionManagerDialog";
import { TimerSolveDetailsDialog } from "./TimerSolveDetailsDialog";
import { TimerCompactStats, TimerStats } from "./TimerStats";

const EMPTY_SESSIONS: Session[] = [];
const EMPTY_SOLVES: Solve[] = [];

const ACTIVE_PHASES: SolveTimerPhase[] = ["holding", "ready", "memo", "exec"];

function nextSessionName(sessions: readonly Session[]): string {
  const names = new Set(sessions.map((session) => session.name));
  let index = 1;
  while (names.has(`Session ${index}`)) index += 1;
  return `Session ${index}`;
}

function phaseLabel(phase: SolveTimerPhase, multiPhase: boolean): string {
  if (phase === "idle") return "Ready";
  if (phase === "holding") return "Hold";
  if (phase === "ready") return "Release";
  if (phase === "memo") return "Memorize";
  if (phase === "exec") return multiPhase ? "Execute" : "Solving";
  return "Finished";
}

function phaseHint(phase: SolveTimerPhase, multiPhase: boolean): string {
  if (phase === "holding") return "Keep holding to arm the timer.";
  if (phase === "ready") return "Release Space to start.";
  if (phase === "memo") return "Press Space to start execution.";
  if (phase === "exec") return "Press Space to stop.";
  if (phase === "stopped") return "Hold Space to start the next attempt.";
  return multiPhase
    ? "Hold Space to start memo."
    : "Hold Space to start the timer.";
}

const phaseDotClass: Record<SolveTimerPhase, string> = {
  idle: "bg-muted-foreground/50",
  holding: "animate-pulse bg-destructive",
  ready: "bg-emerald-500",
  memo: "bg-amber-500",
  exec: "bg-primary",
  stopped: "bg-muted-foreground",
};

const phaseBarClass: Record<SolveTimerPhase, string> = {
  idle: "bg-muted-foreground/50",
  holding: "bg-destructive",
  ready: "bg-emerald-500",
  memo: "bg-amber-500",
  exec: "bg-primary",
  stopped: "bg-muted-foreground",
};

const phaseSurfaceClass: Record<SolveTimerPhase, string> = {
  idle: "",
  holding: "border-destructive/50 bg-destructive/5",
  ready: "border-emerald-500/50 bg-emerald-500/5",
  memo: "border-amber-500/40 bg-amber-500/5",
  exec: "border-primary/40 bg-primary/5",
  stopped: "",
};

export function TimerPage() {
  const timerHoldDurationMs = useSettingsStore(
    (state) => state.timerHoldDurationMs,
  );
  const timerMultiPhase = useSettingsStore((state) => state.timerMultiPhase);
  const activeSessionId = useSessionStore((state) => state.activeSessionId);
  const setActiveSessionId = useSessionStore(
    (state) => state.setActiveSessionId,
  );

  const sessionQuery = useSessions("timer");
  const sessions = sessionQuery ?? EMPTY_SESSIONS;
  const sessionsLoaded = sessionQuery !== undefined;
  const activeSession = useMemo(
    () =>
      sessions.find((session) => session.id === activeSessionId) ??
      sessions[0] ??
      null,
    [activeSessionId, sessions],
  );
  const sessionId = activeSession?.id ?? null;
  const solves = useSessionSolves(sessionId) ?? EMPTY_SOLVES;
  const stats = useMemo(() => summarizeTimerStats(solves), [solves]);

  const [scramble, setScramble] = useState("");
  const [scrambleLoading, setScrambleLoading] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sessionManagerOpen, setSessionManagerOpen] = useState(false);
  const [selectedSolveId, setSelectedSolveId] = useState<number | null>(null);
  const scrambleRequestRef = useRef(0);
  const createdInitialSessionRef = useRef(false);
  const timerSurfaceRef = useRef<HTMLElement | null>(null);

  const focusTimerSurface = useCallback(() => {
    window.setTimeout(() => timerSurfaceRef.current?.focus(), 0);
  }, []);

  const selectedSolve =
    solves.find((solve) => solve.id === selectedSolveId) ?? null;

  const refreshScramble = useCallback(async () => {
    const requestId = scrambleRequestRef.current + 1;
    scrambleRequestRef.current = requestId;
    setScrambleLoading(true);

    try {
      const nextScramble = await generateScramble(20);
      if (scrambleRequestRef.current === requestId) {
        setScramble(nextScramble);
      }
    } finally {
      if (scrambleRequestRef.current === requestId) {
        setScrambleLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void refreshScramble();
    return () => {
      scrambleRequestRef.current += 1;
    };
  }, [refreshScramble]);

  const createSession = useCallback(
    async (requestedName?: string) => {
      const now = Date.now();
      const session: Session = {
        id: crypto.randomUUID(),
        name: requestedName?.trim() || nextSessionName(sessions),
        trainerType: "timer",
        createdAt: now,
        lastUsedAt: now,
      };

      try {
        await db.sessions.put(session);
        setActiveSessionId(session.id);
      } catch {
        toast.error("Could not create a session.");
      }
    },
    [sessions, setActiveSessionId],
  );

  useEffect(() => {
    if (!sessionsLoaded) return;

    if (activeSession) {
      if (activeSession.id !== activeSessionId) {
        setActiveSessionId(activeSession.id);
      }
      return;
    }

    if (!createdInitialSessionRef.current) {
      createdInitialSessionRef.current = true;
      void createSession("Session 1");
    }
  }, [
    activeSession,
    activeSessionId,
    createSession,
    sessionsLoaded,
    setActiveSessionId,
  ]);

  const completeSolve = useCallback(
    async (result: SolveTimerResult) => {
      let session = activeSession;
      setScrambleLoading(true);

      try {
        if (!session) {
          const now = Date.now();
          session = {
            id: crypto.randomUUID(),
            name: nextSessionName(sessions),
            trainerType: "timer",
            createdAt: now,
            lastUsedAt: now,
          };
          await db.sessions.put(session);
          setActiveSessionId(session.id);
        }

        const timestamp = Date.now();
        await db.solves.add({
          sessionId: session.id,
          trainerType: "timer",
          timestamp,
          totalTimeMs: result.totalTimeMs,
          memoTimeMs: result.memoTimeMs ?? undefined,
          execTimeMs: result.execTimeMs ?? undefined,
          timerMode: result.mode,
          scramble: scramble || undefined,
          penalty: "none",
        });
        await db.sessions.update(session.id, { lastUsedAt: timestamp });
      } catch {
        toast.error("Could not save this solve.");
      } finally {
        void refreshScramble();
      }
    },
    [activeSession, refreshScramble, scramble, sessions, setActiveSessionId],
  );

  const timer = useSolveTimer({
    mode: timerMultiPhase ? "multi" : "single",
    holdDurationMs: timerHoldDurationMs,
    disabled: scrambleLoading,
    onComplete: (result) => {
      void completeSolve(result);
    },
  });
  const timerIsActive = ACTIVE_PHASES.includes(timer.phase);

  const handleSelectSession = (
    nextSessionId: string,
    restoreTimerFocus = true,
  ) => {
    if (nextSessionId !== activeSession?.id) timer.cancel();
    setActiveSessionId(nextSessionId);
    void db.sessions.update(nextSessionId, { lastUsedAt: Date.now() });
    if (restoreTimerFocus) focusTimerSurface();
  };

  const handleRenameSession = async (sessionIdToRename: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;

    try {
      await db.sessions.update(sessionIdToRename, { name: trimmed });
    } catch {
      toast.error("Could not rename the session.");
    }
  };

  const handleDeleteSession = async (sessionIdToDelete: string) => {
    const remaining = sessions.filter(
      (session) => session.id !== sessionIdToDelete,
    );

    try {
      await db.transaction("rw", db.sessions, db.solves, async () => {
        await db.solves.where("sessionId").equals(sessionIdToDelete).delete();
        await db.sessions.delete(sessionIdToDelete);
      });

      if (activeSession?.id === sessionIdToDelete) {
        if (remaining[0]) {
          setActiveSessionId(remaining[0].id);
        } else {
          setActiveSessionId(null);
          await createSession("Session 1");
        }
      }
      toast.success("Session deleted.");
    } catch {
      toast.error("Could not delete the session.");
    }
  };

  const handleUndoLastSolve = async () => {
    const latest = solves[0];
    if (!latest?.id) return;
    if (!window.confirm("Remove the last solve? This cannot be undone.")) return;

    try {
      await db.solves.delete(latest.id);
      if (selectedSolveId === latest.id) {
        setSelectedSolveId(null);
      }
      toast.success("Removed the last solve.");
    } catch {
      toast.error("Could not remove the last solve.");
    }
  };

  const handleUpdateSolve = async (
    solveId: number,
    changes: Partial<Pick<Solve, "penalty" | "notes">>,
  ) => {
    await db.solves.update(solveId, changes);
    toast.success("Solve updated.");
  };

  const handleDeleteSolve = async (solveId: number) => {
    await db.solves.delete(solveId);
    setSelectedSolveId(null);
    toast.success("Solve deleted.");
  };

  const handleCopyScramble = async () => {
    if (!scramble) return;
    focusTimerSurface();

    try {
      await navigator.clipboard.writeText(scramble);
      toast.success("Scramble copied.");
    } catch {
      toast.error("Could not copy the scramble.");
    }
  };

  const handleNewScramble = () => {
    timer.cancel();
    focusTimerSurface();
    void refreshScramble();
  };

  const handleCancelTimer = () => {
    timer.cancel();
    focusTimerSurface();
  };

  const handleOpenSolve = (solve: Solve) => {
    if (historyOpen) setHistoryOpen(false);
    setSelectedSolveId(solve.id ?? null);
  };

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1560px] flex-col gap-3 overflow-hidden pt-1">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="text-lg font-semibold tracking-tight">Timer</h1>
          <span className="hidden rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground sm:inline">
            3BLD
          </span>
          <span className="hidden rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground md:inline">
            {timerMultiPhase ? "Multi-phase" : "Single-phase"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Select
            value={activeSession?.id ?? ""}
            onValueChange={handleSelectSession}
            disabled={timerIsActive}
          >
            <SelectTrigger className="h-8 w-[110px] sm:w-[150px] md:w-[190px]">
              <SelectValue placeholder="Session" />
            </SelectTrigger>
            <SelectContent>
              {sessions.map((session) => (
                <SelectItem key={session.id} value={session.id}>
                  {session.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={timerIsActive}
            onClick={() => setSessionManagerOpen(true)}
          >
            <Settings2 className="size-4" />
            <span className="hidden sm:inline">Manage</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="lg:hidden"
            disabled={timerIsActive}
            onClick={() => setHistoryOpen(true)}
          >
            <History className="size-4" />
            <span className="hidden sm:inline">History</span>
          </Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-h-0 flex-col gap-3">
          <Card className="shrink-0">
            <div className="flex items-center gap-3 p-3">
              <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
                <div className="w-full rounded-lg border bg-muted/20 px-3 py-2">
                  <p className="min-w-0 break-words font-mono text-base font-medium leading-relaxed text-foreground md:text-lg">
                    {scramble || "Generating scramble..."}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Copy scramble"
                    disabled={!scramble || scrambleLoading}
                    onClick={() => void handleCopyScramble()}
                  >
                    <Copy className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="New scramble"
                    disabled={timerIsActive || scrambleLoading}
                    onClick={handleNewScramble}
                  >
                    <RefreshCcw
                      className={cn(
                        "size-4",
                        scrambleLoading && "animate-spin",
                      )}
                    />
                  </Button>
                </div>
              </div>
              <div
                className={cn(
                  "shrink-0 transition-opacity duration-200 motion-reduce:transition-none",
                  timerIsActive
                    ? "pointer-events-none opacity-0"
                    : "opacity-100",
                )}
                aria-hidden={timerIsActive || undefined}
              >
                <ScrambleCubeNetPanel
                  scramble={scramble}
                  disabled={timerIsActive}
                  onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    focusTimerSurface();
                  }}
                  className="w-36 sm:w-40 lg:w-44 [@media(max-height:700px)]:max-w-32"
                />
              </div>
            </div>
          </Card>

          <section
            ref={timerSurfaceRef}
            role="button"
            tabIndex={0}
            aria-label={`Timer. ${phaseHint(timer.phase, timerMultiPhase)}`}
            aria-disabled={scrambleLoading}
            className={cn(
              "relative flex min-h-0 flex-1 touch-none select-none flex-col items-center justify-center overflow-hidden rounded-xl border bg-card px-4 py-3 text-center shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              phaseSurfaceClass[timer.phase],
            )}
            onPointerDown={(event) => {
              if (event.button !== 0 || scrambleLoading) return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              timer.press();
            }}
            onPointerUp={(event) => {
              event.preventDefault();
              timer.release();
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
            }}
            onPointerCancel={() => timer.cancel()}
          >
            <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
              <span
                className={cn(
                  "size-2 rounded-full",
                  phaseDotClass[timer.phase],
                )}
              />
              {phaseLabel(timer.phase, timerMultiPhase)}
            </div>

            <span
              ref={timer.timerRef}
              className="mt-1 font-mono text-[clamp(3rem,9vw,8rem)] font-semibold leading-none tracking-tight tabular-nums"
            >
              0.00s
            </span>

            {timerMultiPhase && (
              <div className="mt-2 grid w-full max-w-sm grid-cols-2 gap-2">
                <div className="rounded-md border bg-background/70 px-2 py-1.5">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Memo
                  </div>
                  <span
                    ref={timer.memoRef}
                    className="font-mono text-sm font-medium tabular-nums"
                  >
                    --
                  </span>
                </div>
                <div className="rounded-md border bg-background/70 px-2 py-1.5">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Execution
                  </div>
                  <span
                    ref={timer.execRef}
                    className="font-mono text-sm font-medium tabular-nums"
                  >
                    --
                  </span>
                </div>
              </div>
            )}

            <div className="mt-2 h-1 w-40 overflow-hidden rounded-full bg-muted">
              <div
                ref={timer.holdProgressRef}
                className={cn(
                  "h-full origin-left scale-x-0",
                  phaseBarClass[timer.phase],
                )}
              />
            </div>

            <p
              className="mt-2 max-w-md text-sm text-muted-foreground [@media(max-height:560px)]:hidden"
              aria-live="polite"
            >
              {phaseHint(timer.phase, timerMultiPhase)}
            </p>
          </section>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={timer.phase === "idle"}
              onClick={handleCancelTimer}
            >
              <TimerReset className="size-4" />
              {timer.phase === "stopped" ? "Reset" : "Cancel"}
            </Button>
            <div className="hidden text-xs text-muted-foreground md:block">
              <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono">
                Space
              </kbd>{" "}
              {timerMultiPhase ? "start / split / stop" : "start / stop"} ·{" "}
              <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono">
                Esc
              </kbd>{" "}
              cancel
            </div>
          </div>

          <TimerCompactStats stats={stats} />
        </div>

        <aside className="hidden min-h-0 flex-col gap-3 lg:flex">
          <TimerStats stats={stats} />
          <TimerHistory
            solves={solves}
            onSelectSolve={handleOpenSolve}
            onUndoLast={() => void handleUndoLastSolve()}
            className="min-h-0 flex-1"
          />
        </aside>
      </div>

      <Dialog
        open={historyOpen}
        onOpenChange={(open) => {
          setHistoryOpen(open);
          if (!open) focusTimerSurface();
        }}
      >
        <DialogContent className="h-[calc(100dvh-2rem)] max-w-none grid-rows-[auto_minmax(0,1fr)] gap-3 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Solve history</DialogTitle>
            <DialogDescription>
              Select a solve to view details or apply a penalty.
            </DialogDescription>
          </DialogHeader>
          <TimerHistory
            solves={solves}
            onSelectSolve={handleOpenSolve}
            onUndoLast={() => void handleUndoLastSolve()}
            className="min-h-0"
          />
        </DialogContent>
      </Dialog>

      <TimerSessionManagerDialog
        open={sessionManagerOpen}
        sessions={sessions}
        activeSessionId={activeSession?.id ?? null}
        onOpenChange={(open) => {
          setSessionManagerOpen(open);
          if (!open) focusTimerSurface();
        }}
        onCreate={createSession}
        onRename={handleRenameSession}
        onDelete={handleDeleteSession}
        onSelect={(nextSessionId) =>
          handleSelectSession(nextSessionId, false)
        }
      />

      <TimerSolveDetailsDialog
        solve={selectedSolve}
        onClose={() => {
          setSelectedSolveId(null);
          focusTimerSurface();
        }}
        onUpdate={handleUpdateSolve}
        onDelete={handleDeleteSolve}
      />
    </div>
  );
}
