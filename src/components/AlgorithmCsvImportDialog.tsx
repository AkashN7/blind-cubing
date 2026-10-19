import { FileDown, FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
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
import type { AlgorithmCsvRow } from "@/lib/csv/algorithm-csv";
import { parseAlgorithmCsvText, exportAlgorithmCsv } from "@/lib/csv/algorithm-csv";
import { db } from "@/db/database";
import { toast } from "sonner";
import { resetReviewState } from "@/lib/algorithms/spaced-repetition";

interface AlgorithmCsvImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AlgorithmCsvImportDialog({ open, onOpenChange }: AlgorithmCsvImportDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [importing, setImporting] = useState(false);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const text = await file.text();
    let rows: AlgorithmCsvRow[];
    try {
      rows = parseAlgorithmCsvText(text);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to parse CSV");
      event.target.value = "";
      return;
    }

    if (rows.length === 0) {
      toast.error("No valid rows found in CSV");
      event.target.value = "";
      return;
    }

    setImporting(true);
    try {
      const existingMap = new Map((await db.algorithms.toArray()).map((alg) => [alg.id, alg]));

      const nextRows = rows.map((row) => {
        const id = `${row.method}:${row.pieceType}:${row.buffer}:${row.target}`;
        const existing = existingMap.get(id);
        return {
          id,
          method: row.method,
          pieceType: row.pieceType,
          buffer: row.buffer,
          target: row.target,
          algorithm: row.algorithm,
          setupMoves: existing?.setupMoves,
          notes: row.notes ?? existing?.notes ?? "",
          ...(existing && (row.algorithm === undefined || row.algorithm === existing.algorithm)
            ? {
                status: existing.status,
                lastReviewed: existing.lastReviewed,
                nextReviewAt: existing.nextReviewAt,
                easeFactor: existing.easeFactor,
                interval: existing.interval,
                repetitions: existing.repetitions,
                bestTimeMs: existing.bestTimeMs,
                lastTimeMs: existing.lastTimeMs,
              }
            : {
                ...resetReviewState(),
                status: "new" as const,
              }),
        };
      });

      await db.transaction("rw", db.algorithms, async () => {
        if (mode === "replace") {
          await db.algorithms.clear();
        }
        await db.algorithms.bulkPut(nextRows);
      });

      toast.success(`Imported ${nextRows.length} algorithm rows`);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Import failed");
    } finally {
      setImporting(false);
      event.target.value = "";
    }
  };

  const handleExport = async () => {
    try {
      const algorithms = await db.algorithms.toArray();
      const csv = exportAlgorithmCsv(algorithms);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "blindcubing-algorithms.csv";
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Exported algorithms CSV");
    } catch {
      toast.error("Export failed");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>CSV import/export</DialogTitle>
          <DialogDescription>
            Import or export algorithms as a CSV file.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Import mode</label>
            <Select value={mode} onValueChange={(value) => setMode(value as "merge" | "replace")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="merge">Merge into existing algorithms</SelectItem>
                <SelectItem value="replace">Replace all algorithms</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              disabled={importing}
              onClick={() => inputRef.current?.click()}
            >
              <FileUp className="size-4" />
              Import CSV
            </Button>
            <Button type="button" className="flex-1" disabled={importing} onClick={handleExport}>
              <FileDown className="size-4" />
              Export CSV
            </Button>
          </div>

          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleFileChange}
            disabled={importing}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}