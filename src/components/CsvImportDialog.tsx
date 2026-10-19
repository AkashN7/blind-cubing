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
import type { MemoCsvRow } from "@/lib/csv/memo-csv";

interface CsvImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: (rows: MemoCsvRow[], mode: "merge" | "replace") => void;
  onExport: () => void;
}

export function CsvImportDialog({
  open,
  onOpenChange,
  onImport,
  onExport,
}: CsvImportDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const text = await file.text();
    const rows = parseMemoCsvText(text);
    onImport(rows, mode);
    onOpenChange(false);
    event.target.value = "";
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>CSV import/export</DialogTitle>
          <DialogDescription>
            Import or export memo pairs as a CSV file.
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
                <SelectItem value="merge">Merge into existing words</SelectItem>
                <SelectItem value="replace">Replace all memo pairs</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => inputRef.current?.click()}
            >
              <FileUp className="size-4" />
              Import CSV
            </Button>
            <Button type="button" className="flex-1" onClick={onExport}>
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
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function parseMemoCsvText(text: string): MemoCsvRow[] {
  if (!text.trim()) return [];

  const rows = text
    .split(/\r?\n/)
    .map((line) => line.split(",").map((cell) => cell.trim()))
    .filter((cells) => cells.some(Boolean));

  if (rows.length === 0) return [];

  const [headerRow, ...dataRows] = rows;
  const headerIndex = headerRow.map((cell) => cell.toLowerCase());
  const idIndex = headerIndex.findIndex((cell) =>
    ["id", "pair", "letterpair", "letter_pair"].includes(cell),
  );
  const wordIndex = headerIndex.findIndex((cell) =>
    ["word", "memo", "pairword"].includes(cell),
  );
  const notesIndex = headerIndex.findIndex((cell) => ["notes", "note"].includes(cell));

  const parsedRows: MemoCsvRow[] = [];

  for (const row of dataRows) {
    const id = (row[idIndex] ?? "").replace(/[^A-Za-z]/g, "").toUpperCase();
    if (!id) continue;

    const word = wordIndex >= 0 ? row[wordIndex] ?? "" : "";
    const notes = notesIndex >= 0 ? row[notesIndex] ?? "" : "";

    parsedRows.push({
      id: id.slice(0, 2),
      word: word || undefined,
      notes: notes || undefined,
    });
  }

  return parsedRows;
}
