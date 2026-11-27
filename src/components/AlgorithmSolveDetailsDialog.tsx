import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Algorithm, Solve } from "@/db/database";
import { deleteAlgorithmSolve } from "@/lib/algorithms/algorithm-training";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import { formatDuration } from "@/lib/timer/solve-stats";

interface AlgorithmSolveDetailsDialogProps {
  solve: Solve | null;
  algorithm: Algorithm | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  readOnly?: boolean;
}

export function AlgorithmSolveDetailsDialog({
  solve,
  algorithm,
  open,
  onOpenChange,
  readOnly = false,
}: AlgorithmSolveDetailsDialogProps) {
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (solve?.id === undefined) return;
    if (!window.confirm("Delete this attempt? This cannot be undone.")) return;

    setDeleting(true);
    try {
      await deleteAlgorithmSolve(solve.id);
      toast.success("Attempt deleted");
      onOpenChange(false);
    } catch {
      toast.error("Could not delete the attempt.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Attempt · {algorithm?.target ?? solve?.algorithmId ?? ""}</DialogTitle>
          {algorithm && (
            <div className="text-sm text-muted-foreground">
              {METHOD_LABELS[algorithm.method]} · {algorithm.pieceType} · buffer {algorithm.buffer}
            </div>
          )}
          <DialogDescription>
            {solve?.hintUsed ? "Timed with a hint revealed" : "Timed execution"} recorded during
            this session.
            {readOnly && " Shown read-only from Statistics."}
          </DialogDescription>
        </DialogHeader>

        {solve && (
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/30 p-4 text-center">
              <div className="font-mono text-3xl font-semibold tabular-nums">
                {formatDuration(solve.totalTimeMs)}
              </div>
              {solve.hintUsed && (
                <div className="mt-2">
                  <span className="inline-block rounded-full border border-amber-600/40 bg-amber-500/10 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-amber-700 dark:text-amber-300">
                    Hint used
                  </span>
                </div>
              )}
              <div className="mt-1 text-sm text-muted-foreground">
                {new Date(solve.timestamp).toLocaleString()}
              </div>
            </div>

            {algorithm && (
              <div className="rounded-md border bg-background p-3">
                <div className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Algorithm
                </div>
                <div className="mt-1 font-mono text-sm">{algorithm.algorithm}</div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              {readOnly ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                >
                  Close
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                >
                  <Trash2 className="size-4" />
                  Delete attempt
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
