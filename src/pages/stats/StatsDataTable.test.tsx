import type { ColumnDef } from "@tanstack/react-table";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StatsDataTable } from "./StatsDataTable";

interface TestRow {
  id: string;
  name: string;
  value: number;
}

const columns: ColumnDef<TestRow, unknown>[] = [
  { accessorKey: "name", header: "Name" },
  {
    accessorKey: "value",
    header: "Value",
    cell: ({ row }) => <span className="tabular-nums">{row.original.value}</span>,
  },
];

const sampleRows: TestRow[] = [
  { id: "a", name: "Alpha", value: 12 },
  { id: "b", name: "Beta", value: 4 },
  { id: "c", name: "Gamma", value: 9 },
];

const originalOffsetHeight = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "offsetHeight",
);
const originalOffsetWidth = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "offsetWidth",
);

function mockTableSize(height = 400, width = 800) {
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: () => height,
  });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get: () => width,
  });
}

function readBlobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Read failed"));
    reader.readAsText(blob);
  });
}

describe("StatsDataTable", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    if (originalOffsetHeight) {
      Object.defineProperty(
        HTMLElement.prototype,
        "offsetHeight",
        originalOffsetHeight,
      );
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
    }
    if (originalOffsetWidth) {
      Object.defineProperty(
        HTMLElement.prototype,
        "offsetWidth",
        originalOffsetWidth,
      );
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth");
    }
    vi.restoreAllMocks();
  });

  it("renders rows, sorts, and reports filtered entry counts", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <StatsDataTable
        data={sampleRows}
        columns={columns}
        totalCount={10}
      />,
    );

    expect(screen.getByText("Showing 3 of 10 entries")).toBeTruthy();
    expect(container.querySelectorAll("tbody tr[data-row-index]").length).toBe(3);

    await user.click(screen.getByRole("button", { name: "Value" }));
    let names = Array.from(
      container.querySelectorAll("tbody tr[data-row-index] td:first-child"),
    ).map((cell) => cell.textContent);
    expect(names).toEqual(["Alpha", "Gamma", "Beta"]);

    await user.click(screen.getByRole("button", { name: "Value" }));
    names = Array.from(
      container.querySelectorAll("tbody tr[data-row-index] td:first-child"),
    ).map((cell) => cell.textContent);
    expect(names).toEqual(["Beta", "Gamma", "Alpha"]);
  });

  it("shows the empty message when no rows match", () => {
    render(
      <StatsDataTable
        data={[]}
        columns={columns}
        emptyMessage="No matching rows."
      />,
    );

    expect(screen.getByText("No matching rows.")).toBeTruthy();
    expect(screen.getByText("No entries")).toBeTruthy();
  });

  it("virtualizes large datasets so only visible rows render", () => {
    mockTableSize();
    const largeRows: TestRow[] = Array.from({ length: 1000 }, (_, index) => ({
      id: `row-${index}`,
      name: `Row ${index}`,
      value: index,
    }));

    const { container } = render(
      <StatsDataTable data={largeRows} columns={columns} />,
    );

    const renderedRows = container.querySelectorAll(
      "tbody tr[data-row-index]",
    ).length;
    expect(renderedRows).toBeGreaterThan(0);
    expect(renderedRows).toBeLessThan(100);
    expect(screen.getByText("1000 entries")).toBeTruthy();
    expect(screen.getByText("Row 0")).toBeTruthy();
    expect(screen.queryByText("Row 999")).toBeNull();
  });

  it("exports the current rows to CSV from the toolbar", async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn((blob: Blob) => {
      expect(blob.size).toBeGreaterThan(0);
      return "blob:stats-table";
    });
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      render(
        <StatsDataTable
          data={sampleRows.slice(0, 2)}
          columns={columns}
          totalCount={sampleRows.length}
          exportConfig={{
            filename: "test rows",
            columns: [
              { header: "Name", accessor: (row) => row.name },
              { header: "Value", accessor: (row) => row.value },
            ],
          }}
        />,
      );

      await user.click(screen.getByRole("button", { name: "Export CSV" }));

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blob = createObjectURL.mock.calls[0][0] as unknown as Blob;
      const text = await readBlobText(blob);
      expect(text).toContain("Name,Value");
      expect(text).toContain("Alpha,12");
      expect(text).toContain("Beta,4");
      expect(text).not.toContain("Gamma");
      expect(clickSpy).toHaveBeenCalledTimes(1);
      const anchor = clickSpy.mock.instances[0] as unknown as HTMLAnchorElement;
      expect(anchor.download).toBe("test rows.csv");
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });

  it("supports row click and keyboard drilldown without hijacking inner buttons", () => {
    const onRowClick = vi.fn();
    const onInspect = vi.fn();
    const actionColumns: ColumnDef<TestRow, unknown>[] = [
      { accessorKey: "name", header: "Name" },
      {
        id: "actions",
        header: "",
        cell: () => (
          <button type="button" onClick={onInspect}>
            Inspect
          </button>
        ),
      },
    ];

    render(
      <StatsDataTable
        data={sampleRows.slice(0, 1)}
        columns={actionColumns}
        onRowClick={onRowClick}
      />,
    );

    const row = screen.getByText("Alpha").closest("tr") as HTMLTableRowElement;
    fireEvent.click(screen.getByText("Alpha"));
    expect(onRowClick).toHaveBeenCalledWith(sampleRows[0]);

    onRowClick.mockReset();
    fireEvent.click(screen.getByRole("button", { name: "Inspect" }));
    expect(onInspect).toHaveBeenCalledTimes(1);
    expect(onRowClick).not.toHaveBeenCalled();

    fireEvent.keyDown(row, { key: "Enter" });
    expect(onRowClick).toHaveBeenCalledWith(sampleRows[0]);
  });

  it("exposes aria-sort on sortable headers and supports arrow/space row navigation", async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();
    render(
      <StatsDataTable
        data={sampleRows}
        columns={columns}
        onRowClick={onRowClick}
      />,
    );

    const valueHeader = screen.getByRole("columnheader", { name: "Value" });
    expect(valueHeader.getAttribute("aria-sort")).toBe("none");

    await user.click(screen.getByRole("button", { name: "Value" }));
    expect(valueHeader.getAttribute("aria-sort")).toBe("descending");

    await user.click(screen.getByRole("button", { name: "Value" }));
    expect(valueHeader.getAttribute("aria-sort")).toBe("ascending");

    const rows = Array.from(
      document.querySelectorAll<HTMLTableRowElement>("tbody tr[data-row-index]"),
    );
    expect(rows).toHaveLength(3);
    rows[0].focus();
    fireEvent.keyDown(rows[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[1]);

    fireEvent.keyDown(rows[1], { key: " " });
    expect(onRowClick).toHaveBeenCalledWith(sampleRows[2]);

    fireEvent.keyDown(rows[1], { key: "ArrowUp" });
    expect(document.activeElement).toBe(rows[0]);
  });

  it("virtualizes 5,000+ rows smoothly with only visible rows mounted", () => {
    mockTableSize();
    const rows5k: TestRow[] = Array.from({ length: 5_200 }, (_, index) => ({
      id: `row-${index}`,
      name: `Row ${index}`,
      value: index,
    }));

    const { container } = render(
      <StatsDataTable data={rows5k} columns={columns} />,
    );

    const renderedRows = container.querySelectorAll(
      "tbody tr[data-row-index]",
    ).length;
    expect(renderedRows).toBeGreaterThan(0);
    expect(renderedRows).toBeLessThan(60);
    expect(screen.getByText("5200 entries")).toBeTruthy();
  });
});
