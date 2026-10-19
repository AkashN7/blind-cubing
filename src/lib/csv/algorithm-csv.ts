import type { Algorithm } from "@/db/database";

export interface AlgorithmCsvRow {
  target: string;
  method: "op" | "m2" | "3style";
  pieceType: "corner" | "edge";
  buffer: string;
  algorithm: string;
  notes?: string;
}

const HEADERS = ["target", "method", "pieceType", "buffer", "algorithm", "notes"] as const;

export function exportAlgorithmCsv(algorithms: Algorithm[]): string {
  const rows = algorithms.map((alg) => ({
    target: alg.target,
    method: alg.method,
    pieceType: alg.pieceType,
    buffer: alg.buffer,
    algorithm: alg.algorithm,
    notes: alg.notes ?? "",
  }));

  const csvRows = [HEADERS.join(","), ...rows.map((row) => HEADERS.map((h) => escapeCsvCell(row[h])).join(","))];
  return csvRows.join("\n");
}

function escapeCsvCell(cell: string): string {
  if (cell.includes(",") || cell.includes('"') || cell.includes("\n")) {
    return `"${cell.replace(/"/g, '""')}"`;
  }
  return cell;
}

export function parseAlgorithmCsvText(text: string): AlgorithmCsvRow[] {
  if (!text.trim()) return [];

  const rows = text
    .split(/\r?\n/)
    .map((line) => line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, '').replace(/""/g, '"')))
    .filter((cells) => cells.some(Boolean));

  if (rows.length === 0) return [];

  const [headerRow, ...dataRows] = rows;
  const headerIndex = headerRow.map((cell) => cell.toLowerCase());

  const targetIndex = headerIndex.findIndex((cell) => cell === "target");
  const methodIndex = headerIndex.findIndex((cell) => cell === "method");
  const pieceTypeIndex = headerIndex.findIndex((cell) => cell === "piecetype");
  const bufferIndex = headerIndex.findIndex((cell) => cell === "buffer");
  const algorithmIndex = headerIndex.findIndex((cell) => cell === "algorithm");
  const notesIndex = headerIndex.findIndex((cell) => cell === "notes");

  if (targetIndex === -1 || methodIndex === -1 || pieceTypeIndex === -1 || bufferIndex === -1 || algorithmIndex === -1) {
    throw new Error("CSV missing required columns: target, method, pieceType, buffer, algorithm");
  }

  const parsedRows: AlgorithmCsvRow[] = [];

  for (const row of dataRows) {
    const target = row[targetIndex] ?? "";
    const method = row[methodIndex] ?? "";
    const pieceType = row[pieceTypeIndex] ?? "";
    const buffer = row[bufferIndex] ?? "";
    const algorithm = row[algorithmIndex] ?? "";
    const notes = notesIndex >= 0 ? row[notesIndex] ?? "" : "";

    if (!target || !method || !pieceType || !buffer || !algorithm) continue;

    parsedRows.push({
      target: target.toUpperCase(),
      method: method.toLowerCase() as "op" | "m2" | "3style",
      pieceType: pieceType.toLowerCase() as "corner" | "edge",
      buffer: buffer.toUpperCase(),
      algorithm: algorithm.trim(),
      notes: notes || undefined,
    });
  }

  return parsedRows;
}