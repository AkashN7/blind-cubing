import { useMemo, useState } from "react";
import { DEFAULT_BUFFERS, parseSpeffzLetter, SPEFFZ_LETTERS } from "@/lib/cube/speffz";
import { db } from "@/db/database";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import { resetReviewState } from "@/lib/algorithms/spaced-repetition";

const PIECE_TYPE_LABELS = {
  corner: "Corner",
  edge: "Edge",
} as const;

interface AlgorithmCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AlgorithmCreateDialog({ open, onOpenChange }: AlgorithmCreateDialogProps) {
  const [target, setTarget] = useState("");
  const [method, setMethod] = useState<"op" | "m2" | "3style">("3style");
  const [pieceType, setPieceType] = useState<"corner" | "edge">("corner");
  const [buffer, setBuffer] = useState<string>(DEFAULT_BUFFERS["3style"].corner);
  const [algorithm, setAlgorithm] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const targetPlaceholder = useMemo(() => {
    if (method === "3style") return "e.g. AB";
    return "e.g. A";
  }, [method]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTarget = target.trim().toUpperCase();
    const trimmedAlgorithm = algorithm.trim();
    const trimmedNotes = notes.trim();

    if (!trimmedTarget) {
      toast.error("Enter a target.");
      return;
    }
    if (method === "3style" && trimmedTarget.length !== 2) {
      toast.error("3-Style targets must be a letter pair (e.g. AB).");
      return;
    }
    if ((method === "op" || method === "m2") && trimmedTarget.length !== 1) {
      toast.error("OP/M2 targets must be a single letter (e.g. A).");
      return;
    }
    if ([...trimmedTarget].some((letter) => !parseSpeffzLetter(letter))) {
      toast.error("Target must use Speffz letters (A–X).");
      return;
    }
    if (!trimmedAlgorithm) {
      toast.error("Enter an algorithm.");
      return;
    }

    const id = `${method}:${pieceType}:${buffer}:${trimmedTarget}`;
    if (await db.algorithms.get(id)) {
      toast.error(`Algorithm ${id} already exists.`);
      return;
    }

    setSaving(true);
    try {
      await db.algorithms.add({
        id,
        method,
        pieceType,
        buffer,
        target: trimmedTarget,
        algorithm: trimmedAlgorithm,
        notes: trimmedNotes,
        ...resetReviewState(),
        status: "new",
      });
      toast.success(`Added algorithm ${id}`);
      setTarget("");
      setAlgorithm("");
      setNotes("");
      onOpenChange(false);
    } catch {
      if (await db.algorithms.get(id)) {
        toast.error(`Algorithm ${id} already exists.`);
      } else {
        toast.error(`Could not add algorithm ${id}.`);
      }
    } finally {
      setSaving(false);
    }
  };

  const isFormValid = useMemo(() => {
    const trimmedTarget = target.trim().toUpperCase();
    const trimmedAlgorithm = algorithm.trim();
    if (!trimmedTarget) return false;
    if (method === "3style" && trimmedTarget.length !== 2) return false;
    if ((method === "op" || method === "m2") && trimmedTarget.length !== 1) return false;
    if ([...trimmedTarget].some((letter) => !parseSpeffzLetter(letter))) return false;
    if (!trimmedAlgorithm) return false;
    return true;
  }, [target, method, algorithm]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add algorithm</DialogTitle>
          <DialogDescription>
            Enter a new algorithm for the selected method, piece type, and buffer.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">
              Method
              <Select
                value={method}
                onValueChange={(value) => {
                  const nextMethod = value as "op" | "m2" | "3style";
                  setMethod(nextMethod);
                  setBuffer(DEFAULT_BUFFERS[nextMethod][pieceType]);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Method" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(METHOD_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="space-y-1 text-sm font-medium">
              Piece type
              <Select
                value={pieceType}
                onValueChange={(value) => {
                  const nextPieceType = value as "corner" | "edge";
                  setPieceType(nextPieceType);
                  setBuffer(DEFAULT_BUFFERS[method][nextPieceType]);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Piece type" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PIECE_TYPE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">
              Buffer
              <Select value={buffer} onValueChange={(value) => setBuffer(value)}>
                <SelectTrigger>
                  <SelectValue placeholder="Buffer" />
                </SelectTrigger>
                <SelectContent>
                  {SPEFFZ_LETTERS.map((letter) => (
                    <SelectItem key={letter} value={letter}>
                      {letter}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="space-y-1 text-sm font-medium">
              Target
              <Input
                value={target}
                onChange={(event) => setTarget(event.target.value.toUpperCase())}
                placeholder={targetPlaceholder}
                aria-label="Target"
                maxLength={method === "3style" ? 2 : 1}
                required
              />
            </label>
          </div>

          <label className="space-y-1 text-sm font-medium">
            Algorithm
            <Input
              value={algorithm}
              onChange={(event) => setAlgorithm(event.target.value)}
              placeholder="R U R' U'"
              aria-label="Algorithm"
              required
            />
          </label>

          <label className="space-y-1 text-sm font-medium">
            Notes (optional)
            <Input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Additional notes"
              aria-label="Notes"
            />
          </label>

          <div className="flex justify-end gap-2 mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !isFormValid}>
              Add algorithm
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
