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
import type { Algorithm } from "@/db/database";
import { useAlgorithmSolves } from "@/db/hooks";
import { deleteAlgorithmSolve } from "@/lib/algorithms/algorithm-training";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import { formatDuration } from "@/lib/timer/solve-stats";

interface AlgorithmHistoryDialogProps {
  algorithm: Algorithm | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AlgorithmHistoryDialog({
  algorithm,
  open,
  onOpenChange,
}: AlgorithmHistoryDialogProps) {
  const solves = useAlgorithmSolves(open && algorithm ? algorithm.id : null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const attempts = solves ?? [];

  const handleDelete = async (solveId?: number) => {
    if (solveId === undefined) return;
    if (!window.confirm("Delete this attempt? This cannot be undone.")) return;
    setDeletingId(solveId);
    try {
      await deleteAlgorithmSolve(solveId);
      toast.success("Attempt deleted");
    } catch {
      toast.error("Could not delete the attempt.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>History · {algorithm?.target ?? ""}</DialogTitle>
          {algorithm && (
            <div className="text-sm text-muted-foreground">
              {METHOD_LABELS[algorithm.method]} · {algorithm.pieceType} · buffer {algorithm.buffer}
            </div>
          )}
          <DialogDescription>
            {attempts.length} {attempts.length === 1 ? "attempt" : "attempts"} recorded for this
            algorithm.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-2 overflow-auto">
          {attempts.length === 0 && (
            <p className="text-sm text-muted-foreground">No attempts recorded yet.</p>
          )}
          {attempts.map((solve) => (
            <div
              key={solve.id}
              className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2 text-sm"
            >
              <span className="flex w-24 items-center gap-2 font-mono tabular-nums">
                {formatDuration(solve.totalTimeMs)}
                {solve.hintUsed && (
                  <span className="rounded-full border border-amber-600/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-amber-700 dark:text-amber-300">
                    Hint
                  </span>
                )}
              </span>
              <span className="flex-1 text-muted-foreground">
                {new Date(solve.timestamp).toLocaleString()}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Delete attempt"
                disabled={deletingId === solve.id}
                onClick={() => void handleDelete(solve.id)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
