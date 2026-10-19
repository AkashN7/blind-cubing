import { useEffect, useState } from "react";
import { parseSpeffzLetter } from "@/lib/cube/speffz";
import { db } from "@/db/database";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { resetReviewState } from "@/lib/algorithms/spaced-repetition";

interface MemoPairCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MemoPairCreateDialog({ open, onOpenChange }: MemoPairCreateDialogProps) {
  const [pairId, setPairId] = useState("");
  const [word, setWord] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setPairId("");
      setWord("");
      setNotes("");
    }
  }, [open]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = pairId.trim().toUpperCase();
    if (id.length !== 2 || [...id].some((letter) => !parseSpeffzLetter(letter))) {
      toast.error("Enter a pair using two Speffz letters (A–X).");
      return;
    }
    if (await db.memoPairs.get(id)) {
      toast.error(`Letter pair ${id} already exists.`);
      return;
    }

    setSaving(true);
    try {
      await db.memoPairs.add({
        id,
        word: word.trim(),
        notes: notes.trim(),
        ...resetReviewState(),
        status: "new",
        correctCount: 0,
        incorrectCount: 0,
      });
      toast.success(`Added letter pair ${id}`);
      setPairId("");
      setWord("");
      onOpenChange(false);
    } catch {
      if (await db.memoPairs.get(id)) {
        toast.error(`Letter pair ${id} already exists.`);
      } else {
        toast.error(`Could not add letter pair ${id}.`);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add letter pair</DialogTitle>
          <DialogDescription>
            Enter a new Speffz letter pair and optional memo word.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <label className="space-y-1 text-sm font-medium">
            Pair
            <Input
              value={pairId}
              onChange={(event) => setPairId(event.target.value.toUpperCase().slice(0, 2))}
              placeholder="e.g. AA"
              aria-label="New letter pair"
              maxLength={2}
              required
            />
          </label>
          <label className="space-y-1 text-sm font-medium">
            Memo word (optional)
            <Input
              value={word}
              onChange={(event) => setWord(event.target.value)}
              placeholder="Word or image cue"
              aria-label="New pair memo word"
            />
          </label>
          <label className="space-y-1 text-sm font-medium">
            Notes (optional)
            <Input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Additional notes"
              aria-label="New pair notes"
            />
          </label>
          <div className="flex justify-end gap-2 mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || pairId.length !== 2}>
              Add pair
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}