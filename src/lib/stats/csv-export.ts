import Papa from "papaparse";

export interface CsvColumn<T> {
  header: string;
  accessor: (row: T) => string | number | null | undefined;
}

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Prevent spreadsheet formula injection while preserving the displayed value.
 * Cells starting with a formula sigil are prefixed with an apostrophe.
 */
export function neutralizeCsvCell(value: string): string {
  return FORMULA_PREFIX.test(value) ? `'${value}` : value;
}

function csvCellValue<T>(column: CsvColumn<T>, row: T): string {
  const value = column.accessor(row);
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  return neutralizeCsvCell(value);
}

export function buildCsvRows<T>(
  columns: readonly CsvColumn<T>[],
  rows: readonly T[],
): string[][] {
  return rows.map((row) => columns.map((column) => csvCellValue(column, row)));
}

export function rowsToCsv<T>(
  columns: readonly CsvColumn<T>[],
  rows: readonly T[],
): string {
  return Papa.unparse({
    fields: columns.map((column) => column.header),
    data: buildCsvRows(columns, rows),
  });
}

export function normalizeCsvFilename(filename: string): string {
  const trimmed = filename.trim() || "stats";
  return trimmed.toLowerCase().endsWith(".csv") ? trimmed : `${trimmed}.csv`;
}

function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([`\uFEFF${csv}`], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = normalizeCsvFilename(filename);
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function exportRowsToCsv<T>(
  filename: string,
  columns: readonly CsvColumn<T>[],
  rows: readonly T[],
): void {
  downloadCsv(filename, rowsToCsv(columns, rows));
}
