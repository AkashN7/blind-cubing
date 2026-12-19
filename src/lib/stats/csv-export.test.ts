import { describe, expect, it, vi } from "vitest";
import {
  buildCsvRows,
  exportRowsToCsv,
  neutralizeCsvCell,
  normalizeCsvFilename,
  rowsToCsv,
  type CsvColumn,
} from "./csv-export";

interface Row {
  name: string;
  value: number | null;
  note: string;
}

const columns: CsvColumn<Row>[] = [
  { header: "Name", accessor: (row) => row.name },
  { header: "Value", accessor: (row) => row.value },
  { header: "Note", accessor: (row) => row.note },
];

describe("csv-export", () => {
  it("neutralizes spreadsheet formula prefixes", () => {
    expect(neutralizeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(neutralizeCsvCell("+1")).toBe("'+1");
    expect(neutralizeCsvCell("-cmd|' /C calc'!A0")).toBe("'-cmd|' /C calc'!A0");
    expect(neutralizeCsvCell("@SUM(1,2)")).toBe("'@SUM(1,2)");
    expect(neutralizeCsvCell("\t=1")).toBe("'\t=1");
    expect(neutralizeCsvCell("plain text")).toBe("plain text");
  });

  it("builds quoted CSV rows from headers, accessors, and values", () => {
    const rows: Row[] = [
      { name: "Alpha", value: 12, note: 'has "quotes", and comma' },
      { name: "=HYPERLINK(\"https://example.com\")", value: null, note: "line\nbreak" },
      { name: "Negative", value: -4, note: "" },
    ];

    expect(buildCsvRows(columns, rows)).toEqual([
      ["Alpha", "12", 'has "quotes", and comma'],
      ['\'=HYPERLINK("https://example.com")', "", "line\nbreak"],
      ["Negative", "-4", ""],
    ]);

    const csv = rowsToCsv(columns, rows);
    expect(csv.split("\r\n")[0]).toBe("Name,Value,Note");
    expect(csv).toContain('Alpha,12,"has ""quotes"", and comma"');
    expect(csv).toContain("'=HYPERLINK(\"\"https://example.com\"\")");
    expect(csv).toContain("Negative,-4,");
  });

  it("keeps numeric negative values unescaped while neutralizing string values", () => {
    const numeric: CsvColumn<{ value: number }>[] = [
      { header: "Value", accessor: (row) => row.value },
    ];
    expect(rowsToCsv(numeric, [{ value: -4 }])).toBe("Value\r\n-4");

    const text: CsvColumn<{ value: string }>[] = [
      { header: "Value", accessor: (row) => row.value },
    ];
    expect(rowsToCsv(text, [{ value: "-4" }])).toBe("Value\r\n'-4");
  });

  it("normalizes CSV filenames", () => {
    expect(normalizeCsvFilename("solve-log")).toBe("solve-log.csv");
    expect(normalizeCsvFilename("solve-log.CSV")).toBe("solve-log.CSV");
    expect(normalizeCsvFilename("  ")).toBe("stats.csv");
  });

  it("downloads a UTF-8 CSV blob and cleans up the object URL", () => {
    const createObjectURL = vi.fn((blob: Blob) => {
      expect(blob.size).toBeGreaterThan(0);
      return "blob:stats-csv";
    });
    const revokeObjectURL = vi.fn();
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      exportRowsToCsv("pair performance", columns, [
        { name: "Alpha", value: 12, note: "" },
      ]);

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blob = createObjectURL.mock.calls[0][0] as unknown as Blob;
      expect(blob.type).toContain("text/csv");
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:stats-csv");
      expect(clickSpy).toHaveBeenCalledTimes(1);
      const anchor = clickSpy.mock.instances[0] as unknown as HTMLAnchorElement;
      expect(anchor.download).toBe("pair performance.csv");
      expect(anchor.href).toContain("blob:stats-csv");
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      clickSpy.mockRestore();
    }
  });
});
