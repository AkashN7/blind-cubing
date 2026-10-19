import Papa from "papaparse";

export type MemoCsvRow = {
  id: string;
  word?: string;
  notes?: string;
};

const HEADER_KEYS = [
  "id",
  "pair",
  "letterpair",
  "letter_pair",
  "memo",
  "word",
  "notes",
  "note",
];

function normalizePairId(value: string): string {
  const trimmed = value.trim().toUpperCase();
  const sanitized = trimmed.replace(/[^A-Z]/g, "");
  if (sanitized.length >= 2) return sanitized.slice(0, 2);
  return sanitized;
}

function pickValue(record: Record<string, string>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return "";
}

export function exportMemoCsv(rows: MemoCsvRow[]): string {
  return Papa.unparse(
    rows.map((row) => ({
      id: row.id,
      word: row.word ?? "",
      notes: row.notes ?? "",
    })),
  );
}

export function parseMemoCsv(csvText: string): MemoCsvRow[] {
  if (!csvText.trim()) return [];

  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim().toLowerCase(),
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    return [];
  }

  return parsed.data.flatMap((record) => {
    const idValue = pickValue(record, HEADER_KEYS);
    const wordValue = pickValue(record, ["word", "memo", "pairword", "letter_word"]);
    const notesValue = pickValue(record, ["notes", "note", "comment"]);

    if (!idValue) return [];

    const id = normalizePairId(idValue);
    if (!id) return [];

    return [
      {
        id,
        word: wordValue || undefined,
        notes: notesValue || undefined,
      },
    ];
  });
}
