import { useLiveQuery } from "dexie-react-hooks";
import { ArrowRightLeft, Clock3, Gauge, ListRestart, RefreshCcw, Sparkles, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db, type Penalty, type Session, type Solve } from "@/db/database";
import { useSessions } from "@/db/hooks";
import { generateScramble } from "@/lib/cube/wca-scramble";
import { applyPenaltyToTime, formatDuration, summarizeTimerStats } from "@/lib/timer/solve-stats";
import { useSessionStore } from "@/stores/session-store";
import { useSettingsStore } from "@/stores/settings-store";

type TimerPhase = "idle" | "holding" | "ready" | "memo" | "exec" | "stopped";

const PHASE_LABELS: Record<TimerPhase, string> = {
  idle: "Ready",
  holding: "Holding",
  ready: "Ready",
  memo: "Memo",
  exec: "Execution",
  stopped: "Stopped",
};

const EMPTY_TIMER_SESSIONS: Session[] = [];

export function TimerPage() {
  const timerHoldDurationMs = useSettingsStore((state) => state.timerHoldDurationMs);
  const timerMultiPhase = useSettingsStore((state) => state.timerMultiPhase);
  const sessions = useSessions("timer") ?? EMPTY_TIMER_SESSIONS;
  const activeSessionId = useSessionStore((state) => state.activeSessionId);
  const setActiveSessionId = useSessionStore((state) => state.setActiveSessionId);

  const [phase, setPhase] = useState<TimerPhase>("idle");
  const [displayMs, setDisplayMs] = useState(0);
  const [scramble, setScramble] = useState("R U R' U' R U R' U'");
  const [holdStartedAt, setHoldStartedAt] = useState<number | null>(null);
  const [memoStartedAt, setMemoStartedAt] = useState<number | null>(null);
  const [execStartedAt, setExecStartedAt] = useState<number | null>(null);
  const [memoTimeMs, setMemoTimeMs] = useState<number | null>(null);
  const [execTimeMs, setExecTimeMs] = useState<number | null>(null);
  const [penalty, setPenalty] = useState<Penalty>("none");
  const [noteInput, setNoteInput] = useState("");
  const [lastSolve, setLastSolve] = useState<Solve | null>(null);
  const singlePhaseCompletionRef = useRef(false);

  const allTimerSolves = useLiveQuery(
    () => db.solves.where("trainerType").equals("timer").reverse().sortBy("timestamp"),
    [],
  );

  const recentSolves = useMemo(
    () =>
      activeSessionId
        ? (allTimerSolves ?? []).filter((solve) => solve.sessionId === activeSessionId)
        : allTimerSolves ?? [],
    [activeSessionId, allTimerSolves],
  );

  const stats = useMemo(() => summarizeTimerStats(recentSolves), [recentSolves]);

  const resetTimerState = useCallback(() => {
    singlePhaseCompletionRef.current = false;
    setPhase("idle");
    setDisplayMs(0);
    setHoldStartedAt(null);
    setMemoStartedAt(null);
    setExecStartedAt(null);
    setMemoTimeMs(null);
    setExecTimeMs(null);
  }, []);

  const refreshScramble = useCallback(async () => {
    setScramble(await generateScramble(20));
  }, []);

  const createSession = useCallback(async () => {
    const sessionId = crypto.randomUUID();
    const nextSession = {
      id: sessionId,
      name: `Session ${(sessions?.length ?? 0) + 1}`,
      trainerType: "timer" as const,
      createdAt: Date.now(),
      lastUsedAt: Date.now(),
    };

    await db.sessions.put(nextSession);
    setActiveSessionId(sessionId);
  }, [sessions?.length, setActiveSessionId]);

  const completeSolve = useCallback(
    async (totalMs: number, memoMs: number | null, execMs: number | null) => {
      let sessionId = activeSessionId;
      if (!sessionId) {
        const defaultSessionId = crypto.randomUUID();
        await db.sessions.put({
          id: defaultSessionId,
          name: `Session ${(sessions?.length ?? 0) + 1}`,
          trainerType: "timer",
          createdAt: Date.now(),
          lastUsedAt: Date.now(),
        });
        setActiveSessionId(defaultSessionId);
        sessionId = defaultSessionId;
      }

      const effectiveTotalMs = applyPenaltyToTime(totalMs, penalty);
      const solveRecord: Solve = {
        sessionId: sessionId ?? "",
        trainerType: "timer",
        timestamp: Date.now(),
        totalTimeMs: effectiveTotalMs,
        memoTimeMs: memoMs ?? undefined,
        execTimeMs: execMs ?? undefined,
        scramble,
        penalty,
        notes: noteInput.trim() || undefined,
      };

      await db.solves.add(solveRecord);
      singlePhaseCompletionRef.current = false;
      setLastSolve(solveRecord);
      setPhase("stopped");
      setDisplayMs(effectiveTotalMs);
      setExecTimeMs(execMs ?? null);
      setMemoTimeMs(memoMs ?? null);
      setPenalty("none");
      setNoteInput("");
      await refreshScramble();
    },
    [activeSessionId, noteInput, penalty, refreshScramble, scramble, sessions.length, setActiveSessionId],
  );

  useEffect(() => {
    if (!activeSessionId && sessions.length > 0) {
      setActiveSessionId(sessions[0].id);
    }
  }, [activeSessionId, sessions, setActiveSessionId]);

  useEffect(() => {
    if (activeSessionId || sessions.length > 0) return;

    void db.sessions.put({
      id: crypto.randomUUID(),
      name: "Session 1",
      trainerType: "timer",
      createdAt: Date.now(),
      lastUsedAt: Date.now(),
    }).then((id) => setActiveSessionId(id as string));
  }, [activeSessionId, sessions.length, setActiveSessionId]);

  useEffect(() => {
    void refreshScramble();
  }, [refreshScramble]);

  useEffect(() => {
    if (phase !== "holding" || holdStartedAt === null) return;

    let rafId = 0;
    const tick = () => {
      const elapsed = performance.now() - holdStartedAt;
      setDisplayMs(Math.min(elapsed, timerHoldDurationMs));

      if (elapsed >= timerHoldDurationMs) {
        setPhase("ready");
        setDisplayMs(timerHoldDurationMs);
        setHoldStartedAt(null);
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [holdStartedAt, phase, timerHoldDurationMs]);

  useEffect(() => {
    if (phase !== "memo" && phase !== "exec") return;

    let rafId = 0;
    const tick = () => {
      if (phase === "memo" && memoStartedAt !== null) {
        setDisplayMs(performance.now() - memoStartedAt);
      }

      if (phase === "exec" && execStartedAt !== null) {
        const elapsed = (memoTimeMs ?? 0) + (performance.now() - execStartedAt);
        setDisplayMs(elapsed);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [execStartedAt, memoStartedAt, memoTimeMs, phase]);

  useEffect(() => {
    const isBlockedTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement
      && (
        target.isContentEditable
        || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName)
        || target.closest('[role="dialog"]') !== null
      );

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || isBlockedTarget(event.target)) return;
      event.preventDefault();

      if (phase === "stopped") {
        resetTimerState();
        return;
      }

      if (!timerMultiPhase) {
        if (phase === "idle") {
          singlePhaseCompletionRef.current = false;
          setPhase("exec");
          setExecStartedAt(performance.now());
          setDisplayMs(0);
          return;
        }

        if (phase === "exec") {
          if (singlePhaseCompletionRef.current) return;
          singlePhaseCompletionRef.current = true;
          const endedAt = performance.now();
          const duration = endedAt - (execStartedAt ?? endedAt);
          void completeSolve(duration, null, duration);
        }
        return;
      }

      if (phase === "idle") {
        setPhase("holding");
        setHoldStartedAt(performance.now());
        setDisplayMs(0);
        return;
      }

      if (phase === "ready") {
        setPhase("memo");
        setMemoStartedAt(performance.now());
        return;
      }

      if (phase === "exec") {
        const endedAt = performance.now();
        const execDuration = endedAt - (execStartedAt ?? endedAt);
        const totalMs = (memoTimeMs ?? 0) + execDuration;
        void completeSolve(totalMs, memoTimeMs ?? 0, execDuration);
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space" || isBlockedTarget(event.target)) return;
      event.preventDefault();

      if (!timerMultiPhase) {
        if (phase === "exec") {
          if (singlePhaseCompletionRef.current) {
            singlePhaseCompletionRef.current = false;
            return;
          }
          singlePhaseCompletionRef.current = true;
          const endedAt = performance.now();
          const duration = endedAt - (execStartedAt ?? endedAt);
          void completeSolve(duration, null, duration);
        }
        return;
      }

      if (phase === "holding") {
        setPhase("ready");
        setHoldStartedAt(null);
        setDisplayMs(timerHoldDurationMs);
        return;
      }

      if (phase === "memo") {
        const endedAt = performance.now();
        const nextMemoMs = endedAt - (memoStartedAt ?? endedAt);
        setMemoTimeMs(nextMemoMs);
        setExecStartedAt(endedAt);
        setPhase("exec");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [completeSolve, execStartedAt, memoStartedAt, memoTimeMs, phase, resetTimerState, timerHoldDurationMs, timerMultiPhase]);

  const handleNewSession = async () => {
    await createSession();
  };

  const handleRenameSession = async (sessionId: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    await db.sessions.update(sessionId, { name: trimmed, lastUsedAt: Date.now() });
  };

  const handleDeleteSolve = async (solveId?: number) => {
    if (solveId === undefined || solveId === null) return;
    await db.solves.delete(solveId);
    if (lastSolve?.id === solveId) {
      setLastSolve(null);
    }
  };

  const handleUndoLastSolve = async () => {
    const latest = recentSolves[0];
    if (!latest?.id) return;
    await db.solves.delete(latest.id);
    if (lastSolve?.id === latest.id) {
      setLastSolve(null);
    }
  };

  const activeSession = sessions.find((session) => session.id === activeSessionId) ?? sessions[0] ?? null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Timer</h1>
          <p className="text-sm text-muted-foreground">
            Inspect, memo, and execute with WCA-style scramble generation and session tracking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={activeSession?.id ?? ""}
            onValueChange={(value) => setActiveSessionId(value || null)}
          >
            <SelectTrigger className="w-[180px]">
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
          <Button type="button" variant="outline" onClick={() => void handleNewSession()}>
            <ListRestart className="size-4" />
            New session
          </Button>
          {activeSession && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={async () => {
                const nextName = window.prompt("Rename session", activeSession.name)?.trim();
                if (nextName) await handleRenameSession(activeSession.id, nextName);
              }}
            >
              Rename
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_0.7fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2">
              <span>Current solve</span>
              <span className="rounded-full border px-2 py-1 text-xs uppercase tracking-wide text-muted-foreground">
                {PHASE_LABELS[phase]}
              </span>
            </CardTitle>
            <CardDescription>Press and hold the spacebar to start and stop the timer.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border bg-muted/30 p-6 text-center">
              <div className="font-mono text-5xl tabular-nums tracking-tight md:text-7xl">
                {formatDuration(displayMs)}
              </div>
            </div>

            <div className="rounded-lg border bg-background p-4 font-mono text-sm leading-relaxed text-muted-foreground">
              {scramble}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => void refreshScramble()}>
                <RefreshCcw className="size-4" />
                New scramble
              </Button>
              <Button type="button" variant="outline" onClick={() => resetTimerState()}>
                <Clock3 className="size-4" />
                Reset
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Timing</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span>Inspection hold</span>
                <span>{timerHoldDurationMs}ms</span>
              </div>
              <div className="rounded-md border bg-muted/30 p-2 text-sm text-muted-foreground">
                {timerMultiPhase ? "Multi-phase mode enabled" : "Single-phase mode"}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border bg-muted/30 p-3">
                <div className="text-xs uppercase tracking-wide text-muted-foreground">Memo</div>
                <div className="mt-1 font-mono text-lg tabular-nums">
                  {memoTimeMs === null ? "--" : formatDuration(memoTimeMs)}
                </div>
              </div>
              <div className="rounded-md border bg-muted/30 p-3">
                <div className="text-xs uppercase tracking-wide text-muted-foreground">Execution</div>
                <div className="mt-1 font-mono text-lg tabular-nums">
                  {execTimeMs === null ? "--" : formatDuration(execTimeMs)}
                </div>
              </div>
            </div>

            <div className="rounded-md border bg-muted/30 p-3">
              <div className="mb-2 flex items-center justify-between text-xs uppercase tracking-wide text-muted-foreground">
                <span>Penalty</span>
                <ArrowRightLeft className="size-3" />
              </div>
              <div className="flex gap-2">
                {(["none", "+2", "DNF"] as const).map((option) => (
                  <Button
                    key={option}
                    type="button"
                    variant={penalty === option ? "default" : "outline"}
                    size="sm"
                    onClick={() => setPenalty(option)}
                  >
                    {option}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs uppercase tracking-wide text-muted-foreground">Notes</label>
              <Input
                value={noteInput}
                onChange={(event) => setNoteInput(event.target.value)}
                placeholder="Optional notes for this solve"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Gauge className="size-4" />
              Best
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {stats.bestMs === null ? "--" : formatDuration(stats.bestMs)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="size-4" />
              Average
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {stats.averageMs === null ? "--" : formatDuration(stats.averageMs)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock3 className="size-4" />
              Ao5
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {stats.ao5Ms === null ? "--" : formatDuration(stats.ao5Ms)}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle>Recent solves</CardTitle>
              <CardDescription>Most recent timer attempts for the active session.</CardDescription>
            </div>
            {recentSolves.length > 0 && (
              <Button type="button" variant="outline" size="sm" onClick={() => void handleUndoLastSolve()}>
                Undo last solve
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {recentSolves.length === 0 ? (
            <p className="text-sm text-muted-foreground">No solves yet. Press space to start your first run.</p>
          ) : (
            <div className="space-y-2">
              {recentSolves.slice(0, 8).map((solve) => (
                <div key={solve.id ?? `${solve.timestamp}-${solve.totalTimeMs}`} className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2 text-sm">
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                    <span className="font-mono tabular-nums">{formatDuration(solve.totalTimeMs)}</span>
                    <span className="text-muted-foreground">{solve.penalty === "none" ? "No penalty" : solve.penalty}</span>
                    <span className="truncate text-muted-foreground">{solve.notes ? `• ${solve.notes}` : ""}</span>
                    <span className="text-muted-foreground">{new Date(solve.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Delete solve"
                    onClick={() => void handleDeleteSolve(solve.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {lastSolve && (
        <Card>
          <CardHeader>
            <CardTitle>Last solve</CardTitle>
          </CardHeader>
          <CardContent className="font-mono text-sm text-muted-foreground">
            {formatDuration(lastSolve.totalTimeMs)} · memo {lastSolve.memoTimeMs ? formatDuration(lastSolve.memoTimeMs) : "--"} · exec {lastSolve.execTimeMs ? formatDuration(lastSolve.execTimeMs) : "--"}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
