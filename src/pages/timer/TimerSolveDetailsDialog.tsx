import { Copy, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Penalty, Solve } from "@/db/database";
import { applyPenaltyToTime, formatDuration } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";

interface TimerSolveDetailsDialogProps {
  solve: Solve | null;
  onClose: () => void;
  onUpdate?: (
    solveId: number,
    changes: Partial<Pick<Solve, "penalty" | "notes">>,
  ) => Promise<void>;
  onDelete?: (solveId: number) => Promise<void>;
  readOnly?: boolean;
}

const PENALTIES: Penalty[] = ["none", "+2", "DNF"];

export function TimerSolveDetailsDialog({
  solve,
  onClose,
  onUpdate,
  onDelete,
  readOnly = false,
}: TimerSolveDetailsDialogProps) {
  const [penalty, setPenalty] = useState<Penalty>("none");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPenalty(solve?.penalty ?? "none");
    setNotes(solve?.notes ?? "");
    setSaving(false);
  }, [solve]);

  const effectiveTime = solve
    ? applyPenaltyToTime(solve.totalTimeMs, penalty)
    : null;
  const rawTimeAvailable = solve
    ? Number.isFinite(solve.totalTimeMs)
    : true;

  const handleCopy = async () => {
    if (!solve?.scramble) return;
    try {
      await navigator.clipboard.writeText(solve.scramble);
      toast.success("Scramble copied.");
    } catch {
      toast.error("Could not copy the scramble.");
    }
  };

  const handleSave = async () => {
    if (!solve?.id || !onUpdate) return;
    setSaving(true);
    try {
      await onUpdate(solve.id, {
        penalty,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch {
      toast.error("Could not update this solve.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!solve?.id || !onDelete) return;
    if (!window.confirm("Delete this solve? This cannot be undone.")) return;

    setSaving(true);
    try {
      await onDelete(solve.id);
      onClose();
    } catch {
      toast.error("Could not delete this solve.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={solve !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        {solve && (
          <>
            <DialogHeader>
              <DialogTitle>Solve details</DialogTitle>
              <DialogDescription>
                {new Date(solve.timestamp).toLocaleString()}
                {readOnly && " · Read-only"}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="rounded-lg border bg-muted/20 p-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Time
                    </div>
                    <div
                      className={cn(
                        "font-mono text-3xl font-semibold tabular-nums",
                        penalty === "DNF" && "text-destructive",
                      )}
                    >
                      {effectiveTime === null
                        ? "--"
                        : formatDuration(effectiveTime)}
                    </div>
                  </div>
                  {penalty !== "none" && (
                    <div className="text-right text-xs text-muted-foreground">
                      {rawTimeAvailable
                        ? `Raw ${formatDuration(solve.totalTimeMs)}`
                        : "Original time unavailable"}
                      <br />
                      {penalty === "+2" ? "+2.00s penalty" : "Marked DNF"}
                    </div>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-md border bg-background px-2 py-1.5">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Memo
                    </div>
                    <div className="font-mono text-sm tabular-nums">
                      {solve.memoTimeMs
                        ? formatDuration(solve.memoTimeMs)
                        : "--"}
                    </div>
                  </div>
                  <div className="rounded-md border bg-background px-2 py-1.5">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Execution
                    </div>
                    <div className="font-mono text-sm tabular-nums">
                      {solve.execTimeMs
                        ? formatDuration(solve.execTimeMs)
                        : "--"}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>Scramble</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={!solve.scramble}
                    onClick={() => void handleCopy()}
                  >
                    <Copy className="size-4" />
                    Copy
                  </Button>
                </div>
                <p className="max-h-24 overflow-y-auto rounded-md border bg-muted/20 p-2 font-mono text-xs leading-relaxed">
                  {solve.scramble ?? "No scramble recorded."}
                </p>
              </div>

              <div className="space-y-2">
                <Label>Penalty</Label>
                <div className="flex flex-wrap gap-2">
                  {PENALTIES.map((option) => (
                    <Button
                      key={option}
                      type="button"
                      variant={penalty === option ? "default" : "outline"}
                      size="sm"
                      disabled={
                        readOnly || (!rawTimeAvailable && option !== "DNF")
                      }
                      onClick={() => setPenalty(option)}
                    >
                      {option === "none" ? "No penalty" : option}
                    </Button>
                  ))}
                </div>
                {!rawTimeAvailable && (
                  <p className="text-xs text-muted-foreground">
                    This legacy DNF has no recoverable raw time. It can only
                    remain a DNF.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="timer-solve-notes">Notes</Label>
                <Textarea
                  id="timer-solve-notes"
                  value={notes}
                  readOnly={readOnly}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Optional notes about this solve"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center">
              {!readOnly && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={saving || !solve.id}
                  onClick={() => void handleDelete()}
                >
                  <Trash2 className="size-4" />
                  Delete
                </Button>
              )}
              <div className="ml-auto flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  disabled={saving}
                >
                  {readOnly ? "Close" : "Cancel"}
                </Button>
                {!readOnly && (
                  <Button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={saving || !solve.id}
                  >
                    Save
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
