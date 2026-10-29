import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Solve } from "@/db/database";
import { applyPenaltyToTime, formatDuration } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";

interface TimerHistoryProps {
  solves: readonly Solve[];
  onSelectSolve: (solve: Solve) => void;
  onUndoLast: () => void;
  className?: string;
}

const HISTORY_GRID =
  "grid grid-cols-[1.5rem_repeat(3,minmax(0,1fr))] items-center gap-1";

function solveTime(solve: Solve): string {
  return formatDuration(applyPenaltyToTime(solve.totalTimeMs, solve.penalty));
}

export function TimerHistory({
  solves,
  onSelectSolve,
  onUndoLast,
  className,
}: TimerHistoryProps) {
  return (
    <Card className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
        <div>
          <div className="text-sm font-semibold">Solves</div>
          <div className="text-xs text-muted-foreground">
            {solves.length} {solves.length === 1 ? "solve" : "solves"} in session
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={solves.length === 0}
          onClick={onUndoLast}
        >
          <Undo2 className="size-4" />
          Undo last
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={cn(
            HISTORY_GRID,
            "sticky top-0 z-10 border-b bg-card px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground",
          )}
        >
          <span>#</span>
          <span>Time</span>
          <span>Memo</span>
          <span>Exec</span>
        </div>

        {solves.length === 0 ? (
          <p className="px-3 py-6 text-sm text-muted-foreground">
            No solves yet. Hold Space to start your first attempt.
          </p>
        ) : (
          solves.map((solve, index) => {
            const isDnf = solve.penalty === "DNF";
            const time = solveTime(solve);

            return (
              <button
                key={solve.id ?? `${solve.timestamp}-${solve.totalTimeMs}`}
                type="button"
                onClick={() => onSelectSolve(solve)}
                className={cn(
                  HISTORY_GRID,
                  "w-full border-b px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  index === 0 && "bg-muted/30",
                )}
                aria-label={`Solve ${solves.length - index}: ${time}. Open details.`}
              >
                <span className="text-muted-foreground">
                  {solves.length - index}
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
                <span className="truncate font-mono text-muted-foreground tabular-nums">
                  {solve.memoTimeMs
                    ? formatDuration(solve.memoTimeMs)
                    : "--"}
                </span>
                <span className="truncate font-mono text-muted-foreground tabular-nums">
                  {solve.execTimeMs
                    ? formatDuration(solve.execTimeMs)
                    : "--"}
                </span>
              </button>
            );
          })
        )}
      </div>
    </Card>
  );
}
